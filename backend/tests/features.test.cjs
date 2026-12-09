const { randomBytes } = require('node:crypto')
const { once } = require('node:events')
const mysql = require('mysql2/promise')
const bcrypt = require('bcryptjs')

jest.setTimeout(35000)
let testDbName, conn, server, sequelize, url, tokens, agents, integrations, accounts, closureMail
const password = 'prueba con clave segura'
const secret = 'automatizacion-capaz-de-32-bytes-01'

async function call(path, method = 'GET', data, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(url + path, { method, headers, body: data && JSON.stringify(data) })
  const value = res.status === 204 ? null : await res.json()
  return { status: res.status, value }
}

beforeAll(async () => {
  testDbName = 'rutasegura_test_feat_' + randomBytes(4).toString('hex')
  process.env.DB_NAME = testDbName
  process.env.JWT_SECRET = 'clave-interna-de-pruebas-de-32-bytes'
  process.env.CUSTODY_SECRET = 'custodia-de-pruebas-de-mas-de-32-bytes'
  process.env.N8N_API_SECRET = secret
  process.env.MAIL_WEBHOOK_URL = 'https://mail.example.invalid'
  process.env.MAIL_WEBHOOK_SECRET = 'solo-pruebas'
  process.env.MAIL_OUTBOX_KEY = 'a'.repeat(64)
  const { initializeDatabase } = await import('../config/bootstrap.js')
  const { dbConfig } = await import('../config/env.js')
  await initializeDatabase({ demo: true })
  await initializeDatabase()
  conn = await mysql.createConnection({
    host: dbConfig.host, port: dbConfig.port, user: dbConfig.user, password: dbConfig.password,
    database: testDbName, allowPublicKeyRetrieval: true,
  })
  const hash = await bcrypt.hash(password, 12)
  await conn.query("UPDATE usuarios SET estado='activo', clave_hash=?", [hash])
  const { app } = await import('../app.js')
  ;({ sequelize } = await import('../config/database.js'))
  agents = await import('../services/agents.js')
  integrations = await import('../services/integrations.js')
  accounts = await import('../services/accounts.js')
  closureMail = await import('../services/closure-mail.js')
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + server.address().port + '/api'
  tokens = {}
  for (const id of [1, 2, 3, 4]) {
    const [[{ correo }]] = await conn.query('SELECT correo FROM usuarios WHERE id=?', [id])
    const result = await call('/auth/login', 'POST', { correo, clave: password })
    expect(result.status).toBe(200)
    tokens[id] = result.value.token
  }
})

afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
  await sequelize?.close()
  if (conn) {
    await conn.query(`DROP DATABASE IF EXISTS \`${testDbName}\``)
    await conn.end()
  }
})

test('valida entradas, permisos, restricciones SQL y altas administrativas', async () => {
  expect((await call('/admin/usuarios')).status).toBe(401)
  expect((await call('/admin/usuarios', 'GET', undefined, tokens[4])).status).toBe(403)
  expect((await call('/admin/microbuses', 'POST', { placa: 'T-10', capacidad_max: 51, chofer_id: 2 }, tokens[1])).status).toBe(400)
  expect((await call('/admin/microbuses', 'POST', { placa: 'T-10', capacidad_max: 10, chofer_id: 3 }, tokens[1])).status).toBe(400)
  expect((await call('/admin/microbuses', 'POST', { placa: 'T-10', capacidad_max: 10, chofer_id: 2 }, tokens[1])).status).toBe(201)
  expect((await call('/admin/microbuses', 'POST', { placa: 'T-10', capacidad_max: 10, chofer_id: 2 }, tokens[1])).status).toBe(409)
  expect((await call('/admin/usuarios/1/roles', 'PUT', { roles: ['chofer'] }, tokens[1])).status).toBe(409)
})

