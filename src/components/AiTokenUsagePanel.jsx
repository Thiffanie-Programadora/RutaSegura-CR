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
import { ChevronDown, Coins, Cpu, Sparkles } from 'lucide-react'
import { Panel, Status, Table } from './ui'

const BRAND = {
  navy: '#102841',
  teal: '#0c6b6e',
  emerald: '#1b9b88',
  gold: '#c7ad6e',
}

const intFormat = new Intl.NumberFormat('es-CR')
const crcFormat = new Intl.NumberFormat('es-CR', {
  style: 'currency',
  currency: 'CRC',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="ai-chart-tooltip">
      {label && <strong>{label}</strong>}
      {payload.map(entry => (
        <div key={entry.name} className="ai-tooltip-row">
          <i style={{ background: entry.color || entry.fill }} aria-hidden="true" />
          <span>{entry.name}:</span>
          <b>{intFormat.format(entry.value)}</b>
        </div>
      ))}
    </div>
  )
}

export function AiTokenUsagePanel({ usage }) {
  if (!usage) return null

  const totalTokens = Number(usage.tokens_total || 0)
  const splitData = [
    { name: 'Entrada', value: usage.tokens_entrada || 0, color: BRAND.navy },
    { name: 'Salida', value: usage.tokens_salida || 0, color: BRAND.teal },
  ].filter(item => item.value > 0).map(item => ({
    ...item,
    pct: totalTokens > 0 ? Math.round((item.value / totalTokens) * 100) : 0,
  }))

  const userChartData = (usage.porUsuario ?? []).map(u => ({
    nombre: u.nombre.split(' ').slice(0, 2).join(' '),
    entrada: u.tokens_entrada,
    salida: u.tokens_salida,
    total: u.tokens_total,
  }))

  const trendData = [...(usage.recientes ?? [])]
    .reverse()
    .map((m, idx) => ({
      consulta: `#${idx + 1} · ${m.ruta}`,
      corta: `#${idx + 1}`,
      tokens: m.tokens_total,
      entrada: m.tokens_entrada,
      salida: m.tokens_salida,
    }))

  return (
    <Panel className="ai-token-panel">
      <div className="ai-token-head">
        <div>
          <span className="ai-token-eyebrow">
            <Sparkles size={13} aria-hidden="true" /> CONSUMO Y GASTO GENERAL DE IA DEL SISTEMA
          </span>
          <h2>Resumen general de tokens y colones (Chat + Agentes autónomos)</h2>
        </div>
        <div className="ai-token-badges">
          <Status tone="navy">
            <Cpu size={13} aria-hidden="true" /> {usage.modelo || 'gpt-4o'}
          </Status>
          <Status tone="teal">
            <Coins size={13} aria-hidden="true" /> TC ₡{Math.round(usage.tipo_cambio_crc || 515)}/USD
          </Status>
        </div>
      </div>

      <div className="ai-token-kpis">
        <div className="ai-token-kpi">
          <span>Consumo general · Entrada</span>
          <strong>{intFormat.format(usage.tokens_entrada)}</strong>
          <small>Chat + Agentes del sistema</small>
        </div>
        <div className="ai-token-kpi">
          <span>Consumo general · Salida</span>
          <strong>{intFormat.format(usage.tokens_salida)}</strong>
          <small>Respuestas y resúmenes</small>
        </div>
        <div className="ai-token-kpi">
          <span>Total general de tokens</span>
          <strong>{intFormat.format(usage.tokens_total)}</strong>
          <small>{usage.respuestas_ia} chat · {usage.ejecuciones_autonomas} ejecuciones IA</small>
        </div>
        <div className="ai-token-kpi ai-token-kpi-cost">
          <span>Gasto general en colones</span>
          <strong>{crcFormat.format(usage.costo_crc)}</strong>
          <small>USD ${Number(usage.costo_usd || 0).toFixed(6)}</small>
        </div>
      </div>

      {(splitData.length > 0 || userChartData.length > 0 || trendData.length > 0) && (
        <div className="ai-token-charts-grid">
          <article className="ai-token-chart-card">
            <div className="ai-chart-head">
              <h3>Distribución Entrada vs. Salida</h3>
              <span>100 % = {intFormat.format(totalTokens)}</span>
            </div>
            {splitData.length > 0 ? (
              <div className="ai-chart-box">
                <div className="ai-donut-wrap">
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie
                        data={splitData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={58}
                        outerRadius={84}
                        paddingAngle={4}
                        cornerRadius={6}
                      >
                        {splitData.map(entry => <Cell key={entry.name} fill={entry.color} stroke="none" />)}
                      </Pie>
                      <Tooltip content={<CustomTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="ai-donut-center" aria-hidden="true">
                    <strong>{intFormat.format(totalTokens)}</strong>
                    <small>tokens</small>
                  </div>
                </div>
                <div className="ai-chart-legend">
                  {splitData.map(item => (
                    <span key={item.name}>
                      <i style={{ background: item.color }} aria-hidden="true" />
                      {item.name}: <strong>{intFormat.format(item.value)}</strong> ({item.pct}%)
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="subtle">Sin tokens registrados todavía.</p>
            )}
          </article>

          <article className="ai-token-chart-card">
            <div className="ai-chart-head">
              <h3>Tokens por usuario</h3>
              <div className="ai-chart-legend">
                <span><i style={{ background: BRAND.navy }} aria-hidden="true" /> Entrada</span>
                <span><i style={{ background: BRAND.teal }} aria-hidden="true" /> Salida</span>
              </div>
            </div>
            {userChartData.length > 0 ? (
              <div className="ai-chart-box">
                <ResponsiveContainer width="100%" height={246}>
                  <BarChart data={userChartData} barGap={10} margin={{ top: 24, right: 16, left: -10, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4edf5" vertical={false} />
                    <XAxis dataKey="nombre" tick={{ fontSize: 12, fill: '#334e68', fontWeight: 600 }} axisLine={{ stroke: '#cbd9e6' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#627d98' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(16, 40, 65, 0.04)' }} />
                    <Bar dataKey="entrada" name="Entrada" fill={BRAND.navy} barSize={42} radius={[7, 7, 0, 0]}>
                      <LabelList dataKey="entrada" position="top" style={{ fontSize: 11, fontWeight: 700, fill: BRAND.navy }} />
                    </Bar>
                    <Bar dataKey="salida" name="Salida" fill={BRAND.teal} barSize={42} radius={[7, 7, 0, 0]}>
                      <LabelList dataKey="salida" position="top" style={{ fontSize: 11, fontWeight: 700, fill: BRAND.teal }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="subtle">Sin usuarios con consumo aún.</p>
            )}
          </article>

          <article className="ai-token-chart-card ai-token-chart-wide">
            <div className="ai-chart-head">
              <h3>Consumo por consulta reciente</h3>
              <span>{trendData.length === 1 ? '1 consulta registrada' : `Últimas ${trendData.length} consultas`}</span>
            </div>
            {trendData.length > 0 ? (
              <div className="ai-chart-box">
                <ResponsiveContainer width="100%" height={225}>
                  {trendData.length === 1 ? (
                    <BarChart data={trendData} barGap={8} margin={{ top: 24, right: 20, left: -10, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e4edf5" vertical={false} />
                      <XAxis dataKey="consulta" tick={{ fontSize: 12, fill: '#334e68', fontWeight: 600 }} axisLine={{ stroke: '#cbd9e6' }} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#627d98' }} axisLine={false} tickLine={false} />
                      <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(12, 107, 110, 0.05)' }} />
                      <Bar dataKey="entrada" name="Entrada" fill={BRAND.navy} barSize={46} radius={[7, 7, 0, 0]}>
                        <LabelList dataKey="entrada" position="top" style={{ fontSize: 11, fontWeight: 700, fill: BRAND.navy }} />
                      </Bar>
                      <Bar dataKey="salida" name="Salida" fill={BRAND.teal} barSize={46} radius={[7, 7, 0, 0]}>
                        <LabelList dataKey="salida" position="top" style={{ fontSize: 11, fontWeight: 700, fill: BRAND.teal }} />
                      </Bar>
                      <Bar dataKey="tokens" name="Total tokens" fill={BRAND.emerald} barSize={46} radius={[7, 7, 0, 0]}>
                        <LabelList dataKey="tokens" position="top" style={{ fontSize: 11, fontWeight: 700, fill: BRAND.emerald }} />
                      </Bar>
                    </BarChart>
                  ) : (
                    <AreaChart data={trendData} margin={{ top: 18, right: 20, left: -10, bottom: 4 }}>
                      <defs>
                        <linearGradient id="aiTokensFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={BRAND.teal} stopOpacity={0.28} />
                          <stop offset="95%" stopColor={BRAND.teal} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e4edf5" vertical={false} />
                      <XAxis dataKey="corta" tick={{ fontSize: 12, fill: '#334e68', fontWeight: 600 }} axisLine={{ stroke: '#cbd9e6' }} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#627d98' }} axisLine={false} tickLine={false} />
                      <Tooltip content={<CustomTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="tokens"
                        name="Total tokens"
                        stroke={BRAND.teal}
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: BRAND.teal, stroke: '#fff', strokeWidth: 2 }}
                        activeDot={{ r: 6 }}
                        fill="url(#aiTokensFill)"
                      />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="subtle">Aún no hay consultas recientes.</p>
            )}
          </article>
        </div>
      )}

      {usage.porModulo?.length > 0 && (
        <div className="top-gap">
          <h3>Consumo y gasto general por módulo / agente IA</h3>
          <Table
            headers={['Módulo / Agente IA', 'Ejecuciones', 'Entrada', 'Salida', 'Total tokens', 'USD', 'Gasto (CRC)']}
            rows={usage.porModulo.map(m => [
              m.codigo,
              m.nombre,
              intFormat.format(m.ejecuciones),
              intFormat.format(m.tokens_entrada),
              intFormat.format(m.tokens_salida),
              <strong>{intFormat.format(m.tokens_total)}</strong>,
              `$${Number(m.costo_usd || 0).toFixed(5)}`,
              <strong>{crcFormat.format(m.costo_crc)}</strong>,
            ])}
          />
        </div>
      )}

      {usage.porUsuario?.length > 0 ? (
        <div className="top-gap">
          <h3>Consumo por usuario</h3>
          <Table
            headers={['Usuario', 'Sesiones', 'Entrada', 'Salida', 'Total tokens', 'USD', 'Costo (CRC)']}
            rows={usage.porUsuario.map(u => [
              u.usuario_id,
              `${u.nombre} · ${u.correo}`,
              u.sesiones,
              intFormat.format(u.tokens_entrada),
              intFormat.format(u.tokens_salida),
              <strong>{intFormat.format(u.tokens_total)}</strong>,
              `$${Number(u.costo_usd || 0).toFixed(5)}`,
              <strong>{crcFormat.format(u.costo_crc)}</strong>,
            ])}
          />
        </div>
      ) : (
        <p className="subtle top-gap">
          Todavía no se registra consumo de tokens en el chat de IA. Cuando uses el chat de paradas verás el desglose por usuario aquí.
        </p>
      )}

      {usage.recientes?.length > 0 && (
        <details className="auto-history-collapse top-gap">
          <summary>
            <span>Detalle reciente por consulta ({usage.recientes.length})</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="auto-history-body">
            <Table
              headers={['Usuario', 'Ruta', 'Modelo', 'Entrada / Salida', 'Total', 'Costo (CRC)', 'Fecha']}
              rows={usage.recientes.map(m => [
                m.id,
                m.usuario,
                m.ruta,
                <span className="gov-mono">{m.modelo}</span>,
                `${intFormat.format(m.tokens_entrada)} / ${intFormat.format(m.tokens_salida)}`,
                <strong>{intFormat.format(m.tokens_total)}</strong>,
                <strong>{crcFormat.format(m.costo_crc)}</strong>,
                formatDateTime.format(new Date(m.creado_en)),
              ])}
            />
          </div>
        </details>
      )}
    </Panel>
  )
}
