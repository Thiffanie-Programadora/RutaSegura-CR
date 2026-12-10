import { useEffect, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CreditCard,
  FilePlus2,
  House,
  Loader2,
  Lock,
  MessageSquareText,
  Route,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'

const formatDateTime = new Intl.DateTimeFormat('es-CR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Costa_Rica' })

const operationalCodes = new Set(['ruta_optima', 'aviso_familia', 'incidente_guard'])
const interactiveQaCodes = new Set(['consultor_admin', 'normativa_rag'])

const agentMeta = {
  consultor_admin: { Icon: Lock, badge: 'Solo Administración', description: 'Consultor interno exclusivo para preguntar por choferes, padres de familia, estudiantes, recorridos, ausencias y pagos en vivo.' },
  reporte_24h: { Icon: Activity, badge: 'Reportes cada 24 h', description: 'Genera automáticamente cada 24 horas el reporte ejecutivo de las 4 gráficas del Panel operativo (actividad, flota, biometría y cobro).' },
  vigilante_vencimientos: { Icon: AlertTriangle, badge: 'Automático cada mes', description: 'Detecta automáticamente cada mes las mensualidades vencidas o por vencer, notifica parpadeando en el Panel operativo y envía recordatorios.' },
  ruta_optima: { Icon: Route, badge: 'Logística', description: 'Sugiere priorización de paradas y cupos disponibles sin exponer datos de estudiantes.' },
  aviso_familia: { Icon: MessageSquareText, badge: 'Comunicación', description: 'Redacta borradores breves y cordiales para notificar eventos en ruta a las familias.' },
  incidente_guard: { Icon: AlertTriangle, badge: 'Seguridad vial', description: 'Genera pasos de comunicación y registro ante imprevistos siguiendo el protocolo humano.' },
  cobro_amable: { Icon: CreditCard, badge: 'Finanzas', description: 'Prepara recordatorios respetuosos de mensualidades en colones sin exponer identidades.' },
  normativa_rag: { Icon: BookOpen, badge: 'RAG con citas', description: 'Responde preguntas usando únicamente documentos oficiales publicados y cita cada fuente.' },
  analista_flota: { Icon: Activity, badge: 'Analítica', description: 'Resume conteos agregados de unidades, rutas, asignaciones y recorridos abiertos.' },
  asistente_padre: { Icon: House, badge: 'Portal familiar', description: 'Orienta sobre tus secciones familiares y adjunta tu conteo personal desde MySQL.' },
  auditor_privacidad: { Icon: ShieldCheck, badge: 'Ley N.º 8968', description: 'Propone verificaciones internas de consentimiento, supresión y retención de datos.' },
}

const fieldLabels = {
  pasajeros: { label: 'Pasajeros programados', min: 0, max: 200, placeholder: 'Ej. 12' },
  capacidad: { label: 'Capacidad de la unidad', min: 1, max: 50, placeholder: 'Ej. 18' },
  paradas: { label: 'Cantidad de paradas', min: 0, max: 200, placeholder: 'Ej. 6' },
  evento: { label: 'Tipo de evento' },
  minutos: { label: 'Minutos estimados', min: 0, max: 180, placeholder: 'Ej. 10' },
  estado: { label: 'Estado de la mensualidad' },
  montoCentimos: { label: 'Monto en colones (₡)', min: 0, max: 1000000, placeholder: 'Ej. 35000', colones: true },
  pregunta: { label: 'Pregunta sobre normativa o uso del portal', placeholder: 'Ej. ¿Cómo funciona el seguimiento GPS en vivo?' },
  nota: { label: 'Contexto o consulta adicional (opcional, sin datos personales)', placeholder: 'Ej. Hay lluvia fuerte en la ruta, o detalle específico que desees consultar…' },
  tipo: { label: 'Tipo de incidente' },
  tema: { label: 'Sección a consultar' },
  proceso: { label: 'Proceso de privacidad a revisar' },
  ambito: { label: 'Área interna a consultar' },
  seccion: { label: 'Gráfica o reporte 24 h a analizar' },
  dias: { label: 'Ventana de días hacia adelante', min: 1, max: 30, placeholder: 'Ej. 7' },
  consulta: { label: 'Pregunta interna para Administración', placeholder: 'Ej. ¿Qué choferes tienen recorridos activos, qué familias tienen pagos pendientes o en qué microbús viaja Sofía?' },
}

