import { useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, BusFront, Clock, CreditCard, Download, FileSpreadsheet, RefreshCw, ShieldCheck } from 'lucide-react'
import { api } from '../services/api'
import { Notice, Status, Table } from './ui'

const BRAND = {
  navy: '#102841',
  teal: '#0c6b6e',
  emerald: '#1b9b88',
  gold: '#c7ad6e',
  blue: '#2f6b9a',
  slate: '#e3ecf4',
  red: '#c94b4b',
}

const roleMeta = {
  admin: { label: 'Administración', color: BRAND.navy },
  chofer: { label: 'Choferes', color: BRAND.teal },
  encargado: { label: 'Padres / Encargados', color: BRAND.gold },
  auditor: { label: 'Auditoría', color: BRAND.blue },
}

const methodNames = {
  facial: 'Facial 128-D',
  huella: 'Huella WebAuthn',
  manual: 'Manual',
  pin_custodia: 'PIN custodia',
}

const billingMeta = {
  pagado: { label: 'Pagadas', color: BRAND.emerald },
  pendiente: { label: 'Pendientes', color: BRAND.gold },
  vencido: { label: 'Vencidas', color: BRAND.red },
}

const shiftLabel = value => (value === 'manana' ? 'Mañana' : 'Tarde')

const formatColones = value =>
  new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(value || 0)

function shortDate(iso) {
  if (!iso || iso.length < 10) return iso || ''
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

function CustomTooltip({ active, payload, label, formatter }) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tooltip">
      {label && <div className="chart-tooltip-title">{label}</div>}
      <div className="chart-tooltip-rows">
        {payload.map(entry => (
          <div key={entry.dataKey ?? entry.name} className="chart-tooltip-row">
            <span className="chart-dot" style={{ background: entry.color || entry.payload?.color || BRAND.teal }} />
            <span className="chart-tooltip-name">{entry.name}</span>
            <strong className="chart-tooltip-val">
              {formatter ? formatter(entry.value, entry) : entry.value}
            </strong>
          </div>
        ))}
      </div>
    </div>
  )
}

const originLabels = {
  automatico_24h: ['Automático 24 h', 'teal'],
  manual: ['Manual', 'navy'],
  workflow_n8n: ['Workflow n8n', 'gold'],
}

const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})
const fmtDateTime = value => (value ? formatDateTime.format(new Date(value)) : '—')

