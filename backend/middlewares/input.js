import { HttpError } from './errors.js'

export function invalid(message = 'Revisa los campos de la solicitud.') {
  return new HttpError(400, 'datos_invalidos', message)
}

export const integer = (min = 1, max = Number.MAX_SAFE_INTEGER) =>
  value => Number.isSafeInteger(value) && value >= min && value <= max
export const choice = (...values) => value => values.includes(value)
export const string = (min, max) => value =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max
export const optional = test => value => value === undefined || test(value)
export const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
export const password = value => string(12, 72)(value) && Buffer.byteLength(value) <= 72
export const email = value => string(3, 254)(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

export function parse(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !Object.hasOwn(fields, key))) throw invalid()
  for (const [key, test] of Object.entries(fields)) {
    if (!test(value[key])) throw invalid('Campo inválido: ' + key + '.')
  }
  return value
}

export const body = fields => (req, _res, next) => {
  req.input = parse(req.body, fields)
  next()
}

export function numericId(req, _res, next) {
  const value = req.params.id
  if (!/^\d+$/.test(value) || !integer()(Number(value))) throw invalid('Identificador inválido.')
  req.resourceId = Number(value)
  next()
}
