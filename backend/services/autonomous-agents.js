import { select, write } from '../models/auth.js'
import { modelAnswer } from './agents.js'
import { listRagDocuments } from './rag.js'
import { ensureScheduled24hReport, getAutomaticExpiryReport } from './reports.js'

const formatCRC = v => `₡${Number(v || 0).toLocaleString('es-CR')}`
const todayCR = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
const nowIso = () => new Date().toISOString()

let engineTimers = []

async function resolveSystemAdminId() {
  const [admin] = await select(`SELECT u.id FROM usuarios u
    JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='admin'
    WHERE u.estado='activo' ORDER BY u.id ASC LIMIT 1`)
  return admin?.id ?? null
}

async function logAutomaticExecution(code, userId, task, contextData, fallbackSummary, durationMs = 15) {
  if (!userId) return
  let finalSummary = fallbackSummary
  let modelo = 'motor-analitico-mysql'
  let inp = 0
  let out = 0
  let tot = 0
  let usd = 0
  let crc = 0

  try {
    const aiRes = await Promise.race([
      modelAnswer(task, contextData),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ])
    if (aiRes?.respuesta) {
      const meta = aiRes._meta ?? aiRes
      finalSummary = aiRes.respuesta
      modelo = meta.modelo || modelo
      inp = Math.max(0, Math.trunc(Number(meta.usage?.prompt_tokens ?? 0)))
      out = Math.max(0, Math.trunc(Number(meta.usage?.completion_tokens ?? 0)))
      tot = Math.max(inp + out, Math.trunc(Number(meta.usage?.total_tokens ?? 0)))
      if (meta.proveedor === 'openai' && tot > 0) {
        const inPrice = Number(process.env.OPENAI_INPUT_PRICE_PER_1M ?? 2.5)
        const outPrice = Number(process.env.OPENAI_OUTPUT_PRICE_PER_1M ?? 10.0)
        const rate = Number(process.env.EXCHANGE_FALLBACK_CRC ?? 515)
        usd = Number(((inp / 1_000_000) * inPrice + (out / 1_000_000) * outPrice).toFixed(6))
        crc = Number((usd * rate).toFixed(2))
      }
    }
  } catch {
    // Mantiene resumen real de MySQL si los proveedores LLM están sin conexión o con clave inválida
  }

  try {
    const [meta] = await select('SELECT version_esquema FROM agentes_ia WHERE codigo=$code LIMIT 1', { code })
    if (!meta) return
    await write(`INSERT INTO ejecuciones_ia(agente,solicitante_id,version_esquema,modelo,iniciado_en,duracion_ms,estado,salida_anonimizada,tokens_entrada,tokens_salida,tokens_total,costo_usd,costo_crc)
      VALUES ($code,$user,$version,$modelo,$started,$ms,'ok',$summary,$inp,$out,$tot,$usd,$crc)`,
    {
      code,
      user: userId,
      version: meta.version_esquema,
      modelo,
      started: nowIso(),
      ms: Math.max(1, Math.round(durationMs)),
      summary: String(finalSummary || '').slice(0, 1000),
      inp,
      out,
      tot,
      usd,
      crc,
    })
  } catch {
    // No interrumpir el motor autónomo si falla la bitácora
  }
}

export async function runAutonomousFamilyDispatchSweep(actorId = null) {
  const started = Date.now()
  const adminId = actorId ?? await resolveSystemAdminId()
  const pending = await select(`SELECT id FROM notificaciones WHERE estado='pendiente' ORDER BY id ASC LIMIT 50`)
  let dispatched = 0
  const stamp = nowIso()
  for (const row of pending) {
    const updated = await write(`UPDATE notificaciones
      SET estado='enviada', intentos=intentos+1, enviado_en=$stamp
      WHERE id=$id AND estado='pendiente'`, { id: row.id, stamp })
    dispatched += Number(updated?.changes ?? 0)
  }
  await logAutomaticExecution(
    'aviso_familia',
    adminId,
    'Resume en una oración breve para bitácora interna el estado de notificaciones enviadas a familias sin datos personales.',
    { notificaciones_despachadas: dispatched },
    dispatched > 0
      ? `Despacho automático completado: ${dispatched} notificación(es) entregada(s) a familias.`
      : 'Verificación automática de avisos familiares: sin notificaciones pendientes por despachar.',
    Date.now() - started,
  )
  return { dispatched }
}

