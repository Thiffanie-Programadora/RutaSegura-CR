import { select, write } from '../models/auth.js'
import { adminAnalytics, adminOverview } from '../models/operations.js'
import { listRagDocuments } from './rag.js'
import { ensureScheduled24hReport, getAutomaticExpiryReport } from './reports.js'

const AUTONOMOUS_CODES = [
  'consultor_admin',
  'normativa_rag',
  'ruta_optima',
  'aviso_familia',
  'incidente_guard',
  'cobro_amable',
  'analista_flota',
  'asistente_padre',
  'auditor_privacidad',
  'reporte_24h',
  'vigilante_vencimientos',
]

const AUDIT_THROTTLE_MS = 15 * 60 * 1000
const lastAuditByKey = new Map()
const formatCRC = v => `₡${Number(v || 0).toLocaleString('es-CR')}`

async function recordAutonomousRun(code, userId, summary) {
  const key = `${code}:${userId}`
  const now = Date.now()
  if (now - (lastAuditByKey.get(key) ?? 0) < AUDIT_THROTTLE_MS) return
  lastAuditByKey.set(key, now)
  try {
    const [meta] = await select('SELECT version_esquema FROM agentes_ia WHERE codigo=$code LIMIT 1', { code })
    if (!meta) return
    await write(`INSERT INTO ejecuciones_ia(agente,solicitante_id,version_esquema,modelo,iniciado_en,duracion_ms,estado,salida_anonimizada)
      VALUES ($code,$user,$version,'agente-autonomo-mysql',$started,12,'ok',$summary)`,
    {
      code,
      user: userId,
      version: meta.version_esquema,
      started: new Date(now).toISOString(),
      summary: String(summary || '').slice(0, 1000),
    })
  } catch {
    // No interrumpir lectura autónoma si falla auditoría
  }
}

async function buildRutaOptima(user, isAdmin) {
  const routes = await select(`SELECT r.id, r.nombre, r.jornada, m.placa, m.capacidad_max,
      (SELECT COUNT(*) FROM asignaciones a JOIN estudiantes e ON e.id=a.estudiante_id
        WHERE a.ruta_id=r.id AND e.anonimizado_en IS NULL) AS asignados,
      (SELECT COUNT(*) FROM paradas p WHERE p.ruta_id=r.id) AS paradas
    FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
    WHERE ($admin=1 OR m.chofer_id=$userId)
    ORDER BY asignados DESC, r.nombre ASC LIMIT 12`, { admin: isAdmin ? 1 : 0, userId: user.id })

  const totalCap = routes.reduce((s, r) => s + Number(r.capacidad_max || 0), 0)
  const totalAsig = routes.reduce((s, r) => s + Number(r.asignados || 0), 0)
  const freeSeats = Math.max(0, totalCap - totalAsig)
  const occPct = totalCap > 0 ? Math.round((totalAsig / totalCap) * 100) : 0
  const nearFull = routes.filter(r => r.capacidad_max > 0 && r.asignados / r.capacidad_max >= 0.85)
  const withoutStops = routes.filter(r => Number(r.paradas) === 0)

  let resumen
  let tono = 'teal'
  if (routes.length === 0) {
    resumen = 'No hay rutas registradas todavía. En cuanto se cree una ruta, el agente analizará cupos y paradas automáticamente.'
    tono = 'navy'
  } else if (nearFull.length > 0) {
    resumen = `Atención de cupo: ${nearFull.map(r => `${r.nombre} (${r.asignados}/${r.capacidad_max})`).join(', ')} supera el 85% de capacidad. Quedan ${freeSeats} plazas libres en toda la flota.`
    tono = 'gold'
  } else if (withoutStops.length > 0) {
    resumen = `Operación con ${totalAsig} de ${totalCap} plazas ocupadas (${occPct}%). Se detectó ${withoutStops.length} ruta(s) sin paradas definidas (${withoutStops.map(r => r.nombre).join(', ')}).`
    tono = 'gold'
  } else {
    resumen = `Flota balanceada al ${occPct}% de ocupación (${totalAsig} estudiantes en ${routes.length} ruta(s) y ${freeSeats} cupos disponibles). Todas las rutas tienen paradas configuradas.`
  }

  return {
    codigo: 'ruta_optima',
    frecuencia: 'En vivo · Automático',
    tono,
    resumen,
    metricas: [
      ['Rutas monitoreadas', routes.length],
      ['Ocupación', `${occPct}%`],
      ['Cupos libres', freeSeats],
    ],
    hallazgos: routes.slice(0, 4).map(r => `${r.nombre} (${r.placa}): ${r.asignados}/${r.capacidad_max} estudiantes · ${r.paradas} parada(s)`),
  }
}