test('administra roles y publica politicas desde los endpoints del panel', async () => {
  const target = '/admin/usuarios/2/roles'
  expect((await call(target, 'PUT', { roles: ['chofer', 'auditor'] }, tokens[3])).status).toBe(403)
  expect((await call(target, 'PUT', { roles: ['chofer', 'auditor'] }, tokens[1])).status).toBe(204)
  const users = await call('/admin/usuarios', 'GET', undefined, tokens[1])
  expect(users.value.find(account => account.id === 2).roles).toBe('auditor,chofer')
  expect((await call(target, 'PUT', { roles: ['chofer'] }, tokens[1])).status).toBe(204)

  const policy = { tipo: 'privacidad', version: 'prueba-panel', contenido: 'Contenido de privacidad para la prueba del panel.' }
  expect((await call('/admin/politicas', 'POST', policy, tokens[2])).status).toBe(403)
  expect((await call('/admin/politicas', 'POST', policy, tokens[1])).status).toBe(201)
  const published = await call('/auth/politicas')
  expect(published.value.politicas.find(item => item.tipo === 'privacidad')).toMatchObject(policy)
  expect((await call('/admin/politicas', 'POST', policy, tokens[1])).status).toBe(409)
})

test('abordaje, ausencias, custodia y workflow de avisos respetan pertenencia e idempotencia', async () => {
  const fecha = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
  const absence = { rutaId: 2, estudianteId: 2, fecha }
  expect((await call('/operaciones/familia/ausencias', 'PUT', { ...absence, fecha: '2026-02-30' }, tokens[3])).status).toBe(400)
  expect((await call('/operaciones/familia/ausencias', 'PUT', absence, tokens[3])).status).toBe(204)
  const assigned = await call('/operaciones/chofer/rutas', 'GET', undefined, tokens[2])
  expect(assigned.value.map(route => route.id).sort()).toEqual([1, 2])
  expect((await call('/operaciones/chofer/rutas', 'GET', undefined, tokens[3])).status).toBe(403)
  const trips = '/operaciones/chofer/recorridos'
  const start = await call(trips, 'POST', { rutaId: 2 }, tokens[2])
  expect(start.status).toBe(201)
  expect((await call(trips, 'POST', { rutaId: 1 }, tokens[2])).status).toBe(409)
  expect((await call(trips, 'POST', { rutaId: 2 }, tokens[2])).status).toBe(409)
  const trip = trips + '/' + start.value.id
  const location = { latitud: 9.93, longitud: -84.08 }
  const familyTrail = '/operaciones/familia/recorridos/' + start.value.id + '/ubicaciones'
  expect((await call(trip + '/pasajeros', 'GET', undefined, tokens[2])).value.map(x => x.estudiante_id)).toEqual([1])
  expect(await call(familyTrail, 'GET', undefined, tokens[3])).toEqual({ status: 200, value: [] })
  expect((await call(trip + '/ubicacion', 'POST', { ...location, latitud: 91 }, tokens[2])).status).toBe(400)
  expect((await call(trip + '/ubicacion', 'POST', location, tokens[3])).status).toBe(403)
  expect((await call(trip + '/ubicacion', 'POST', location, tokens[2])).status).toBe(204)
  const view = await call('/operaciones/familia/recorridos', 'GET', undefined, tokens[3])
  expect(view.value[0].latitud).toBe(9.93)
  expect((await call(familyTrail, 'GET', undefined, tokens[3])).value[0].latitud).toBe(9.93)
  expect((await call(familyTrail, 'GET', undefined, tokens[4])).status).toBe(403)
  await conn.query("INSERT INTO usuario_rol VALUES (4,'encargado')")
  expect((await call(familyTrail, 'GET', undefined, tokens[4])).status).toBe(404)
  await conn.query("DELETE FROM usuario_rol WHERE usuario_id=4 AND rol='encargado'")
  expect((await call(trip + '/ubicacion', 'POST', { latitud: 9.94, longitud: -84.08 }, tokens[2])).status).toBe(204)
  const trail = await call(familyTrail, 'GET', undefined, tokens[3])
  expect(trail.value.map(point => point.latitud)).toEqual([9.93, 9.94])
  expect((await call(trip + '/ubicaciones', 'GET', undefined, tokens[2])).value[0].longitud).toBe(-84.08)
  const boarding = { estudianteId: 1, etapa: 'regreso', resultado: 'confirmado' }
  expect((await call(trip + '/abordajes', 'POST', boarding, tokens[2])).status).toBe(204)
  expect((await call(trip + '/abordajes', 'POST', boarding, tokens[2])).status).toBe(204)
  const pin = await call('/operaciones/familia/recorridos/' + start.value.id + '/custodia', 'POST', { estudianteId: 1 }, tokens[3])
  expect(pin.status).toBe(201)
  const wrong = pin.value.pin === '000000' ? '000001' : '000000'
  expect((await call(trip + '/custodia', 'POST', { estudianteId: 1, pin: wrong }, tokens[2])).status).toBe(403)
  const [[pinRow]] = await conn.query('SELECT intentos_fallidos FROM custodia_pines')
  expect(pinRow.intentos_fallidos).toBe(1)
  expect((await call(trip + '/custodia', 'POST', { estudianteId: 1, pin: pin.value.pin }, tokens[2])).status).toBe(204)
  expect((await call(trip + '/custodia', 'POST', { estudianteId: 1, pin: pin.value.pin }, tokens[2])).status).toBe(403)
  expect((await call('/automatizacion/abordajes', 'POST', {}, tokens[2])).status).toBe(401)
  expect((await call('/automatizacion/abordajes', 'POST', {}, secret)).value.publicadas).toBe(2)
  expect((await call('/automatizacion/abordajes', 'POST', {}, secret)).value.publicadas).toBe(0)
  expect((await call('/cuenta/notificaciones', 'GET', undefined, tokens[3])).value).toHaveLength(2)
  expect((await call(trip + '/cierre', 'POST', {}, tokens[2])).status).toBe(204)
  expect((await call(trip + '/ubicacion', 'POST', location, tokens[2])).status).toBe(409)
  expect((await call(familyTrail, 'GET', undefined, tokens[3])).status).toBe(404)
  const next = await call(trips, 'POST', { rutaId: 2 }, tokens[2])
  expect(next.status).toBe(201)
  expect(next.value.fecha).toBe(start.value.fecha)
  expect(next.value.id).not.toBe(start.value.id)
  const nextTrip = trips + '/' + next.value.id
  expect((await call(nextTrip + '/abordajes', 'POST', { ...boarding, resultado: 'no_abordo' }, tokens[2])).status).toBe(204)
  const manifest = await call(nextTrip + '/pasajeros', 'GET', undefined, tokens[2])
  expect(manifest.value).toEqual([expect.objectContaining({ estudiante_id: 1, etapas: null, etapas_no_abordo: 'regreso' })])
  expect((await call(nextTrip + '/cierre', 'POST', {}, tokens[2])).status).toBe(204)
})

