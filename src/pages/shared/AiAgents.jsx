import { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BookOpen,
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
  consultor_admin: { Icon: Lock, badge: 'Solo Administración' },
  reporte_24h: { Icon: Activity, badge: 'Reportes cada 24 h' },
  vigilante_vencimientos: { Icon: AlertTriangle, badge: 'Automático cada mes' },
  ruta_optima: { Icon: Route, badge: 'Logística' },
  aviso_familia: { Icon: MessageSquareText, badge: 'Comunicación' },
  incidente_guard: { Icon: AlertTriangle, badge: 'Seguridad vial' },
  cobro_amable: { Icon: CreditCard, badge: 'Finanzas' },
  normativa_rag: { Icon: BookOpen, badge: 'RAG automático con citas' },
  analista_flota: { Icon: Activity, badge: 'Analítica' },
  asistente_padre: { Icon: House, badge: 'Portal familiar' },
  auditor_privacidad: { Icon: ShieldCheck, badge: 'Ley N.º 8968' },
}

function AutonomousAgentCard({ item }) {
  const meta = agentMeta[item.codigo] ?? { Icon: Sparkles, badge: 'Agente autónomo' }
  const Icon = meta.Icon
  return (
    <article className={'auto-agent-card' + (item.parpadear ? ' expiry-card-blinking' : '')}>
      <div className="auto-agent-head">
        <div className="auto-agent-title-wrap">
          <span className={'auto-agent-icon' + (item.parpadear ? ' expiry-icon-alert expiry-icon-blink' : '')}>
            <Icon size={19} aria-hidden="true" />
          </span>
          <div>
            <h3>{item.nombre}</h3>
            <span className="auto-agent-freq">{item.frecuencia}</span>
          </div>
        </div>
        {item.parpadear ? (
          <span className="expiry-blink-badge">
            <i className="expiry-blink-dot" aria-hidden="true" /> Alerta activa
          </span>
        ) : (
          <Status tone={item.tono || 'teal'}>Automático</Status>
        )}
      </div>

      <p className="auto-agent-summary">{item.resumen}</p>

      {item.metricas?.length > 0 && (
        <div className="auto-agent-kpis">
          {item.metricas.map(([label, val]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{val}</strong>
            </div>
          ))}
        </div>
      )}

      {item.hallazgos?.length > 0 && (
        <ul className="auto-agent-list">
          {item.hallazgos.map((h, i) => <li key={i}>{h}</li>)}
        </ul>
      )}

      {item.citas?.length > 0 && (
        <div className="rag-citations top-gap">
          <h4>Fuentes RAG citadas automáticamente ({item.citas.length})</h4>
          <div className="rag-citation-grid">
            {item.citas.map(src => (
              <div key={`${src.documento_id}-${src.localizador}`} className="rag-citation-item">
                <div className="rag-citation-top">
                  <strong>
                    <BookOpen size={14} aria-hidden="true" /> {src.titulo} · v{src.version}
                  </strong>
                  <Status tone="teal">Automático</Status>
                </div>
                <span className="rag-citation-loc">{src.localizador} · {src.emisor}</span>
                <p>{src.contenido}</p>
              </div>
            ))}
          </div>
        </div>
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
      {!autonomous && !error && <Notice>Cargando agentes autónomos en tiempo real…</Notice>}

      {visibleAutonomous.length > 0 && (
        <section className="auto-agents-section" aria-label="Agentes autónomos activos">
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

      <Panel title="Historial automático de ejecuciones de IA">
        {!history && <Notice>Cargando historial de ejecuciones…</Notice>}
        {history?.length === 0 && <p className="subtle">Todavía no se han registrado ejecuciones.</p>}
        {history?.length > 0 && (
          <Table
            headers={['Agente', 'Modelo', 'Estado', 'Duración', 'Fecha']}
            rows={history.map(item => [
              item.id,
              item.agente_nombre || item.agente,
              item.modelo || '—',
              <Status tone={item.estado === 'ok' ? 'teal' : item.estado === 'degradado' ? 'gold' : 'red'}>{item.estado}</Status>,
              (item.duracion_ms ?? 0) + ' ms',
              formatDateTime.format(new Date(item.iniciado_en)),
            ])}
          />
        )}
      </Panel>
    </div>
  )
}