async function buildAvisoFamilia(user, isAdmin) {
  const [openTrips, sentNotes, todayAbsences] = await Promise.all([
    select(`SELECT c.id, c.fecha, r.nombre AS ruta, m.placa,
        (SELECT COUNT(*) FROM pasajeros_recorrido p WHERE p.recorrido_id=c.id) AS pasajeros,
        (SELECT COUNT(*) FROM abordajes a WHERE a.recorrido_id=c.id AND a.resultado='confirmado') AS abordajes
      FROM recorridos c JOIN rutas r ON r.id=c.ruta_id JOIN microbuses m ON m.id=c.microbus_id
      WHERE c.inicio_en IS NOT NULL AND c.cierre_en IS NULL AND ($admin=1 OR c.operador_id=$userId)
      ORDER BY c.id DESC LIMIT 6`, { admin: isAdmin ? 1 : 0, userId: user.id }),
    select(`SELECT COUNT(*) AS total FROM notificaciones n
      WHERE n.estado='enviada' AND n.enviado_en >= DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 24 HOUR, '%Y-%m-%dT%H:%i:%s')`),
    select(`SELECT COUNT(*) AS total FROM ausencias a
      JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
      WHERE a.cancelado_en IS NULL AND a.fecha = DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 6 HOUR, '%Y-%m-%d')
        AND ($admin=1 OR m.chofer_id=$userId)`, { admin: isAdmin ? 1 : 0, userId: user.id }),
  ])

  const sent24h = Number(sentNotes[0]?.total || 0)
  const absencesToday = Number(todayAbsences[0]?.total || 0)
  const resumen = openTrips.length > 0
    ? `${openTrips.length} recorrido(s) en curso monitoreado(s). Los avisos de cercanía (250 m) y abordaje se envían automáticamente a las familias (${sent24h} notificación(es) en las últimas 24 h).`
    : `Sin recorridos activos en este momento. Se registran ${sent24h} notificación(es) automática(s) enviadas en las últimas 24 h y ${absencesToday} ausencia(s) para hoy.`

  return {
    codigo: 'aviso_familia',
    frecuencia: 'En vivo · Automático',
    tono: openTrips.length > 0 ? 'teal' : 'navy',
    resumen,
    metricas: [
      ['Recorridos en curso', openTrips.length],
      ['Avisos (24 h)', sent24h],
      ['Ausencias hoy', absencesToday],
    ],
    hallazgos: openTrips.length > 0
      ? openTrips.map(t => `Ruta ${t.ruta} (${t.placa}): ${t.abordajes}/${t.pasajeros} abordaje(s) confirmados`)
      : ['El agente disparará avisos automáticos al iniciar el próximo recorrido.'],
  }
}

