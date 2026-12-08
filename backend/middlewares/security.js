import { HttpError } from './errors.js'

export const SESSION_COOKIE = 'rutasegura_session'
const DEFAULT_DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173']

function parseAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGIN
  if (raw && raw.trim()) {
    return raw.split(',').map(item => item.trim()).filter(Boolean)
  }
  return process.env.NODE_ENV === 'production' ? [] : DEFAULT_DEV_ORIGINS
}

export function securityHeaders(_request, response, next) {
  response.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'X-DNS-Prefetch-Control': 'off',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  })
  if (process.env.NODE_ENV === 'production') {
    response.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  next()
}

export function restrictedCors(request, response, next) {
  const origin = request.get('origin')
  if (!origin) return next()
  const allowed = parseAllowedOrigins()
  if (!allowed.includes(origin)) {
    throw new HttpError(403, 'origen_no_permitido', 'El origen de la solicitud no está autorizado.')
  }
  response.set({
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    Vary: 'Origin',
  })
  if (request.method === 'OPTIONS') return response.sendStatus(204)
  next()
}

export function sessionCookieHeader(token, maxAgeSeconds = 1800) {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api',
    `Max-Age=${maxAgeSeconds}`,
  ]
  if (process.env.NODE_ENV === 'production') parts.push('Secure')
  return parts.join('; ')
}

export function clearSessionCookieHeader() {
  return sessionCookieHeader('', 0)
}

export function extractCookieToken(cookieHeader) {
  if (typeof cookieHeader !== 'string' || !cookieHeader) return null
  for (const segment of cookieHeader.split(';')) {
    const [rawName, ...rest] = segment.trim().split('=')
    if (rawName === SESSION_COOKIE) {
      const value = rest.join('=').trim()
      if (/^[A-Za-z0-9._-]{1,2048}$/.test(value)) return value
    }
  }
  return null
}
