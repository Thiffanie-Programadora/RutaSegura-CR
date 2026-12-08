import { clearSessionCookieHeader, sessionCookieHeader } from '../middlewares/security.js'
import { currentPolicies } from '../models/auth.js'
import { login, registerGuardian, revokeSession } from '../services/auth.js'

export async function getPolicies(_request, response) {
  response.set('Cache-Control', 'no-store').json({ politicas: await currentPolicies() })
}

export async function register(request, response) {
  const usuario = await registerGuardian(request.registration)
  response.status(201).json({ usuario })
}

export async function startSession(request, response) {
  const result = await login(request.credentials)
  response
    .set('Cache-Control', 'no-store')
    .set('Set-Cookie', sessionCookieHeader(result.token))
    .json(result)
}

export async function endSession(request, response) {
  await revokeSession(request.session)
  response
    .set('Set-Cookie', clearSessionCookieHeader())
    .status(204)
    .end()
}

export function currentUser(request, response) {
  response.json({ usuario: request.user })
}
