import { select } from './auth.js'

const adminQueries = {
  flota: `SELECT m.id, m.placa, m.capacidad_max, m.chofer_id, u.nombre AS chofer FROM microbuses m
    JOIN usuarios u ON u.id=m.chofer_id ORDER BY m.placa LIMIT 100`,
  rutas: `SELECT r.id, r.codigo, r.nombre, r.jornada, r.microbus_id, m.placa,
    (SELECT group_concat(p.nombre, ' · ' ORDER BY p.orden) FROM paradas p WHERE p.ruta_id=r.id) AS paradas
    FROM rutas r JOIN microbuses m ON r.microbus_id=m.id ORDER BY r.nombre LIMIT 100`,
  estudiantes: `SELECT e.id, e.nombre, e.encargado_id, e.institucion_id, i.nombre AS institucion, u.nombre AS encargado
    FROM estudiantes e JOIN instituciones i ON i.id=e.institucion_id JOIN usuarios u ON u.id=e.encargado_id
    WHERE e.anonimizado_en IS NULL ORDER BY e.nombre LIMIT 100`,
  pagos: `SELECT m.id, m.estudiante_id, m.responsable_id, e.nombre, m.periodo, m.vence_el, m.monto_centimos, m.estado, m.folio FROM estado_mensualidades m
    JOIN estudiantes e ON e.id=m.estudiante_id ORDER BY m.periodo DESC, m.id DESC LIMIT 100`,
  integraciones: 'SELECT codigo AS id, nombre, habilitada, timeout_ms FROM integraciones_api ORDER BY nombre',
}

export function adminList(module) {
  return select(adminQueries[module])
}

export function familyStudents(id) {
  return select(`SELECT e.id, e.nombre, i.nombre AS institucion FROM estudiantes e
    JOIN instituciones i ON e.institucion_id=i.id WHERE e.encargado_id=$id ORDER BY e.nombre`, { id })
}

export function familyPayments(id) {
  return select(`SELECT m.id, e.nombre, m.periodo, m.monto_centimos, m.estado, m.folio
    FROM estado_mensualidades m JOIN estudiantes e ON e.id=m.estudiante_id
    WHERE m.responsable_id=$id ORDER BY m.periodo DESC, m.id DESC LIMIT 100`, { id })
}

export function familyAbsences(id) {
  return select(`SELECT a.estudiante_id, a.ruta_id, a.fecha, e.nombre, r.nombre AS ruta, r.jornada
    FROM ausencias a JOIN estudiantes e ON e.id=a.estudiante_id JOIN rutas r ON r.id=a.ruta_id
    WHERE e.encargado_id=$id AND a.cancelado_en IS NULL ORDER BY a.fecha DESC LIMIT 100`, { id })
}

export function familyAssignments(id) {
  return select(`SELECT a.estudiante_id, a.ruta_id, a.orden_parada, e.nombre, r.nombre AS ruta, r.jornada
    FROM asignaciones a JOIN estudiantes e ON e.id=a.estudiante_id JOIN rutas r ON r.id=a.ruta_id
    WHERE e.encargado_id=$id AND e.anonimizado_en IS NULL ORDER BY e.nombre, r.nombre LIMIT 100`, { id })
}

export function auditCounts() {
  return select(`SELECT (SELECT count(*) FROM consentimientos) AS consentimientos,
    (SELECT count(*) FROM bitacoras) AS eventos,
    (SELECT count(*) FROM solicitudes_baja WHERE estado IN ('recibida','en_revision','programada')) AS solicitudes`)
}
