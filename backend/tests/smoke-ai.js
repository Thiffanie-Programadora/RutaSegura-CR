import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import mysql from 'mysql2/promise'
import bcrypt from 'bcryptjs'

if (!process.env.AI_API_URL || !process.env.AI_MODEL || !process.env.AI_API_KEY) {
  throw new Error('Configura AI_API_URL, AI_MODEL y AI_API_KEY antes de probar.')
}

const scenarios = [
  ['ruta_optima', 'admin', { pasajeros: 12, capacidad: 16, paradas: 4 }],
  ['aviso_familia', 'admin', { evento: 'retraso', minutos: 10 }],
  ['cobro_amable', 'admin', { estado: 'moroso', montoCentimos: 2500000 }],
  ['normativa_rag', 'admin', { pregunta: '¿Cómo funciona el GPS y el mapa del recorrido?' }],
  ['analista_flota', 'admin', {}],
  ['incidente_guard', 'admin', { tipo: 'averia' }],
  ['asistente_padre', 'encargado', { tema: 'estudiantes' }],
  ['auditor_privacidad', 'admin', { proceso: 'supresion' }],
  ['consultor_admin', 'admin', { ambito: 'todo', consulta: '¿Cuál es el resumen actual de choferes, familias y pagos pendientes?' }],
]

const testDbName = 'rutasegura_test_ia_' + randomBytes(4).toString('hex')
process.env.DB_NAME = testDbName
process.env.JWT_SECRET = randomBytes(32).toString('hex')

let server, sequelize, conn
try {
  const { initializeDatabase } = await import('../config/bootstrap.js')
  const { dbConfig } = await import('../config/env.js')
  await initializeDatabase({ demo: true })
  conn = await mysql.createConnection({
    host: dbConfig.host, port: dbConfig.port, user: dbConfig.user, password: dbConfig.password,
    database: testDbName, allowPublicKeyRetrieval: true,
  })
  const { app } = await import('../app.js')
  ;({ sequelize } = await import('../config/database.js'))
  const password = randomBytes(20).toString('hex')
  const hash = await bcrypt.hash(password, 12)
  await conn.query("UPDATE usuarios SET clave_hash=?,estado='activo' WHERE id IN (1,3)", [hash])
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/api'
  async function post(path, body, token) {
    const response = await fetch(base + path, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    })
    return { status: response.status, data: await response.json() }
  }
  const tokens = {}
  for (const [role, id] of [['admin', 1], ['encargado', 3]]) {
    const [[{ correo }]] = await conn.query('SELECT correo FROM usuarios WHERE id=?', [id])
    const login = await post('/auth/login', { correo, clave: password })
    assert.equal(login.status, 200)
    tokens[role] = login.data.token
  }
  let passed = 0
  for (const [agent, role, input] of scenarios) {
    try {
      const { status, data } = await post('/ia/' + agent, input, tokens[role])
      assert.equal(status, 200, JSON.stringify(data))
      assert.equal(data.estado, 'ok')
      assert.ok(data.respuesta.trim())
      if (agent === 'normativa_rag') assert.ok(data.fuentes.some(source => source.localizador === 'Seguimiento en vivo'))
      if (agent === 'asistente_padre') assert.equal(data.datosPropios.total, 2)
      const [[saved]] = await conn.query('SELECT agente,modelo,estado,duracion_ms FROM ejecuciones_ia WHERE id=?', [data.id])
      assert.equal(saved.agente, agent)
      assert.equal(saved.modelo, process.env.AI_MODEL)
      assert.equal(saved.estado, 'ok')
      console.log(agent + ': correcto (' + saved.duracion_ms + ' ms)')
      passed++
    } catch (error) {
      console.error(agent + ': ' + error.message)
    }
  }
  assert.equal(passed, scenarios.length, 'Agentes completos: ' + passed + '/' + scenarios.length)
  console.log('Proveedor real: ' + process.env.AI_MODEL + ' | ' + passed + '/' + scenarios.length)
} finally {
  if (server) await new Promise(resolve => server.close(resolve))
  await sequelize?.close()
  if (conn) {
    await conn.query(`DROP DATABASE IF EXISTS \`${testDbName}\``)
    await conn.end()
  }
}
