let validateLogin, validateRegistration, allowRoles, handleError, HttpError, input

beforeAll(async () => {
  ;({ validateLogin, validateRegistration } = await import('../middlewares/validation.js'))
  ;({ allowRoles } = await import('../middlewares/auth.js'))
  ;({ handleError, HttpError } = await import('../middlewares/errors.js'))
  input = await import('../middlewares/input.js')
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
})
