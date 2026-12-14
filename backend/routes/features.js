import { timingSafeEqual } from 'node:crypto'
import { raw, Router } from 'express'
import * as adminController from '../controllers/admin.js'
import * as aiController from '../controllers/ai.js'
import * as governanceController from '../controllers/governance.js'
import * as integrationsController from '../controllers/integrations.js'
import * as transportController from '../controllers/transport.js'
import { allowRoles, authenticate } from '../middlewares/auth.js'
import { HttpError } from '../middlewares/errors.js'
import { body, choice, date, email, integer, numericId, optional, password, string } from '../middlewares/input.js'
import { limitAgentCalls, limitAuthAttempts, limitInternalChat, limitSensitiveAttempts } from '../middlewares/rate-limit.js'
import { validateAgent } from '../services/agents.js'
import { maxDriveUploadBytes } from '../services/rag.js'

export const featureRouter = Router()
const auth = authenticate
const admin = allowRoles('admin')
const driver = allowRoles('chofer', 'admin')
const assignedDriver = allowRoles('chofer')
const family = allowRoles('encargado')
const familyOrAdmin = allowRoles('encargado', 'admin')
const audit = allowRoles('auditor', 'admin')

const id = integer()
const text = string(1, 120)
const token = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const time = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value
const roles = choice('admin', 'chofer', 'encargado', 'auditor')
const roleList = value => Array.isArray(value) && value.length >= 1 && value.length <= 4 &&
  value.every(roles) && new Set(value).size === value.length
const optionalCedula = value => value === undefined || value === null || value === '' ||
  (typeof value === 'string' && /^[1-9]\d{8}$/.test(value.replace(/-/g, '').trim()))
const optionalConsent = value => value === undefined || (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
  value.aceptado === true && id(value.privacidadId) && id(value.terminosId)
)
const accountPassword = value => string(1, 72)(value) && Buffer.byteLength(value) <= 72
const geo = max => value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max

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

// Recuperación de acceso
featureRouter.post('/auth/recuperar', limitAuthAttempts, body({ correo: email }), governanceController.requestPasswordReset)
featureRouter.post('/auth/restablecer', limitAuthAttempts, body({ token, clave: password }), governanceController.confirmPasswordReset)

// Administración de usuarios, catálogo y políticas
featureRouter.get('/admin/usuarios', auth, admin, adminController.getUsers)
featureRouter.post('/admin/usuarios', auth, admin,
  body({ nombre: text, correo: email, cedula: optionalCedula, clave: password, roles: roleList, consentimiento: optionalConsent }),
  adminController.createUser)
featureRouter.put('/admin/usuarios/:id', auth, admin, numericId,
  body({ nombre: text, correo: email, cedula: optionalCedula, roles: optional(roleList) }),
  adminController.updateUserProfile)
featureRouter.delete('/admin/usuarios/:id', auth, admin, numericId, adminController.removeUser)
featureRouter.put('/admin/usuarios/:id/roles', auth, admin, numericId,
  body({ roles: roleList }),
  adminController.setUserRoles)

const resources = {
  instituciones: { codigo: text, nombre: text },
  microbuses: { placa: text, capacidad_max: integer(1, 50), chofer_id: id },
  rutas: { codigo: text, nombre: text, jornada: choice('manana', 'tarde'), microbus_id: id },
  estudiantes: { nombre: text, encargado_id: id, institucion_id: id },
  mensualidades: { estudiante_id: id, responsable_id: id, periodo: date, vence_el: date, monto_centimos: integer(1, 100000000) },
  recibos: { mensualidad_id: id, folio: text, pagado_en: time, referencia: optional(text) },
}
for (const [resource, fields] of Object.entries(resources)) {
  featureRouter.post('/admin/' + resource, auth, admin, body(fields), adminController.createResource(resource))
  if (resource !== 'recibos') {
    featureRouter.put('/admin/' + resource + '/:id', auth, admin, numericId, body(fields), adminController.updateResource(resource))
    featureRouter.delete('/admin/' + resource + '/:id', auth, admin, numericId, adminController.removeResource(resource))
  }
}