async function buildIncidenteGuard(user, isAdmin) {
  const [noBoards, failedPins, openTrips] = await Promise.all([
    select(`SELECT COUNT(*) AS total FROM abordajes ab
      JOIN recorridos c ON c.id=ab.recorrido_id
      WHERE ab.resultado='no_abordo'
        AND c.fecha = DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 6 HOUR, '%Y-%m-%d')
        AND ($admin=1 OR c.operador_id=$userId)`, { admin: isAdmin ? 1 : 0, userId: user.id }),
    select(`SELECT COUNT(*) AS total FROM custodia_pines cp
      JOIN recorridos c ON c.id=cp.recorrido_id
      WHERE cp.intentos_fallidos > 0 AND ($admin=1 OR c.operador_id=$userId)`, { admin: isAdmin ? 1 : 0, userId: user.id }),
    select(`SELECT c.id, r.nombre AS ruta, m.placa, c.inicio_en,
        (SELECT MAX(u.capturado_en) FROM ubicaciones_recorrido u WHERE u.recorrido_id=c.id) AS ultimo_gps
      FROM recorridos c JOIN rutas r ON r.id=c.ruta_id JOIN microbuses m ON m.id=c.microbus_id
      WHERE c.inicio_en IS NOT NULL AND c.cierre_en IS NULL AND ($admin=1 OR c.operador_id=$userId)`,
    { admin: isAdmin ? 1 : 0, userId: user.id }),
  ])

  const noBoardCount = Number(noBoards[0]?.total || 0)
  const failedPinCount = Number(failedPins[0]?.total || 0)
  const staleGps = openTrips.filter(t => !t.ultimo_gps || (Date.now() - Date.parse(t.ultimo_gps)) > 20 * 60 * 1000)

  const hallazgos = []
  if (noBoardCount > 0) hallazgos.push(`${noBoardCount} registro(s) de «No abordó» hoy: verificar confirmación con el encargado.`)
  if (failedPinCount > 0) hallazgos.push(`${failedPinCount} intento(s) fallido(s) de PIN de custodia detectados en entregas.`)
  if (staleGps.length > 0) hallazgos.push(`${staleGps.length} recorrido(s) activo(s) sin señal GPS reciente (${staleGps.map(t => t.ruta).join(', ')}).`)

  const hasAlert = hallazgos.length > 0
  return {
    codigo: 'incidente_guard',
    frecuencia: 'En vivo · Automático',
    tono: hasAlert ? 'gold' : 'teal',
    resumen: hasAlert
      ? `Vigilancia activa: se detectaron ${hallazgos.length} señal(es) operativa(s) en seguimiento automático conforme al protocolo vial humano.`
      : 'Vigilancia vial normal: sin incidentes de abordaje, sin fallos de PIN de custodia y operación dentro de parámetros.',
    metricas: [
      ['No abordó hoy', noBoardCount],
      ['PIN fallidos', failedPinCount],
      ['Alertas GPS', staleGps.length],
    ],
    hallazgos: hasAlert ? hallazgos : ['Sin anomalías activas en recorridos ni entregas.'],
  }
}

async function buildCobroAmable(user, isAdmin) {
  const rows = await select(`SELECT m.estado, COUNT(*) AS total, COALESCE(SUM(m.monto_centimos), 0) AS monto
    FROM estado_mensualidades m
    JOIN estudiantes e ON e.id=m.estudiante_id
    WHERE e.anonimizado_en IS NULL
      AND ($admin=1 OR EXISTS (
        SELECT 1 FROM asignaciones a JOIN rutas r ON r.id=a.ruta_id JOIN microbuses mb ON mb.id=r.microbus_id
        WHERE a.estudiante_id=m.estudiante_id AND mb.chofer_id=$userId
      ))
    GROUP BY m.estado`, { admin: isAdmin ? 1 : 0, userId: user.id })

  const byState = Object.fromEntries(rows.map(r => [r.estado, { total: Number(r.total), crc: Math.round(Number(r.monto) / 100) }]))
  const paid = byState.pagado ?? { total: 0, crc: 0 }
  const pending = byState.pendiente ?? { total: 0, crc: 0 }
  const overdue = byState.moroso ?? { total: 0, crc: 0 }
  const unpaidCount = pending.total + overdue.total
  const unpaidCrc = pending.crc + overdue.crc

  return {
    codigo: 'cobro_amable',
    frecuencia: 'Mensual · Automático',
    tono: overdue.total > 0 ? 'red' : pending.total > 0 ? 'gold' : 'teal',
    resumen: unpaidCount > 0
      ? `Seguimiento automático de cobro: ${unpaidCount} mensualidad(es) pendiente(s) o vencida(s) por ${formatCRC(unpaidCrc)}. Los recordatorios cordiales se gestionan automáticamente cada mes.`
      : `Cobro al día: ${paid.total} mensualidad(es) pagada(s) por ${formatCRC(paid.crc)} y sin saldos pendientes.`,
    metricas: [
      ['Pagadas', formatCRC(paid.crc)],
      ['Pendientes', formatCRC(pending.crc)],
      ['Vencidas', formatCRC(overdue.crc)],
    ],
    hallazgos: [
      `${paid.total} recibo(s) pagados · ${pending.total} pendiente(s) · ${overdue.total} vencido(s)`,
    ],
  }
}