test('los once agentes registran ejecuciones, el consultor interno es solo admin y el RAG cita fuentes sin transferir PII', async () => {
  const inputs = {
    ruta_optima: { pasajeros: 12, capacidad: 20, paradas: 6 },
    aviso_familia: { evento: 'retraso', minutos: 5 },
    cobro_amable: { estado: 'moroso', montoCentimos: 2500 },
    normativa_rag: { pregunta: '¿Puedo registrar ausencias? No enviar persona@ejemplo.com' },
    analista_flota: {},
    incidente_guard: { tipo: 'averia' },
    asistente_padre: { tema: 'estudiantes' },
    auditor_privacidad: { proceso: 'supresion' },
    consultor_admin: { ambito: 'todo', consulta: '¿Cómo están los choferes, pagos pendientes y familias? No filtrar correo@ejemplo.com' },
    reporte_24h: { seccion: 'general', nota: 'Corte diario sin correo@ejemplo.com' },
    vigilante_vencimientos: { dias: 7, nota: 'Revisar sin correo@ejemplo.com' },
  }
  const provider = jest.fn(async () => ({ respuesta: 'Resultado simulado' }))
  for (const [code, input] of Object.entries(inputs)) {
    const result = await agents.runAgent(code, { id: code === 'asistente_padre' ? 3 : 1 }, input, provider)
    expect(result.estado).toBe('ok')
    if (code === 'normativa_rag') expect(result.fuentes.length).toBeGreaterThanOrEqual(1)
    if (code === 'asistente_padre') expect(result.datosPropios.total).toBe(2)
    if (code === 'consultor_admin') {
      expect(result.datosPropios.interno).toBe(true)
      expect(result.datosPropios.choferes.length).toBeGreaterThan(0)
      expect(result.datosPropios.padres.length).toBeGreaterThan(0)
    }
  }
  expect(JSON.stringify(provider.mock.calls)).not.toContain('persona@ejemplo.com')
  expect(JSON.stringify(provider.mock.calls)).not.toContain('correo@ejemplo.com')
  expect(JSON.stringify(provider.mock.calls)).not.toContain('@example.invalid')
  const [[iaCount]] = await conn.query("SELECT COUNT(*) AS n FROM ejecuciones_ia WHERE estado='ok'")
  expect(iaCount.n).toBe(11)
  // Solo admin puede listar o ejecutar consultor_admin
  expect((await call('/ia', 'GET', undefined, tokens[1])).value.some(a => a.codigo === 'consultor_admin')).toBe(true)
  expect((await call('/ia', 'GET', undefined, tokens[2])).value.some(a => a.codigo === 'consultor_admin')).toBe(false)
  expect((await call('/ia', 'GET', undefined, tokens[3])).value.some(a => a.codigo === 'consultor_admin')).toBe(false)
  expect((await call('/ia', 'GET', undefined, tokens[4])).value.some(a => a.codigo === 'consultor_admin')).toBe(false)
  await expect(agents.runAgent('consultor_admin', { id: 2 }, inputs.consultor_admin, provider)).rejects.toMatchObject({ status: 403 })
  await expect(agents.runAgent('consultor_admin', { id: 3 }, inputs.consultor_admin, provider)).rejects.toMatchObject({ status: 403 })
  await expect(agents.runAgent('consultor_admin', { id: 4 }, inputs.consultor_admin, provider)).rejects.toMatchObject({ status: 403 })
  await expect(agents.runAgent('cobro_amable', { id: 3 }, inputs.cobro_amable, provider)).rejects.toMatchObject({ status: 403 })
  expect((await call('/ia/aviso_familia', 'POST', { evento: 'retraso', minutos: '5' }, tokens[2])).status).toBe(400)
  const keys = ['AI_API_URL', 'AI_API_KEY', 'AI_MODEL']
  keys.forEach((key, index) => { process.env[key] = ['https://ia.example.invalid', 'prueba', 'modelo-prueba'][index] })
  try {
    await expect(agents.modelAnswer('tarea', {}, async () => new Response(JSON.stringify({
      choices: [{ message: { content: '{"respuesta":"correcta"}' } }],
    })))).resolves.toEqual({ respuesta: 'correcta' })
    await expect(agents.modelAnswer('tarea', {}, async () => new Response('{}'))).rejects.toThrow()
  } finally {
    keys.forEach(key => { delete process.env[key] })
  }
})

