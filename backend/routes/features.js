import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { json } from '../controllers/features.js'
import { allowRoles, authenticate } from '../middlewares/auth.js'
import { HttpError } from '../middlewares/errors.js'
import { body, choice, date, email, integer, numericId, optional, password, string } from '../middlewares/input.js'
import { limitAuthAttempts, limitAgentCalls, limitSensitiveAttempts } from '../middlewares/rate-limit.js'
import { listUsers, requestReset, resetPassword, updateRoles } from '../services/accounts.js'
import { deleteAssignment, deleteResource, deleteStop, listAudit, listNotifications, publishNotifications, publishPolicy, publishRag, saveAssignment, saveResource } from '../services/administration.js'
import { listAgentExecutions, listAgents, runAgent, validateAgent } from '../services/agents.js'
import { createRequest, listRequests, processSuppression, receiptStatus, reviewRequest, saveRetention } from '../services/governance.js'
import {
  latestExchangeRate,
  latestHaciendaRate,
  listIntegrationLogs,
  lookupHaciendaTaxpayer,
  refreshExchangeRate,
  refreshHaciendaRate,
} from '../services/integrations.js'
import {
  board,
  closeTrip,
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
  driverUpdateRoute,
  driverUpdateStudent,
  driverWorkspace,
  familyTrips,
  getStudentBiometrics,
  issuePin,
  manifest,
  saveAbsence,
  saveLocation,
  saveStudentBiometric,
  sendArrivalAlert,
  startTrip,
  tripLocations,
  verifyPin,
} from '../services/transport.js'
import { changeName, personalData } from '../services/profile.js'
import { select, write } from '../models/auth.js'

export const featureRouter = Router()
const auth = authenticate
const admin = allowRoles('admin')
const driver = allowRoles('chofer', 'admin')
const family = allowRoles('encargado')
const audit = allowRoles('auditor', 'admin')
const id = integer()
const text = string(1, 120)
const token = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const time = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value
const roles = choice('admin', 'chofer', 'encargado', 'auditor')
const accountPassword = value => string(1, 72)(value) && Buffer.byteLength(value) <= 72
const geo = max => value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max

featureRouter.post('/auth/recuperar', limitAuthAttempts, body({ correo: email }), json(req => requestReset(req.input), 204))
featureRouter.post('/auth/restablecer', limitAuthAttempts, body({ token, clave: password }), json(req => resetPassword(req.input), 204))
featureRouter.get('/admin/usuarios', auth, admin, json(listUsers))
featureRouter.put('/admin/usuarios/:id/roles', auth, admin, numericId,
  body({ roles: value => Array.isArray(value) && value.length >= 1 && value.length <= 4 &&
    value.every(roles) && new Set(value).size === value.length }),
  json(req => updateRoles(req.user.id, req.resourceId, req.input.roles), 204))

const resources = {
  instituciones: { codigo: text, nombre: text },
  microbuses: { placa: text, capacidad_max: integer(1, 50), chofer_id: id },
  rutas: { codigo: text, nombre: text, jornada: choice('manana', 'tarde'), microbus_id: id },
  estudiantes: { nombre: text, encargado_id: id, institucion_id: id },
  mensualidades: { estudiante_id: id, responsable_id: id, periodo: date, vence_el: date, monto_centimos: integer(1, 100000000) },
  recibos: { mensualidad_id: id, folio: text, pagado_en: time, referencia: optional(text) },
}
for (const [resource, fields] of Object.entries(resources)) {
  featureRouter.post('/admin/' + resource, auth, admin, body(fields),
    json(req => saveResource(req.user.id, resource, req.input), 201))
  if (resource !== 'recibos') {
    featureRouter.put('/admin/' + resource + '/:id', auth, admin, numericId, body(fields),
      json(req => saveResource(req.user.id, resource, req.input, req.resourceId)))
    featureRouter.delete('/admin/' + resource + '/:id', auth, admin, numericId,
      json(req => deleteResource(req.user.id, resource, req.resourceId), 204))
  }
}
featureRouter.get('/admin/instituciones', auth, admin, json(() => select('SELECT * FROM instituciones ORDER BY nombre LIMIT 100')))
featureRouter.get('/admin/rutas/:id/paradas', auth, admin, numericId, json(req =>
  select('SELECT * FROM paradas WHERE ruta_id=$id ORDER BY orden LIMIT 100', { id: req.resourceId })))
