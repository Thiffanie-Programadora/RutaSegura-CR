import { HttpError } from './errors.js'

const windowMs = 60_000

function rateLimit(perKeyLimit, globalLimit, key) {
  let expiresAt = 0
  let attempts = 0
  const clients = new Map()

  return (request, response, next) => {
    const now = Date.now()
    if (now >= expiresAt) {
      expiresAt = now + windowMs
      attempts = 0
      clients.clear()
    }
    const client = key(request)
    const count = clients.get(client) ?? 0
    if (attempts >= globalLimit || count >= perKeyLimit) {
      response.set('Retry-After', String(Math.ceil((expiresAt - now) / 1000)))
      throw new HttpError(429, 'demasiados_intentos', 'Espera un momento antes de volver a intentar.')
    }
    attempts++
    clients.set(client, count + 1)
    next()
  }
}

export const limitAuthAttempts = rateLimit(10, 60, request => request.ip)
export const limitSensitiveAttempts = rateLimit(10, 60, request => request.user?.id ?? request.ip)
export const limitAgentCalls = rateLimit(15, 90, request => request.user.id)
export const limitInternalChat = rateLimit(15, 120, request => request.user.id)
