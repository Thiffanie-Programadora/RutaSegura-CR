let validateLogin, validateRegistration, allowRoles, handleError, HttpError, input, security, adminController, authController, transportController

beforeAll(async () => {
  ;({ validateLogin, validateRegistration } = await import('../middlewares/validation.js'))
  ;({ allowRoles } = await import('../middlewares/auth.js'))
  ;({ handleError, HttpError } = await import('../middlewares/errors.js'))
  input = await import('../middlewares/input.js')
  security = await import('../middlewares/security.js')
  adminController = await import('../controllers/admin.js')
  authController = await import('../controllers/auth.js')
  transportController = await import('../controllers/transport.js')
})

function mockResponse() {
  const res = { statusCode: 200, payload: null, headersSent: false }
  res.status = code => { res.statusCode = code; return res }
  res.json = body => { res.payload = body; return res }
  return res
}

test('validateLogin normaliza correo válido y rechaza credenciales mal formadas', () => {
  const req = { body: { correo: '  Familia@RutaSegura.CR ', clave: 'clave-valida-123' } }
  const next = jest.fn()
  validateLogin(req, {}, next)
  expect(next).toHaveBeenCalledTimes(1)
  expect(req.credentials).toEqual({ correo: 'familia@rutasegura.cr', clave: 'clave-valida-123' })

  expect(() => validateLogin({ body: { correo: 'sin-arroba', clave: '123' } }, {}, jest.fn())).toThrow(HttpError)
  expect(() => validateLogin({ body: { correo: 'ok@cr.com', clave: '' } }, {}, jest.fn())).toThrow(HttpError)
})

test('validateRegistration exige cédula CR de 9 dígitos, clave >= 12 y consentimiento explícito', () => {
  const req = {
    credentials: { correo: 'familia@cr.com', clave: 'ClaveSegura2026!' },
    body: {
      nombre: 'Ana Mora',
      cedula: '1-2345-6789',
      consentimiento: { aceptado: true, privacidadId: 1, terminosId: 2 },
    },
  }
  const next = jest.fn()
  validateRegistration(req, {}, next)
  expect(next).toHaveBeenCalledTimes(1)
  expect(req.registration.cedula).toBe('123456789')

  expect(() => validateRegistration({
    ...req,
    body: { ...req.body, consentimiento: { aceptado: false, privacidadId: 1, terminosId: 2 } },
  }, {}, jest.fn())).toThrow(HttpError)

  expect(() => validateRegistration({
    ...req,
    credentials: { correo: 'familia@cr.com', clave: 'corta' },
  }, {}, jest.fn())).toThrow(HttpError)
})

test('allowRoles valida permisos en el servidor y rechaza con 401/403', () => {
  const guard = allowRoles('admin', 'chofer')
  const next = jest.fn()
  guard({ user: { id: 2, roles: ['chofer'] } }, {}, next)
  expect(next).toHaveBeenCalledTimes(1)

  expect(() => guard({}, {}, jest.fn())).toThrow(expect.objectContaining({ status: 401 }))
  expect(() => guard({ user: { id: 3, roles: ['encargado'] } }, {}, jest.fn())).toThrow(expect.objectContaining({ status: 403 }))
})

test('input.js valida fechas ISO, enteros, opciones y middleware body', () => {
  expect(input.date('2026-12-07')).toBe(true)
  expect(input.date('2026-02-30')).toBe(false)
  expect(input.integer(1, 50)(25)).toBe(true)
  expect(input.integer(1, 50)(51)).toBe(false)
  expect(input.choice('manana', 'tarde')('manana')).toBe(true)
  expect(input.choice('manana', 'tarde')('noche')).toBe(false)

  const mw = input.body({ placa: input.string(1, 20), capacidad: input.integer(1, 50) })
  const req = { body: { placa: 'BUS-101', capacidad: 18 } }
  const next = jest.fn()
  mw(req, {}, next)
  expect(next).toHaveBeenCalledTimes(1)
  expect(req.input).toEqual({ placa: 'BUS-101', capacidad: 18 })
  expect(() => mw({ body: { placa: 'BUS-101', capacidad: 18, extra: true } }, {}, jest.fn())).toThrow(HttpError)
})

