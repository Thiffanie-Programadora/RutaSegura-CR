import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { adminAnalytics } from '../models/operations.js'
import { audit } from './accounts.js'
import { runReport24hAgent } from './agents.js'

export const REPORT_INTERVAL_HOURS = 24
const REPORT_INTERVAL_MS = REPORT_INTERVAL_HOURS * 60 * 60 * 1000
const CHECK_INTERVAL_MS = 60 * 60 * 1000

const nowIso = () => new Date().toISOString()
const dateCR = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)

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

let schedulerTimer = null

export async function start24hReportScheduler() {
  try {
    await ensureScheduled24hReport()
  } catch (error) {
    console.error('No se pudo inicializar el corte de reporte 24h:', error.message)
  }
  if (schedulerTimer) return
  schedulerTimer = setInterval(() => {
    ensureScheduled24hReport().catch(error => {
      console.error('Error en generación automática de reporte 24h:', error.message)
    })
  }, CHECK_INTERVAL_MS)
  schedulerTimer.unref?.()
}
