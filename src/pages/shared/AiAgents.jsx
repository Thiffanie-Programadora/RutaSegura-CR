import { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  Clock,
  CreditCard,
  MessageSquareText,
  Route,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'

const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})

const agentIcons = {
  vigilante_vencimientos: CreditCard,
  ruta_optima: Route,
  reporte_24h: Activity,
  incidente_guard: AlertTriangle,
  aviso_familia: MessageSquareText,
  auditor_privacidad: ShieldCheck,
}

function AutonomousAgentCard({ item }) {
  const Icon = agentIcons[item.codigo] ?? Sparkles
  const hasDetails = item.hallazgos?.length > 0

  return (
    <article className={'auto-agent-card' + (item.parpadear ? ' expiry-card-blinking' : '')}>
      <div className="auto-agent-head">
        <div className="auto-agent-title-wrap">
          <span className={'auto-agent-icon' + (item.parpadear ? ' expiry-icon-alert expiry-icon-blink' : '')}>
            <Icon size={18} aria-hidden="true" />
          </span>
          <div className="auto-agent-title-text">
            <h3>{item.nombre}</h3>
            <span className="auto-agent-freq">{item.frecuencia}</span>
          </div>
        </div>
        {item.parpadear ? (
          <span className="expiry-blink-badge">
            <i className="expiry-blink-dot" aria-hidden="true" /> Alerta activa
          </span>
        ) : (
          <span className={'auto-live-pill auto-live-' + (item.tono || 'teal')}>
            <i aria-hidden="true" /> Automático
          </span>
        )}
      </div>

      <p className="auto-agent-summary">{item.resumen}</p>

      {item.metricas?.length > 0 && (
        <div className="auto-agent-pills">
          {item.metricas.map(([label, val]) => (
            <span key={label} className="auto-stat-pill">
              <small>{label}</small>
              <strong>{val}</strong>
            </span>
          ))}
        </div>
      )}

      <div className="auto-agent-foot">
        <span className="auto-agent-last">
          <Clock size={13} aria-hidden="true" />
          {item.ultima_ejecucion
            ? `Última acción automática: ${formatDateTime.format(new Date(item.ultima_ejecucion))}`
            : 'Activo en segundo plano'}
        </span>
      </div>

      {hasDetails && (
        <details className="auto-agent-more">
          <summary>
            <span>Ver detalle</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="auto-agent-more-body">
            <ul className="auto-agent-list">
              {item.hallazgos.map((h, i) => <li key={i}>{h}</li>)}
            </ul>
          </div>
        </details>
      )}
    </article>
  )
}

export function AiAgents({ token }) {
  const [autonomous, setAutonomous] = useState(null)
  const [history, setHistory] = useState(null)
  const [tick, setTick] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/ia/autonomos', { token, signal: controller.signal })
      .then(autoRes => {
        if (controller.signal.aborted) return
        setAutonomous(autoRes.agentes ?? [])
        setError('')
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setError(failure.message)
      })
    return () => controller.abort()
  }, [token, tick])

  useEffect(() => {
    const timer = setInterval(() => setTick(v => v + 1), 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    api('/ia/historial', { token, signal: controller.signal })
      .then(rows => {
        if (!controller.signal.aborted) setHistory(rows)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [token, tick])

  return (
    <div className="ai-layout">
      {error && <Notice error>{error}</Notice>}
      {!autonomous && !error && <Notice>Sincronizando agentes automáticos…</Notice>}

      {autonomous?.length > 0 && (
        <section className="auto-agents-section" aria-label="Agentes automáticos en ejecución">
          <div className="auto-agents-grid">
            {autonomous.map(item => (
              <AutonomousAgentCard key={item.codigo} item={item} />
            ))}
          </div>
        </section>
      )}

      {autonomous?.length === 0 && (
        <Panel title="Sin agentes asignados">
          <p className="subtle">Tu rol no tiene agentes automáticos asignados.</p>
        </Panel>
      )}

      {history?.length > 0 && (
        <details className="auto-history-collapse">
          <summary>
            <span>Historial de acciones automáticas ejecutadas ({history.length})</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="auto-history-body">
            <Table
              headers={['Agente', 'Acción ejecutada', 'Estado', 'Fecha']}
              rows={history.slice(0, 15).map(item => [
                item.id,
                item.agente_nombre || item.agente,
                item.salida_anonimizada || 'Ejecución automática completada',
                <Status tone={item.estado === 'ok' ? 'teal' : item.estado === 'degradado' ? 'gold' : 'red'}>{item.estado}</Status>,
                formatDateTime.format(new Date(item.iniciado_en)),
              ])}
            />
          </div>
        </details>
      )}
    </div>
  )
}