featureRouter.put('/admin/rutas/:id/paradas', auth, admin, numericId,
  body({ orden: integer(1, 200), nombre: text, latitud: optional(geo(90)), longitud: optional(geo(180)) }),
  json(req => write(`INSERT INTO paradas VALUES ($id,$orden,$nombre,$latitud,$longitud)
    ON CONFLICT(ruta_id,orden) DO UPDATE SET nombre=excluded.nombre,latitud=excluded.latitud,longitud=excluded.longitud`,
  { latitud: null, longitud: null, ...req.input, id: req.resourceId }), 204))
featureRouter.delete('/admin/rutas/:id/paradas/:orden', auth, admin, numericId,
  json(req => {
    const orden = Number(req.params.orden)
    if (!Number.isSafeInteger(orden) || orden < 1 || orden > 200) throw new HttpError(400, 'datos_invalidos', 'Orden de parada inválido.')
    return deleteStop(req.user.id, req.resourceId, orden)
  }, 204))
featureRouter.put('/admin/asignaciones', auth, admin,
  body({ ruta_id: id, estudiante_id: id, orden_parada: integer(1, 200) }),
  json(req => saveAssignment(req.user.id, req.input), 204))
featureRouter.delete('/admin/asignaciones', auth, admin,
  body({ ruta_id: id, estudiante_id: id }),
  json(req => deleteAssignment(req.user.id, req.input), 204))
featureRouter.post('/admin/politicas', auth, admin,
  body({ tipo: choice('privacidad', 'terminos'), version: text, contenido: string(20, 12000) }),
  json(req => publishPolicy(req.user.id, req.input), 201))
featureRouter.post('/admin/fuentes-ia', auth, admin,
  body({ titulo: text, emisor: text, version: text,
    fragmentos: value => Array.isArray(value) && value.length >= 1 && value.length <= 8 && value.every(string(5, 1200)) }),
  json(req => publishRag(req.user.id, req.input), 201))

featureRouter.get('/ia', auth, json(req => listAgents(req.user.id)))
featureRouter.get('/ia/historial', auth, json(req => listAgentExecutions(req.user)))
featureRouter.post('/ia/:codigo', auth, limitAgentCalls, validateAgent, json(req => runAgent(req.params.codigo, req.user, req.input)))
featureRouter.get('/integraciones/tipo-cambio', auth, json(async () => await latestExchangeRate() ?? await refreshExchangeRate()))
featureRouter.post('/integraciones/tipo-cambio', auth, admin, json(() => refreshExchangeRate()))
featureRouter.get('/integraciones/hacienda/tipo-cambio', auth, json(async () => await latestHaciendaRate() ?? await refreshHaciendaRate()))
featureRouter.post('/integraciones/hacienda/tipo-cambio', auth, admin, json(() => refreshHaciendaRate()))
featureRouter.get('/integraciones/hacienda/contribuyente/:cedula', auth, driver, json(req => lookupHaciendaTaxpayer(req.params.cedula)))
featureRouter.get('/integraciones/historial', auth, audit, json(listIntegrationLogs))

featureRouter.get('/operaciones/chofer/rutas', auth, driver, json(req => driverRoutes(req.user)))
featureRouter.get('/operaciones/chofer/recorridos', auth, driver, json(req => driverTrips(req.user)))
featureRouter.post('/operaciones/chofer/recorridos', auth, driver, body({ rutaId: id }), json(req => startTrip(req.user, req.input), 201))
const trip = '/operaciones/chofer/recorridos/:id'
featureRouter.get(trip + '/pasajeros', auth, driver, numericId, json(req => manifest(req.user, req.resourceId)))
featureRouter.post(trip + '/cierre', auth, driver, numericId, json(req => closeTrip(req.user, req.resourceId), 204))
featureRouter.get(trip + '/ubicaciones', auth, driver, numericId, json(req => tripLocations(req.user, req.resourceId)))
featureRouter.post(trip + '/ubicacion', auth, driver, numericId, body({ latitud: geo(90), longitud: geo(180) }),
  json(req => saveLocation(req.user, req.resourceId, req.input), 204))
