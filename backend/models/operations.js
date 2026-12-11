import { select } from './auth.js'
import { getUsdToCrcRate } from '../services/stops-chat-agent.js'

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

export async function adminAnalytics() {
  const [
    ocupacionRutas,
    actividadDiaria,
    metodosAbordaje,
    mensualidades,
    usuariosPorRol,
    [biometria],
    [totales],
    [iaTotales],
    iaPorUsuario,
    iaRecientes,
    [ejecucionesAutonomas],
    iaPorAgente,
    exchange,
  ] = await Promise.all([
    select(`SELECT r.id, r.nombre, r.jornada, m.placa, m.capacidad_max,
      (SELECT COUNT(*) FROM asignaciones a JOIN estudiantes e ON e.id=a.estudiante_id
        WHERE a.ruta_id=r.id AND e.anonimizado_en IS NULL) AS asignados
      FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
      ORDER BY asignados DESC, r.nombre ASC LIMIT 20`),
    select(`SELECT t.fecha, t.recorridos, t.pasajeros, t.confirmados, t.no_abordo
      FROM (
        SELECT c.fecha,
          COUNT(DISTINCT c.id) AS recorridos,
          COUNT(DISTINCT CONCAT(p.recorrido_id, ':', p.estudiante_id)) AS pasajeros,
          (SELECT COUNT(*) FROM abordajes ab JOIN recorridos c2 ON c2.id=ab.recorrido_id
            WHERE c2.fecha=c.fecha AND ab.resultado='confirmado') AS confirmados,
          (SELECT COUNT(*) FROM abordajes ab JOIN recorridos c2 ON c2.id=ab.recorrido_id
            WHERE c2.fecha=c.fecha AND ab.resultado='no_abordo') AS no_abordo
        FROM recorridos c
        LEFT JOIN pasajeros_recorrido p ON p.recorrido_id=c.id
        GROUP BY c.fecha
        ORDER BY c.fecha DESC
        LIMIT 14
      ) t
      ORDER BY t.fecha ASC`),
    select(`SELECT metodo_verificacion AS metodo, COUNT(*) AS total
      FROM abordajes WHERE resultado='confirmado'
      GROUP BY metodo_verificacion ORDER BY total DESC`),
    select(`SELECT estado, COUNT(*) AS total, COALESCE(SUM(monto_centimos), 0) AS monto_centimos
      FROM estado_mensualidades GROUP BY estado ORDER BY estado`),
    select(`SELECT ur.rol, COUNT(*) AS total
      FROM usuario_rol ur JOIN usuarios u ON u.id=ur.usuario_id
      WHERE u.estado='activo' GROUP BY ur.rol ORDER BY total DESC`),
    select(`SELECT
      (SELECT COUNT(*) FROM estudiantes WHERE anonimizado_en IS NULL) AS total_estudiantes,
      (SELECT COUNT(DISTINCT b.estudiante_id) FROM biometria_estudiantes b
        JOIN estudiantes e ON e.id=b.estudiante_id
        WHERE e.anonimizado_en IS NULL AND b.metodo='facial') AS con_facial,
      (SELECT COUNT(DISTINCT b.estudiante_id) FROM biometria_estudiantes b
        JOIN estudiantes e ON e.id=b.estudiante_id
        WHERE e.anonimizado_en IS NULL AND b.metodo='huella') AS con_huella,
      (SELECT COUNT(*) FROM estudiantes e
        WHERE e.anonimizado_en IS NULL
          AND NOT EXISTS (SELECT 1 FROM biometria_estudiantes b WHERE b.estudiante_id=e.id)) AS sin_biometria`),
    select(`SELECT
      (SELECT COUNT(*) FROM recorridos WHERE inicio_en IS NOT NULL AND cierre_en IS NULL) AS recorridos_activos,
      (SELECT COUNT(*) FROM recorridos) AS recorridos_total,
      (SELECT COUNT(*) FROM abordajes WHERE resultado='confirmado') AS abordajes_confirmados,
      (SELECT COUNT(*) FROM ausencias WHERE cancelado_en IS NULL) AS ausencias_activas,
      (SELECT COUNT(*) FROM notificaciones WHERE estado='enviada') AS notificaciones_enviadas`),
    select(`SELECT
      COUNT(*) AS sesiones_total,
      COALESCE(SUM(tokens_entrada_acum), 0) AS tokens_entrada,
      COALESCE(SUM(tokens_salida_acum), 0) AS tokens_salida,
      COALESCE(SUM(tokens_total_acum), 0) AS tokens_total,
      COALESCE(SUM(costo_usd_acum), 0) AS costo_usd,
      COALESCE(SUM(costo_crc_acum), 0) AS costo_crc,
      (SELECT COUNT(*) FROM chat_paradas_mensajes WHERE rol='assistant') AS respuestas_ia
      FROM chat_paradas_sesiones`),
    select(`SELECT u.id AS usuario_id, u.nombre, u.correo,
      COUNT(s.id) AS sesiones,
      COALESCE(SUM(s.tokens_entrada_acum), 0) AS tokens_entrada,
      COALESCE(SUM(s.tokens_salida_acum), 0) AS tokens_salida,
      COALESCE(SUM(s.tokens_total_acum), 0) AS tokens_total,
      COALESCE(SUM(s.costo_usd_acum), 0) AS costo_usd,
      COALESCE(SUM(s.costo_crc_acum), 0) AS costo_crc
      FROM chat_paradas_sesiones s
      JOIN usuarios u ON u.id=s.usuario_id
      GROUP BY u.id, u.nombre, u.correo
      ORDER BY tokens_total DESC LIMIT 20`),
    select(`SELECT m.id, u.nombre AS usuario, r.nombre AS ruta, m.modelo,
      m.tokens_entrada, m.tokens_salida, m.tokens_total, m.costo_usd, m.costo_crc, m.creado_en
      FROM chat_paradas_mensajes m
      JOIN usuarios u ON u.id=m.usuario_id
      JOIN rutas r ON r.id=m.ruta_id
      WHERE m.rol='assistant' AND m.tokens_total > 0
      ORDER BY m.id DESC LIMIT 15`),
    select(`SELECT
      COUNT(*) AS ejecuciones_total,
      COALESCE(SUM(tokens_entrada), 0) AS tokens_entrada,
      COALESCE(SUM(tokens_salida), 0) AS tokens_salida,
      COALESCE(SUM(tokens_total), 0) AS tokens_total,
      COALESCE(SUM(costo_usd), 0) AS costo_usd,
      COALESCE(SUM(costo_crc), 0) AS costo_crc
      FROM ejecuciones_ia WHERE estado='ok'`),
    select(`SELECT a.codigo, a.nombre,
      COUNT(e.id) AS ejecuciones,
      COALESCE(SUM(e.tokens_entrada), 0) AS tokens_entrada,
      COALESCE(SUM(e.tokens_salida), 0) AS tokens_salida,
      COALESCE(SUM(e.tokens_total), 0) AS tokens_total,
      COALESCE(SUM(e.costo_usd), 0) AS costo_usd,
      COALESCE(SUM(e.costo_crc), 0) AS costo_crc
      FROM agentes_ia a
      LEFT JOIN ejecuciones_ia e ON e.agente=a.codigo AND e.estado='ok'
      GROUP BY a.codigo, a.nombre
      ORDER BY tokens_total DESC, ejecuciones DESC, a.nombre ASC`),
    getUsdToCrcRate(),
  ])

  return {
    ocupacionRutas: ocupacionRutas.map(r => {
      const capacidad = Number(r.capacidad_max || 0)
      const asignados = Number(r.asignados || 0)
      return {
        id: r.id,
        nombre: r.nombre,
        etiqueta: `${r.nombre} (${r.placa})`,
        placa: r.placa,
        jornada: r.jornada,
        capacidad,
        asignados,
        disponibles: Math.max(0, capacidad - asignados),
        ocupacionPct: capacidad > 0 ? Math.round((asignados / capacidad) * 100) : 0,
      }
    }),
    actividadDiaria: actividadDiaria.map(d => ({
      fecha: d.fecha,
      recorridos: Number(d.recorridos || 0),
      pasajeros: Number(d.pasajeros || 0),
      confirmados: Number(d.confirmados || 0),
      noAbordo: Number(d.no_abordo || 0),
    })),
    metodosAbordaje: metodosAbordaje.map(m => ({
      metodo: m.metodo,
      total: Number(m.total || 0),
    })),
    mensualidades: mensualidades.map(m => ({
      estado: m.estado,
      total: Number(m.total || 0),
      montoColones: Math.round(Number(m.monto_centimos || 0) / 100),
    })),
    usuariosPorRol: usuariosPorRol.map(u => ({
      rol: u.rol,
      total: Number(u.total || 0),
    })),
    biometria: {
      totalEstudiantes: Number(biometria?.total_estudiantes || 0),
      conFacial: Number(biometria?.con_facial || 0),
      conHuella: Number(biometria?.con_huella || 0),
      sinBiometria: Number(biometria?.sin_biometria || 0),
    },
    totales: {
      recorridosActivos: Number(totales?.recorridos_activos || 0),
      recorridosTotal: Number(totales?.recorridos_total || 0),
      abordajesConfirmados: Number(totales?.abordajes_confirmados || 0),
      ausenciasActivas: Number(totales?.ausencias_activas || 0),
      notificacionesEnviadas: Number(totales?.notificaciones_enviadas || 0),
    },
    consumoIa: {
      modelo: (process.env.OPENAI_VISION_MODEL || 'gpt-4o').trim(),
      tipo_cambio_crc: exchange.rate,
      fuente_tc: exchange.source,
      sesiones_total: Number(iaTotales?.sesiones_total || 0),
      respuestas_ia: Number(iaTotales?.respuestas_ia || 0),
      ejecuciones_autonomas: Number(ejecucionesAutonomas?.ejecuciones_total || 0),
      tokens_entrada: Number(iaTotales?.tokens_entrada || 0) + Number(ejecucionesAutonomas?.tokens_entrada || 0),
      tokens_salida: Number(iaTotales?.tokens_salida || 0) + Number(ejecucionesAutonomas?.tokens_salida || 0),
      tokens_total: Number(iaTotales?.tokens_total || 0) + Number(ejecucionesAutonomas?.tokens_total || 0),
      costo_usd: Number((Number(iaTotales?.costo_usd || 0) + Number(ejecucionesAutonomas?.costo_usd || 0)).toFixed(6)),
      costo_crc: Number((Number(iaTotales?.costo_crc || 0) + Number(ejecucionesAutonomas?.costo_crc || 0)).toFixed(2)),
      chat_resumen: {
        sesiones: Number(iaTotales?.sesiones_total || 0),
        respuestas: Number(iaTotales?.respuestas_ia || 0),
        tokens_entrada: Number(iaTotales?.tokens_entrada || 0),
        tokens_salida: Number(iaTotales?.tokens_salida || 0),
        tokens_total: Number(iaTotales?.tokens_total || 0),
        costo_usd: Number(Number(iaTotales?.costo_usd || 0).toFixed(6)),
        costo_crc: Number(Number(iaTotales?.costo_crc || 0).toFixed(2)),
      },
      agentes_resumen: {
        ejecuciones: Number(ejecucionesAutonomas?.ejecuciones_total || 0),
        tokens_entrada: Number(ejecucionesAutonomas?.tokens_entrada || 0),
        tokens_salida: Number(ejecucionesAutonomas?.tokens_salida || 0),
        tokens_total: Number(ejecucionesAutonomas?.tokens_total || 0),
        costo_usd: Number(Number(ejecucionesAutonomas?.costo_usd || 0).toFixed(6)),
        costo_crc: Number(Number(ejecucionesAutonomas?.costo_crc || 0).toFixed(2)),
      },
      porModulo: [
        {
          codigo: 'chat_paradas',
          nombre: 'Chat Asistente de Paradas (gpt-4o)',
          ejecuciones: Number(iaTotales?.respuestas_ia || 0),
          tokens_entrada: Number(iaTotales?.tokens_entrada || 0),
          tokens_salida: Number(iaTotales?.tokens_salida || 0),
          tokens_total: Number(iaTotales?.tokens_total || 0),
          costo_usd: Number(Number(iaTotales?.costo_usd || 0).toFixed(6)),
          costo_crc: Number(Number(iaTotales?.costo_crc || 0).toFixed(2)),
        },
        ...(iaPorAgente ?? []).map(a => ({
          codigo: a.codigo,
          nombre: a.nombre,
          ejecuciones: Number(a.ejecuciones || 0),
          tokens_entrada: Number(a.tokens_entrada || 0),
          tokens_salida: Number(a.tokens_salida || 0),
          tokens_total: Number(a.tokens_total || 0),
          costo_usd: Number(Number(a.costo_usd || 0).toFixed(6)),
          costo_crc: Number(Number(a.costo_crc || 0).toFixed(2)),
        })),
      ],
      porUsuario: iaPorUsuario.map(u => ({
        usuario_id: Number(u.usuario_id),
        nombre: u.nombre,
        correo: u.correo,
        sesiones: Number(u.sesiones || 0),
        tokens_entrada: Number(u.tokens_entrada || 0),
        tokens_salida: Number(u.tokens_salida || 0),
        tokens_total: Number(u.tokens_total || 0),
        costo_usd: Number(Number(u.costo_usd || 0).toFixed(6)),
        costo_crc: Number(Number(u.costo_crc || 0).toFixed(2)),
      })),
      recientes: iaRecientes.map(m => ({
        id: Number(m.id),
        usuario: m.usuario,
        ruta: m.ruta,
        modelo: m.modelo || '—',
        tokens_entrada: Number(m.tokens_entrada || 0),
        tokens_salida: Number(m.tokens_salida || 0),
        tokens_total: Number(m.tokens_total || 0),
        costo_usd: Number(Number(m.costo_usd || 0).toFixed(6)),
        costo_crc: Number(Number(m.costo_crc || 0).toFixed(2)),
        creado_en: m.creado_en,
      })),
    },
  }
}
