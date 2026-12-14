import { HttpError } from '../middlewares/errors.js'
import { buildRoadPolylineForStops, getStudentRouteMap, getTripPlannedRoute, listRouteStops, planRouteWithStops, replaceRouteStopsBatch, suggestPlacesCR } from '../services/route-planner.js'
import { clearStopsChatSession, getStopsChatSession, sendStopsChatMessage } from '../services/stops-chat-agent.js'
import {
  board,
  closeTrip,
  createAuthorizedContact,
  deleteAuthorizedContact,
  deleteStudentBiometric,
  driverDeleteAssignment,
  driverDeleteBilling,
  driverDeleteRoute,
  driverDeleteStop,
  driverDeleteStudent,
  driverRoutes,
  driverSaveAssignment,
  driverSaveBilling,
  driverSaveInstitution,
  driverSaveReceipt,
  driverSaveRoute,
  driverSaveStop,
  driverSaveStudent,
  driverTrips,
  driverUpdateBilling,
  driverUpdateRoute,
  driverUpdateStudent,
  driverWorkspace,
  familyStudentStatus,
  familyTrips,
  getStudentBiometrics,
  issuePin,
  listAuthorizedContacts,
  manifest,
  saveAbsence,
  saveLocation,
  saveStudentBiometric,
  sendArrivalAlert,
  startTrip,
  tripFacialTemplates,
  tripLocations,
  updateAuthorizedContact,
  verifyPin,
} from '../services/transport.js'

export async function getDriverRoutes(req, res) {
  res.json(await driverRoutes(req.user))
}

export async function getDriverTrips(req, res) {
  res.json(await driverTrips(req.user))
}

export async function createDriverTrip(req, res) {
  res.status(201).json(await startTrip(req.user, req.input))
}

export async function getTripPassengers(req, res) {
  res.json(await manifest(req.user, req.resourceId))
}

export async function finishDriverTrip(req, res) {
  await closeTrip(req.user, req.resourceId)
  res.sendStatus(204)
}

export async function getDriverTripLocations(req, res) {
  res.json(await tripLocations(req.user, req.resourceId))
}

export async function recordDriverLocation(req, res) {
  await saveLocation(req.user, req.resourceId, req.input)
  res.sendStatus(204)
}

export async function recordBoarding(req, res) {
  await board(req.user, req.resourceId, req.input)
  res.sendStatus(204)
}

export async function confirmCustodyPin(req, res) {
  await verifyPin(req.user, req.resourceId, req.input)
  res.sendStatus(204)
}

export async function notifyStopArrival(req, res) {
  res.status(201).json(await sendArrivalAlert(req.user, req.resourceId, req.input))
}

export async function getDriverWorkspace(req, res) {
  res.json(await driverWorkspace(req.user))
}

export async function createDriverInstitution(req, res) {
  res.status(201).json(await driverSaveInstitution(req.user, req.input))
}

export async function createDriverRoute(req, res) {
  res.status(201).json(await driverSaveRoute(req.user, req.input))
}

export async function editDriverRoute(req, res) {
  res.json(await driverUpdateRoute(req.user, req.resourceId, req.input))
}

export async function removeDriverRoute(req, res) {
  await driverDeleteRoute(req.user, req.resourceId)
  res.sendStatus(204)
}

export async function upsertDriverStop(req, res) {
  await driverSaveStop(req.user, req.resourceId, req.input)
  res.sendStatus(204)
}

export async function removeDriverStop(req, res) {
  const orden = Number(req.params.orden)
  if (!Number.isSafeInteger(orden) || orden < 1 || orden > 200) {
    throw new HttpError(400, 'datos_invalidos', 'Orden de parada inválido.')
  }
  await driverDeleteStop(req.user, req.resourceId, orden)
  res.sendStatus(204)
}

export async function createDriverStudent(req, res) {
  res.status(201).json(await driverSaveStudent(req.user, req.input))
}

export async function editDriverStudent(req, res) {
  res.json(await driverUpdateStudent(req.user, req.resourceId, req.input))
}

export async function removeDriverStudent(req, res) {
  await driverDeleteStudent(req.user, req.resourceId)
  res.sendStatus(204)
}

export async function upsertDriverAssignment(req, res) {
  await driverSaveAssignment(req.user, req.input)
  res.sendStatus(204)
}

export async function removeDriverAssignment(req, res) {
  await driverDeleteAssignment(req.user, req.input)
  res.sendStatus(204)
}