featureRouter.get('/admin/instituciones', auth, admin, adminController.getInstitutions)
featureRouter.get('/admin/rutas/:id/paradas', auth, admin, numericId, adminController.getRouteStops)
featureRouter.put('/admin/rutas/:id/paradas', auth, admin, numericId,
  body({ orden: integer(1, 200), nombre: text, latitud: optional(geo(90)), longitud: optional(geo(180)) }),
  adminController.upsertRouteStop)
featureRouter.delete('/admin/rutas/:id/paradas/:orden', auth, admin, numericId, adminController.removeRouteStop)
featureRouter.put('/admin/asignaciones', auth, admin,
  body({ ruta_id: id, estudiante_id: id, orden_parada: integer(1, 200) }),
  adminController.upsertAssignment)
featureRouter.delete('/admin/asignaciones', auth, admin,
  body({ ruta_id: id, estudiante_id: id }),
  adminController.removeAssignment)
featureRouter.post('/admin/politicas', auth, admin,
  body({ tipo: choice('privacidad', 'terminos'), version: text, contenido: string(20, 12000) }),
  adminController.createPolicy)
featureRouter.post('/admin/fuentes-ia', auth, admin,
  body({
    titulo: text,
    emisor: text,
    version: text,
    fuente_url: optional(string(8, 512)),
    fragmentos: value => Array.isArray(value) && value.length >= 1 && value.length <= 20 && value.every(string(5, 1200)),
  }),
  adminController.createRagSource)
featureRouter.delete('/admin/fuentes-ia/:id', auth, admin, numericId, aiController.removeRagDocument)
featureRouter.get('/admin/rag/drive-estado', auth, admin, aiController.getDriveStatus)
featureRouter.post('/admin/rag/subir-drive', auth, admin,
  raw({ type: 'application/octet-stream', limit: maxDriveUploadBytes, inflate: false }),
  aiController.uploadDriveRag)
featureRouter.post('/admin/rag/sincronizar-drive', auth, admin,
  body({ folder_id: optional(string(8, 120)) }),
  aiController.syncDriveRag)
featureRouter.get('/familia/documentos', auth, family, aiController.getFamilyDocuments(false))
featureRouter.get('/familia/documentos/:id', auth, family, aiController.downloadFamilyDocument(false))
featureRouter.post('/familia/documentos/:id/revisar', auth, family, aiController.reviewFamilyDocument)
featureRouter.post('/familia/documentos', auth, family,
  raw({ type: 'application/octet-stream', limit: maxDriveUploadBytes, inflate: false }),
  aiController.uploadFamilyDocument)
featureRouter.get('/chofer/documentos', auth, assignedDriver, aiController.getFamilyDocuments(true))
featureRouter.get('/chofer/documentos/:id', auth, assignedDriver, aiController.downloadFamilyDocument(true))

// Base de conocimiento RAG y agentes de IA
featureRouter.get('/rag/documentos', auth, aiController.getRagDocuments)
featureRouter.post('/rag/consultar', auth, limitAgentCalls, body({ pregunta: string(3, 400) }), aiController.askRag)
featureRouter.get('/ia', auth, aiController.getAgents)
featureRouter.get('/ia/autonomos', auth, aiController.getAutonomousAgents)
featureRouter.get('/ia/historial', auth, aiController.getAgentHistory)
featureRouter.post('/ia/rutaguia', auth, allowRoles('admin', 'chofer', 'encargado'), limitInternalChat,
  body({
    perfil: choice('admin', 'chofer', 'encargado'),
    pregunta: string(2, 400),
    estudiante_id: optional(id),
    tema_previo: optional(choice('pagos', 'contactos', 'estado', 'rutas', 'transporte', 'estudiantes')),
  }), aiController.askRouteGuide)
