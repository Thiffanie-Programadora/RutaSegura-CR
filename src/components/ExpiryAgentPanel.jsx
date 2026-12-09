import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, CreditCard, Sparkles } from 'lucide-react'
import { Status, Table } from './ui'

const formatColones = value =>
  new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(value || 0)

const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})
const fmtDateTime = value => (value ? formatDateTime.format(new Date(value)) : '—')

function urgencyBadge(item) {
  if (item.urgencia === 'vencida') {
    const days = Math.abs(item.dias_restantes)
    return <Status tone="red">{days === 1 ? 'Vencida hace 1 día' : `Vencida hace ${days} días`}</Status>
  }
  if (item.urgencia === 'hoy') {
    return <Status tone="red">Vence hoy</Status>
  }
  return (
    <Status tone="gold">
      {item.dias_restantes === 1 ? 'Vence mañana (1 día)' : `Vence en ${item.dias_restantes} días`}
    </Status>
  )
}

export function ExpiryAgentPanel({ report }) {
  if (!report) return null

  const items = report.mensualidades ?? []
  const hasAlerts = items.length > 0

  return (
    <section
      className={'expiry-agent-card' + (hasAlerts ? ' expiry-agent-alert' : ' expiry-agent-ok')}
      aria-label="Reporte automático de mensualidades por vencer"
    >
      <div className="expiry-agent-head">
        <div>
          <span className="expiry-agent-kicker">
            <Sparkles size={14} aria-hidden="true" />
            {report.agente_nombre || 'Agente Automático de Vencimientos'} · Generado automáticamente
          </span>
          <h3>
            {hasAlerts ? (
              <>
                <AlertTriangle size={18} aria-hidden="true" />
                Mensualidades por vencer o vencidas (próximos {report.ventana_dias} días)
              </>
            ) : (
              <>
                <CheckCircle2 size={18} aria-hidden="true" />
                Mensualidades al día (próximos {report.ventana_dias} días)
              </>
            )}
          </h3>
        </div>
        <div className="expiry-agent-meta">
          <Status tone={hasAlerts ? 'gold' : 'teal'}>
            {hasAlerts ? `${items.length} en seguimiento · ${formatColones(report.monto_riesgo_colones)}` : 'Sin vencimientos próximos'}
          </Status>
          <span className="expiry-agent-stamp">
            Actualizado: {fmtDateTime(report.generado_en)}
            {report.ejecucion_ia_id ? ` · Ejecución #${report.ejecucion_ia_id}` : ''}
          </span>
        </div>
      </div>

      <p className="expiry-agent-summary">{report.resumen_ia}</p>

      {hasAlerts && (
        <div className="expiry-agent-table">
          <Table
            headers={['Estudiante', 'Padre / Encargado', 'Período', 'Vence el', 'Estado', 'Monto']}
            rows={items.map(item => [
              item.id,
              item.estudiante,
              `${item.responsable}${item.correo ? ' · ' + item.correo : ''}`,
              item.periodo,
              item.vence_el,
              urgencyBadge(item),
              <strong>{formatColones(item.monto_colones)}</strong>,
            ])}
          />
          <div className="expiry-agent-foot">
            <span className="subtle">
              Monitoreo continuo automático: se actualiza solo cuando cambia cualquier mensualidad o cada 24 h.
            </span>
            <Link className="button button-light button-sm" to="/admin/pagos">
              <CreditCard size={14} aria-hidden="true" /> Gestionar mensualidades
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