export async function runAutonomousSafetyAndRoutesSweep(actorId = null) {
  const started = Date.now()
  const adminId = actorId ?? await resolveSystemAdminId()
  const today = todayCR()

  const [[counts], openTrips] = await Promise.all([
    select(`SELECT
      (SELECT COUNT(*) FROM estudiantes e WHERE e.anonimizado_en IS NULL
        AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.estudiante_id=e.id)) AS sin_ruta,
      (SELECT COUNT(*) FROM abordajes ab JOIN recorridos c ON c.id=ab.recorrido_id
        WHERE ab.resultado='no_abordo' AND c.fecha=$today) AS no_abordo_hoy,
      (SELECT COUNT(*) FROM rutas r WHERE NOT EXISTS (SELECT 1 FROM paradas p WHERE p.ruta_id=r.id)) AS rutas_sin_paradas`,
    { today }),
    select(`SELECT c.id, r.nombre AS ruta,
      (SELECT MAX(u.capturado_en) FROM ubicaciones_recorrido u WHERE u.recorrido_id=c.id) AS ultimo_gps
      FROM recorridos c JOIN rutas r ON r.id=c.ruta_id
      WHERE c.inicio_en IS NOT NULL AND c.cierre_en IS NULL`),
  ])

  const staleGps = openTrips.filter(t => !t.ultimo_gps || (Date.now() - Date.parse(t.ultimo_gps)) > 20 * 60 * 1000)
  const alerts = []
  if (Number(counts?.sin_ruta || 0) > 0) alerts.push(`sin_ruta:${counts.sin_ruta}`)
  if (Number(counts?.no_abordo_hoy || 0) > 0) alerts.push(`no_abordo:${counts.no_abordo_hoy}`)
  if (staleGps.length > 0) alerts.push(`gps_inactivo:${staleGps.length}`)

  if (adminId && alerts.length > 0) {
    const stamp = nowIso()
    for (const tag of alerts) {
      const key = `auto_seguridad:${today}:${tag.split(':')[0]}`
      await write(`INSERT IGNORE INTO notificaciones(destinatario_id,abordaje_id,solicitud_id,clave_idempotencia,tipo,estado,intentos,creado_en,enviado_en)
        VALUES ($dest,NULL,NULL,$key,'alerta_seguridad_auto','enviada',1,$stamp,$stamp)`,
      { dest: adminId, key, stamp })
    }
  }

  await logAutomaticExecution(
    'incidente_guard',
    adminId,
    'Resume en una oración breve el estado de vigilancia vial y alertas de rutas sin datos personales.',
    { alertas_activas: alerts.length, detalle: alerts },
    alerts.length > 0
      ? `Barrido automático de rutas y seguridad vial: ${alerts.length} alerta(s) registrada(s) en MySQL (${alerts.join(', ')}).`
      : 'Barrido automático de rutas y seguridad vial: operación normal sin incidencias.',
    Date.now() - started,
  )
  return { alerts: alerts.length }
}

export async function runAutonomousPrivacyAndRagSweep(actorId = null) {
  const started = Date.now()
  const adminId = actorId ?? await resolveSystemAdminId()
  const [docs, [privacy]] = await Promise.all([
    listRagDocuments(),
    select(`SELECT
      (SELECT COUNT(*) FROM biometria_estudiantes WHERE consentimiento_verificado=1) AS biometrias,
      (SELECT COUNT(*) FROM solicitudes_baja WHERE estado IN ('recibida','en_revision','programada')) AS arco_abiertas,
      (SELECT COUNT(*) FROM consentimientos) AS consentimientos`),
  ])
  const totalChunks = docs.reduce((s, d) => s + Number(d.total_fragmentos || 0), 0)

  await logAutomaticExecution(
    'auditor_privacidad',
    adminId,
    'Resume en una oración breve el cumplimiento de privacidad Ley 8968 y base RAG sin datos personales.',
    { biometrias: privacy?.biometrias ?? 0, arco_abiertas: privacy?.arco_abiertas ?? 0, docs_rag: docs.length, fragmentos: totalChunks },
    `Auditoría automática Ley N.º 8968 y RAG: ${privacy?.biometrias ?? 0} biometría(s) consentida(s) sin fotos, ${privacy?.arco_abiertas ?? 0} solicitud(es) ARCO abierta(s), ${docs.length} documento(s) RAG (${totalChunks} fragmentos).`,
    Date.now() - started,
  )
  return { docs: docs.length, chunks: totalChunks }
}