featureRouter.post('/ia/:codigo', auth, limitAgentCalls, validateAgent, aiController.executeAgent)
featureRouter.get('/integraciones/tipo-cambio', auth, integrationsController.getExchangeRate)
featureRouter.post('/integraciones/tipo-cambio', auth, admin, integrationsController.syncExchangeRate)
featureRouter.get('/integraciones/hacienda/tipo-cambio', auth, integrationsController.getHaciendaRate)
featureRouter.post('/integraciones/hacienda/tipo-cambio', auth, admin, integrationsController.syncHaciendaRate)
featureRouter.get('/integraciones/hacienda/contribuyente/:cedula', auth, driver, integrationsController.getHaciendaTaxpayer)
featureRouter.get('/integraciones/historial', auth, audit, integrationsController.getIntegrationHistory)

// Operaciones del chofer y seguimiento GPS
featureRouter.get('/operaciones/chofer/rutas', auth, driver, transportController.getDriverRoutes)
featureRouter.get('/operaciones/chofer/recorridos', auth, driver, transportController.getDriverTrips)
featureRouter.post('/operaciones/chofer/recorridos', auth, driver, body({ rutaId: id }), transportController.createDriverTrip)
const trip = '/operaciones/chofer/recorridos/:id'
featureRouter.get(trip + '/pasajeros', auth, driver, numericId, transportController.getTripPassengers)
featureRouter.post(trip + '/cierre', auth, driver, numericId, transportController.finishDriverTrip)
featureRouter.get(trip + '/ubicaciones', auth, driver, numericId, transportController.getDriverTripLocations)
featureRouter.post(trip + '/ubicacion', auth, driver, numericId, body({ latitud: geo(90), longitud: geo(180) }),
  transportController.recordDriverLocation)
featureRouter.post(trip + '/abordajes', auth, driver, numericId,
  body({
    estudianteId: id,
    etapa: choice('casa', 'centro_educativo', 'regreso'),
    resultado: choice('confirmado', 'no_abordo'),
    metodo: optional(choice('manual', 'facial', 'huella')),
  }),
  transportController.recordBoarding)
featureRouter.post(trip + '/custodia', auth, driver, numericId,
  body({ estudianteId: id, pin: value => typeof value === 'string' && /^\d{6}$/.test(value) }),
  transportController.confirmCustodyPin)
featureRouter.post(trip + '/llegada', auth, driver, numericId,
  body({ estudianteId: id, motivo: choice('recoger', 'entregar') }),
  transportController.notifyStopArrival)

// Gestión propia del chofer y biometría
featureRouter.get('/operaciones/chofer/gestion', auth, driver, transportController.getDriverWorkspace)
featureRouter.post('/operaciones/chofer/instituciones', auth, driver, body(resources.instituciones),
  transportController.createDriverInstitution)
featureRouter.post('/operaciones/chofer/rutas', auth, driver, body(resources.rutas), transportController.createDriverRoute)
featureRouter.put('/operaciones/chofer/rutas/:id', auth, driver, numericId, body(resources.rutas), transportController.editDriverRoute)
featureRouter.delete('/operaciones/chofer/rutas/:id', auth, driver, numericId, transportController.removeDriverRoute)
featureRouter.put('/operaciones/chofer/rutas/:id/paradas', auth, driver, numericId,
  body({ orden: integer(1, 200), nombre: text, latitud: optional(geo(90)), longitud: optional(geo(180)) }),
  transportController.upsertDriverStop)
featureRouter.delete('/operaciones/chofer/rutas/:id/paradas/:orden', auth, driver, numericId, transportController.removeDriverStop)
featureRouter.get('/operaciones/rutas/sugerencias', auth, driver, transportController.suggestRoutePlaces)
featureRouter.post('/operaciones/rutas/planificar', auth, driver,
  body({
    origenTexto: optional(string(2, 160)),
    destinoTexto: optional(string(2, 160)),
    origenLat: optional(geo(90)),
    origenLng: optional(geo(180)),
    destinoLat: optional(geo(90)),
    destinoLng: optional(geo(180)),
    cantidadParadas: optional(integer(2, 10)),
  }),
  transportController.planRouteStops)
