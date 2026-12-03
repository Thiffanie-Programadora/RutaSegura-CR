import { DataTypes, literal } from 'sequelize'
import { sequelize } from '../config/database.js'

function define(modelName, tableName, attributes) {
  return sequelize.define(modelName, attributes, { tableName, timestamps: false })
}

const { INTEGER, TEXT, REAL } = DataTypes
const id = { type: INTEGER, primaryKey: true, autoIncrement: true }
const now = literal("strftime('%Y-%m-%dT%H:%M:%fZ','now')")

function generatedInteger() {
  return {
    type: INTEGER,
    set() {
      throw new Error('SQLite calcula el valor de esta columna.')
    },
  }
}

export const Usuario = define('Usuario', 'usuarios', {
  id: id,
  nombre: TEXT,
  correo: { type: TEXT, unique: true },
  cedula: { type: TEXT, unique: true },
  clave_hash: TEXT,
  estado: { type: TEXT, allowNull: false, defaultValue: 'pendiente' },
  creado_en: { type: TEXT, allowNull: false, defaultValue: now },
})

export const Rol = define('Rol', 'roles', {
  codigo: { type: TEXT, primaryKey: true, allowNull: false },
  nombre: { type: TEXT, allowNull: false, unique: true },
})

export const UsuarioRol = define('UsuarioRol', 'usuario_rol', {
  usuario_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  rol: { type: TEXT, primaryKey: true, allowNull: false, references: { model: 'roles', key: 'codigo' } },
})

export const Sesion = define('Sesion', 'sesiones', {
  jti: { type: TEXT, primaryKey: true, allowNull: false },
  usuario_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  emitido_en: { type: INTEGER, allowNull: false },
  vence_en: generatedInteger(),
  revocado_en: INTEGER,
})

export const Recuperacion = define('Recuperacion', 'recuperaciones', {
  token_hash: { type: TEXT, primaryKey: true, allowNull: false },
  usuario_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  emitido_en: { type: INTEGER, allowNull: false },
  vence_en: generatedInteger(),
  usado_en: INTEGER,
})

export const Politica = define('Politica', 'politicas', {
  id: id,
  tipo: { type: TEXT, allowNull: false },
  version: { type: TEXT, allowNull: false },
  contenido: { type: TEXT, allowNull: false },
  publicada_en: TEXT,
})

export const Consentimiento = define('Consentimiento', 'consentimientos', {
  usuario_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  politica_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'politicas', key: 'id' } },
  aceptado_en: { type: TEXT, allowNull: false, defaultValue: now },
})

export const Institucion = define('Institucion', 'instituciones', {
  id: id,
  codigo: { type: TEXT, allowNull: false, unique: true },
  nombre: { type: TEXT, allowNull: false },
})

export const Microbus = define('Microbus', 'microbuses', {
  id: id,
  placa: { type: TEXT, allowNull: false, unique: true },
  capacidad_max: { type: INTEGER, allowNull: false },
  chofer_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
})

export const Ruta = define('Ruta', 'rutas', {
  id: id,
  codigo: { type: TEXT, allowNull: false, unique: true },
  nombre: { type: TEXT, allowNull: false },
  jornada: { type: TEXT, allowNull: false },
  microbus_id: { type: INTEGER, allowNull: false, references: { model: 'microbuses', key: 'id' } },
})

export const Parada = define('Parada', 'paradas', {
  ruta_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'rutas', key: 'id' } },
  orden: { type: INTEGER, primaryKey: true, allowNull: false },
  nombre: { type: TEXT, allowNull: false },
  latitud: REAL,
  longitud: REAL,
})

export const Estudiante = define('Estudiante', 'estudiantes', {
  id: id,
  nombre: TEXT,
  encargado_id: { type: INTEGER, references: { model: 'usuarios', key: 'id' } },
  institucion_id: { type: INTEGER, references: { model: 'instituciones', key: 'id' } },
  anonimizado_en: TEXT,
})

export const Asignacion = define('Asignacion', 'asignaciones', {
  ruta_id: { type: INTEGER, primaryKey: true, allowNull: false },
  estudiante_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'estudiantes', key: 'id' } },
  orden_parada: { type: INTEGER, allowNull: false },
})

export const Recorrido = define('Recorrido', 'recorridos', {
  id: id,
  ruta_id: { type: INTEGER, allowNull: false, references: { model: 'rutas', key: 'id' } },
  microbus_id: { type: INTEGER, allowNull: false, references: { model: 'microbuses', key: 'id' } },
  operador_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  fecha: { type: TEXT, allowNull: false },
  inicio_en: TEXT,
  cierre_en: TEXT,
})

export const PasajeroRecorrido = define('PasajeroRecorrido', 'pasajeros_recorrido', {
  recorrido_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'recorridos', key: 'id' } },
  estudiante_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'estudiantes', key: 'id' } },
  orden_programado: { type: INTEGER, allowNull: false },
})

