import { accountRoles, activeSession } from '../models/auth.js'
import { nowInSeconds, verifyToken } from '../services/auth.js'
import { HttpError } from './errors.js'
import { extractCookieToken } from './security.js'

function unauthorized() {
  return new HttpError(401, 'sesion_invalida', 'Inicia sesión para continuar.')
}

export async function authenticate(request, response, next) {
  response.set('Cache-Control', 'no-store')
  const [, bearer] = /^Bearer ([A-Za-z0-9._-]{1,2048})$/i.exec(request.get('authorization') ?? '') ?? []
  const token = bearer || extractCookieToken(request.get('cookie'))
  const session = token && verifyToken(token)
  if (!session) throw unauthorized()
  const user = await activeSession({ ...session, now: nowInSeconds() })
  if (!user) throw unauthorized()
  request.session = session
  request.user = { ...user, roles: await accountRoles(user.id) }
  next()
}

export function allowRoles(...roles) {
  return (request, _response, next) => {
    if (!request.user) throw unauthorized()
    if (!roles.some(role => request.user.roles.includes(role))) {
      throw new HttpError(403, 'acceso_denegado', 'Tu cuenta no tiene permiso para esta operación.')
    }
    next()
  }
}