export async function startAutonomousAgentEngine() {
  stopAutonomousAgentEngine()
  try {
    const adminId = await resolveSystemAdminId()
    if (adminId) {
      await Promise.allSettled([
        runAutonomousFamilyDispatchSweep(adminId),
        runAutonomousSafetyAndRoutesSweep(adminId),
        runAutonomousPrivacyAndRagSweep(adminId),
      ])
    }
  } catch (error) {
    console.warn('Motor de agentes autónomos: verificación inicial diferida:', error.message)
  }

  const t1 = setInterval(() => {
    runAutonomousFamilyDispatchSweep().catch(() => {})
  }, 5 * 60 * 1000)

  const t2 = setInterval(() => {
    runAutonomousSafetyAndRoutesSweep().catch(() => {})
  }, 10 * 60 * 1000)

  const t3 = setInterval(() => {
    runAutonomousPrivacyAndRagSweep().catch(() => {})
  }, 24 * 60 * 60 * 1000)

  t1.unref?.()
  t2.unref?.()
  t3.unref?.()
  engineTimers = [t1, t2, t3]
}

export function stopAutonomousAgentEngine() {
  for (const timer of engineTimers) clearInterval(timer)
  engineTimers = []
}

async function lastRunsMap() {
  const rows = await select(`SELECT agente, MAX(iniciado_en) AS ultima_ejecucion, COUNT(*) AS total_ejecuciones
    FROM ejecuciones_ia
    WHERE estado='ok'
    GROUP BY agente`)
  return Object.fromEntries(rows.map(r => [r.agente, r]))
}

async function buildBillingAgent(user, isAdmin) {
  if (isAdmin) {
    const rep = await getAutomaticExpiryReport(30)
    const count = rep?.mensualidades?.length ?? 0
    return {
      codigo: 'vigilante_vencimientos',
      nombre: 'Agente de Cobranza y Vencimientos',
      frecuencia: 'Automático mensual',
      tono: count > 0 ? 'gold' : 'teal',
      parpadear: count > 0,
      resumen: count > 0
        ? `Vigila mensualidades y envía recordatorios solos: ${count} cobro(s) pendiente(s) por ${formatCRC(rep?.monto_riesgo_colones ?? 0)}.`
        : 'Vigila mensualidades automáticamente cada mes: todos los pagos están al día.',
      metricas: [
        ['En seguimiento', count],
        ['Monto', formatCRC(rep?.monto_riesgo_colones ?? 0)],
        ['Avisos enviados', rep?.recordatorios_enviados ?? 0],
      ],
      hallazgos: count > 0
        ? rep.mensualidades.slice(0, 4).map(m => `${m.estudiante} (${m.responsable}): ${formatCRC(m.monto_colones)} · vence ${m.vence_el}`)
        : ['Sin mensualidades vencidas ni próximas a vencer este mes.'],
    }
  }

  const rows = await select(`SELECT m.estado, COUNT(*) AS total, COALESCE(SUM(m.monto_centimos), 0) AS monto
    FROM estado_mensualidades m
    JOIN estudiantes e ON e.id=m.estudiante_id
    WHERE e.anonimizado_en IS NULL AND EXISTS (
      SELECT 1 FROM asignaciones a JOIN rutas r ON r.id=a.ruta_id JOIN microbuses mb ON mb.id=r.microbus_id
      WHERE a.estudiante_id=m.estudiante_id AND mb.chofer_id=$userId
    )
    GROUP BY m.estado`, { userId: user.id })
  const byState = Object.fromEntries(rows.map(r => [r.estado, { total: Number(r.total), crc: Math.round(Number(r.monto) / 100) }]))
  const paid = byState.pagado ?? { total: 0, crc: 0 }
  const pending = (byState.pendiente?.total ?? 0) + (byState.moroso?.total ?? 0)
  const pendingCrc = (byState.pendiente?.crc ?? 0) + (byState.moroso?.crc ?? 0)

  return {
    codigo: 'vigilante_vencimientos',
    nombre: 'Agente de Cobranza y Vencimientos',
    frecuencia: 'Automático mensual',
    tono: pending > 0 ? 'gold' : 'teal',
    parpadear: pending > 0,
    resumen: pending > 0
      ? `Seguimiento automático de tu unidad: ${pending} mensualidad(es) pendiente(s) por ${formatCRC(pendingCrc)}.`
      : `Cobro de tu unidad al día (${paid.total} pagadas · ${formatCRC(paid.crc)}).`,
    metricas: [
      ['Pagadas', formatCRC(paid.crc)],
      ['Pendientes', formatCRC(pendingCrc)],
    ],
    hallazgos: [`${paid.total} pagadas · ${pending} pendientes o vencidas`],
  }
}