export async function createDriverBilling(req, res) {
  res.status(201).json(await driverSaveBilling(req.user, req.input))
}

export async function editDriverBilling(req, res) {
  res.json(await driverUpdateBilling(req.user, req.resourceId, req.input))
}

export async function removeDriverBilling(req, res) {
  await driverDeleteBilling(req.user, req.resourceId)
  res.sendStatus(204)
}

export async function createDriverReceipt(req, res) {
  res.status(201).json(await driverSaveReceipt(req.user, req.input))
}

export async function listStudentBiometrics(req, res) {
  res.json(await getStudentBiometrics(req.user, req.resourceId))
}

export async function listTripFacialTemplates(req, res) {
  res.json(await tripFacialTemplates(req.user, req.resourceId))
}

export async function enrollStudentBiometric(req, res) {
  res.status(201).json(await saveStudentBiometric(req.user, req.resourceId, req.input))
}

export async function revokeStudentBiometric(req, res) {
  const metodo = req.params.metodo
  if (!['facial', 'huella'].includes(metodo)) {
    throw new HttpError(400, 'datos_invalidos', 'Método biométrico inválido.')
  }
  await deleteStudentBiometric(req.user, req.resourceId, metodo)
  res.sendStatus(204)
}

export async function getFamilyTripLocations(req, res) {
  res.json(await tripLocations(req.user, req.resourceId, true))
}

export async function getFamilyActiveTrips(req, res) {
  res.json(await familyTrips(req.user))
}

export async function getFamilyStudentStatus(req, res) {
  res.json(await familyStudentStatus(req.user, req.resourceId))
}

export async function createFamilyCustodyPin(req, res) {
  res.status(201).json(await issuePin(req.user, req.resourceId, req.input))
}

export async function registerFamilyAbsence(req, res) {
  await saveAbsence(req.user, req.input)
  res.sendStatus(204)
}

export async function cancelFamilyAbsence(req, res) {
  await saveAbsence(req.user, req.input, true)
  res.sendStatus(204)
}

export async function getAuthorizedContacts(req, res) {
  res.json(await listAuthorizedContacts(req.user))
}

export async function addAuthorizedContact(req, res) {
  res.status(201).json(await createAuthorizedContact(req.user, req.input))
}

export async function editAuthorizedContact(req, res) {
  res.json(await updateAuthorizedContact(req.user, req.resourceId, req.input))
}

export async function removeAuthorizedContact(req, res) {
  await deleteAuthorizedContact(req.user, req.resourceId)
  res.sendStatus(204)
}

export async function planRouteStops(req, res) {
  res.json(await planRouteWithStops(req.input, req.user))
}

export async function suggestRoutePlaces(req, res) {
  const q = String(req.query.q ?? '').trim()
  res.json(await suggestPlacesCR(q))
}

export async function getRouteStops(req, res) {
  res.json(await listRouteStops(req.user, req.resourceId))
}

export async function getTripRoutePlan(req, res) {
  const { estudiante_id: studentId } = req.query
  if (studentId !== undefined && (typeof studentId !== 'string' || !/^[1-9]\d*$/.test(studentId) || !Number.isSafeInteger(Number(studentId)))) {
    throw new HttpError(400, 'estudiante_invalido', 'Selecciona un estudiante válido para el recorrido.')
  }
  res.json(await getTripPlannedRoute(req.user, req.resourceId, studentId === undefined ? null : Number(studentId)))
}

export function getStudentMap(family) {
  return async (req, res) => {
    const { ruta_id: routeId } = req.query
    if (typeof routeId !== 'string' || !/^[1-9]\d*$/.test(routeId) || !Number.isSafeInteger(Number(routeId))) {
      throw new HttpError(400, 'ruta_invalida', 'Selecciona una ruta válida para el estudiante.')
    }
    res.json(await getStudentRouteMap(req.user, req.resourceId, Number(routeId), family))
  }
}

export async function traceStopsRoad(req, res) {
  res.json(await buildRoadPolylineForStops(req.input.paradas))
}

export async function saveRouteStopsBatch(req, res) {
  res.json(await replaceRouteStopsBatch(req.user, req.resourceId, req.input.paradas))
}

export async function getStopsChat(req, res) {
  res.json(await getStopsChatSession(req.user, req.resourceId))
}

export async function postStopsChat(req, res) {
  res.json(await sendStopsChatMessage(req.user, req.resourceId, req.input.mensaje))
}

export async function resetStopsChat(req, res) {
  res.json(await clearStopsChatSession(req.user, req.resourceId))
}
