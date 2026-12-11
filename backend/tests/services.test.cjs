const { randomBytes } = require('node:crypto')
const mysql = require('mysql2/promise')

jest.setTimeout(25000)

let testDbName, conn, sequelize, integrations, agents, administration

beforeAll(async () => {
  testDbName = 'rutasegura_test_svc_' + randomBytes(4).toString('hex')
  process.env.DB_NAME = testDbName
  const { initializeDatabase } = await import('../config/bootstrap.js')
  const { dbConfig } = await import('../config/env.js')
  await initializeDatabase({ demo: true })
  conn = await mysql.createConnection({
    host: dbConfig.host, port: dbConfig.port, user: dbConfig.user, password: dbConfig.password,
    database: testDbName, allowPublicKeyRetrieval: true,
  })
  ;({ sequelize } = await import('../config/database.js'))
  integrations = await import('../services/integrations.js')
  agents = await import('../services/agents.js')
  administration = await import('../services/administration.js')
})

afterAll(async () => {
  await sequelize?.close()
  if (conn) {
    await conn.query(`DROP DATABASE IF EXISTS \`${testDbName}\``)
    await conn.end()
  }
})

test('sanitizeNote elimina correos electrónicos y cédulas antes de enviar contexto a la IA', () => {
  const cleaned = agents.sanitizeNote('Contactar a ana@correo.cr con cédula 1-2345-6789 o 3101123456')
  expect(cleaned).not.toContain('ana@correo.cr')
  expect(cleaned).not.toContain('1-2345-6789')
  expect(cleaned).not.toContain('3101123456')
  expect(agents.sanitizeNote('   ')).toBeUndefined()
})

test('refreshHaciendaRate consulta tipo de cambio oficial CR, guarda en tipos_cambio y usa caché ante fallo', async () => {
  const mockHacienda = jest.fn(async () => new Response(JSON.stringify({
    compra: { fecha: '2026-12-07 00:00:00', valor: 502.15 },
    venta: { fecha: '2026-12-07 00:00:00', valor: 511.45 },
  })))
  const rate = await integrations.refreshHaciendaRate(mockHacienda)
  expect(mockHacienda.mock.calls[0][0]).toContain('api.hacienda.go.cr/indicadores/tc/dolar')
  expect(rate.compra).toBeCloseTo(502.15, 2)
  expect(rate.venta).toBeCloseTo(511.45, 2)

  // Ante fallo externo, devuelve el último valor válido guardado
  const cached = await integrations.refreshHaciendaRate(async () => new Response('{}', { status: 500 }))
  expect(cached.venta).toBeCloseTo(511.45, 2)

  const logs = await integrations.listIntegrationLogs()
  expect(logs.some(item => item.integracion === 'hacienda' && item.estado === 'ok')).toBe(true)
})

test('lookupHaciendaTaxpayer valida formato de cédula CR y devuelve datos estructurados', async () => {
  await expect(integrations.lookupHaciendaTaxpayer('abc')).rejects.toMatchObject({ status: 400 })

  const mockTaxpayer = jest.fn(async () => new Response(JSON.stringify({
    nombre: 'TRANSPORTES DEMO CR S.A.',
    tipoIdentificacion: '02',
    regimen: { descripcion: 'Régimen Tradicional' },
    situacion: { estado: 'Inscrito', moroso: 'NO', omiso: 'NO', administracionTributaria: 'San José Este' },
    actividades: [{ codigo: '602101', descripcion: 'Transporte estudiantil', estado: 'A' }],
  })))
  const result = await integrations.lookupHaciendaTaxpayer('3-101-123456', mockTaxpayer)
  expect(result.identificacion).toBe('3101123456')
  expect(result.nombre).toBe('TRANSPORTES DEMO CR S.A.')
  expect(result.situacion.moroso).toBe('NO')
  expect(result.actividades).toHaveLength(1)
})

test('administration soporta ciclo CRUD completo (crear, actualizar y eliminar) con bitácora', async () => {
  const created = await administration.saveResource(1, 'instituciones', { codigo: 'ESC-99', nombre: 'Escuela Prueba CRUD' })
  expect(created.id).toBeGreaterThan(0)
  const updated = await administration.saveResource(1, 'instituciones', { codigo: 'ESC-99', nombre: 'Escuela Actualizada' }, created.id)
  expect(updated.nombre).toBe('Escuela Actualizada')
  await administration.deleteResource(1, 'instituciones', created.id)
  const audit = await administration.listAudit()
  expect(audit.some(row => row.accion === 'registro_eliminado' && row.recurso === 'instituciones')).toBe(true)
})

test('stops-chat-agent calcula costo en colones con precios configurables y respaldo de tipo de cambio', async () => {
  const stopsChat = await import('../services/stops-chat-agent.js')
  process.env.OPENAI_INPUT_PRICE_PER_1M = '2.5'
  process.env.OPENAI_OUTPUT_PRICE_PER_1M = '10'
  const cost = stopsChat.computeUsageCost(1000, 500, 520)
  // (1000/1e6)*2.5 + (500/1e6)*10 = 0.0025 + 0.005 = 0.0075 USD -> * 520 = 3.90 CRC
  expect(cost.tokens_entrada).toBe(1000)
  expect(cost.tokens_salida).toBe(500)
  expect(cost.tokens_total).toBe(1500)
  expect(cost.costo_usd).toBeCloseTo(0.0075, 6)
  expect(cost.costo_crc).toBeCloseTo(3.9, 2)
})