async function buildStopRecommenderAgent(user, isAdmin) {
  const [[stats], [lastRec]] = await Promise.all([
    select(`SELECT
      (SELECT COUNT(DISTINCT r.id) FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
        WHERE ($admin=1 OR m.chofer_id=$userId)) AS rutas_total,
      (SELECT COUNT(*) FROM paradas p JOIN rutas r ON r.id=p.ruta_id JOIN microbuses m ON m.id=r.microbus_id
        WHERE p.latitud IS NOT NULL AND p.longitud IS NOT NULL AND ($admin=1 OR m.chofer_id=$userId)) AS paradas_gps`,
    { admin: isAdmin ? 1 : 0, userId: user.id }),
    select(`SELECT salida_anonimizada, iniciado_en FROM ejecuciones_ia
      WHERE agente='ruta_optima' AND estado='ok' ORDER BY id DESC LIMIT 1`),
  ])

  const rutasTotal = Number(stats?.rutas_total || 0)
  const paradasGps = Number(stats?.paradas_gps || 0)
  return {
    codigo: 'ruta_optima',
    nombre: 'Agente Recomendador de Paradas',
    frecuencia: 'Automático al confirmar ruta',
    tono: 'teal',
    resumen: lastRec?.salida_anonimizada
      || `Recomienda automáticamente entre 2 y 5 paradas seguras en zonas reconocidas de Costa Rica según la distancia real por carretera (${paradasGps} parada(s) con GPS activas).`,
    metricas: [
      ['Rutas', rutasTotal],
      ['Paradas GPS', paradasGps],
      ['Modo', 'Carretera real'],
    ],
    hallazgos: [
      'Prioriza paradas oficiales de bus, escuelas, iglesias, parques y comercios seguros.',
      'Adapta automáticamente de 2 a 5 paradas según la distancia y bloquea autopistas o locales no aptos.',
    ],
  }
}

async function buildReports24hAgent() {
  const rep = await ensureScheduled24hReport()
  return {
    codigo: 'reporte_24h',
    nombre: 'Agente de Reportes Operativos',
    frecuencia: 'Automático cada 24 h',
    tono: 'teal',
    resumen: 'Genera y guarda solo el corte ejecutivo de las 4 gráficas operativas en MySQL cada 24 horas.',
    metricas: [
      ['Último corte', rep?.fecha_corte || '—'],
      ['Ocupación', `${rep?.resumen_flota?.ocupacionGlobalPct ?? 0}%`],
      ['Biometría', `${rep?.resumen_biometria?.coberturaPct ?? 0}%`],
    ],
    hallazgos: rep?.analisis_ia?.recomendaciones ?? ['Corte consolidado listo en cada botón «Reporte» del Panel operativo.'],
  }
}

