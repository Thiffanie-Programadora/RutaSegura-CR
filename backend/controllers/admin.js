import { HttpError } from '../middlewares/errors.js'
import { createUserByAdmin, deleteUser, listUsers, updateRoles, updateUser } from '../services/accounts.js'
import {
  deleteAssignment,
  deleteResource,
  deleteStop,
  listInstitutions,
  listRouteStops,
  publishNotifications,
  publishPolicy,
  publishRag,
  saveAssignment,
  saveResource,
  saveStop,
} from '../services/administration.js'
import { processSuppression, reviewRequest, saveRetention } from '../services/governance.js'
import { refreshExchangeRate } from '../services/integrations.js'

export async function getUsers(_req, res) {
  res.json(await listUsers())
}

export async function createUser(req, res) {
  res.status(201).json(await createUserByAdmin(req.user.id, req.input))
}

export async function updateUserProfile(req, res) {
  res.json(await updateUser(req.user.id, req.resourceId, req.input))
}

export async function removeUser(req, res) {
  await deleteUser(req.user.id, req.resourceId)
  res.sendStatus(204)
}

export async function setUserRoles(req, res) {
  await updateRoles(req.user.id, req.resourceId, req.input.roles)
  res.sendStatus(204)
}

export const createResource = resource => async (req, res) => {
  res.status(201).json(await saveResource(req.user.id, resource, req.input))
}

export const updateResource = resource => async (req, res) => {
  res.json(await saveResource(req.user.id, resource, req.input, req.resourceId))
}

export const removeResource = resource => async (req, res) => {
  await deleteResource(req.user.id, resource, req.resourceId)
  res.sendStatus(204)
}

export async function getInstitutions(_req, res) {
  res.json(await listInstitutions())
}

export async function getRouteStops(req, res) {
  res.json(await listRouteStops(req.resourceId))
}

export async function upsertRouteStop(req, res) {
  await saveStop(req.user.id, req.resourceId, req.input)
  res.sendStatus(204)
}

export async function removeRouteStop(req, res) {
  const orden = Number(req.params.orden)
  if (!Number.isSafeInteger(orden) || orden < 1 || orden > 200) {
    throw new HttpError(400, 'datos_invalidos', 'Orden de parada inválido.')
  }
  await deleteStop(req.user.id, req.resourceId, orden)
  res.sendStatus(204)
}

export async function upsertAssignment(req, res) {
  await saveAssignment(req.user.id, req.input)
  res.sendStatus(204)
}

export async function removeAssignment(req, res) {
  await deleteAssignment(req.user.id, req.input)
  res.sendStatus(204)
}

export async function createPolicy(req, res) {
  res.status(201).json(await publishPolicy(req.user.id, req.input))
}

export async function createRagSource(req, res) {
  res.status(201).json(await publishRag(req.user.id, req.input))
}

export async function updateGovernanceRequest(req, res) {
  if (req.input.estado === 'programada' && !req.input.ejecutarDesde) {
    throw new HttpError(400, 'datos_invalidos', 'Indica cuándo se puede ejecutar la solicitud.')
  }
  await reviewRequest(req.user.id, req.resourceId, req.input)
  res.sendStatus(204)
}

export async function upsertRetention(req, res) {
  await saveRetention(req.user.id, req.resourceId, req.input)
  res.sendStatus(204)
}

export async function runBoardingWorkflow(_req, res) {
  res.json(await publishNotifications())
}

export async function runExchangeWorkflow(_req, res) {
  res.json(await refreshExchangeRate())
}

export async function runSuppressionWorkflow(_req, res) {
  res.json(await processSuppression())
}