test('valida y almacena la referencia cambiaria y registra errores externos', async () => {
  const exchange = { date: '2026-11-30', base: 'USD', quote: 'CRC', rate: 500.123456 }
  const fetcher = jest.fn(async () => new Response(JSON.stringify(exchange)))
  await expect(integrations.refreshExchangeRate(fetcher)).resolves.toMatchObject({ referencia: 500.123456 })
  expect(fetcher.mock.calls[0][0]).toMatch(/\/rate\/USD\/CRC$/)
  await expect(integrations.refreshExchangeRate(async () => new Response('{}'))).rejects.toMatchObject({ status: 502 })
  expect((await call('/integraciones/tipo-cambio', 'GET', undefined, tokens[3])).value.referencia).toBe(500.123456)
  const [[intCount]] = await conn.query("SELECT COUNT(*) AS n FROM ejecuciones_integracion WHERE integracion='frankfurter'")
  expect(intCount.n).toBe(2)
})

test('el token de recuperación se usa una sola vez y revoca sesiones', async () => {
  const [[{ correo }]] = await conn.query('SELECT correo FROM usuarios WHERE id=4')
  const deliver = jest.fn()
  await accounts.requestReset({ correo }, deliver)
  const { token } = deliver.mock.calls[0][0]
  const data = { token, clave: 'nueva clave para pruebas' }
  expect((await call('/auth/restablecer', 'POST', data)).status).toBe(204)
  expect((await call('/auth/restablecer', 'POST', data)).status).toBe(400)
  expect((await call('/auth/yo', 'GET', undefined, tokens[4])).status).toBe(401)
})