async function buildAnalistaFlota() {
  const stats = await adminAnalytics()
  const totalCap = stats.ocupacionRutas.reduce((s, r) => s + r.capacidad, 0)
  const totalAsig = stats.ocupacionRutas.reduce((s, r) => s + r.asignados, 0)
  const occPct = totalCap > 0 ? Math.round((totalAsig / totalCap) * 100) : 0
  const bioEnrolled = Math.max(0, stats.biometria.totalEstudiantes - stats.biometria.sinBiometria)
  const bioPct = stats.biometria.totalEstudiantes > 0
    ? Math.round((bioEnrolled / stats.biometria.totalEstudiantes) * 100)
    : 0

  return {
    codigo: 'analista_flota',
    frecuencia: 'En vivo · Automático',
    tono: 'teal',
    resumen: `Panorama automático de flota: ${stats.ocupacionRutas.length} ruta(s) activas al ${occPct}% de ocupación, ${stats.totales.recorridosActivos} recorrido(s) en curso y ${bioPct}% de cobertura biométrica facial.`,
    metricas: [
      ['Ocupación flota', `${occPct}%`],
      ['Recorridos hoy/total', `${stats.totales.recorridosActivos}/${stats.totales.recorridosTotal}`],
      ['Biometría activa', `${bioPct}%`],
    ],
    hallazgos: stats.ocupacionRutas.slice(0, 4).map(r => `${r.nombre} (${r.placa}): ${r.asignados}/${r.capacidad} (${r.ocupacionPct}%)`),
  }
}

async function buildAsistentePadre(user) {
  const [students, activeTrips, absences, unpaid] = await Promise.all([
    select('SELECT id, nombre FROM estudiantes WHERE encargado_id=$id AND anonimizado_en IS NULL ORDER BY nombre', { id: user.id }),
    select(`SELECT DISTINCT c.id, r.nombre AS ruta, m.placa FROM recorridos c
      JOIN pasajeros_recorrido p ON p.recorrido_id=c.id
      JOIN estudiantes e ON e.id=p.estudiante_id
      JOIN rutas r ON r.id=c.ruta_id JOIN microbuses m ON m.id=c.microbus_id
      WHERE e.encargado_id=$id AND c.inicio_en IS NOT NULL AND c.cierre_en IS NULL`, { id: user.id }),
    select(`SELECT COUNT(*) AS total FROM ausencias a JOIN estudiantes e ON e.id=a.estudiante_id
      WHERE e.encargado_id=$id AND a.cancelado_en IS NULL`, { id: user.id }),
    select(`SELECT COUNT(*) AS total, COALESCE(SUM(monto_centimos), 0) AS monto
      FROM estado_mensualidades WHERE responsable_id=$id AND estado<>'pagado'`, { id: user.id }),
  ])

  const unpaidCount = Number(unpaid[0]?.total || 0)
  const unpaidCrc = Math.round(Number(unpaid[0]?.monto || 0) / 100)
  const absCount = Number(absences[0]?.total || 0)

  const resumen = activeTrips.length > 0
    ? `Tienes ${students.length} estudiante(s) vinculado(s) y ${activeTrips.length} recorrido(s) activo(s) ahora mismo (${activeTrips.map(t => `${t.ruta} · ${t.placa}`).join(', ')}). ${unpaidCount > 0 ? `Mantienes ${unpaidCount} mensualidad(es) pendiente(s) por ${formatCRC(unpaidCrc)}.` : 'Tus mensualidades están al día.'}`
    : `Tienes ${students.length} estudiante(s) vinculado(s) sin recorridos en curso ahora. ${unpaidCount > 0 ? `Tienes ${unpaidCount} mensualidad(es) pendiente(s) por ${formatCRC(unpaidCrc)}.` : 'Tus pagos están al día.'}`

  return {
    codigo: 'asistente_padre',
    frecuencia: 'En vivo · Automático',
    tono: unpaidCount > 0 ? 'gold' : 'teal',
    resumen,
    metricas: [
      ['Estudiantes', students.length],
      ['En ruta ahora', activeTrips.length],
      ['Pagos pendientes', unpaidCount > 0 ? formatCRC(unpaidCrc) : 'Al día'],
    ],
    hallazgos: [
      students.length ? `Estudiantes vinculados: ${students.map(s => s.nombre).join(', ')}` : 'Sin estudiantes vinculados todavía.',
      `Ausencias activas registradas: ${absCount}`,
    ],
  }
}

