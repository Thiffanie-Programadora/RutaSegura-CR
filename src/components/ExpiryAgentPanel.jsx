import { AlertTriangle, BellRing, CalendarClock, CheckCircle2, Sparkles } from 'lucide-react'
import { Status } from './ui'

const formatColones = value =>
  new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(value || 0)

const formatShortDate = new Intl.DateTimeFormat('es-CR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

const formatMonth = new Intl.DateTimeFormat('es-CR', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

const fmtDate = iso => (iso ? formatShortDate.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`)) : '—')
const fmtPeriod = iso => (iso ? formatMonth.format(new Date(`${iso.slice(0, 10)}T12:00:00Z`)) : '—')

function initialsOf(name) {
  const parts = String(name || 'E').trim().split(/\s+/)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'E'
}

function urgencyLabel(item) {
  if (item.urgencia === 'vencida') {
    const days = Math.abs(item.dias_restantes)
    return [days === 1 ? 'Vencida · 1 día' : `Vencida · ${days} días`, 'red']
  }
  if (item.urgencia === 'hoy') return ['Vence hoy', 'red']
  if (item.dias_restantes === 1) return ['Vence mañana', 'gold']
  return [`En ${item.dias_restantes} días`, 'gold']
}

export function ExpiryAgentPanel({ report }) {
  if (!report) return null

  const items = report.mensualidades ?? []
  const hasAlerts = items.length > 0
  const countText = items.length === 1 ? '1 mensualidad' : `${items.length} mensualidades`

  return (
    <section
      className={'expiry-card' + (hasAlerts ? ' expiry-card-alert expiry-card-blinking' : ' expiry-card-ok')}
      aria-label="Notificación automática mensual de mensualidades pendientes"
    >
      <div className="expiry-head">
        <div className="expiry-head-left">
          <span className={'expiry-icon' + (hasAlerts ? ' expiry-icon-alert expiry-icon-blink' : ' expiry-icon-ok')}>
            {hasAlerts ? <BellRing size={20} aria-hidden="true" /> : <CheckCircle2 size={20} aria-hidden="true" />}
          </span>
          <div>
            <div className="expiry-title-row">
              <h3>{hasAlerts ? 'Mensualidades pendientes o por vencer' : 'Mensualidades al día'}</h3>
              {hasAlerts && (
                <span className="expiry-blink-badge" role="status" aria-live="polite">
                  <i className="expiry-blink-dot" aria-hidden="true" />
                  Notificación activa
                </span>
              )}
            </div>
            <p className="expiry-sub">
              Agente autónomo mensual
              {report.proximo_corte_en ? ` · Próxima actualización: ${fmtDate(report.proximo_corte_en)}` : ''}
            </p>
          </div>
        </div>

        <div className="expiry-head-right">
          {hasAlerts && (
            <div className="expiry-total">
              <strong>{formatColones(report.monto_riesgo_colones)}</strong>
              <span>{countText} · {report.recordatorios_enviados ?? 0} aviso(s) enviado(s)</span>
            </div>
          )}
          <Status tone={hasAlerts ? 'gold' : 'teal'}>Automático mensual</Status>
        </div>
      </div>

      <div className="expiry-insight">
        <Sparkles size={15} aria-hidden="true" />
        <p>{report.resumen_ia}</p>
      </div>

      {hasAlerts && (
        <div className="expiry-list">
          {items.map(item => {
            const [badgeText, tone] = urgencyLabel(item)
            return (
              <div key={item.id} className="expiry-row">
                <div className="expiry-student">
                  <span className="expiry-avatar" aria-hidden="true">{initialsOf(item.estudiante)}</span>
                  <div className="expiry-student-info">
                    <strong>{item.estudiante}</strong>
                    <span>{item.responsable}{item.correo ? ` · ${item.correo}` : ''}</span>
                  </div>
                </div>

                <div className="expiry-dates">
                  <span className="expiry-date-chip">
                    <CalendarClock size={14} aria-hidden="true" />
                    Vence {fmtDate(item.vence_el)}
                  </span>
                  <span className="expiry-period">
                    Período {fmtPeriod(item.periodo)}
                    {item.recordatorio_enviado && (
                      <> · <AlertTriangle size={11} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-1px' }} /> Aviso enviado</>
                    )}
                  </span>
                </div>

                <div className="expiry-right">
                  <span className={'expiry-pill-blink status status-' + tone}>
                    <i className="expiry-blink-dot" aria-hidden="true" />
                    {badgeText}
                  </span>
                  <strong className="expiry-amount">{formatColones(item.monto_colones)}</strong>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