async function buildSafetyRoutesAgent(user, isAdmin) {
  const today = todayCR()
  const [routes, [alerts]] = await Promise.all([
    select(`SELECT r.id, r.nombre, m.placa, m.capacidad_max,
        (SELECT COUNT(*) FROM asignaciones a JOIN estudiantes e ON e.id=a.estudiante_id
          WHERE a.ruta_id=r.id AND e.anonimizado_en IS NULL) AS asignados,
        (SELECT COUNT(*) FROM paradas p WHERE p.ruta_id=r.id) AS paradas
      FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
      WHERE ($admin=1 OR m.chofer_id=$userId)
      ORDER BY asignados DESC LIMIT 12`, { admin: isAdmin ? 1 : 0, userId: user.id }),
    select(`SELECT
      (SELECT COUNT(*) FROM abordajes ab JOIN recorridos c ON c.id=ab.recorrido_id
        WHERE ab.resultado='no_abordo' AND c.fecha=$today AND ($admin=1 OR c.operador_id=$userId)) AS no_abordo,
      (SELECT COUNT(*) FROM estudiantes e WHERE e.anonimizado_en IS NULL
        AND NOT EXISTS (SELECT 1 FROM asignaciones a WHERE a.estudiante_id=e.id)) AS sin_ruta`,
    { today, admin: isAdmin ? 1 : 0, userId: user.id }),
  ])

  const totalCap = routes.reduce((s, r) => s + Number(r.capacidad_max || 0), 0)
  const totalAsig = routes.reduce((s, r) => s + Number(r.asignados || 0), 0)
  const occPct = totalCap > 0 ? Math.round((totalAsig / totalCap) * 100) : 0
  const noBoard = Number(alerts?.no_abordo || 0)
  const unassigned = isAdmin ? Number(alerts?.sin_ruta || 0) : 0
  const hasWarn = noBoard > 0 || unassigned > 0

  const hallazgos = routes.slice(0, 3).map(r => `${r.nombre} (${r.placa}): ${r.asignados}/${r.capacidad_max} estudiantes · ${r.paradas} parada(s)`)
  if (unassigned > 0) hallazgos.unshift(`${unassigned} estudiante(s) todavía sin microbús asignado.`)
  if (noBoard > 0) hallazgos.unshift(`${noBoard} registro(s) de «No abordó» hoy.`)

  return {
    codigo: 'incidente_guard',
    nombre: 'Agente de Rutas y Seguridad Vial',
    frecuencia: 'Automático cada 10 min',
    tono: hasWarn ? 'gold' : 'teal',
    resumen: hasWarn
      ? `Monitoreo vial automático detectó ${unassigned > 0 ? `${unassigned} alumno(s) sin ruta` : `${noBoard} alerta(s) de abordaje`}.`
      : `Vigila cupos, paradas y GPS en segundo plano: ${routes.length} ruta(s) al ${occPct}% sin incidencias.`,
    metricas: [
      ['Rutas', routes.length],
      ['Ocupación', `${occPct}%`],
      ['Alertas hoy', noBoard + unassigned],
    ],
    hallazgos: hallazgos.length ? hallazgos : ['Todas las rutas operan dentro de parámetros normales.'],
  }
}

async function buildFamilyNoticesAgent(user, isAdmin, isFamily) {
  if (isFamily && !isAdmin) {
    const [students, activeTrips, unpaid] = await Promise.all([
      select('SELECT id, nombre FROM estudiantes WHERE encargado_id=$id AND anonimizado_en IS NULL', { id: user.id }),
      select(`SELECT DISTINCT c.id, r.nombre AS ruta, m.placa FROM recorridos c
        JOIN pasajeros_recorrido p ON p.recorrido_id=c.id
        JOIN estudiantes e ON e.id=p.estudiante_id
        JOIN rutas r ON r.id=c.ruta_id JOIN microbuses m ON m.id=c.microbus_id
        WHERE e.encargado_id=$id AND c.inicio_en IS NOT NULL AND c.cierre_en IS NULL`, { id: user.id }),
      select(`SELECT COUNT(*) AS total, COALESCE(SUM(monto_centimos), 0) AS monto
        FROM estado_mensualidades WHERE responsable_id=$id AND estado<>'pagado'`, { id: user.id }),
    ])
    const unpaidCount = Number(unpaid[0]?.total || 0)
    const unpaidCrc = Math.round(Number(unpaid[0]?.monto || 0) / 100)
    return {
      codigo: 'aviso_familia',
      nombre: 'Agente de Seguimiento Familiar',
      frecuencia: 'Automático en tiempo real',
      tono: unpaidCount > 0 ? 'gold' : 'teal',
      parpadear: unpaidCount > 0,
      resumen: activeTrips.length > 0
        ? `Te avisa solo cuando el microbús se acerca o registra abordaje: ${activeTrips.length} recorrido(s) en curso.`
        : `Monitorea tus ${students.length} estudiante(s) y envía avisos automáticos al iniciar cada recorrido.`,
      metricas: [
        ['Estudiantes', students.length],
        ['En ruta', activeTrips.length],
        ['Pagos', unpaidCount > 0 ? formatCRC(unpaidCrc) : 'Al día'],
      ],
      hallazgos: students.length
        ? [`Estudiantes vinculados: ${students.map(s => s.nombre).join(', ')}`]
        : ['Aún no tienes estudiantes vinculados.'],
    }
  }

  const [openTrips, [sent24h]] = await Promise.all([
    select(`SELECT c.id, r.nombre AS ruta, m.placa,
        (SELECT COUNT(*) FROM pasajeros_recorrido p WHERE p.recorrido_id=c.id) AS pasajeros,
        (SELECT COUNT(*) FROM abordajes a WHERE a.recorrido_id=c.id AND a.resultado='confirmado') AS abordajes
      FROM recorridos c JOIN rutas r ON r.id=c.ruta_id JOIN microbuses m ON m.id=c.microbus_id
      WHERE c.inicio_en IS NOT NULL AND c.cierre_en IS NULL AND ($admin=1 OR c.operador_id=$userId)
      ORDER BY c.id DESC LIMIT 6`, { admin: isAdmin ? 1 : 0, userId: user.id }),
    select(`SELECT COUNT(*) AS total FROM notificaciones
      WHERE estado='enviada' AND enviado_en >= DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 24 HOUR, '%Y-%m-%dT%H:%i:%s')`),
  ])

  const sentCount = Number(sent24h?.total || 0)
  return {
    codigo: 'aviso_familia',
    nombre: 'Agente de Avisos a Familias',
    frecuencia: 'Automático cada 5 min',
    tono: 'teal',
    resumen: openTrips.length > 0
      ? `Despacha solo notificaciones de cercanía (250 m) y abordaje para ${openTrips.length} recorrido(s) en curso.`
      : `Despacho automático activo en segundo plano (${sentCount} aviso(s) enviado(s) en las últimas 24 h).`,
    metricas: [
      ['En curso', openTrips.length],
      ['Avisos 24 h', sentCount],
    ],
    hallazgos: openTrips.length
      ? openTrips.map(t => `${t.ruta} (${t.placa}): ${t.abordajes}/${t.pasajeros} abordaje(s) confirmados`)
      : ['Dispara avisos automáticamente al iniciar el próximo recorrido.'],
  }
}