const optionLabels = {
  general: 'Reporte general consolidado (las 4 gráficas)',
  actividad: 'Gráfica 1 · Actividad diaria',
  flota: 'Gráfica 2 · Ocupación de flota',
  biometria: 'Gráfica 3 · Seguridad biométrica',
  finanzas: 'Gráfica 4 · Cobro y usuarios',
  retraso: 'Retraso en ruta',
  cambio_parada: 'Cambio de parada',
  confirmacion: 'Confirmación de viaje',
  pendiente: 'Pendiente de pago',
  moroso: 'Moroso / vencido',
  ausencia: 'Ausencia imprevista',
  averia: 'Avería mecánica',
  entrega_no_confirmada: 'Entrega no confirmada',
  estudiantes: 'Mis estudiantes vinculados',
  ausencias: 'Avisos de ausencia',
  pagos: 'Mensualidades y pagos',
  consentimiento: 'Consentimiento informado',
  supresion: 'Solicitudes de supresión (baja)',
  retencion: 'Retención contable y plazos',
  todo: 'Todo el sistema (choferes, familias, operación y pagos)',
  choferes: 'Choferes, microbuses y rutas',
  familias: 'Padres de familia, estudiantes y ausencias',
  operacion: 'Recorridos activos y abordajes',
}

const personalLabels = {
  estudiantes: 'Estudiantes activos vinculados a tu cuenta',
  ausencias: 'Avisos de ausencia vigentes en tu cuenta',
  pagos: 'Mensualidades pendientes o vencidas en tu cuenta',
}

function defaultValuesFor(agent) {
  const values = {}
  for (const [name, descriptor] of Object.entries(agent.campos)) {
    if (descriptor.tipo === 'opcion') {
      values[name] = descriptor.opciones?.[0] ?? ''
    } else if (name === 'pasajeros') {
      values[name] = '12'
    } else if (name === 'capacidad') {
      values[name] = '18'
    } else if (name === 'paradas') {
      values[name] = '4'
    } else if (name === 'minutos') {
      values[name] = '10'
    } else if (name === 'montoCentimos') {
      values[name] = '35000'
    } else if (name === 'dias') {
      values[name] = '7'
    } else {
      values[name] = ''
    }
  }
  return values
}