export const Ausencia = define('Ausencia', 'ausencias', {
  ruta_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'rutas', key: 'id' } },
  estudiante_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'estudiantes', key: 'id' } },
  fecha: { type: TEXT, primaryKey: true, allowNull: false },
  avisado_por: { type: INTEGER, references: { model: 'usuarios', key: 'id' } },
  avisado_en: { type: TEXT, allowNull: false, defaultValue: now },
  cancelado_en: TEXT,
})

export const Abordaje = define('Abordaje', 'abordajes', {
  id: id,
  recorrido_id: { type: INTEGER, allowNull: false },
  estudiante_id: { type: INTEGER, allowNull: false },
  etapa: { type: TEXT, allowNull: false },
  resultado: { type: TEXT, allowNull: false },
  ocurrido_en: { type: TEXT, allowNull: false, defaultValue: now },
  registrado_por: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
})

export const UbicacionRecorrido = define('UbicacionRecorrido', 'ubicaciones_recorrido', {
  recorrido_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'recorridos', key: 'id' } },
  capturado_en: { type: TEXT, primaryKey: true, allowNull: false },
  latitud: { type: REAL, allowNull: false },
  longitud: { type: REAL, allowNull: false },
})

export const CustodiaPin = define('CustodiaPin', 'custodia_pines', {
  id: id,
  recorrido_id: { type: INTEGER, allowNull: false },
  estudiante_id: { type: INTEGER, allowNull: false },
  encargado_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  pin_hmac: { type: TEXT, allowNull: false },
  emitido_en: { type: INTEGER, allowNull: false },
  vence_en: { type: INTEGER, allowNull: false },
  usado_en: INTEGER,
  revocado_en: INTEGER,
  intentos_fallidos: { type: INTEGER, allowNull: false, defaultValue: 0 },
})

export const Mensualidad = define('Mensualidad', 'mensualidades', {
  id: id,
  estudiante_id: { type: INTEGER, allowNull: false, references: { model: 'estudiantes', key: 'id' } },
  responsable_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  periodo: { type: TEXT, allowNull: false },
  vence_el: { type: TEXT, allowNull: false },
  monto_centimos: { type: INTEGER, allowNull: false },
})

export const Recibo = define('Recibo', 'recibos', {
  mensualidad_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'mensualidades', key: 'id' } },
  folio: { type: TEXT, allowNull: false, unique: true },
  pagado_en: { type: TEXT, allowNull: false },
  referencia: TEXT,
})

// Vista de solo lectura calculada por SQLite.
export const EstadoMensualidad = define('EstadoMensualidad', 'estado_mensualidades', {
  id: { type: INTEGER, primaryKey: true },
  estudiante_id: INTEGER,
  responsable_id: INTEGER,
  periodo: TEXT,
  vence_el: TEXT,
  monto_centimos: INTEGER,
  folio: TEXT,
  pagado_en: TEXT,
  estado: TEXT,
})

export const IntegracionApi = define('IntegracionApi', 'integraciones_api', {
  codigo: { type: TEXT, primaryKey: true, allowNull: false },
  nombre: { type: TEXT, allowNull: false },
  habilitada: { type: INTEGER, allowNull: false, defaultValue: 0 },
  timeout_ms: { type: INTEGER, allowNull: false },
})

export const EjecucionIntegracion = define('EjecucionIntegracion', 'ejecuciones_integracion', {
  id: id,
  integracion: { type: TEXT, allowNull: false, references: { model: 'integraciones_api', key: 'codigo' } },
  operacion: { type: TEXT, allowNull: false },
  iniciado_en: { type: TEXT, allowNull: false },
  duracion_ms: INTEGER,
  estado: { type: TEXT, allowNull: false },
  codigo_error: TEXT,
})

export const TipoCambio = define('TipoCambio', 'tipos_cambio', {
  fecha: { type: TEXT, primaryKey: true, allowNull: false },
  compra_millonimos: { type: INTEGER, allowNull: false },
  venta_millonimos: { type: INTEGER, allowNull: false },
  consultado_en: { type: TEXT, allowNull: false },
})

export const ValidacionTributaria = define('ValidacionTributaria', 'validaciones_tributarias', {
  id: id,
  usuario_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  origen: { type: TEXT, allowNull: false },
  resultado: { type: TEXT, allowNull: false },
  nombre_verificado: TEXT,
  situacion: TEXT,
  revisado_por: { type: INTEGER, references: { model: 'usuarios', key: 'id' } },
  verificado_en: { type: TEXT, allowNull: false },
})

export const AgenteIa = define('AgenteIa', 'agentes_ia', {
  codigo: { type: TEXT, primaryKey: true, allowNull: false },
  nombre: { type: TEXT, allowNull: false, unique: true },
  version_esquema: { type: TEXT, allowNull: false },
})

