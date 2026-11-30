import { HttpError } from './errors.js'

const windowMs = 60_000
const perIpLimit = 10
const globalLimit = 60
let expiresAt = 0
let attempts = 0
const clients = new Map()

export function limitAuthAttempts(request, response, next) {
  const now = Date.now()
  if (now >= expiresAt) {
    expiresAt = now + windowMs
    attempts = 0
    clients.clear()
  }

  const client = request.ip
  const count = clients.get(client) ?? 0
  if (attempts >= globalLimit || count >= perIpLimit) {
    response.set('Retry-After', String(Math.ceil((expiresAt - now) / 1000)))
    throw new HttpError(429, 'demasiados_intentos', 'Espera un momento antes de volver a intentar.')
  }
  attempts++
  clients.set(client, count + 1)
  next()
}
