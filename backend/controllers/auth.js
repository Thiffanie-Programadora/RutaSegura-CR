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
  response.set('Cache-Control', 'no-store').json(await login(request.credentials))
}

export async function endSession(request, response) {
  await revokeSession(request.session)
  response.status(204).end()
}

export function currentUser(request, response) {
  response.json({ usuario: request.user })
}