test('permite acceso a datos propios y rectificacion del nombre con contrasena', async () => {
  expect((await call('/cuenta/perfil', 'PUT', { nombre: 'Nombre corregido', clave: password }, tokens[3])).status).toBe(204)
  const data = await call('/cuenta/datos', 'POST', { clave: password }, tokens[3])
  expect(data.value.perfil.nombre).toBe('Nombre corregido')
  expect(data.value.estudiantes).toHaveLength(2)
  expect(data.value.perfil).not.toHaveProperty('clave_hash')
})

test('la baja exige contraseña, respeta retención y genera confirmación sin mantener el correo en la cuenta', async () => {
  expect((await call('/cuenta/solicitudes', 'POST', { tipo: 'supresion', clave: 'incorrecta' }, tokens[3])).status).toBe(403)
  const request = await call('/cuenta/solicitudes', 'POST', { tipo: 'supresion', clave: password }, tokens[3])
  expect(request.status).toBe(201)
  const id = request.value.id
  expect((await call('/admin/solicitudes/' + id + '/retenciones', 'PUT', {
    categoria: 'contabilidad', fundamento: 'Retención de prueba', conservarHasta: '2099-01-01',
  }, tokens[1])).status).toBe(204)
  expect((await call('/admin/solicitudes/' + id, 'PUT', {
    estado: 'programada', ejecutarDesde: new Date(Date.now() - 1000).toISOString(),
  }, tokens[1])).status).toBe(204)
  const mailUrl = process.env.MAIL_WEBHOOK_URL
  process.env.MAIL_WEBHOOK_URL = 'invalid-url'
  try {
    expect((await call('/automatizacion/supresion', 'POST', {}, secret)).value.resueltas).toBe(1)
  } finally {
    process.env.MAIL_WEBHOOK_URL = mailUrl
  }
  expect((await call('/auth/yo', 'GET', undefined, tokens[3])).status).toBe(401)
  const status = await call('/cuenta/comprobante', 'POST', { comprobante: request.value.comprobante })
  expect(status.value.estado).toBe('resuelta')
  const [[anonUser]] = await conn.query('SELECT correo,clave_hash FROM usuarios WHERE id=3')
  expect(anonUser).toEqual({ correo: null, clave_hash: null })
  const [[mensBefore]] = await conn.query('SELECT COUNT(*) AS n FROM mensualidades WHERE responsable_id=3')
  expect(mensBefore.n).toBeGreaterThan(0)
  const [[estAfter]] = await conn.query('SELECT COUNT(*) AS n FROM estudiantes WHERE encargado_id=3')
  expect(estAfter.n).toBe(0)
  await conn.query('UPDATE correos_baja SET procesar_desde=0 WHERE solicitud_id=?', [id])
  const mail = jest.fn()
  expect(await closureMail.deliverClosureMails(mail)).toBe(1)
  expect(mail.mock.calls[0][0].tipo).toBe('supresion_resuelta')
  const [[outboxAfter]] = await conn.query('SELECT COUNT(*) AS n FROM correos_baja')
  expect(outboxAfter.n).toBe(0)
  await conn.query("UPDATE retenciones SET conservar_hasta='2000-01-01' WHERE solicitud_id=?", [id])
  expect((await call('/automatizacion/supresion', 'POST', {}, secret)).value.retencionesVencidas).toBe(1)
  const [[mensAfter]] = await conn.query('SELECT COUNT(*) AS n FROM mensualidades WHERE responsable_id=3')
  expect(mensAfter.n).toBe(0)
})

