import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { adminAnalytics } from '../models/operations.js'
import { audit } from './accounts.js'
import { runExpiryAgentSummary, runReport24hAgent } from './agents.js'
import { sendMail } from './integrations.js'

export const REPORT_INTERVAL_HOURS = 24
const REPORT_INTERVAL_MS = REPORT_INTERVAL_HOURS * 60 * 60 * 1000
const CHECK_INTERVAL_MS = 60 * 60 * 1000

const nowIso = () => new Date().toISOString()
const dateCR = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
const monthCR = () => dateCR().slice(0, 7)
function nextMonthCutIso(fechaCorte = dateCR()) {
  const [y, m] = String(fechaCorte).split('-').map(Number)
  if (!y || !m) return null
  const nextYear = m === 12 ? y + 1 : y
  const nextMonth = m === 12 ? 1 : m + 1
  return new Date(Date.UTC(nextYear, nextMonth - 1, 1, 6, 0, 0)).toISOString()
}

function parseJson(value, fallback) {
  if (value == null) return fallback
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function hydrateReport(row) {
  if (!row) return null
  const generatedMs = Date.parse(row.generado_en)
  const nextCut = Number.isFinite(generatedMs)
    ? new Date(generatedMs + REPORT_INTERVAL_MS).toISOString()
    : null
  return {
    id: Number(row.id),
    fecha_corte: row.fecha_corte,
    periodo_horas: Number(row.periodo_horas || REPORT_INTERVAL_HOURS),
    origen: row.origen,
    generado_por: row.generado_por ? Number(row.generado_por) : null,
    generado_en: row.generado_en,
    proximo_corte_en: nextCut,
    resumen_actividad: parseJson(row.resumen_actividad, {}),
    resumen_flota: parseJson(row.resumen_flota, {}),
    resumen_biometria: parseJson(row.resumen_biometria, {}),
    resumen_finanzas: parseJson(row.resumen_finanzas, {}),
    totales: parseJson(row.totales, {}),
    analisis_ia: parseJson(row.analisis_ia, null),
    ejecucion_ia_id: row.ejecucion_ia_id ? Number(row.ejecucion_ia_id) : null,
  }
}

function buildSectionSummaries(stats) {
  const routes = stats.ocupacionRutas ?? []
  const totalAsignados = routes.reduce((sum, r) => sum + r.asignados, 0)
  const totalCapacidad = routes.reduce((sum, r) => sum + r.capacidad, 0)
  const ocupacionGlobalPct = totalCapacidad > 0 ? Math.round((totalAsignados / totalCapacidad) * 100) : 0

  const daily = stats.actividadDiaria ?? []
  const bio = stats.biometria ?? { totalEstudiantes: 0, conFacial: 0, conHuella: 0, sinBiometria: 0 }
  const enrolados = Math.max(0, bio.totalEstudiantes - bio.sinBiometria)
  const coberturaPct = bio.totalEstudiantes > 0 ? Math.round((enrolados / bio.totalEstudiantes) * 100) : 0

  const mensualidades = stats.mensualidades ?? []
  const montoTotalColones = mensualidades.reduce((sum, m) => sum + m.montoColones, 0)
  const recibosTotal = mensualidades.reduce((sum, m) => sum + m.total, 0)
  const usuariosTotal = (stats.usuariosPorRol ?? []).reduce((sum, u) => sum + u.total, 0)

  return {
    resumen_actividad: {
      recorridosTotal: stats.totales?.recorridosTotal ?? 0,
      recorridosActivos: stats.totales?.recorridosActivos ?? 0,
      abordajesConfirmados: stats.totales?.abordajesConfirmados ?? 0,
      ausenciasActivas: stats.totales?.ausenciasActivas ?? 0,
      diasAnalizados: daily.length,
      serieDiaria: daily,
    },
    resumen_flota: {
      rutasTotal: routes.length,
      estudiantesAsignados: totalAsignados,
      capacidadTotal: totalCapacidad,
      ocupacionGlobalPct,
      rutas: routes,
    },
    resumen_biometria: {
      ...bio,
      enrolados,
      coberturaPct,
      metodosAbordaje: stats.metodosAbordaje ?? [],
    },
    resumen_finanzas: {
      recibosTotal,
      montoTotalColones,
      mensualidades,
      usuariosTotal,
      usuariosPorRol: stats.usuariosPorRol ?? [],
    },
    totales: {
      ...(stats.totales ?? {}),
      ocupacionGlobalPct,
      coberturaBiometricaPct: coberturaPct,
      montoTotalColones,
      usuariosTotal,
    },
  }
}

export async function generateOperationalReport(actorId = null, origen = 'automatico_24h') {
  const validOrigin = ['automatico_24h', 'manual', 'workflow_n8n'].includes(origen) ? origen : 'manual'
  const stats = await adminAnalytics()
  const sections = buildSectionSummaries(stats)
  const { ejecucionId, analisis } = await runReport24hAgent(actorId, sections)
  const fechaCorte = dateCR()
  const stamp = nowIso()

  return authTransaction(async tx => {
    await write(`INSERT INTO reportes_operativos
      (fecha_corte, periodo_horas, origen, generado_por, generado_en,
       resumen_actividad, resumen_flota, resumen_biometria, resumen_finanzas, totales, analisis_ia, ejecucion_ia_id)
      VALUES ($fechaCorte, $periodo, $origen, $actor, $stamp,
       $actividad, $flota, $biometria, $finanzas, $totales, $analisisIa, $ejecucionIaId)
      ON DUPLICATE KEY UPDATE
        origen=VALUES(origen),
        generado_por=VALUES(generado_por),
        generado_en=VALUES(generado_en),
        resumen_actividad=VALUES(resumen_actividad),
        resumen_flota=VALUES(resumen_flota),
        resumen_biometria=VALUES(resumen_biometria),
        resumen_finanzas=VALUES(resumen_finanzas),
        totales=VALUES(totales),
        analisis_ia=VALUES(analisis_ia),
        ejecucion_ia_id=VALUES(ejecucion_ia_id)`,
    {
      fechaCorte,
      periodo: REPORT_INTERVAL_HOURS,
      origen: validOrigin,
      actor: actorId,
      stamp,
      actividad: JSON.stringify(sections.resumen_actividad),
      flota: JSON.stringify(sections.resumen_flota),
      biometria: JSON.stringify(sections.resumen_biometria),
      finanzas: JSON.stringify(sections.resumen_finanzas),
      totales: JSON.stringify(sections.totales),
      analisisIa: JSON.stringify(analisis),
      ejecucionIaId: ejecucionId,
    }, tx)

    const [saved] = await select('SELECT * FROM reportes_operativos WHERE fecha_corte=$fechaCorte LIMIT 1', { fechaCorte }, tx)
    await audit(actorId, 'reporte_24h_generado', 'reportes_operativos', String(saved?.id ?? fechaCorte), tx)
    return hydrateReport(saved)
  })
}

export async function ensureScheduled24hReport() {
  const [latest] = await select('SELECT * FROM reportes_operativos ORDER BY fecha_corte DESC, id DESC LIMIT 1')
  const today = dateCR()
  if (!latest) return generateOperationalReport(null, 'automatico_24h')
  const ageMs = Date.now() - Date.parse(latest.generado_en)
  if (!latest.analisis_ia || latest.fecha_corte < today || !Number.isFinite(ageMs) || ageMs >= REPORT_INTERVAL_MS) {
    return generateOperationalReport(null, 'automatico_24h')
  }
  return hydrateReport(latest)
}

export async function listOperationalReports(limit = 30) {
  await ensureScheduled24hReport()
  const rows = await select('SELECT * FROM reportes_operativos ORDER BY fecha_corte DESC, id DESC LIMIT ' + Math.max(1, Math.min(90, Number(limit) || 30)))
  const historial = rows.map(hydrateReport)
  const ultimoReporte = historial[0] ?? null
  return {
    intervaloHoras: REPORT_INTERVAL_HOURS,
    ultimoReporte,
    proximoCorteEn: ultimoReporte?.proximo_corte_en ?? null,
    historial,
  }
}

function csvEscape(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function toCsv(rows) {
  return '\uFEFF' + rows.map(row => row.map(csvEscape).join(',')).join('\r\n') + '\r\n'
}

export async function buildOperationalReportCsv(reportId, seccion = 'general') {
  const allowed = new Set(['general', 'actividad', 'flota', 'biometria', 'finanzas'])
  if (!allowed.has(seccion)) {
    throw new HttpError(400, 'seccion_invalida', 'Sección de reporte no válida.')
  }
  const [row] = await select('SELECT * FROM reportes_operativos WHERE id=$id LIMIT 1', { id: reportId })
  if (!row) throw new HttpError(404, 'recurso_no_encontrado', 'Reporte 24h no encontrado.')
  const rep = hydrateReport(row)
  const lines = [
    ['RutaSegura CR', `Reporte Operativo 24h (${seccion})`, `Corte: ${rep.fecha_corte}`, `Generado: ${rep.generado_en}`, `Origen: ${rep.origen}`],
    ...(rep.analisis_ia?.resumen_ejecutivo
      ? [[`Agente (${rep.analisis_ia.agente_nombre || 'Agente Reportes 24 h'} · ${rep.analisis_ia.modelo || 'local'})`, rep.analisis_ia.resumen_ejecutivo]]
      : []),
    [],
  ]

  if (seccion === 'general' || seccion === 'actividad') {
    lines.push(['SECCION: ACTIVIDAD DIARIA'])
    lines.push(['Fecha', 'Recorridos', 'Pasajeros programados', 'Abordajes confirmados', 'No abordo'])
    const serie = rep.resumen_actividad.serieDiaria ?? []
    if (serie.length === 0) lines.push(['Sin recorridos registrados', 0, 0, 0, 0])
    for (const d of serie) lines.push([d.fecha, d.recorridos, d.pasajeros, d.confirmados, d.noAbordo])
    lines.push([])
  }

  if (seccion === 'general' || seccion === 'flota') {
    lines.push(['SECCION: OCUPACION DE FLOTA'])
    lines.push(['Ruta', 'Placa', 'Jornada', 'Estudiantes asignados', 'Capacidad maxima', 'Cupos disponibles', 'Ocupacion %'])
    const rutas = rep.resumen_flota.rutas ?? []
    if (rutas.length === 0) lines.push(['Sin rutas registradas', '', '', 0, 0, 0, '0%'])
    for (const r of rutas) lines.push([r.nombre, r.placa, r.jornada, r.asignados, r.capacidad, r.disponibles, `${r.ocupacionPct}%`])
    lines.push([])
  }

  if (seccion === 'general' || seccion === 'biometria') {
    lines.push(['SECCION: SEGURIDAD BIOMETRICA Y VERIFICACION'])
    lines.push(['Indicador', 'Valor'])
    lines.push(['Total estudiantes activos', rep.resumen_biometria.totalEstudiantes ?? 0])
    lines.push(['Con biometria facial 128-D', rep.resumen_biometria.conFacial ?? 0])
    lines.push(['Con huella dactilar WebAuthn', rep.resumen_biometria.conHuella ?? 0])
    lines.push(['Pendientes de enrolar', rep.resumen_biometria.sinBiometria ?? 0])
    lines.push(['Cobertura biometrica %', `${rep.resumen_biometria.coberturaPct ?? 0}%`])
    lines.push([])
    lines.push(['Metodo de verificacion', 'Abordajes confirmados'])
    const metodos = rep.resumen_biometria.metodosAbordaje ?? []
    if (metodos.length === 0) lines.push(['Sin abordajes confirmados', 0])
    for (const m of metodos) lines.push([m.metodo, m.total])
    lines.push([])
  }

  if (seccion === 'general' || seccion === 'finanzas') {
    lines.push(['SECCION: COBRO Y COMUNIDAD'])
    lines.push(['Estado mensualidad', 'Cantidad recibos', 'Monto CRC'])
    const pagos = rep.resumen_finanzas.mensualidades ?? []
    if (pagos.length === 0) lines.push(['Sin mensualidades', 0, 0])
    for (const p of pagos) lines.push([p.estado, p.total, p.montoColones])
    lines.push([])
    lines.push(['Rol de usuario activo', 'Cuentas'])
    for (const u of rep.resumen_finanzas.usuariosPorRol ?? []) lines.push([u.rol, u.total])
  }

  return {
    filename: `rutasegura-reporte-24h-${seccion}-${rep.fecha_corte}.csv`,
    csv: toCsv(lines),
  }
}

async function queryUpcomingBillings(ventanaDias = 7) {
  const rows = await select(`SELECT m.id, m.estudiante_id, m.responsable_id,
    e.nombre AS estudiante, u.nombre AS responsable, u.correo,
    m.periodo, m.vence_el, m.monto_centimos, m.estado,
    DATEDIFF(STR_TO_DATE(m.vence_el, '%Y-%m-%d'), DATE(UTC_TIMESTAMP() - INTERVAL 6 HOUR)) AS dias_restantes
    FROM estado_mensualidades m
    JOIN estudiantes e ON e.id = m.estudiante_id
    JOIN usuarios u ON u.id = m.responsable_id
    WHERE m.estado <> 'pagado'
      AND e.anonimizado_en IS NULL
      AND DATEDIFF(STR_TO_DATE(m.vence_el, '%Y-%m-%d'), DATE(UTC_TIMESTAMP() - INTERVAL 6 HOUR)) <= $dias
    ORDER BY m.vence_el ASC, m.id ASC
    LIMIT 100`, { dias: ventanaDias })

  return rows.map(r => {
    const diasRestantes = Number(r.dias_restantes)
    const urgencia = diasRestantes < 0 ? 'vencida' : diasRestantes === 0 ? 'hoy' : 'por_vencer'
    return {
      id: Number(r.id),
      estudiante_id: Number(r.estudiante_id),
      responsable_id: Number(r.responsable_id),
      estudiante: r.estudiante,
      responsable: r.responsable,
      correo: r.correo,
      periodo: r.periodo,
      vence_el: r.vence_el,
      monto_colones: Math.round(Number(r.monto_centimos || 0) / 100),
      estado: r.estado,
      dias_restantes: diasRestantes,
      urgencia,
    }
  })
}

async function dispatchAutomaticReminders(items, periodoMes) {
  const stamp = nowIso()
  let sentCount = 0
  const enriched = []
  for (const item of items) {
    const key = `recordatorio_pago:${item.id}:${periodoMes}`
    let alreadySent = false
    try {
      const [exists] = await select('SELECT id FROM notificaciones WHERE clave_idempotencia=$key LIMIT 1', { key })
      alreadySent = Boolean(exists)
      if (!alreadySent && item.responsable_id) {
        await write(`INSERT IGNORE INTO notificaciones(destinatario_id,abordaje_id,solicitud_id,clave_idempotencia,tipo,estado,intentos,creado_en,enviado_en)
          VALUES ($destinatario,NULL,NULL,$key,'recordatorio_vencimiento','enviada',1,$stamp,$stamp)`,
        { destinatario: item.responsable_id, key, stamp })
        if (item.correo && process.env.MAIL_WEBHOOK_URL && process.env.MAIL_WEBHOOK_SECRET) {
          await sendMail({
            tipo: 'recordatorio_vencimiento',
            para: item.correo,
            idempotencia: key,
            estudiante: item.estudiante,
            vence_el: item.vence_el,
            monto_colones: item.monto_colones,
          }).catch(() => {})
        }
      }
      sentCount += 1
      enriched.push({ ...item, recordatorio_enviado: true })
    } catch {
      enriched.push({ ...item, recordatorio_enviado: alreadySent })
    }
  }
  return { enriched, sentCount }
}

function hydrateExpiryReport(row, liveItems = null) {
  if (!row) return null
  const detalle = liveItems ?? parseJson(row.detalle, [])
  return {
    id: Number(row.id),
    fecha_corte: row.fecha_corte,
    periodo_mes: String(row.fecha_corte || '').slice(0, 7),
    frecuencia: 'mensual',
    ventana_dias: Number(row.ventana_dias || 30),
    generado_en: row.generado_en,
    proximo_corte_en: nextMonthCutIso(row.fecha_corte),
    ejecucion_ia_id: row.ejecucion_ia_id ? Number(row.ejecucion_ia_id) : null,
    agente: 'vigilante_vencimientos',
    agente_nombre: 'Agente Automático de Vencimientos',
    modelo: row.modelo || 'motor-analitico-local',
    estado_ia: row.estado_ia || 'ok',
    resumen_ia: row.resumen_ia,
    total_por_vencer: Number(row.total_por_vencer || 0),
    total_vencidas: Number(row.total_vencidas || 0),
    monto_riesgo_colones: Number(row.monto_riesgo_colones || 0),
    recordatorios_enviados: detalle.filter(item => item.recordatorio_enviado).length,
    mensualidades: detalle,
  }
}

export async function generateAutomaticExpiryReport(ventanaDias = 30) {
  const dias = Math.max(1, Math.min(30, Number(ventanaDias) || 30))
  const fechaCorte = `${monthCR()}-01`
  const rawItems = await queryUpcomingBillings(dias)
  const { enriched: items, sentCount } = await dispatchAutomaticReminders(rawItems, monthCR())
  const vencidas = items.filter(i => i.urgencia === 'vencida').length
  const vencenHoy = items.filter(i => i.urgencia === 'hoy').length
  const porVencer = items.filter(i => i.urgencia === 'por_vencer').length + vencenHoy
  const montoRiesgo = items.reduce((sum, i) => sum + i.monto_colones, 0)

  const ai = await runExpiryAgentSummary({
    ventana_dias: dias,
    total_en_alerta: items.length,
    vencidas,
    vencen_hoy: vencenHoy,
    por_vencer: items.filter(i => i.urgencia === 'por_vencer').length,
    monto_riesgo_colones: montoRiesgo,
    recordatorios_enviados: sentCount,
  })

  const stamp = nowIso()

  return authTransaction(async tx => {
    await write(`INSERT INTO reportes_vencimientos
      (fecha_corte, ventana_dias, generado_en, ejecucion_ia_id, resumen_ia, modelo, estado_ia,
       total_por_vencer, total_vencidas, monto_riesgo_colones, detalle)
      VALUES ($fechaCorte, $dias, $stamp, $ejecucionId, $resumenIa, $modelo, $estadoIa,
       $porVencer, $vencidas, $montoRiesgo, $detalle)
      ON DUPLICATE KEY UPDATE
        ventana_dias=VALUES(ventana_dias),
        generado_en=VALUES(generado_en),
        ejecucion_ia_id=VALUES(ejecucion_ia_id),
        resumen_ia=VALUES(resumen_ia),
        modelo=VALUES(modelo),
        estado_ia=VALUES(estado_ia),
        total_por_vencer=VALUES(total_por_vencer),
        total_vencidas=VALUES(total_vencidas),
        monto_riesgo_colones=VALUES(monto_riesgo_colones),
        detalle=VALUES(detalle)`,
    {
      fechaCorte,
      dias,
      stamp,
      ejecucionId: ai.ejecucionId,
      resumenIa: ai.resumen_ia,
      modelo: ai.modelo,
      estadoIa: ai.estado_ia,
      porVencer,
      vencidas,
      montoRiesgo,
      detalle: JSON.stringify(items),
    }, tx)

    const [saved] = await select('SELECT * FROM reportes_vencimientos WHERE fecha_corte=$fechaCorte LIMIT 1', { fechaCorte }, tx)
    await audit(null, 'reporte_vencimientos_auto', 'reportes_vencimientos', String(saved?.id ?? fechaCorte), tx)
    return hydrateExpiryReport(saved, items)
  })
}

export async function getAutomaticExpiryReport(ventanaDias = 30) {
  const dias = Math.max(1, Math.min(30, Number(ventanaDias) || 30))
  const [latest] = await select('SELECT * FROM reportes_vencimientos ORDER BY fecha_corte DESC, id DESC LIMIT 1')
  const currentMonth = monthCR()

  if (!latest || String(latest.fecha_corte || '').slice(0, 7) < currentMonth) {
    return generateAutomaticExpiryReport(dias)
  }
  return hydrateExpiryReport(latest)
}

let schedulerTimer = null

export async function start24hReportScheduler() {
  try {
    await ensureScheduled24hReport()
    await getAutomaticExpiryReport(30)
  } catch (error) {
    console.error('No se pudo inicializar el corte de reporte automático:', error.message)
  }
  if (schedulerTimer) return
  schedulerTimer = setInterval(() => {
    ensureScheduled24hReport().catch(error => {
      console.error('Error en generación automática de reporte 24h:', error.message)
    })
    getAutomaticExpiryReport(30).catch(error => {
      console.error('Error en agente automático mensual de vencimientos:', error.message)
    })
  }, CHECK_INTERVAL_MS)
  schedulerTimer.unref?.()
}