async function buildAuditorPrivacidad() {
  const [[counts]] = [await select(`SELECT
    (SELECT COUNT(*) FROM consentimientos) AS consentimientos,
    (SELECT COUNT(*) FROM solicitudes_baja WHERE estado IN ('recibida','en_revision','programada')) AS solicitudes_abiertas,
    (SELECT COUNT(*) FROM politicas WHERE publicada_en IS NOT NULL) AS politicas_publicadas,
    (SELECT COUNT(*) FROM biometria_estudiantes WHERE consentimiento_verificado=1) AS biometrias_consentidas,
    (SELECT COUNT(*) FROM bitacoras) AS eventos_bitacora`)]

  const openReqs = Number(counts?.solicitudes_abiertas || 0)
  return {
    codigo: 'auditor_privacidad',
    frecuencia: 'En vivo · Automático',
    tono: openReqs > 0 ? 'gold' : 'teal',
    resumen: openReqs > 0
      ? `Cumplimiento Ley N.º 8968: ${counts.consentimientos} consentimiento(s) activos y ${counts.biometrias_consentidas} biometría(s) con consentimiento verificado (0 fotografías). Hay ${openReqs} solicitud(es) ARCO abierta(s) en seguimiento.`
      : `Cumplimiento Ley N.º 8968 al día: ${counts.consentimientos} consentimiento(s) registrados, ${counts.politicas_publicadas} política(s) publicada(s), ${counts.biometrias_consentidas} biometría(s) vectoriales (sin fotos) y 0 solicitudes pendientes.`,
    metricas: [
      ['Consentimientos', Number(counts?.consentimientos || 0)],
      ['Solicitudes ARCO', openReqs],
      ['Eventos bitácora', Number(counts?.eventos_bitacora || 0)],
    ],
    hallazgos: [
      `${counts?.biometrias_consentidas ?? 0} plantilla(s) biométricas 128-D con consentimiento verificado (0 fotos almacenadas).`,
      `${counts?.politicas_publicadas ?? 0} documento(s) legales vigentes publicados.`,
    ],
  }
}

async function buildReporte24hCard() {
  const rep = await ensureScheduled24hReport()
  return {
    codigo: 'reporte_24h',
    frecuencia: 'Automático cada 24 h',
    tono: 'teal',
    resumen: rep?.analisis_ia?.resumen_ejecutivo || 'Corte general operativo de 24 h generado automáticamente en MySQL.',
    metricas: [
      ['Último corte', rep?.fecha_corte || '—'],
      ['Ocupación', `${rep?.resumen_flota?.ocupacionGlobalPct ?? 0}%`],
      ['Biometría', `${rep?.resumen_biometria?.coberturaPct ?? 0}%`],
    ],
    hallazgos: rep?.analisis_ia?.recomendaciones ?? ['Corte consolidado disponible desde cada gráfica en Panel operativo.'],
  }
}