function AgentRunner({ agent, token, onExecuted }) {
  const [values, setValues] = useState(() => defaultValuesFor(agent))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const meta = agentMeta[agent.codigo] ?? { Icon: Sparkles, badge: 'Agente IA', description: agent.objetivo }
  const Icon = meta.Icon
  const fieldEntries = Object.entries(agent.campos)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = {}
      for (const [name, descriptor] of fieldEntries) {
        const raw = values[name]
        if (descriptor.opcional && !String(raw ?? '').trim()) continue
        if (descriptor.tipo === 'entero') {
          const parsed = Number(raw)
          body[name] = fieldLabels[name]?.colones ? Math.round(parsed * 100) : Math.trunc(parsed)
        } else {
          body[name] = String(raw ?? '').trim()
        }
      }
      const data = await api('/ia/' + agent.codigo, { token, method: 'POST', body })
      setResult({ data, tema: body.tema })
      onExecuted?.()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel className="ai-runner">
      <div className="ai-runner-head">
        <div className="ai-runner-title">
          <span className="ai-runner-icon"><Icon size={21} aria-hidden="true" /></span>
          <div>
            <div className="ai-runner-badges">
              <Status tone="teal">{meta.badge}</Status>
              <Status tone="navy">Esquema v{agent.version_esquema}</Status>
            </div>
            <h2>{agent.nombre}</h2>
          </div>
        </div>
        <p className="subtle">{meta.description}</p>
      </div>

      <form className="admin-form" onSubmit={submit}>
        {fieldEntries.length > 0 ? (
          <div className={fieldEntries.length > 1 ? 'form-row' : ''}>
            {fieldEntries.map(([name, descriptor]) => {
              const info = fieldLabels[name] ?? { label: name }
              if (descriptor.tipo === 'opcion') {
                return (
                  <label key={name}>
                    {info.label}
                    <select
                      value={values[name] ?? ''}
                      disabled={busy}
                      required
                      onChange={event => setValues(current => ({ ...current, [name]: event.target.value }))}
                    >
                      {descriptor.opciones.map(option => (
                        <option key={option} value={option}>{optionLabels[option] ?? option}</option>
                      ))}
                    </select>
                  </label>
                )
              }
              if (descriptor.tipo === 'texto') {
                return (
                  <label key={name}>
                    {info.label}
                    <textarea
                      rows={descriptor.opcional ? 2 : 3}
                      required={!descriptor.opcional}
                      minLength={descriptor.opcional ? undefined : 3}
                      maxLength={descriptor.opcional ? 240 : 300}
                      disabled={busy}
                      placeholder={info.placeholder}
                      value={values[name] ?? ''}
                      onChange={event => setValues(current => ({ ...current, [name]: event.target.value }))}
                    />
                  </label>
                )
              }
              return (
                <label key={name}>
                  {info.label}
                  <input
                    type="number"
                    required
                    min={info.min ?? 0}
                    max={info.max}
                    step={1}
                    disabled={busy}
                    placeholder={info.placeholder}
                    value={values[name] ?? ''}
                    onChange={event => setValues(current => ({ ...current, [name]: event.target.value }))}
                  />
                </label>
              )
            })}
          </div>
        ) : (
          <p className="subtle">
            Este agente consulta automáticamente los conteos agregados actuales de tu flota en MySQL.
          </p>
        )}

        <div className="admin-actions">
          <button className="button button-primary" disabled={busy}>
            {busy ? <><Loader2 size={17} className="spin" aria-hidden="true" /> Consultando modelo…</> : <><Send size={16} aria-hidden="true" /> Ejecutar {agent.nombre}</>}
          </button>
        </div>
      </form>

      {error && <div className="top-gap"><Notice error>{error}</Notice></div>}

      {result && (
        <div className="ai-result" role="region" aria-live="polite" aria-label="Respuesta del agente">
          <div className="ai-result-meta">
            <Status tone={result.data.estado === 'ok' ? 'teal' : 'gold'}>
              {result.data.estado === 'ok' ? 'Respuesta verificada' : 'Sin respaldo documental'}
            </Status>
            <span className="ai-exec-id">Ejecución #{result.data.id}</span>
          </div>

          <p className="ai-result-text">{result.data.respuesta}</p>

          {result.data.datosPropios && typeof result.data.datosPropios.total === 'number' && (
            <div className="ai-personal-box">
              <span>{personalLabels[result.tema] ?? 'Total registrado en tu cuenta'}</span>
              <strong>{result.data.datosPropios.total}</strong>
            </div>
          )}

          {result.data.datosPropios?.interno && (
            <div className="top-gap">
              <div className="gov-kv-grid">
                <div><span>Choferes</span><strong>{result.data.datosPropios.resumen.choferes}</strong></div>
                <div><span>Padres / Familias</span><strong>{result.data.datosPropios.resumen.padres}</strong></div>
                <div><span>Estudiantes activos</span><strong>{result.data.datosPropios.resumen.estudiantes}</strong></div>
                <div><span>Recorridos activos</span><strong>{result.data.datosPropios.resumen.recorridos_activos}</strong></div>
                <div><span>Pagos pendientes</span><strong>{result.data.datosPropios.resumen.pagos_pendientes}</strong></div>
                <div><span>Ausencias activas</span><strong>{result.data.datosPropios.resumen.ausencias_activas}</strong></div>
              </div>

              {result.data.datosPropios.coincidencias?.length > 0 && (
                <div className="top-gap">
                  <h3>Coincidencias encontradas para tu consulta</h3>
                  <Table
                    headers={['Categoría', 'Registro', 'Detalle interno']}
                    rows={result.data.datosPropios.coincidencias.map((item, idx) => [
                      `${item.tipo}-${idx}`,
                      <Status tone="navy">{item.tipo}</Status>,
                      item.nombre,
                      item.detalle,
                    ])}
                  />
                </div>
              )}

              {(result.data.datosPropios.ambito === 'todo' || result.data.datosPropios.ambito === 'choferes') &&
                result.data.datosPropios.choferes?.length > 0 && (
                <div className="top-gap">
                  <h3>Resumen interno de choferes</h3>
                  <Table
                    headers={['Chofer', 'Unidades', 'Rutas', 'Recorridos activos', 'Total recorridos']}
                    rows={result.data.datosPropios.choferes.map(ch => [
                      ch.id,
                      ch.nombre,
                      ch.microbuses,
                      ch.rutas_total,
                      ch.recorridos_activos,
                      ch.recorridos_total,
                    ])}
                  />
                </div>
              )}

              {(result.data.datosPropios.ambito === 'todo' || result.data.datosPropios.ambito === 'familias') &&
                result.data.datosPropios.padres?.length > 0 && (
                <div className="top-gap">
                  <h3>Resumen interno de padres de familia</h3>
                  <Table
                    headers={['Padre / Encargado', 'Estudiantes', 'Pagos pendientes', 'Ausencias activas']}
                    rows={result.data.datosPropios.padres.map(p => [
                      p.id,
                      p.nombre,
                      p.estudiantes,
                      p.pagos_pendientes,
                      p.ausencias_activas,
                    ])}
                  />
                </div>
              )}

              {result.data.datosPropios.ambito === 'pagos' && result.data.datosPropios.pagos_pendientes?.length > 0 && (
                <div className="top-gap">
                  <h3>Mensualidades pendientes o vencidas</h3>
                  <Table
                    headers={['Estudiante', 'Encargado', 'Período', 'Vence', 'Monto (₡)', 'Estado']}
                    rows={result.data.datosPropios.pagos_pendientes.map(pg => [
                      pg.id,
                      pg.estudiante,
                      pg.encargado,
                      pg.periodo,
                      pg.vence_el,
                      '₡' + Math.round(pg.monto_centimos / 100).toLocaleString('es-CR'),
                      <Status tone={pg.estado === 'moroso' ? 'red' : 'gold'}>{pg.estado === 'moroso' ? 'Vencido' : 'Pendiente'}</Status>,
                    ])}
                  />
                </div>
              )}
            </div>
          )}

          {result.data.fuentes?.length > 0 && (
            <div className="ai-sources">
              <h3>Fuentes citadas</h3>
              <ul>
                {result.data.fuentes.map((source, index) => (
                  <li key={`${source.titulo}-${source.localizador}-${index}`}>
                    <strong>{source.titulo}</strong> · v{source.version} · <span>{source.localizador}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="ai-disclaimer">
            Borrador generado por IA local para revisión humana. No sustituye protocolos operativos ni asesoría legal.
          </p>
        </div>
      )}
    </Panel>
  )
}

function RagDocumentPublisher({ token }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')

  async function publish(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const fragmentos = String(fields.fragmentos || '')
      .split(/\n\s*\n/)
      .map(item => item.trim())
      .filter(Boolean)

    if (fragmentos.length === 0 || fragmentos.length > 8) {
      setError('Ingresa entre 1 y 8 fragmentos separados por una línea en blanco.')
      return
    }
    if (fragmentos.some(item => item.length < 5 || item.length > 1200)) {
      setError('Cada fragmento debe tener entre 5 y 1200 caracteres.')
      return
    }

    setBusy(true)
    setError('')
    setFeedback('')
    try {
      await api('/admin/fuentes-ia', {
        token,
        method: 'POST',
        body: {
          titulo: String(fields.titulo).trim(),
          emisor: String(fields.emisor).trim(),
          version: String(fields.version).trim(),
          fragmentos,
        },
      })
      form.reset()
      setFeedback('Documento publicado en la base de conocimiento de NormativaRAG.')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title="Publicar documento para NormativaRAG">
      <p className="subtle">
        Agrega reglamentos o guías públicas (sin datos personales). Separa cada fragmento con una línea en blanco (máximo 8).
      </p>
      <form className="admin-form top-gap" onSubmit={publish}>
        <div className="form-row">
          <label>Título del documento<input name="titulo" required maxLength={120} disabled={busy} placeholder="Ej. Protocolo de puntualidad y paradas" /></label>
          <label>Emisor<input name="emisor" required maxLength={120} disabled={busy} placeholder="Ej. Administración RutaSegura CR" /></label>
        </div>
        <label>Versión<input name="version" required maxLength={120} disabled={busy} placeholder="Ej. 1.0" /></label>
        <label>
          Fragmentos del documento (uno por párrafo)
          <textarea
            name="fragmentos"
            required
            rows={5}
            disabled={busy}
            placeholder="Ejemplo: Las ausencias deben notificarse al menos 30 minutos antes del inicio del recorrido."
          />
        </label>
        {error && <Notice error>{error}</Notice>}
        {feedback && <Notice>{feedback}</Notice>}
        <div className="admin-actions">
          <button className="button button-primary" disabled={busy}>
            <FilePlus2 size={17} aria-hidden="true" /> {busy ? 'Publicando…' : 'Publicar fuente RAG'}
          </button>
        </div>
      </form>
    </Panel>
  )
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
    </article>
  )
}

export function AiAgents({ token, user, mode }) {
  const [agents, setAgents] = useState(null)
  const [autonomous, setAutonomous] = useState(null)
  const [history, setHistory] = useState(null)
  const [historyRefresh, reloadHistory] = useState(0)
  const [error, setError] = useState('')
  const [selectedCode, setSelectedCode] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/ia', { token, signal: controller.signal }),
      api('/ia/autonomos', { token, signal: controller.signal }),
    ])
      .then(([list, autoRes]) => {
        if (controller.signal.aborted) return
        setAgents(list)
        setAutonomous(autoRes.agentes ?? [])
        setError('')
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setError(failure.message)
      })
    return () => controller.abort()
  }, [token, historyRefresh])

  useEffect(() => {
    const timer = setInterval(() => reloadHistory(v => v + 1), 60_000)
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
  }, [token, historyRefresh])

  const visibleAutonomous = (autonomous ?? []).filter(agent =>
    mode === 'operacion' ? operationalCodes.has(agent.codigo) : !operationalCodes.has(agent.codigo),
  )

  const interactiveAgents = mode === 'asistentes'
    ? (agents ?? [])
        .filter(agent => interactiveQaCodes.has(agent.codigo))
        .sort((a, b) => (a.codigo === 'consultor_admin' ? -1 : b.codigo === 'consultor_admin' ? 1 : 0))
    : []

  const activeQaAgent = interactiveAgents.find(agent => agent.codigo === selectedCode) ?? interactiveAgents[0] ?? null
  const isAdmin = user?.roles?.includes('admin')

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

      {autonomous && visibleAutonomous.length === 0 && interactiveAgents.length === 0 && (
        <Panel title="Sin agentes en esta vista">
          <p className="subtle">Tu rol no tiene agentes asignados en esta sección.</p>
        </Panel>
      )}

      {interactiveAgents.length > 0 && (
        <>
          <div className="ai-selector-grid" role="tablist" aria-label="Consultores de preguntas libres">
            {interactiveAgents.map(agent => {
              const meta = agentMeta[agent.codigo] ?? { Icon: Sparkles, badge: 'Consulta IA' }
              const Icon = meta.Icon
              const selected = activeQaAgent?.codigo === agent.codigo
              return (
                <button
                  key={agent.codigo}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={'ai-agent-card' + (selected ? ' ai-agent-card-active' : '')}
                  onClick={() => setSelectedCode(agent.codigo)}
                >
                  <div className="ai-agent-card-top">
                    <span className="ai-agent-card-icon"><Icon size={19} aria-hidden="true" /></span>
                    <span className="ai-agent-card-tag">{meta.badge}</span>
                  </div>
                  <strong>{agent.nombre}</strong>
                  <span>{meta.description}</span>
                </button>
              )
            })}
          </div>

          {activeQaAgent && (
            <AgentRunner
              key={activeQaAgent.codigo}
              agent={activeQaAgent}
              token={token}
              onExecuted={() => reloadHistory(v => v + 1)}
            />
          )}
        </>
      )}

      {mode === 'asistentes' && isAdmin && <RagDocumentPublisher token={token} />}

      <Panel title="Historial reciente de ejecuciones de IA">
        {!history && <Notice>Cargando historial de ejecuciones…</Notice>}
        {history?.length === 0 && <p className="subtle">Todavía no se han ejecutado agentes.</p>}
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