featureRouter.post(trip + '/abordajes', auth, driver, numericId,
  body({
    estudianteId: id,
    etapa: choice('casa', 'centro_educativo', 'regreso'),
    resultado: choice('confirmado', 'no_abordo'),
    metodo: optional(choice('manual', 'facial', 'huella')),
  }),
  json(req => board(req.user, req.resourceId, req.input), 204))
featureRouter.post(trip + '/custodia', auth, driver, numericId,
  body({ estudianteId: id, pin: value => typeof value === 'string' && /^\d{6}$/.test(value) }),
  json(req => verifyPin(req.user, req.resourceId, req.input), 204))
featureRouter.post(trip + '/llegada', auth, driver, numericId,
  body({ estudianteId: id, motivo: choice('recoger', 'entregar') }),
  json(req => sendArrivalAlert(req.user, req.resourceId, req.input), 201))
featureRouter.get('/operaciones/chofer/gestion', auth, driver, json(req => driverWorkspace(req.user)))
featureRouter.post('/operaciones/chofer/instituciones', auth, driver, body(resources.instituciones),
  json(req => driverSaveInstitution(req.user, req.input), 201))
featureRouter.post('/operaciones/chofer/rutas', auth, driver, body(resources.rutas),
  json(req => driverSaveRoute(req.user, req.input), 201))
featureRouter.put('/operaciones/chofer/rutas/:id', auth, driver, numericId, body(resources.rutas),
  json(req => driverUpdateRoute(req.user, req.resourceId, req.input)))
featureRouter.delete('/operaciones/chofer/rutas/:id', auth, driver, numericId,
  json(req => driverDeleteRoute(req.user, req.resourceId), 204))
featureRouter.put('/operaciones/chofer/rutas/:id/paradas', auth, driver, numericId,
  body({ orden: integer(1, 200), nombre: text, latitud: optional(geo(90)), longitud: optional(geo(180)) }),
  json(req => driverSaveStop(req.user, req.resourceId, req.input), 204))
featureRouter.delete('/operaciones/chofer/rutas/:id/paradas/:orden', auth, driver, numericId,
  json(req => {
    const orden = Number(req.params.orden)
    if (!Number.isSafeInteger(orden) || orden < 1 || orden > 200) throw new HttpError(400, 'datos_invalidos', 'Orden de parada inválido.')
    return driverDeleteStop(req.user, req.resourceId, orden)
  }, 204))
featureRouter.post('/operaciones/chofer/estudiantes', auth, driver,
  body({
    nombre: text,
    institucion_id: id,
    encargado_correo: optional(email),
    encargado_id: optional(id),
    ruta_id: optional(id),
    orden_parada: optional(integer(1, 200)),
  }),
  json(req => driverSaveStudent(req.user, req.input), 201))
featureRouter.put('/operaciones/chofer/estudiantes/:id', auth, driver, numericId, body(resources.estudiantes),
  json(req => driverUpdateStudent(req.user, req.resourceId, req.input)))
featureRouter.delete('/operaciones/chofer/estudiantes/:id', auth, driver, numericId,
  json(req => driverDeleteStudent(req.user, req.resourceId), 204))
featureRouter.put('/operaciones/chofer/asignaciones', auth, driver,
  body({ ruta_id: id, estudiante_id: id, orden_parada: integer(1, 200) }),
  json(req => driverSaveAssignment(req.user, req.input), 204))
featureRouter.delete('/operaciones/chofer/asignaciones', auth, driver,
  body({ ruta_id: id, estudiante_id: id }),
  json(req => driverDeleteAssignment(req.user, req.input), 204))
featureRouter.post('/operaciones/chofer/mensualidades', auth, driver, body(resources.mensualidades),
  json(req => driverSaveBilling(req.user, req.input), 201))
featureRouter.delete('/operaciones/chofer/mensualidades/:id', auth, driver, numericId,
  json(req => driverDeleteBilling(req.user, req.resourceId), 204))
featureRouter.post('/operaciones/chofer/recibos', auth, driver, body(resources.recibos),
  json(req => driverSaveReceipt(req.user, req.input), 201))
featureRouter.get('/operaciones/chofer/estudiantes/:id/biometria', auth, driver, numericId,
  json(req => getStudentBiometrics(req.user, req.resourceId)))