featureRouter.get('/operaciones/rutas/:id/paradas', auth, driver, numericId, transportController.getRouteStops)
featureRouter.get('/operaciones/recorridos/:id/trazado', auth, numericId, transportController.getTripRoutePlan)
featureRouter.get('/operaciones/familia/estudiantes/:id/mapa', auth, family, numericId, transportController.getStudentMap(true))
featureRouter.get('/operaciones/familia/estudiantes/:id/estado', auth, family, numericId, transportController.getFamilyStudentStatus)
featureRouter.get('/operaciones/chofer/estudiantes/:id/mapa', auth, assignedDriver, numericId, transportController.getStudentMap(false))
const roadTraceList = value => Array.isArray(value) && value.length >= 2 && value.length <= 15 && value.every(item =>
  item && typeof item === 'object' && geo(90)(item.latitud) && geo(180)(item.longitud)
)
featureRouter.post('/operaciones/rutas/trayecto', auth, driver, body({ paradas: roadTraceList }), transportController.traceStopsRoad)
const batchStopList = value => Array.isArray(value) && value.length >= 1 && value.length <= 15 && value.every(item =>
  item && typeof item === 'object' &&
  integer(1, 200)(item.orden) &&
  text(item.nombre) &&
  optional(geo(90))(item.latitud) &&
  optional(geo(180))(item.longitud)
)
featureRouter.put('/operaciones/rutas/:id/paradas/lote', auth, driver, numericId,
  body({ paradas: batchStopList }),
  transportController.saveRouteStopsBatch)
featureRouter.get('/operaciones/rutas/:id/chat-paradas', auth, driver, numericId,
  transportController.getStopsChat)
featureRouter.post('/operaciones/rutas/:id/chat-paradas', auth, driver, limitAgentCalls, numericId,
  body({ mensaje: string(1, 1200) }),
  transportController.postStopsChat)
featureRouter.delete('/operaciones/rutas/:id/chat-paradas', auth, driver, numericId,
  transportController.resetStopsChat)
featureRouter.post('/operaciones/chofer/estudiantes', auth, driver,
  body({
    nombre: text,
    institucion_id: id,
    encargado_correo: optional(email),
    encargado_id: optional(id),
    ruta_id: optional(id),
    orden_parada: optional(integer(1, 200)),
  }),
  transportController.createDriverStudent)
featureRouter.put('/operaciones/chofer/estudiantes/:id', auth, admin, numericId, body(resources.estudiantes),
  transportController.editDriverStudent)
featureRouter.delete('/operaciones/chofer/estudiantes/:id', auth, admin, numericId, transportController.removeDriverStudent)
featureRouter.put('/operaciones/chofer/asignaciones', auth, driver,
  body({ ruta_id: id, estudiante_id: id, orden_parada: integer(1, 200) }),
  transportController.upsertDriverAssignment)
featureRouter.delete('/operaciones/chofer/asignaciones', auth, driver,
  body({ ruta_id: id, estudiante_id: id }),
  transportController.removeDriverAssignment)
featureRouter.post('/operaciones/chofer/mensualidades', auth, driver, body(resources.mensualidades),
  transportController.createDriverBilling)
featureRouter.put('/operaciones/chofer/mensualidades/:id', auth, driver, numericId, body(resources.mensualidades),
  transportController.editDriverBilling)
featureRouter.delete('/operaciones/chofer/mensualidades/:id', auth, driver, numericId, transportController.removeDriverBilling)
featureRouter.post('/operaciones/chofer/recibos', auth, driver, body(resources.recibos), transportController.createDriverReceipt)
featureRouter.get('/operaciones/chofer/recorridos/:id/biometria-facial', auth, driver, numericId,
  transportController.listTripFacialTemplates)
featureRouter.get('/operaciones/chofer/estudiantes/:id/biometria', auth, driver, numericId,
  transportController.listStudentBiometrics)
