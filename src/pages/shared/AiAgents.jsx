import { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BookOpen,
  ChevronDown,
  CreditCard,
  House,
  Lock,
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

const operationalCodes = new Set(['ruta_optima', 'aviso_familia', 'incidente_guard'])

const agentMeta = {
  consultor_admin: { Icon: Lock },
  reporte_24h: { Icon: Activity },
  vigilante_vencimientos: { Icon: AlertTriangle },
  ruta_optima: { Icon: Route },
  aviso_familia: { Icon: MessageSquareText },
  incidente_guard: { Icon: AlertTriangle },
  cobro_amable: { Icon: CreditCard },
  normativa_rag: { Icon: BookOpen },
  analista_flota: { Icon: Activity },
  asistente_padre: { Icon: House },
  auditor_privacidad: { Icon: ShieldCheck },
}

function AutonomousAgentCard({ item }) {
  const Icon = agentMeta[item.codigo]?.Icon ?? Sparkles
  const hasDetails = (item.hallazgos?.length > 0) || (item.citas?.length > 0)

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
            <i className="expiry-blink-dot" aria-hidden="true" /> Alerta
          </span>
        ) : (
          <span className={'auto-live-pill auto-live-' + (item.tono || 'teal')}>
            <i aria-hidden="true" /> Activo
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

      {hasDetails && (
        <details className="auto-agent-more">
          <summary>
            <span>Ver detalle automático</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <div className="auto-agent-more-body">
            {item.hallazgos?.length > 0 && (
              <ul className="auto-agent-list">
                {item.hallazgos.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
            )}
            {item.citas?.length > 0 && (
              <div className="auto-agent-citas">
                {item.citas.map(src => (
                  <div key={`${src.documento_id}-${src.localizador}`} className="auto-cita-row">
                    <strong>{src.titulo} · v{src.version}</strong>
                    <span>{src.localizador}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </details>
      )}
    </article>
  )
}

export function AiAgents({ token, mode }) {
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

  const visibleAutonomous = (autonomous ?? []).filter(agent =>
    mode === 'operacion' ? operationalCodes.has(agent.codigo) : !operationalCodes.has(agent.codigo),
  )

  return (
    <div className="ai-layout">
      {error && <Notice error>{error}</Notice>}
      {!autonomous && !error && <Notice>Sincronizando agentes automáticos…</Notice>}

      {visibleAutonomous.length > 0 && (
        <section className="auto-agents-section" aria-label="Agentes automáticos en ejecución">
          <div className="auto-agents-grid">
            {visibleAutonomous.map(item => (
              <AutonomousAgentCard key={item.codigo} item={item} />
            ))}
          </div>
        </section>
      )}

      {autonomous && visibleAutonomous.length === 0 && (
        <Panel title="Sin agentes en esta vista">
          <p className="subtle">Tu rol no tiene agentes asignados en esta sección.</p>
        </Panel>
      )}

      {history?.length > 0 && (
        <details className="auto-history-collapse">
          <summary>
            <span>Bitácora automática de ejecuciones ({history.length})</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="auto-history-body">
            <Table
              headers={['Agente', 'Estado', 'Duración', 'Fecha']}
              rows={history.slice(0, 15).map(item => [
                item.id,
                item.agente_nombre || item.agente,
                <Status tone={item.estado === 'ok' ? 'teal' : item.estado === 'degradado' ? 'gold' : 'red'}>{item.estado}</Status>,
                (item.duracion_ms ?? 0) + ' ms',
                formatDateTime.format(new Date(item.iniciado_en)),
              ])}
            />
          </div>
        </details>
      )}
    </div>
  )
}