export const AgenteRol = define('AgenteRol', 'agente_rol', {
  agente: { type: TEXT, primaryKey: true, allowNull: false, references: { model: 'agentes_ia', key: 'codigo' } },
  rol: { type: TEXT, primaryKey: true, allowNull: false, references: { model: 'roles', key: 'codigo' } },
})

export const EjecucionIa = define('EjecucionIa', 'ejecuciones_ia', {
  id: id,
  agente: { type: TEXT, allowNull: false, references: { model: 'agentes_ia', key: 'codigo' } },
  solicitante_id: { type: INTEGER, references: { model: 'usuarios', key: 'id' } },
  version_esquema: { type: TEXT, allowNull: false },
  modelo: TEXT,
  iniciado_en: { type: TEXT, allowNull: false },
  duracion_ms: INTEGER,
  estado: { type: TEXT, allowNull: false },
  salida_anonimizada: TEXT,
})

export const DocumentoRag = define('DocumentoRag', 'documentos_rag', {
  id: id,
  titulo: { type: TEXT, allowNull: false },
  emisor: { type: TEXT, allowNull: false },
  version: { type: TEXT, allowNull: false },
  fuente_url: TEXT,
  publicado_el: TEXT,
})

export const FragmentoRag = define('FragmentoRag', 'fragmentos_rag', {
  documento_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'documentos_rag', key: 'id' } },
  orden: { type: INTEGER, primaryKey: true, allowNull: false },
  localizador: TEXT,
  contenido: { type: TEXT, allowNull: false },
})

export const CitaIa = define('CitaIa', 'citas_ia', {
  ejecucion_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'ejecuciones_ia', key: 'id' } },
  documento_id: { type: INTEGER, primaryKey: true, allowNull: false },
  orden_fragmento: { type: INTEGER, primaryKey: true, allowNull: false },
})

export const SolicitudBaja = define('SolicitudBaja', 'solicitudes_baja', {
  id: id,
  titular_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  tipo: { type: TEXT, allowNull: false },
  solicitada_en: { type: TEXT, allowNull: false },
  reautenticado_en: { type: TEXT, allowNull: false },
  estado: { type: TEXT, allowNull: false },
  resolver_antes_de: TEXT,
  ejecutar_desde: TEXT,
  resuelta_en: TEXT,
  notificada_en: TEXT,
})

export const Retencion = define('Retencion', 'retenciones', {
  id: id,
  solicitud_id: { type: INTEGER, allowNull: false, references: { model: 'solicitudes_baja', key: 'id' } },
  categoria: { type: TEXT, allowNull: false },
  fundamento: { type: TEXT, allowNull: false },
  conservar_hasta: { type: TEXT, allowNull: false },
})

export const Bitacora = define('Bitacora', 'bitacoras', {
  id: id,
  actor_id: { type: INTEGER, references: { model: 'usuarios', key: 'id' } },
  accion: { type: TEXT, allowNull: false },
  recurso: { type: TEXT, allowNull: false },
  recurso_id: TEXT,
  resultado: { type: TEXT, allowNull: false },
  ocurrido_en: { type: TEXT, allowNull: false, defaultValue: now },
})

export const Notificacion = define('Notificacion', 'notificaciones', {
  id: id,
  destinatario_id: { type: INTEGER, allowNull: false, references: { model: 'usuarios', key: 'id' } },
  abordaje_id: { type: INTEGER, references: { model: 'abordajes', key: 'id' } },
  solicitud_id: { type: INTEGER, references: { model: 'solicitudes_baja', key: 'id' } },
  clave_idempotencia: { type: TEXT, allowNull: false, unique: true },
  tipo: { type: TEXT, allowNull: false },
  estado: { type: TEXT, allowNull: false, defaultValue: 'pendiente' },
  intentos: { type: INTEGER, allowNull: false, defaultValue: 0 },
  creado_en: { type: TEXT, allowNull: false, defaultValue: now },
  enviado_en: TEXT,
})

export const TasaReferencia = define('TasaReferencia', 'tasas_referencia', {
  fecha: { type: TEXT, primaryKey: true, allowNull: false },
  tasa_millonimos: { type: INTEGER, allowNull: false },
  consultado_en: { type: TEXT, allowNull: false },
})

export const ComprobanteBaja = define('ComprobanteBaja', 'comprobantes_baja', {
  token_hash: { type: TEXT, primaryKey: true, allowNull: false },
  solicitud_id: { type: INTEGER, allowNull: false, unique: true, references: { model: 'solicitudes_baja', key: 'id' } },
})

export const CorreoBaja = define('CorreoBaja', 'correos_baja', {
  solicitud_id: { type: INTEGER, primaryKey: true, allowNull: false, references: { model: 'solicitudes_baja', key: 'id' } },
  contacto_cifrado: { type: TEXT, allowNull: false },
  vence_en: { type: INTEGER, allowNull: false },
  procesar_desde: { type: INTEGER, allowNull: false, defaultValue: 0 },
})