async function buildVencimientosCard() {
  const rep = await getAutomaticExpiryReport(30)
  const count = rep?.mensualidades?.length ?? 0
  return {
    codigo: 'vigilante_vencimientos',
    frecuencia: 'Automático mensual',
    tono: count > 0 ? 'gold' : 'teal',
    parpadear: count > 0,
    resumen: rep?.resumen_ia || 'Corte automático mensual completado.',
    metricas: [
      ['Pendientes/vencidas', count],
      ['Monto seguimiento', formatCRC(rep?.monto_riesgo_colones ?? 0)],
      ['Avisos enviados', rep?.recordatorios_enviados ?? 0],
    ],
    hallazgos: count > 0
      ? rep.mensualidades.slice(0, 4).map(m => `${m.estudiante} (${m.responsable}): ${formatCRC(m.monto_colones)} · Vence ${m.vence_el}`)
      : ['Todas las mensualidades del mes están al día.'],
  }
}

async function buildConsultorAdmin() {
  const [overview, [extra]] = await Promise.all([
    adminOverview(),
    select(`SELECT
      (SELECT COUNT(*) FROM estudiantes e WHERE e.anonimizado_en IS NULL
        AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.estudiante_id=e.id)) AS sin_ruta,
      (SELECT COUNT(*) FROM contactos_autorizados) AS autorizados,
      (SELECT COUNT(*) FROM estado_mensualidades WHERE estado<>'pagado') AS pagos_pendientes,
      (SELECT COALESCE(SUM(monto_centimos), 0) FROM estado_mensualidades WHERE estado<>'pagado') AS monto_pendiente`),
  ])

  const drivers = overview.choferes ?? []
  const parents = overview.padres ?? []
  const openTrips = (overview.recorridos ?? []).filter(r => r.inicio_en && !r.cierre_en)
  const unpaidCount = Number(extra?.pagos_pendientes || 0)
  const unpaidCrc = Math.round(Number(extra?.monto_pendiente || 0) / 100)
  const unassigned = Number(extra?.sin_ruta || 0)
  const contacts = Number(extra?.autorizados || 0)
  const totalStudents = parents.reduce((sum, p) => sum + Number(p.estudiantes_total || 0), 0)

  const hallazgos = []
  if (openTrips.length > 0) {
    hallazgos.push(`Recorridos activos ahora: ${openTrips.map(t => `${t.ruta} (${t.placa} · ${t.chofer})`).join(', ')}.`)
  } else {
    hallazgos.push('No hay recorridos en curso en este instante.')
  }
  if (unpaidCount > 0) {
    hallazgos.push(`Cobranza activa: ${unpaidCount} mensualidad(es) pendiente(s) o vencida(s) por ${formatCRC(unpaidCrc)}.`)
  } else {
    hallazgos.push('Todas las familias se encuentran al día con sus mensualidades.')
  }
  if (unassigned > 0) {
    hallazgos.push(`Atención: ${unassigned} estudiante(s) todavía no tienen microbús/ruta asignada.`)
  }
  if (drivers.length > 0) {
    hallazgos.push(`Choferes activos: ${drivers.slice(0, 4).map(d => `${d.nombre} (${d.microbuses || 'sin unidad'})`).join(' · ')}.`)
  }
  if (contacts > 0) {
    hallazgos.push(`Personas autorizadas de retiro registradas por familias: ${contacts}.`)
  }

  return {
    codigo: 'consultor_admin',
    frecuencia: 'En vivo · Automático',
    tono: unpaidCount > 0 || unassigned > 0 ? 'gold' : 'teal',
    resumen: `Diagnóstico interno automático: ${drivers.length} chofer(es), ${parents.length} encargado(s) familiar(es), ${totalStudents} estudiante(s) activo(s) y ${openTrips.length} recorrido(s) en curso. ${unpaidCount > 0 ? `Hay ${unpaidCount} cobro(s) en seguimiento por ${formatCRC(unpaidCrc)}.` : 'Sin saldos vencidos.'}`,
    metricas: [
      ['Choferes / Familias', `${drivers.length} / ${parents.length}`],
      ['Estudiantes activos', totalStudents],
      ['Cobros pendientes', unpaidCount > 0 ? `${unpaidCount} (${formatCRC(unpaidCrc)})` : 'Al día'],
    ],
    hallazgos,
  }
}