featureRouter.post('/operaciones/chofer/estudiantes/:id/biometria', auth, driver, numericId,
  body({
    metodo: choice('facial', 'huella'),
    plantilla: string(16, 2048),
    consentimiento: value => value === true,
  }),
  json(req => saveStudentBiometric(req.user, req.resourceId, req.input), 201))
featureRouter.delete('/operaciones/chofer/estudiantes/:id/biometria/:metodo', auth, driver, numericId,
  json(req => {
    const metodo = req.params.metodo
    if (!['facial', 'huella'].includes(metodo)) throw new HttpError(400, 'datos_invalidos', 'Método biométrico inválido.')
    return deleteStudentBiometric(req.user, req.resourceId, metodo)
  }, 204))
featureRouter.get('/operaciones/familia/recorridos/:id/ubicaciones', auth, family, numericId,
  json(req => tripLocations(req.user, req.resourceId, true)))
featureRouter.get('/operaciones/familia/recorridos', auth, family, json(req => familyTrips(req.user)))
featureRouter.post('/operaciones/familia/recorridos/:id/custodia', auth, family, numericId, body({ estudianteId: id }),
  json(req => issuePin(req.user, req.resourceId, req.input), 201))
const absenceFields = { rutaId: id, estudianteId: id, fecha: date }
featureRouter.put('/operaciones/familia/ausencias', auth, family, body(absenceFields), json(req => saveAbsence(req.user, req.input), 204))
featureRouter.delete('/operaciones/familia/ausencias', auth, family, body(absenceFields), json(req => saveAbsence(req.user, req.input, true), 204))

featureRouter.post('/cuenta/datos', auth, limitSensitiveAttempts, body({ clave: accountPassword }),
  json(req => personalData(req.user, req.input)))
featureRouter.put('/cuenta/perfil', auth, limitSensitiveAttempts, body({ nombre: text, clave: accountPassword }),
  json(req => changeName(req.user, req.input), 204))
featureRouter.get('/cuenta/notificaciones', auth, json(req => listNotifications(req.user.id)))
featureRouter.get('/cuenta/solicitudes', auth, json(req => listRequests(req.user.id)))
featureRouter.post('/cuenta/solicitudes', auth, limitSensitiveAttempts,
  body({ tipo: choice('acceso', 'rectificacion', 'supresion', 'oposicion'), clave: accountPassword }),
  json(req => createRequest(req.user, req.input), 201))
featureRouter.post('/cuenta/comprobante', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() }, limitSensitiveAttempts, body({ comprobante: token }),
  json(req => receiptStatus(req.input.comprobante)))
featureRouter.get('/auditoria/bitacora', auth, audit, json(listAudit))
featureRouter.get('/auditoria/solicitudes', auth, audit, json(() => listRequests()))
featureRouter.put('/admin/solicitudes/:id', auth, admin, numericId,
  body({ estado: choice('en_revision', 'programada', 'resuelta', 'rechazada'), ejecutarDesde: optional(time) }),
  json(req => {
    if (req.input.estado === 'programada' && !req.input.ejecutarDesde) {
      throw new HttpError(400, 'datos_invalidos', 'Indica cuándo se puede ejecutar la solicitud.')
    }
    return reviewRequest(req.user.id, req.resourceId, req.input)
  }, 204))
featureRouter.put('/admin/solicitudes/:id/retenciones', auth, admin, numericId,
  body({ categoria: choice('contabilidad'), fundamento: string(5, 600), conservarHasta: date }),
  json(req => saveRetention(req.user.id, req.resourceId, req.input), 204))

function workflowAuth(req, res, next) {
  res.set('Cache-Control', 'no-store')
  const secret = process.env.N8N_API_SECRET
  const supplied = Buffer.from(req.get('authorization') ?? '')
  if (!secret || Buffer.byteLength(secret) < 32) throw new HttpError(503, 'automatizacion_no_disponible', 'Automatización sin configurar.')
  const expected = Buffer.from('Bearer ' + secret)
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new HttpError(401, 'acceso_denegado', 'Credencial de automatización inválida.')
  }
  next()
}
featureRouter.post('/automatizacion/abordajes', workflowAuth, json(publishNotifications))
featureRouter.post('/automatizacion/tipo-cambio', workflowAuth, json(() => refreshExchangeRate()))
featureRouter.post('/automatizacion/supresion', workflowAuth, json(processSuppression))