test('chofer gestiona sus rutas, mensualidades y envía avisos de llegada al encargado', async () => {
  const workspace = await call('/operaciones/chofer/gestion', 'GET', undefined, tokens[2])
  expect(workspace.status).toBe(200)
  expect(workspace.value.microbuses.length).toBeGreaterThan(0)
  expect(workspace.value.rutas.length).toBeGreaterThan(0)
  expect((await call('/operaciones/chofer/gestion', 'GET', undefined, tokens[1])).status).toBe(200)
  const [[u4]] = await conn.query('SELECT correo FROM usuarios WHERE id=4')
  const relogin = await call('/auth/login', 'POST', {
    correo: u4.correo,
    clave: 'nueva clave para pruebas',
  })
  expect(relogin.status).toBe(200)
  const guardianToken = relogin.value.token
  expect((await call('/operaciones/chofer/gestion', 'GET', undefined, guardianToken)).status).toBe(403)

  const routeId = workspace.value.rutas[0].id
  expect((await call('/operaciones/chofer/rutas/' + routeId + '/paradas', 'PUT', {
    orden: 1, nombre: 'Parada Norte GPS', latitud: 9.935, longitud: -84.085,
  }, tokens[2])).status).toBe(204)

  const activeGuardianId = 4
  const guardianEmail = u4.correo
  await conn.query("INSERT IGNORE INTO usuario_rol VALUES (4,'encargado')")

  // Anti-IDOR: el chofer no puede enumerar encargados ajenos ni adivinar su ID numérico
  expect(workspace.value.encargados.some(g => g.id === activeGuardianId)).toBe(false)
  expect((await call('/operaciones/chofer/estudiantes', 'POST', {
    nombre: 'Intento IDOR', encargado_id: activeGuardianId, institucion_id: 1, ruta_id: routeId, orden_parada: 1,
  }, tokens[2])).status).toBe(403)

  const createdStudent = await call('/operaciones/chofer/estudiantes', 'POST', {
    nombre: 'Estudiante Chofer Test',
    encargado_correo: guardianEmail,
    institucion_id: 1,
    ruta_id: routeId,
    orden_parada: 1,
  }, tokens[2])
  expect(createdStudent.status).toBe(201)
  expect((await call('/operaciones/chofer/asignaciones', 'PUT', {
    ruta_id: routeId, estudiante_id: createdStudent.value.id, orden_parada: 1,
  }, tokens[2])).status).toBe(204)

  // Regla de negocio: un estudiante solo puede estar inscrito en 1 microbús
  const secondBus = await call('/admin/microbuses', 'POST', { placa: 'BUS-DOS-02', capacidad_max: 15, chofer_id: 2 }, tokens[1])
  expect(secondBus.status).toBe(201)
  const secondRoute = await call('/admin/rutas', 'POST', {
    codigo: 'RUTA-B2', nombre: 'Ruta Segundo Microbus', jornada: 'manana', microbus_id: secondBus.value.id,
  }, tokens[1])
  expect(secondRoute.status).toBe(201)
  expect((await call('/admin/rutas/' + secondRoute.value.id + '/paradas', 'PUT', {
    orden: 1, nombre: 'Parada Bus 2',
  }, tokens[1])).status).toBe(204)
  const crossBusAssign = await call('/admin/asignaciones', 'PUT', {
    ruta_id: secondRoute.value.id, estudiante_id: createdStudent.value.id, orden_parada: 1,
  }, tokens[1])
  expect(crossBusAssign.status).toBe(409)
  expect(crossBusAssign.value.codigo).toBe('estudiante_en_otro_microbus')

  const bill = await call('/operaciones/chofer/mensualidades', 'POST', {
    estudiante_id: createdStudent.value.id,
    responsable_id: activeGuardianId,
    periodo: '2026-12-01',
    vence_el: '2026-12-10',
    monto_centimos: 3500000,
  }, tokens[2])
  expect(bill.status).toBe(201)

  const receipt = await call('/operaciones/chofer/recibos', 'POST', {
    mensualidad_id: bill.value.id,
    folio: 'CHOFER-REC-001',
    pagado_en: new Date().toISOString(),
  }, tokens[2])
  expect(receipt.status).toBe(201)

  const started = await call('/operaciones/chofer/recorridos', 'POST', { rutaId: routeId }, tokens[2])
  expect(started.status).toBe(201)
  expect((await call('/operaciones/chofer/recorridos/' + started.value.id + '/ubicacion', 'POST', {
    latitud: 9.935, longitud: -84.085,
  }, tokens[2])).status).toBe(204)
  const alert = await call('/operaciones/chofer/recorridos/' + started.value.id + '/llegada', 'POST', {
    estudianteId: createdStudent.value.id,
    motivo: 'entregar',
  }, tokens[2])
  expect(alert.status).toBe(201)
  expect(alert.value.tipo).toBe('llegada_entregar')

  const notifs = await call('/cuenta/notificaciones', 'GET', undefined, guardianToken)
  expect(notifs.value.some(item => item.tipo === 'llegada_recoger')).toBe(true)
  expect(notifs.value.some(item => item.tipo === 'llegada_entregar')).toBe(true)

  const bioPath = '/operaciones/chofer/estudiantes/' + createdStudent.value.id + '/biometria'
  expect((await call(bioPath, 'POST', { metodo: 'facial', plantilla: '[0.1,0.2,0.3,0.4,0.5]', consentimiento: false }, tokens[2])).status).toBe(400)
  expect((await call(bioPath, 'POST', { metodo: 'facial', plantilla: '[0.1,0.2,0.3,0.4,0.5]', consentimiento: true }, tokens[2])).status).toBe(201)
  expect((await call(bioPath, 'POST', { metodo: 'huella', plantilla: 'webauthn-cred-id-demo-0001', consentimiento: true }, tokens[2])).status).toBe(201)
  const bioList = await call(bioPath, 'GET', undefined, tokens[2])
  expect(bioList.status).toBe(200)
  expect(bioList.value.metodos.map(m => m.metodo)).toEqual(['facial', 'huella'])

  expect((await call('/operaciones/chofer/recorridos/' + started.value.id + '/abordajes', 'POST', {
    estudianteId: createdStudent.value.id, etapa: 'casa', resultado: 'confirmado', metodo: 'facial',
  }, tokens[2])).status).toBe(204)
  const tripManifest = await call('/operaciones/chofer/recorridos/' + started.value.id + '/pasajeros', 'GET', undefined, tokens[2])
  expect(tripManifest.value.find(p => p.estudiante_id === createdStudent.value.id).etapas_metodo).toContain('casa:facial')

  expect((await call(bioPath + '/huella', 'DELETE', undefined, tokens[2])).status).toBe(204)
  expect((await call(bioPath, 'GET', undefined, tokens[2])).value.metodos).toHaveLength(1)
  expect((await call('/operaciones/chofer/recorridos/' + started.value.id + '/cierre', 'POST', {}, tokens[2])).status).toBe(204)

  // Solo Administración puede modificar o eliminar estudiantes, choferes o padres de familia
  expect((await call('/operaciones/chofer/estudiantes/' + createdStudent.value.id, 'PUT', {
    nombre: 'Intento Chofer Editar', encargado_id: activeGuardianId, institucion_id: 1,
  }, tokens[2])).status).toBe(403)
  expect((await call('/operaciones/chofer/estudiantes/' + createdStudent.value.id, 'DELETE', undefined, tokens[2])).status).toBe(403)
  expect((await call('/admin/estudiantes/' + createdStudent.value.id, 'DELETE', undefined, tokens[2])).status).toBe(403)
  expect((await call('/admin/usuarios/2', 'PUT', { nombre: 'Cambio', correo: 'x@example.com' }, tokens[2])).status).toBe(403)
  expect((await call('/admin/usuarios/2', 'DELETE', undefined, tokens[2])).status).toBe(403)
  expect((await call('/operaciones/admin/panorama', 'GET', undefined, tokens[2])).status).toBe(403)
  expect((await call('/operaciones/admin/panorama', 'GET', undefined, guardianToken)).status).toBe(403)

  // Administración puede ver todo (choferes y padres de familia) y editar/eliminar usuarios y estudiantes
  const panorama = await call('/operaciones/admin/panorama', 'GET', undefined, tokens[1])
  expect(panorama.status).toBe(200)
  expect(panorama.value.panorama.choferes.length).toBeGreaterThan(0)
  expect(panorama.value.panorama.padres.length).toBeGreaterThan(0)
  expect(panorama.value.panorama.recorridos.length).toBeGreaterThan(0)
  expect(panorama.value.panorama.abordajes.length).toBeGreaterThan(0)
  expect(panorama.value.panorama.asignaciones.length).toBeGreaterThan(0)
  expect(panorama.value.panorama.notificaciones.length).toBeGreaterThan(0)

  // Admin crea un padre temporal, lo edita, le vincula un estudiante, lo edita/elimina y luego elimina la cuenta
  const hash = await bcrypt.hash(password, 12)
  await conn.query("INSERT INTO usuarios(nombre,correo,clave_hash,estado) VALUES ('Padre Temp','padre.temp@example.com',?,'activo')", [hash])
  const [[tempRow]] = await conn.query("SELECT id FROM usuarios WHERE correo='padre.temp@example.com'")
  const tempParentId = tempRow.id
  await conn.query("INSERT INTO usuario_rol VALUES (?,'encargado')", [tempParentId])

  const editedParent = await call('/admin/usuarios/' + tempParentId, 'PUT', {
    nombre: 'Padre Editado Admin',
    correo: 'padre.editado@example.com',
    cedula: '112340999',
    roles: ['encargado'],
  }, tokens[1])
  expect(editedParent.status).toBe(200)
  expect(editedParent.value.nombre).toBe('Padre Editado Admin')
  expect(editedParent.value.cedula).toBe('112340999')

  const tempStudent = await call('/admin/estudiantes', 'POST', {
    nombre: 'Estudiante Temporal Admin',
    encargado_id: tempParentId,
    institucion_id: 1,
  }, tokens[1])
  expect(tempStudent.status).toBe(201)
  expect((await call('/admin/asignaciones', 'PUT', {
    ruta_id: routeId, estudiante_id: tempStudent.value.id, orden_parada: 1,
  }, tokens[1])).status).toBe(204)
  // No puede borrar al padre mientras tenga estudiante vinculado
  expect((await call('/admin/usuarios/' + tempParentId, 'DELETE', undefined, tokens[1])).status).toBe(409)
  // Admin elimina al estudiante (limpiando asignaciones) y luego elimina al padre
  expect((await call('/admin/estudiantes/' + tempStudent.value.id, 'DELETE', undefined, tokens[1])).status).toBe(204)
  expect((await call('/admin/usuarios/' + tempParentId, 'DELETE', undefined, tokens[1])).status).toBe(204)
  // Admin no puede autoeliminarse
  expect((await call('/admin/usuarios/1', 'DELETE', undefined, tokens[1])).status).toBe(409)
})