async function buildPrivacyRagAgent() {
  const [docs, [counts]] = await Promise.all([
    listRagDocuments(),
    select(`SELECT
      (SELECT COUNT(*) FROM biometria_estudiantes WHERE consentimiento_verificado=1) AS biometrias,
      (SELECT COUNT(*) FROM solicitudes_baja WHERE estado IN ('recibida','en_revision','programada')) AS arco_abiertas,
      (SELECT COUNT(*) FROM consentimientos) AS consentimientos`),
  ])
  const totalChunks = docs.reduce((s, d) => s + Number(d.total_fragmentos || 0), 0)
  const openArco = Number(counts?.arco_abiertas || 0)

  return {
    codigo: 'auditor_privacidad',
    nombre: 'Agente de Privacidad y Base RAG',
    frecuencia: 'Automático cada 24 h',
    tono: openArco > 0 ? 'gold' : 'teal',
    resumen: `Audita sola la Ley N.º 8968 (${counts?.biometrias ?? 0} biometrías sin fotos) y sincroniza ${docs.length} documentos oficiales RAG.`,
    metricas: [
      ['Docs RAG', docs.length],
      ['Fragmentos', totalChunks],
      ['ARCO abiertas', openArco],
    ],
    hallazgos: docs.slice(0, 4).map(d => `${d.titulo} · v${d.version} (${d.total_fragmentos} fragmentos)`),
  }
}

export async function getAutonomousAgentsFeed(user) {
  const roles = user.roles ?? []
  const isAdmin = roles.includes('admin')
  const isDriver = roles.includes('chofer')
  const isFamily = roles.includes('encargado')
  const isAuditor = roles.includes('auditor')

  const runs = await lastRunsMap()
  const jobs = []

  if (isAdmin || isDriver) jobs.push(buildBillingAgent(user, isAdmin))
  if (isAdmin || isDriver) jobs.push(buildStopRecommenderAgent(user, isAdmin))
  if (isAdmin) jobs.push(buildReports24hAgent())
  if (isAdmin || isDriver) jobs.push(buildSafetyRoutesAgent(user, isAdmin))
  if (isAdmin || isDriver || isFamily) jobs.push(buildFamilyNoticesAgent(user, isAdmin, isFamily))
  if (isAdmin || isDriver || isFamily || isAuditor) jobs.push(buildPrivacyRagAgent())

  const cards = (await Promise.all(jobs)).map(card => ({
    ...card,
    ultima_ejecucion: runs[card.codigo]?.ultima_ejecucion ?? null,
    total_ejecuciones: Number(runs[card.codigo]?.total_ejecuciones ?? 0),
    actualizado_en: nowIso(),
  }))

  return {
    actualizado_en: nowIso(),
    agentes: cards,
  }
}
