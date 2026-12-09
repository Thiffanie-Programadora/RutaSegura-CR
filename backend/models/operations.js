import { select } from './auth.js'

const adminQueries = {
  flota: `SELECT m.id, m.placa, m.capacidad_max, m.chofer_id, u.nombre AS chofer FROM microbuses m
    JOIN usuarios u ON u.id=m.chofer_id ORDER BY m.placa LIMIT 100`,
  rutas: `SELECT r.id, r.codigo, r.nombre, r.jornada, r.microbus_id, m.placa,
    (SELECT MIN(p.orden) FROM paradas p WHERE p.ruta_id=r.id) AS primera_parada,
    (SELECT GROUP_CONCAT(CONCAT('#', p.orden, ' ', p.nombre) ORDER BY p.orden SEPARATOR ' · ') FROM paradas p WHERE p.ruta_id=r.id) AS paradas
    FROM rutas r JOIN microbuses m ON r.microbus_id=m.id ORDER BY r.nombre LIMIT 100`,
  estudiantes: `SELECT e.id, e.nombre, e.encargado_id, e.institucion_id, i.nombre AS institucion,
    u.nombre AS encargado, u.correo AS encargado_correo,
    (SELECT a.ruta_id FROM asignaciones a WHERE a.estudiante_id=e.id ORDER BY a.ruta_id LIMIT 1) AS ruta_id,
    (SELECT a.orden_parada FROM asignaciones a WHERE a.estudiante_id=e.id ORDER BY a.ruta_id LIMIT 1) AS orden_parada,
    (SELECT GROUP_CONCAT(CONCAT(m.placa, ' (', r.nombre, ')') SEPARATOR ' · ')
      FROM asignaciones a JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
      WHERE a.estudiante_id=e.id) AS transporte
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

export async function adminOverview() {
  const [choferes, padres, asignaciones, recorridos, abordajes, ausencias, notificaciones] = await Promise.all([
    select(`SELECT u.id, u.nombre, u.correo, u.cedula, u.estado,
      (SELECT GROUP_CONCAT(m.placa ORDER BY m.placa SEPARATOR ', ') FROM microbuses m WHERE m.chofer_id=u.id) AS microbuses,
      (SELECT count(*) FROM rutas r JOIN microbuses m ON m.id=r.microbus_id WHERE m.chofer_id=u.id) AS rutas_total,
      (SELECT count(*) FROM recorridos c WHERE c.operador_id=u.id AND c.inicio_en IS NOT NULL AND c.cierre_en IS NULL) AS recorridos_activos,
      (SELECT count(*) FROM recorridos c WHERE c.operador_id=u.id) AS recorridos_total
      FROM usuarios u
      JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='chofer'
      ORDER BY u.estado ASC, u.nombre ASC LIMIT 100`),
    select(`SELECT u.id, u.nombre, u.correo, u.cedula, u.estado,
      (SELECT GROUP_CONCAT(e.nombre ORDER BY e.nombre SEPARATOR ', ') FROM estudiantes e
        WHERE e.encargado_id=u.id AND e.anonimizado_en IS NULL) AS estudiantes,
      (SELECT count(*) FROM estudiantes e WHERE e.encargado_id=u.id AND e.anonimizado_en IS NULL) AS estudiantes_total,
      (SELECT count(*) FROM estado_mensualidades m WHERE m.responsable_id=u.id AND m.estado<>'pagado') AS pagos_pendientes,
      (SELECT count(*) FROM ausencias a JOIN estudiantes e ON e.id=a.estudiante_id
        WHERE e.encargado_id=u.id AND a.cancelado_en IS NULL) AS ausencias_activas
      FROM usuarios u
      JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='encargado'
      ORDER BY u.estado ASC, u.nombre ASC LIMIT 100`),
    select(`SELECT a.ruta_id, a.estudiante_id, a.orden_parada,
      e.nombre AS estudiante, i.nombre AS institucion,
      ue.nombre AS encargado, ue.correo AS encargado_correo,
      r.nombre AS ruta, r.jornada, m.placa, uc.nombre AS chofer,
      (SELECT p.nombre FROM paradas p WHERE p.ruta_id=a.ruta_id AND p.orden=a.orden_parada LIMIT 1) AS parada
      FROM asignaciones a
      JOIN estudiantes e ON e.id=a.estudiante_id
      JOIN instituciones i ON i.id=e.institucion_id
      JOIN usuarios ue ON ue.id=e.encargado_id
      JOIN rutas r ON r.id=a.ruta_id
      JOIN microbuses m ON m.id=r.microbus_id
      JOIN usuarios uc ON uc.id=m.chofer_id
      WHERE e.anonimizado_en IS NULL
      ORDER BY m.placa, r.nombre, a.orden_parada, e.nombre LIMIT 200`),
    select(`SELECT c.id, c.fecha, c.inicio_en, c.cierre_en,
      r.nombre AS ruta, r.jornada, m.placa, u.nombre AS chofer,
      (SELECT count(*) FROM pasajeros_recorrido p WHERE p.recorrido_id=c.id) AS pasajeros_total,
      (SELECT count(*) FROM abordajes ab WHERE ab.recorrido_id=c.id AND ab.resultado='confirmado') AS abordajes_confirmados
      FROM recorridos c
      JOIN rutas r ON r.id=c.ruta_id
      JOIN microbuses m ON m.id=c.microbus_id
      JOIN usuarios u ON u.id=c.operador_id
      ORDER BY c.fecha DESC, c.id DESC LIMIT 100`),
    select(`SELECT ab.id, c.fecha, r.nombre AS ruta, m.placa,
      e.nombre AS estudiante, ue.nombre AS encargado, uc.nombre AS chofer,
      ab.etapa, ab.resultado, ab.metodo_verificacion, ab.ocurrido_en
      FROM abordajes ab
      JOIN recorridos c ON c.id=ab.recorrido_id
      JOIN rutas r ON r.id=c.ruta_id
      JOIN microbuses m ON m.id=c.microbus_id
      JOIN estudiantes e ON e.id=ab.estudiante_id
      LEFT JOIN usuarios ue ON ue.id=e.encargado_id
      JOIN usuarios uc ON uc.id=ab.registrado_por
      ORDER BY ab.id DESC LIMIT 100`),
    select(`SELECT a.fecha, a.estudiante_id, a.ruta_id, a.avisado_en,
      e.nombre AS estudiante, ue.nombre AS encargado, ue.correo AS encargado_correo,
      r.nombre AS ruta, r.jornada, m.placa, uc.nombre AS chofer
      FROM ausencias a
      JOIN estudiantes e ON e.id=a.estudiante_id
      LEFT JOIN usuarios ue ON ue.id=e.encargado_id
      JOIN rutas r ON r.id=a.ruta_id
      JOIN microbuses m ON m.id=r.microbus_id
      JOIN usuarios uc ON uc.id=m.chofer_id
      WHERE a.cancelado_en IS NULL
      ORDER BY a.fecha DESC, a.avisado_en DESC LIMIT 100`),
    select(`SELECT n.id, n.tipo, n.estado, n.creado_en, n.enviado_en,
      u.nombre AS destinatario, u.correo
      FROM notificaciones n
      JOIN usuarios u ON u.id=n.destinatario_id
      ORDER BY n.id DESC LIMIT 100`),
  ])
  return { choferes, padres, asignaciones, recorridos, abordajes, ausencias, notificaciones }
}
