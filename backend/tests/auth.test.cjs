const { DatabaseSync } = require('node:sqlite')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { once } = require('node:events')
const { randomBytes } = require('node:crypto')
const jwt = require('jsonwebtoken')

jest.setTimeout(15000)

let directory, server, sequelize, baseUrl, policies, token, userId
const credentials = { correo: 'familia.nueva@example.invalid', clave: 'clave demo para pruebas' }

async function request(path, { method = 'GET', body, bearer } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  if (bearer) headers.Authorization = 'Bearer ' + bearer
  return fetch(baseUrl + path, { method, headers, body: body && JSON.stringify(body) })
}

beforeAll(async () => {
  directory = mkdtempSync(join(tmpdir(), 'rutasegura-auth-'))
  process.env.DATABASE_PATH = join(directory, 'test.sqlite')
  process.env.JWT_SECRET = randomBytes(32).toString('hex')
  const { initializeDatabase } = await import('../config/bootstrap.js')
  const { app } = await import('../app.js')
  ;({ sequelize } = await import('../config/database.js'))
  initializeDatabase({ demo: true })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/api'
})

afterAll(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  await sequelize?.close()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

test('acepta las versiones vigentes, crea únicamente el rol familiar y rechaza duplicados', async () => {
  const response = await request('/auth/politicas')
  expect(response.status).toBe(200)
  ;({ politicas: policies } = await response.json())
  const body = {
    ...credentials, nombre: 'Familia de prueba', cedula: '1-2345-6789', roles: ['admin'],
    consentimiento: { aceptado: true, privacidadId: policies[0].id, terminosId: policies[1].id },
  }
  const invalid = await request('/auth/registro', { method: 'POST', body: { ...body, cedula: 'invalid' } })
  expect(invalid.status).toBe(400)
  const stale = await request('/auth/registro', {
    method: 'POST', body: { ...body, consentimiento: { ...body.consentimiento, privacidadId: 999 } },
  })
  expect(stale.status).toBe(409)
  const created = await request('/auth/registro', { method: 'POST', body })
  expect(created.status).toBe(201)
  const { usuario } = await created.json()
  userId = usuario.id
  expect(usuario.roles).toEqual(['encargado'])
  expect(usuario).not.toHaveProperty('clave_hash')
  const duplicate = await request('/auth/registro', { method: 'POST', body })
  expect(duplicate.status).toBe(409)

  const db = new DatabaseSync(process.env.DATABASE_PATH)
  try {
    const user = db.prepare('SELECT cedula, clave_hash FROM usuarios WHERE id=?').get(userId)
    expect(user.cedula).toBe('123456789')
    expect(user.clave_hash).toMatch(/^\$2[aby]\$12\$/)
    expect(db.prepare('SELECT count(*) AS n FROM consentimientos WHERE usuario_id=?').get(userId).n).toBe(2)
  } finally {
    db.close()
  }
})

test('autentica con JWT de 30 minutos, aplica RBAC y revoca al cerrar sesión', async () => {
  const invalid = await request('/auth/login', { method: 'POST', body: { ...credentials, clave: 'incorrecta' } })
  expect(invalid.status).toBe(401)
  const response = await request('/auth/login', { method: 'POST', body: credentials })
  expect(response.status).toBe(200)
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  expect(response.headers.get('x-frame-options')).toBe('DENY')
  const setCookie = response.headers.get('set-cookie') ?? ''
  expect(setCookie).toContain('rutasegura_session=')
  expect(setCookie).toContain('HttpOnly')
  expect(setCookie).toContain('SameSite=Lax')
  const sessionCookie = setCookie.split(';')[0]
  expect((await fetch(baseUrl + '/auth/yo', { headers: { Cookie: sessionCookie } })).status).toBe(200)
  expect((await fetch(baseUrl + '/auth/politicas', { headers: { Origin: 'https://atacante.example' } })).status).toBe(403)
  ;({ token } = await response.json())
  const claims = jwt.decode(token)
  expect(claims.exp - claims.iat).toBe(1800)
  expect(claims.roles).toEqual(['encargado'])
  expect(Object.keys(claims).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'jti', 'roles', 'sub'])
  expect((await request('/auth/yo')).status).toBe(401)
  expect((await request('/auth/yo', { bearer: token + 'alterado' })).status).toBe(401)
  expect((await request('/auth/yo', { bearer: token })).status).toBe(200)
  expect((await request('/operaciones/resumen', { bearer: token })).status).toBe(403)

  expect((await request('/operaciones/admin/flota', { bearer: token })).status).toBe(403)
  for (const section of ['estudiantes', 'pagos', 'ausencias']) {
    const family = await request('/operaciones/familia/' + section, { bearer: token })
    expect(family.status).toBe(200)
    expect(await family.json()).toEqual({ registros: [] })
  }

  const db = new DatabaseSync(process.env.DATABASE_PATH)
  try {
    db.prepare("INSERT INTO usuario_rol(usuario_id,rol) VALUES (?,'auditor')").run(userId)
    expect((await request('/operaciones/resumen', { bearer: token })).status).toBe(200)
    expect((await request('/operaciones/resumen', { method: 'POST', bearer: token })).status).toBe(404)
    db.prepare("DELETE FROM usuario_rol WHERE usuario_id=? AND rol='auditor'").run(userId)
    expect((await request('/operaciones/resumen', { bearer: token })).status).toBe(403)
  } finally {
    db.close()
  }

  expect((await request('/auth/logout', { method: 'POST', bearer: token })).status).toBe(204)
  expect((await request('/auth/yo', { bearer: token })).status).toBe(401)
})