featureRouter.post('/operaciones/chofer/estudiantes/:id/biometria', auth, driver, numericId,
  body({
    metodo: choice('facial', 'huella'),
    plantilla: string(16, 2048),
    consentimiento: value => value === true,
  }),
  transportController.enrollStudentBiometric)
featureRouter.delete('/operaciones/chofer/estudiantes/:id/biometria/:metodo', auth, driver, numericId,
  transportController.revokeStudentBiometric)

// Operaciones del portal familiar
featureRouter.get('/operaciones/familia/recorridos/:id/ubicaciones', auth, family, numericId,
  transportController.getFamilyTripLocations)
featureRouter.get('/operaciones/familia/recorridos', auth, family, transportController.getFamilyActiveTrips)
featureRouter.post('/operaciones/familia/recorridos/:id/custodia', auth, family, numericId,
  body({ estudianteId: id }),
  transportController.createFamilyCustodyPin)
const absenceFields = { rutaId: id, estudianteId: id, fecha: date }
featureRouter.put('/operaciones/familia/ausencias', auth, family, body(absenceFields), transportController.registerFamilyAbsence)
featureRouter.delete('/operaciones/familia/ausencias', auth, family, body(absenceFields), transportController.cancelFamilyAbsence)
const authorizedContactFields = {
  estudiante_id: id,
  nombre: text,
  parentesco: string(1, 80),
  cedula: optional(string(1, 24)),
  telefono: string(6, 32),
  notas: optional(string(1, 240)),
}
featureRouter.get('/operaciones/familia/autorizados', auth, familyOrAdmin, transportController.getAuthorizedContacts)
featureRouter.post('/operaciones/familia/autorizados', auth, familyOrAdmin, body(authorizedContactFields), transportController.addAuthorizedContact)
featureRouter.put('/operaciones/familia/autorizados/:id', auth, familyOrAdmin, numericId, body(authorizedContactFields), transportController.editAuthorizedContact)
featureRouter.delete('/operaciones/familia/autorizados/:id', auth, familyOrAdmin, numericId, transportController.removeAuthorizedContact)

// Gobernanza de datos (Ley N.º 8968) y auditoría
featureRouter.post('/cuenta/datos', auth, limitSensitiveAttempts, body({ clave: accountPassword }),
  governanceController.getPersonalData)
featureRouter.put('/cuenta/perfil', auth, limitSensitiveAttempts, body({ nombre: text, clave: accountPassword }),
  governanceController.updateProfileName)
featureRouter.get('/cuenta/notificaciones', auth, governanceController.getMyNotifications)
featureRouter.get('/cuenta/solicitudes', auth, governanceController.getMyRequests)
featureRouter.post('/cuenta/solicitudes', auth, limitSensitiveAttempts,
  body({ tipo: choice('acceso', 'rectificacion', 'supresion', 'oposicion'), clave: accountPassword }),
  governanceController.submitGovernanceRequest)
featureRouter.post('/cuenta/comprobante', limitSensitiveAttempts, body({ comprobante: token }),
  governanceController.checkReceiptStatus)
featureRouter.get('/auditoria/bitacora', auth, audit, governanceController.getAuditLog)
featureRouter.get('/auditoria/solicitudes', auth, audit, governanceController.getAllRequests)
featureRouter.put('/admin/solicitudes/:id', auth, admin, numericId,
  body({ estado: choice('en_revision', 'programada', 'resuelta', 'rechazada'), ejecutarDesde: optional(time) }),
  adminController.updateGovernanceRequest)
featureRouter.put('/admin/solicitudes/:id/retenciones', auth, admin, numericId,
  body({ categoria: choice('contabilidad'), fundamento: string(5, 600), conservarHasta: date }),
  adminController.upsertRetention)

// Automatizaciones n8n
featureRouter.post('/automatizacion/abordajes', workflowAuth, adminController.runBoardingWorkflow)
featureRouter.post('/automatizacion/tipo-cambio', workflowAuth, adminController.runExchangeWorkflow)
featureRouter.post('/automatizacion/supresion', workflowAuth, adminController.runSuppressionWorkflow)