export function OperationalCharts({ stats, reports, token, onRefresh }) {
  const [bioTab, setBioTab] = useState('cobertura')
  const [financeTab, setFinanceTab] = useState('mensualidades')
  const [showHistory, setShowHistory] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)
  const [reportFeedback, setReportFeedback] = useState(null)

  if (!stats) return null

  const latestReport = reports?.ultimoReporte ?? null
  const reportHistory = reports?.historial ?? []
  const nextCutIso = reports?.proximoCorteEn ?? latestReport?.proximo_corte_en ?? null

  async function triggerReportNow() {
    setReportBusy(true)
    setReportFeedback(null)
    try {
      const res = await api('/operaciones/admin/reportes-24h', {
        token,
        method: 'POST',
        body: { origen: 'manual' },
      })
      setReportFeedback({
        message: `Reporte general de 24 h actualizado para el corte ${res.reporte?.fecha_corte ?? ''}.`,
      })
      onRefresh?.()
    } catch (failure) {
      setReportFeedback({ error: true, message: failure.message })
    } finally {
      setReportBusy(false)
    }
  }

  async function downloadCsv(seccion = 'general', reportId = latestReport?.id) {
    if (!reportId) return
    setReportBusy(true)
    setReportFeedback(null)
    try {
      const response = await fetch(`/api/operaciones/admin/reportes-24h/${reportId}/csv?seccion=${encodeURIComponent(seccion)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) throw new Error('No se pudo descargar el reporte CSV.')
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `rutasegura-reporte-24h-${seccion}-${latestReport?.fecha_corte ?? 'corte'}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch (failure) {
      setReportFeedback({ error: true, message: failure.message })
    } finally {
      setReportBusy(false)
    }
  }

  const totales = stats.totales ?? {}
  const routesData = stats.ocupacionRutas ?? []
  const totalAssigned = routesData.reduce((sum, r) => sum + r.asignados, 0)
  const totalCapacity = routesData.reduce((sum, r) => sum + r.capacidad, 0)
  const globalOccPct = totalCapacity > 0 ? Math.round((totalAssigned / totalCapacity) * 100) : 0

  const dailyData = (stats.actividadDiaria ?? []).map(item => ({
    ...item,
    fechaCorta: shortDate(item.fecha),
  }))

  const bio = stats.biometria ?? { totalEstudiantes: 0, conFacial: 0, conHuella: 0, sinBiometria: 0 }
  const enrolledAny = Math.max(0, bio.totalEstudiantes - bio.sinBiometria)
  const bioPct = bio.totalEstudiantes > 0 ? Math.round((enrolledAny / bio.totalEstudiantes) * 100) : 0

  const bioCoverageList = [
    { name: 'Facial 128-D', value: bio.conFacial, color: BRAND.teal },
    { name: 'Huella WebAuthn', value: bio.conHuella, color: BRAND.emerald },
    { name: 'Pendientes', value: bio.sinBiometria, color: BRAND.slate },
  ]
  const bioCoverageSlices = bioCoverageList.filter(item => item.value > 0)

  const boardingMethodsData = (stats.metodosAbordaje ?? []).map((item, idx) => ({
    name: methodNames[item.metodo] ?? item.metodo,
    value: item.total,
    color: [BRAND.teal, BRAND.emerald, BRAND.navy, BRAND.gold][idx % 4],
  }))
  const totalBoardings = boardingMethodsData.reduce((sum, item) => sum + item.value, 0)

  const billingData = ['pagado', 'pendiente', 'vencido'].map(key => {
    const found = (stats.mensualidades ?? []).find(item => item.estado === key)
    return {
      estado: key,
      name: billingMeta[key].label,
      total: found?.total ?? 0,
      montoColones: found?.montoColones ?? 0,
      color: billingMeta[key].color,
    }
  })
  const totalBilledColones = billingData.reduce((acc, item) => acc + item.montoColones, 0)
  const totalReceipts = billingData.reduce((acc, item) => acc + item.total, 0)

  const rolesData = (stats.usuariosPorRol ?? []).map((item, idx) => ({
    name: roleMeta[item.rol]?.label ?? item.rol,
    total: item.total,
    color: roleMeta[item.rol]?.color ?? [BRAND.navy, BRAND.teal, BRAND.gold, BRAND.blue][idx % 4],
  }))
  const totalUsers = rolesData.reduce((sum, item) => sum + item.total, 0)

  const activeDonutData = bioTab === 'cobertura' ? bioCoverageSlices : boardingMethodsData
  const activeDonutLegend = bioTab === 'cobertura' ? bioCoverageList : boardingMethodsData
  const activeDonutCenterVal = bioTab === 'cobertura' ? `${bioPct}%` : totalBoardings
  const activeDonutCenterSub = bioTab === 'cobertura' ? 'enrolados' : 'confirmados'

  return (
    <section className="charts-section" aria-label="Analítica gráfica del panel operativo">
      <div className="charts-banner">
        <div>
          <div className="charts-live-pill">
            <span className="charts-live-dot" aria-hidden="true" />
            Datos en vivo · Reporte general automático cada 24 h
          </div>
          <h2>Resumen gráfico de operación</h2>
          <p className="subtle charts-schedule-meta">
            <Clock size={14} aria-hidden="true" />
            {latestReport
              ? `Último corte (${latestReport.fecha_corte}): ${fmtDateTime(latestReport.generado_en)} · Próximo corte 24 h: ${fmtDateTime(nextCutIso)}`
              : 'Corte automático programado cada 24 horas en MySQL 8.0.'}
          </p>
        </div>
        <div className="charts-banner-actions">
          <button type="button" className="button button-primary button-sm" disabled={reportBusy} onClick={triggerReportNow}>
            <FileSpreadsheet size={14} aria-hidden="true" />
            {reportBusy ? 'Generando…' : 'Generar corte 24 h'}
          </button>
          {latestReport && (
            <button type="button" className="button button-light button-sm" disabled={reportBusy} onClick={() => downloadCsv('general')}>
              <Download size={14} aria-hidden="true" /> Reporte general (CSV)
            </button>
          )}
          <button type="button" className="button button-light button-sm" onClick={() => setShowHistory(v => !v)}>
            {showHistory ? 'Ocultar historial' : `Historial 24 h (${reportHistory.length})`}
          </button>
          {onRefresh && (
            <button type="button" className="button button-light button-sm" disabled={reportBusy} onClick={onRefresh} aria-label="Actualizar gráficas">
              <RefreshCw size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {reportFeedback && <Notice error={reportFeedback.error}>{reportFeedback.message}</Notice>}

      <div className="charts-grid">
        {/* 1. Tendencia de operación diaria (AreaChart con degradado) */}
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <span className="chart-kicker"><Activity size={14} aria-hidden="true" /> Actividad diaria</span>
              <div className="chart-hero-row">
                <strong className="chart-hero-num">{totales.recorridosTotal ?? 0}</strong>
                <span className="chart-hero-sub">recorridos registrados · {totales.recorridosActivos ?? 0} activo(s)</span>
              </div>
            </div>
            <div className="chart-inline-legend">
              <span><i style={{ background: BRAND.navy }} /> Recorridos</span>
              <span><i style={{ background: BRAND.teal }} /> Pasajeros</span>
              <span><i style={{ background: BRAND.gold }} /> Abordajes</span>
            </div>
          </div>

          {dailyData.length === 0 ? (
            <p className="subtle chart-empty">Aún no hay recorridos registrados.</p>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={235}>
                <AreaChart data={dailyData} margin={{ top: 14, right: 16, left: -18, bottom: 2 }}>
                  <defs>
                    <linearGradient id="gradTrips" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={BRAND.navy} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={BRAND.navy} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradPassengers" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={BRAND.teal} stopOpacity={0.34} />
                      <stop offset="95%" stopColor={BRAND.teal} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" stroke="#e9eff5" vertical={false} />
                  <XAxis dataKey="fechaCorta" tick={{ fill: '#556c82', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#6c8297', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    content={<CustomTooltip />}
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload
                      return row ? `Fecha ${row.fecha}` : ''
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="recorridos"
                    name="Recorridos"
                    stroke={BRAND.navy}
                    strokeWidth={2.5}
                    fill="url(#gradTrips)"
                    dot={{ r: 4, fill: '#fff', stroke: BRAND.navy, strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="pasajeros"
                    name="Pasajeros"
                    stroke={BRAND.teal}
                    strokeWidth={2.5}
                    fill="url(#gradPassengers)"
                    dot={{ r: 4, fill: '#fff', stroke: BRAND.teal, strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="confirmados"
                    name="Abordajes confirmados"
                    stroke={BRAND.gold}
                    strokeWidth={2.2}
                    fill="none"
                    dot={{ r: 3.5, fill: '#fff', stroke: BRAND.gold, strokeWidth: 2 }}
                    activeDot={{ r: 5.5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="chart-card-foot">
            <span>Reporte 24 h · Corte {latestReport?.fecha_corte ?? 'hoy'}</span>
            {latestReport && (
              <button type="button" className="chart-foot-btn" disabled={reportBusy} onClick={() => downloadCsv('actividad')}>
                <Download size={13} aria-hidden="true" /> CSV actividad
              </button>
            )}
          </div>
        </article>
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <span className="chart-kicker"><BusFront size={14} aria-hidden="true" /> Ocupación de flota</span>
              <div className="chart-hero-row">
                <strong className="chart-hero-num">{globalOccPct}%</strong>
                <span className="chart-hero-sub">{totalAssigned} de {totalCapacity} plazas ocupadas</span>
              </div>
            </div>
          </div>

          {routesData.length === 0 ? (
            <p className="subtle chart-empty">Aún no hay rutas registradas.</p>
          ) : (
            <div className="chart-capacity-list">
              {routesData.map(route => (
                <div key={route.id} className="chart-capacity-item">
                  <div className="chart-capacity-top">
                    <div>
                      <strong>{route.nombre}</strong>
                      <span className="chart-capacity-meta">Placa {route.placa} · {shiftLabel(route.jornada)}</span>
                    </div>
                    <div className="chart-capacity-nums">
                      <strong>{route.asignados} / {route.capacidad}</strong>
                      <span>{route.ocupacionPct}%</span>
                    </div>
                  </div>
                  <div className="chart-meter-track" role="img" aria-label={`${route.nombre}: ${route.ocupacionPct}% ocupado`}>
                    <div
                      className="chart-meter-fill"
                      style={{ width: `${Math.max(route.asignados > 0 ? 6 : 0, route.ocupacionPct)}%` }}
                    />
                  </div>
                </div>
              ))}
              <div className="chart-mini-bar-wrap">
                <ResponsiveContainer width="100%" height={110}>
                  <BarChart data={routesData} layout="vertical" margin={{ top: 4, right: 28, left: 4, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradFleetBar" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor={BRAND.navy} />
                        <stop offset="100%" stopColor={BRAND.teal} />
                      </linearGradient>
                    </defs>
                    <XAxis type="number" hide domain={[0, Math.max(1, ...routesData.map(r => r.capacidad))]} />
                    <YAxis type="category" dataKey="nombre" width={76} tick={{ fill: '#3f566d', fontSize: 12, fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      content={<CustomTooltip formatter={(v, e) => `${v} / ${e?.payload?.capacidad ?? 0} estudiantes`} />}
                    />
                    <Bar
                      dataKey="asignados"
                      name="Estudiantes"
                      fill="url(#gradFleetBar)"
                      background={{ fill: '#edf3f8', radius: 8 }}
                      radius={[8, 8, 8, 8]}
                      barSize={16}
                    >
                      <LabelList dataKey="asignados" position="right" fill="#102841" fontSize={12} fontWeight={700} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
          <div className="chart-card-foot">
            <span>Reporte 24 h · Corte {latestReport?.fecha_corte ?? 'hoy'}</span>
            {latestReport && (
              <button type="button" className="chart-foot-btn" disabled={reportBusy} onClick={() => downloadCsv('flota')}>
                <Download size={13} aria-hidden="true" /> CSV flota
              </button>
            )}
          </div>
        </article>

        {/* 3. Biometría y verificación (Donut con KPI central + desglose lateral) */}
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <span className="chart-kicker"><ShieldCheck size={14} aria-hidden="true" /> Seguridad biométrica</span>
              <div className="chart-hero-row">
                <strong className="chart-hero-num">{bioTab === 'cobertura' ? `${bioPct}%` : totalBoardings}</strong>
                <span className="chart-hero-sub">
                  {bioTab === 'cobertura'
                    ? `${enrolledAny} de ${bio.totalEstudiantes} estudiantes enrolados`
                    : 'abordajes verificados'}
                </span>
              </div>
            </div>
            <div className="biometric-tabs" role="tablist">
              <button
                type="button"
                className={'biometric-tab' + (bioTab === 'cobertura' ? ' biometric-tab-active' : '')}
                onClick={() => setBioTab('cobertura')}
              >
                Cobertura
              </button>
              <button
                type="button"
                className={'biometric-tab' + (bioTab === 'metodos' ? ' biometric-tab-active' : '')}
                onClick={() => setBioTab('metodos')}
              >
                Métodos
              </button>
            </div>
          </div>

          {activeDonutData.length === 0 ? (
            <p className="subtle chart-empty">
              {bioTab === 'cobertura'
                ? 'Aún no hay estudiantes registrados.'
                : 'Aún no hay abordajes confirmados en recorridos.'}
            </p>
          ) : (
            <div className="chart-donut-split">
              <div className="chart-donut-ring">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={activeDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={82}
                      paddingAngle={4}
                      cornerRadius={6}
                      stroke="none"
                    >
                      {activeDonutData.map(entry => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="chart-donut-center" aria-hidden="true">
                  <strong>{activeDonutCenterVal}</strong>
                  <span>{activeDonutCenterSub}</span>
                </div>
              </div>

              <div className="chart-breakdown-list">
                {activeDonutLegend.map(item => {
                  const base = bioTab === 'cobertura' ? bio.totalEstudiantes : totalBoardings
                  const pct = base > 0 ? Math.round((item.value / base) * 100) : 0
                  return (
                    <div key={item.name} className="chart-breakdown-row">
                      <span className="chart-breakdown-label">
                        <i className="chart-dot" style={{ background: item.color }} />
                        {item.name}
                      </span>
                      <span className="chart-breakdown-val">
                        <strong>{item.value}</strong>
                        <small>{pct}%</small>
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          <div className="chart-card-foot">
            <span>Reporte 24 h · Corte {latestReport?.fecha_corte ?? 'hoy'}</span>
            {latestReport && (
              <button type="button" className="chart-foot-btn" disabled={reportBusy} onClick={() => downloadCsv('biometria')}>
                <Download size={13} aria-hidden="true" /> CSV biometría
              </button>
            )}
          </div>
        </article>

        {/* 4. Finanzas y usuarios (Resumen ejecutivo + barras horizontales limpias) */}
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <span className="chart-kicker"><CreditCard size={14} aria-hidden="true" /> Cobro y comunidad</span>
              <div className="chart-hero-row">
                <strong className="chart-hero-num">
                  {financeTab === 'mensualidades' ? formatColones(totalBilledColones) : totalUsers}
                </strong>
                <span className="chart-hero-sub">
                  {financeTab === 'mensualidades'
                    ? `${totalReceipts} mensualidad(es) emitidas`
                    : 'cuentas activas en el sistema'}
                </span>
              </div>
            </div>
            <div className="biometric-tabs" role="tablist">
              <button
                type="button"
                className={'biometric-tab' + (financeTab === 'mensualidades' ? ' biometric-tab-active' : '')}
                onClick={() => setFinanceTab('mensualidades')}
              >
                Pagos
              </button>
              <button
                type="button"
                className={'biometric-tab' + (financeTab === 'roles' ? ' biometric-tab-active' : '')}
                onClick={() => setFinanceTab('roles')}
              >
                Usuarios
              </button>
            </div>
          </div>

          {financeTab === 'mensualidades' ? (
            totalReceipts === 0 ? (
              <p className="subtle chart-empty">Aún no hay mensualidades registradas.</p>
            ) : (
              <div className="chart-finance-body">
                <div className="chart-stacked-strip" role="img" aria-label="Proporción de estado de mensualidades">
                  {billingData.filter(b => b.montoColones > 0).map(item => (
                    <div
                      key={item.estado}
                      className="chart-stacked-seg"
                      style={{
                        width: `${Math.max(8, Math.round((item.montoColones / Math.max(1, totalBilledColones)) * 100))}%`,
                        background: item.color,
                      }}
                      title={`${item.name}: ${formatColones(item.montoColones)}`}
                    />
                  ))}
                </div>

                <div className="chart-breakdown-list">
                  {billingData.map(item => (
                    <div key={item.estado} className="chart-breakdown-row">
                      <span className="chart-breakdown-label">
                        <i className="chart-dot" style={{ background: item.color }} />
                        {item.name} ({item.total})
                      </span>
                      <span className="chart-breakdown-val">
                        <strong>{formatColones(item.montoColones)}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : rolesData.length === 0 ? (
            <p className="subtle chart-empty">No hay usuarios activos registrados.</p>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={205}>
                <BarChart data={rolesData} layout="vertical" margin={{ top: 6, right: 32, left: 6, bottom: 4 }}>
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={132} tick={{ fill: '#3f566d', fontSize: 12, fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CustomTooltip formatter={v => `${v} cuenta(s)`} />} />
                  <Bar dataKey="total" name="Cuentas activas" background={{ fill: '#eef4f8', radius: 8 }} radius={[8, 8, 8, 8]} barSize={18}>
                    {rolesData.map(entry => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                    <LabelList dataKey="total" position="right" fill="#102841" fontSize={12} fontWeight={700} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="chart-card-foot">
            <span>Reporte 24 h · Corte {latestReport?.fecha_corte ?? 'hoy'}</span>
            {latestReport && (
              <button type="button" className="chart-foot-btn" disabled={reportBusy} onClick={() => downloadCsv('finanzas')}>
                <Download size={13} aria-hidden="true" /> CSV cobro y usuarios
              </button>
            )}
          </div>
        </article>
      </div>

      {showHistory && (
        <div className="charts-history-card">
          <div className="chart-card-head">
            <div>
              <span className="chart-kicker"><FileSpreadsheet size={14} aria-hidden="true" /> Archivo automático cada 24 horas</span>
              <p className="subtle">Cada corte consolida las 4 gráficas operativas en MySQL 8.0.</p>
            </div>
          </div>
          {reportHistory.length === 0 ? (
            <p className="subtle">Aún no hay cortes almacenados.</p>
          ) : (
            <Table
              headers={['Corte', 'Origen', 'Recorridos', 'Ocupación', 'Biometría', 'Facturado', 'Generado', 'Acción']}
              rows={reportHistory.map(rep => {
                const [originText, tone] = originLabels[rep.origen] ?? [rep.origen, 'navy']
                return [
                  rep.id,
                  rep.fecha_corte,
                  <Status tone={tone}>{originText}</Status>,
                  rep.resumen_actividad?.recorridosTotal ?? 0,
                  `${rep.resumen_flota?.ocupacionGlobalPct ?? 0}%`,
                  `${rep.resumen_biometria?.coberturaPct ?? 0}%`,
                  formatColones(rep.resumen_finanzas?.montoTotalColones ?? 0),
                  fmtDateTime(rep.generado_en),
                  <button
                    type="button"
                    className="button button-light button-sm"
                    disabled={reportBusy}
                    onClick={() => downloadCsv('general', rep.id)}
                  >
                    <Download size={13} aria-hidden="true" /> CSV
                  </button>,
                ]
              })}
            />
          )}
        </div>
      )}
    </section>
  )
}