async function buildNormativaRag() {
  const docs = await listRagDocuments()
  const totalChunks = docs.reduce((sum, d) => sum + Number(d.total_fragmentos || 0), 0)
  const citas = []
  for (const doc of docs.slice(0, 5)) {
    const first = doc.fragmentos?.[0]
    if (!first) continue
    citas.push({
      documento_id: doc.id,
      titulo: doc.titulo,
      emisor: doc.emisor,
      version: doc.version,
      localizador: first.localizador || `Fragmento #${first.orden}`,
      contenido: first.contenido.length > 210 ? first.contenido.slice(0, 210) + '…' : first.contenido,
    })
  }

  return {
    codigo: 'normativa_rag',
    frecuencia: 'En vivo · Automático con citas',
    tono: docs.length > 0 ? 'teal' : 'gold',
    resumen: docs.length > 0
      ? `Base de Conocimiento RAG sincronizada automáticamente: ${docs.length} documento(s) oficial(es) y ${totalChunks} fragmento(s) verificables activos en MySQL sobre biometría 128-D (sin fotografías), regla de 1 microbús por estudiante, PIN de custodia, cobro mensual y Ley N.º 8968.`
      : 'La Base de Conocimiento RAG aún no tiene documentos publicados en MySQL.',
    metricas: [
      ['Documentos RAG', docs.length],
      ['Fragmentos activos', totalChunks],
      ['Citas verificadas', citas.length],
    ],
    hallazgos: docs.slice(0, 5).map(d => `${d.titulo} (v${d.version} · ${d.emisor}) — ${d.total_fragmentos} fragmento(s) indexado(s)`),
    citas,
  }
}

export async function getAutonomousAgentsFeed(user) {
  const allowedRows = await select(`SELECT DISTINCT a.codigo, a.nombre, a.version_esquema
    FROM agentes_ia a
    JOIN agente_rol ar ON ar.agente=a.codigo
    JOIN usuario_rol ur ON ur.rol=ar.rol
    WHERE ur.usuario_id=$id
    ORDER BY a.codigo`, { id: user.id })

  const allowedSet = new Set(allowedRows.map(r => r.codigo))
  const metaByCode = Object.fromEntries(allowedRows.map(r => [r.codigo, r]))
  const isAdmin = user.roles.includes('admin') || user.roles.includes('auditor')

  const builders = {
    consultor_admin: () => buildConsultorAdmin(),
    normativa_rag: () => buildNormativaRag(),
    ruta_optima: () => buildRutaOptima(user, isAdmin),
    aviso_familia: () => buildAvisoFamilia(user, isAdmin),
    incidente_guard: () => buildIncidenteGuard(user, isAdmin),
    cobro_amable: () => buildCobroAmable(user, isAdmin),
    analista_flota: () => buildAnalistaFlota(),
    asistente_padre: () => buildAsistentePadre(user),
    auditor_privacidad: () => buildAuditorPrivacidad(),
    reporte_24h: () => buildReporte24hCard(),
    vigilante_vencimientos: () => buildVencimientosCard(),
  }

  const targetCodes = AUTONOMOUS_CODES.filter(code => allowedSet.has(code))
  const cards = await Promise.all(targetCodes.map(async code => {
    const data = await builders[code]()
    await recordAutonomousRun(code, user.id, data.resumen)
    return {
      ...data,
      nombre: metaByCode[code]?.nombre ?? code,
      version_esquema: metaByCode[code]?.version_esquema ?? '1.0',
      actualizado_en: new Date().toISOString(),
    }
  }))

  return {
    actualizado_en: new Date().toISOString(),
    agentes: cards,
  }
}
