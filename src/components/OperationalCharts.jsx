import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Activity, BusFront, CreditCard, RefreshCw, ShieldCheck } from 'lucide-react'

const BRAND = {
  navy: '#102841',
  teal: '#0c6b6e',
  emerald: '#1b9b88',
  gold: '#c7ad6e',
  slate: '#d5e2ec',
  red: '#c94b4b',
  blue: '#2f6b9a',
}

const roleNames = {
  admin: 'Administración',
  chofer: 'Choferes',
  encargado: 'Padres / Encargados',
  auditor: 'Auditoría',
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

const formatColones = value =>
  new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(value || 0)

function shortDate(iso) {
  if (!iso || iso.length < 10) return iso || ''
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

const tooltipStyle = {
  borderRadius: '10px',
  border: '1px solid #d9e4ee',
  boxShadow: '0 8px 24px rgba(16, 40, 65, 0.12)',
  fontSize: '0.84rem',
}

export function OperationalCharts({ stats, onRefresh }) {
  const [bioTab, setBioTab] = useState('cobertura')
  const [financeTab, setFinanceTab] = useState('mensualidades')

  if (!stats) return null

  const routesData = stats.ocupacionRutas ?? []
  const dailyData = (stats.actividadDiaria ?? []).map(item => ({
    ...item,
    fechaCorta: shortDate(item.fecha),
  }))

  const bio = stats.biometria ?? { totalEstudiantes: 0, conFacial: 0, conHuella: 0, sinBiometria: 0 }
  const enrolledAny = Math.max(0, bio.totalEstudiantes - bio.sinBiometria)
  const bioPct = bio.totalEstudiantes > 0 ? Math.round((enrolledAny / bio.totalEstudiantes) * 100) : 0

  const bioCoverageData = [
    { name: 'Facial 128-D', value: bio.conFacial, color: BRAND.teal },
    { name: 'Huella dactilar', value: bio.conHuella, color: BRAND.emerald },
    { name: 'Sin biometría', value: bio.sinBiometria, color: BRAND.slate },
  ].filter(item => item.value > 0)

  const boardingMethodsData = (stats.metodosAbordaje ?? []).map((item, idx) => ({
    name: methodNames[item.metodo] ?? item.metodo,
    value: item.total,
    color: [BRAND.teal, BRAND.emerald, BRAND.navy, BRAND.gold][idx % 4],
  }))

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
  const billingActiveSlices = billingData.filter(item => item.total > 0)
  const totalBilledColones = billingData.reduce((acc, item) => acc + item.montoColones, 0)

  const rolesData = (stats.usuariosPorRol ?? []).map((item, idx) => ({
    name: roleNames[item.rol] ?? item.rol,
    total: item.total,
    color: [BRAND.navy, BRAND.teal, BRAND.gold, BRAND.blue][idx % 4],
  }))

  return (
    <section className="charts-section" aria-label="Gráficas del panel operativo">
      <div className="charts-section-head">
        <div>
          <h2>Analítica operativa en vivo</h2>
          <p className="subtle">Datos consultados en tiempo real desde MySQL 8.0.</p>
        </div>
        {onRefresh && (
          <button type="button" className="button button-light button-sm" onClick={onRefresh}>
            <RefreshCw size={14} aria-hidden="true" /> Actualizar gráficas
          </button>
        )}
      </div>

      <div className="charts-grid">
        {/* 1. Ocupación por ruta */}
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3><BusFront size={16} aria-hidden="true" /> Ocupación por ruta y microbús</h3>
              <p className="subtle">Estudiantes inscritos frente a cupos disponibles por unidad.</p>
            </div>
          </div>
          {routesData.length === 0 ? (
            <p className="subtle chart-empty">Aún no hay rutas registradas.</p>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={routesData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5edf4" vertical={false} />
                  <XAxis dataKey="nombre" tick={{ fill: '#3f566d', fontSize: 12 }} axisLine={{ stroke: '#d9e4ee' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#5b7288', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value, name) => [value, name]}
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload
                      return row ? `${row.nombre} · Placa ${row.placa} (${row.ocupacionPct}% ocupado)` : ''
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                  <Bar dataKey="asignados" name="Estudiantes asignados" stackId="cupo" fill={BRAND.teal} radius={[0, 0, 0, 0]} maxBarSize={46} />
                  <Bar dataKey="disponibles" name="Cupos disponibles" stackId="cupo" fill={BRAND.slate} radius={[6, 6, 0, 0]} maxBarSize={46} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        {/* 2. Actividad operativa por fecha */}
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3><Activity size={16} aria-hidden="true" /> Recorridos y pasajeros por fecha</h3>
              <p className="subtle">Evolución de viajes registrados, pasajeros programados y abordajes.</p>
            </div>
          </div>
          {dailyData.length === 0 ? (
            <p className="subtle chart-empty">Aún no hay recorridos registrados.</p>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={dailyData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5edf4" vertical={false} />
                  <XAxis dataKey="fechaCorta" tick={{ fill: '#3f566d', fontSize: 12 }} axisLine={{ stroke: '#d9e4ee' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#5b7288', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload
                      return row ? `Fecha ${row.fecha}` : ''
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                  <Bar dataKey="recorridos" name="Recorridos" fill={BRAND.navy} radius={[5, 5, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="pasajeros" name="Pasajeros" fill={BRAND.gold} radius={[5, 5, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="confirmados" name="Abordajes OK" fill={BRAND.emerald} radius={[5, 5, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        {/* 3. Cobertura biométrica y métodos de abordaje */}
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3><ShieldCheck size={16} aria-hidden="true" /> Biometría y verificación</h3>
              <p className="subtle">
                {bioTab === 'cobertura'
                  ? `${bioPct}% de estudiantes con biometría activa (${enrolledAny} de ${bio.totalEstudiantes}).`
                  : 'Distribución de abordajes confirmados según método.'}
              </p>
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

          {bioTab === 'cobertura' ? (
            bioCoverageData.length === 0 ? (
              <p className="subtle chart-empty">Sin estudiantes registrados todavía.</p>
            ) : (
              <div className="chart-donut-wrap">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie
                      data={bioCoverageData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="48%"
                      innerRadius={58}
                      outerRadius={86}
                      paddingAngle={3}
                    >
                      {bioCoverageData.map(entry => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )
          ) : boardingMethodsData.length === 0 ? (
            <p className="subtle chart-empty">Aún no se han confirmado abordajes en recorridos.</p>
          ) : (
            <div className="chart-donut-wrap">
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={boardingMethodsData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={58}
                    outerRadius={86}
                    paddingAngle={3}
                  >
                    {boardingMethodsData.map(entry => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '0.8rem' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        {/* 4. Mensualidades y cuentas activas */}
        <article className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3><CreditCard size={16} aria-hidden="true" /> Cobro y usuarios del sistema</h3>
              <p className="subtle">
                {financeTab === 'mensualidades'
                  ? `Facturación registrada: ${formatColones(totalBilledColones)}.`
                  : 'Cuentas activas distribuidas por perfil.'}
              </p>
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
            billingActiveSlices.length === 0 ? (
              <p className="subtle chart-empty">Aún no hay mensualidades registradas.</p>
            ) : (
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={billingData} margin={{ top: 8, right: 12, left: 6, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5edf4" vertical={false} />
                    <XAxis dataKey="name" tick={{ fill: '#3f566d', fontSize: 12 }} axisLine={{ stroke: '#d9e4ee' }} tickLine={false} />
                    <YAxis tick={{ fill: '#5b7288', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={v => `₡${Math.round(v / 1000)}k`} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value, _name, item) => [
                        `${formatColones(value)} (${item?.payload?.total ?? 0} recibo(s))`,
                        'Monto',
                      ]}
                    />
                    <Bar dataKey="montoColones" name="Monto (CRC)" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {billingData.map(entry => (
                        <Cell key={entry.estado} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )
          ) : rolesData.length === 0 ? (
            <p className="subtle chart-empty">No hay usuarios activos registrados.</p>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={rolesData} layout="vertical" margin={{ top: 8, right: 18, left: 16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5edf4" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#5b7288', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={125} tick={{ fill: '#3f566d', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} formatter={value => [`${value} cuenta(s)`, 'Activos']} />
                  <Bar dataKey="total" name="Cuentas activas" radius={[0, 6, 6, 0]} maxBarSize={28}>
                    {rolesData.map(entry => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </div>
    </section>
  )
}