test('handleError traduce errores HTTP, JSON inválido y restricciones SQL', () => {
  const r1 = mockResponse()
  handleError(new HttpError(403, 'acceso_denegado', 'Sin permiso.'), {}, r1, jest.fn())
  expect(r1.statusCode).toBe(403)
  expect(r1.payload).toEqual({ codigo: 'acceso_denegado', mensaje: 'Sin permiso.' })

  const r2 = mockResponse()
  handleError({ type: 'entity.parse.failed' }, {}, r2, jest.fn())
  expect(r2.statusCode).toBe(400)

  const r3 = mockResponse()
  handleError({ name: 'SequelizeForeignKeyConstraintError' }, {}, r3, jest.fn())
  expect(r3.statusCode).toBe(409)

  const r4 = mockResponse()
  handleError({ original: { code: 'ER_DUP_ENTRY', errno: 1062 } }, {}, r4, jest.fn())
  expect(r4.statusCode).toBe(409)

  const r5 = mockResponse()
  handleError({ original: { code: 'ER_SIGNAL_EXCEPTION', errno: 1644 } }, {}, r5, jest.fn())
  expect(r5.statusCode).toBe(409)
})

test('controladores de dominio validan parámetros HTTP y devuelven respuestas esperadas', async () => {
  const res = mockResponse()
  authController.currentUser({ user: { id: 1, nombre: 'Admin', roles: ['admin'] } }, res)
  expect(res.payload).toEqual({ usuario: { id: 1, nombre: 'Admin', roles: ['admin'] } })

  await expect(adminController.removeRouteStop({ params: { orden: '999' }, resourceId: 1, user: { id: 1 } }, mockResponse()))
    .rejects.toMatchObject({ status: 400, code: 'datos_invalidos' })

  await expect(adminController.updateGovernanceRequest({
    input: { estado: 'programada' }, resourceId: 1, user: { id: 1 },
  }, mockResponse())).rejects.toMatchObject({ status: 400, code: 'datos_invalidos' })

  await expect(transportController.revokeStudentBiometric({
    params: { metodo: 'iris' }, resourceId: 1, user: { id: 1, roles: ['admin'] },
  }, mockResponse())).rejects.toMatchObject({ status: 400, code: 'datos_invalidos' })
})

test('securityHeaders, restrictedCors y cookies HttpOnly aplican protección HTTP', () => {
  const headers = {}
  const res = {
    set(key, val) {
      if (typeof key === 'object') Object.assign(headers, key)
      else headers[key] = val
      return this
    },
    sendStatus: jest.fn(),
  }
  const next = jest.fn()
  security.securityHeaders({}, res, next)
  expect(next).toHaveBeenCalledTimes(1)
  expect(headers['X-Content-Type-Options']).toBe('nosniff')
  expect(headers['X-Frame-Options']).toBe('DENY')
  expect(headers['Content-Security-Policy']).toContain("frame-ancestors 'none'")

  const corsNext = jest.fn()
  security.restrictedCors({ get: h => (h === 'origin' ? 'http://localhost:5173' : undefined), method: 'GET' }, res, corsNext)
  expect(corsNext).toHaveBeenCalledTimes(1)
  expect(headers['Access-Control-Allow-Origin']).toBe('http://localhost:5173')

  expect(() => security.restrictedCors(
    { get: h => (h === 'origin' ? 'https://sitio-no-autorizado.example' : undefined), method: 'GET' },
    res,
    jest.fn(),
  )).toThrow(expect.objectContaining({ status: 403 }))

  const cookie = security.sessionCookieHeader('abc.def.ghi')
  expect(cookie).toContain('HttpOnly')
  expect(cookie).toContain('SameSite=Lax')
  expect(security.extractCookieToken('foo=1; rutasegura_session=abc.def.ghi')).toBe('abc.def.ghi')
})
