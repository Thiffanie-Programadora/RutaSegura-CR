import { useEffect, useRef, useState } from 'react'
import {
  Bot,
  Brain,
  CheckCircle2,
  Coins,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { Notice } from './ui'
import { api } from '../services/api'

const crcFormat = new Intl.NumberFormat('es-CR', {
  style: 'currency',
  currency: 'CRC',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const intFormat = new Intl.NumberFormat('es-CR')

const quickPrompts = [
  'Lista las paradas actuales de esta ruta',
  'Cambia la parada 2 al Parque Central de Desamparados',
  'Agrega una parada frente al Mall Paseo Metrópoli',
  'Elimina la parada 3',
  'Regenera las paradas de esta ruta',
]

export function StopsAgentChat({ token, routeId, routeName, onStopsChanged }) {
  const [sessionState, setSessionState] = useState({ routeId: '', data: null, error: '' })
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [actionError, setActionError] = useState('')
  const feedRef = useRef(null)

  const session = routeId && String(sessionState.routeId) === String(routeId) ? sessionState.data : null
  const loading = Boolean(routeId) && String(sessionState.routeId) !== String(routeId)
  const error = actionError || (String(sessionState.routeId) === String(routeId) ? sessionState.error : '')

  useEffect(() => {
    if (!routeId) return
    const controller = new AbortController()
    api(`/operaciones/rutas/${routeId}/chat-paradas`, { token, signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return
        setSessionState({ routeId: String(routeId), data, error: '' })
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') {
          setSessionState({ routeId: String(routeId), data: null, error: failure.message })
        }
      })
    return () => controller.abort()
  }, [routeId, token])

  useEffect(() => {
    const el = feedRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [session?.mensajes?.length, sending])

  async function sendMessage(textToSend) {
    const clean = String(textToSend ?? input).trim()
    if (!clean || !routeId || sending) return
    setInput('')
    setSending(true)
    setActionError('')
    try {
      const updated = await api(`/operaciones/rutas/${routeId}/chat-paradas`, {
        token,
        method: 'POST',
        body: { mensaje: clean },
      })
      setSessionState({ routeId: String(routeId), data: updated, error: '' })
      if (updated.paradas_modificadas) {
        onStopsChanged?.({
          paradas: updated.paradas ?? [],
          trayecto: updated.trayecto ?? [],
          distancia_km: updated.distancia_km,
          duracion_min: updated.duracion_min,
        })
      }
    } catch (failure) {
      setActionError(failure.message)
    } finally {
      setSending(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    void sendMessage(input)
  }

  async function handleClear() {
    if (!routeId || clearing) return
    if (!window.confirm('¿Deseas limpiar el historial visible de este chat? (El acumulado de consumo se conserva en auditoría).')) return
    setClearing(true)
    setActionError('')
    try {
      const reset = await api(`/operaciones/rutas/${routeId}/chat-paradas`, {
        token,
        method: 'DELETE',
      })
      setSessionState({ routeId: String(routeId), data: reset, error: '' })
    } catch (failure) {
      setActionError(failure.message)
    } finally {
      setClearing(false)
    }
  }

  const mensajes = session?.mensajes ?? []
  const acum = session?.acumulado ?? {
    tokens_entrada: 0,
    tokens_salida: 0,
    tokens_total: 0,
    costo_usd: 0,
    costo_crc: 0,
  }
  const tc = session?.tipo_cambio?.valor_crc ?? 515

  return (
    <section className="chat-panel" aria-label="Chat con agente LLM para modificar paradas">
      <div className="chat-panel-head">
        <div className="chat-panel-title">
          <span className="chat-bot-avatar"><Bot size={18} aria-hidden="true" /></span>
          <div>
            <h3>Asistente de Paradas</h3>
            <div className="chat-model-row">
              <span className="chat-model-pill">
                <Sparkles size={11} aria-hidden="true" /> {session?.modelo || 'gpt-4o'}
              </span>
              <span className="chat-memory-pill">
                <Brain size={11} aria-hidden="true" /> Memoria ({mensajes.length})
              </span>
            </div>
          </div>
        </div>
        {mensajes.length > 0 && (
          <button
            type="button"
            className="chat-clear-btn"
            title="Limpiar conversación"
            aria-label="Limpiar conversación"
            disabled={clearing || sending}
            onClick={handleClear}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="chat-usage-bar" aria-label="Consumo acumulado de tokens y costo en colones">
        <div className="chat-usage-group">
          <span>Entrada <strong>{intFormat.format(acum.tokens_entrada)}</strong></span>
          <span>Salida <strong>{intFormat.format(acum.tokens_salida)}</strong></span>
          <span>Total <strong>{intFormat.format(acum.tokens_total)}</strong></span>
        </div>
        <div className="chat-usage-cost" title={`USD $${acum.costo_usd.toFixed(6)} · TC ₡${tc}/USD`}>
          <Coins size={13} aria-hidden="true" />
          <strong>{crcFormat.format(acum.costo_crc)}</strong>
          <small>TC ₡{Math.round(tc)}</small>
        </div>
      </div>

      {session?.memoria?.resumen && (
        <details className="chat-memory-summary">
          <summary>
            <Brain size={13} aria-hidden="true" />
            Memoria condensada ({session.memoria.mensajes_resumidos} mensajes previos)
          </summary>
          <p>{session.memoria.resumen}</p>
        </details>
      )}

      {session && !session.openai_configurado && (
        <div className="chat-alert-pad">
          <Notice error>
            Agrega tu <code>OPENAI_API_KEY</code> en <code>backend/.env</code> y reinicia el backend para chatear con <strong>{session.modelo}</strong>.
          </Notice>
        </div>
      )}

      {error && (
        <div className="chat-alert-pad">
          <Notice error>{error}</Notice>
        </div>
      )}

      <div ref={feedRef} className="chat-feed" role="log" aria-live="polite">
        {!routeId && (
          <p className="chat-empty-msg">Crea o selecciona una ruta para conversar con el agente de paradas.</p>
        )}

        {routeId && loading && !session && (
          <p className="chat-empty-msg"><Loader2 size={15} className="spin" aria-hidden="true" /> Cargando historial del chat…</p>
        )}

        {routeId && !loading && mensajes.length === 0 && (
          <div className="chat-welcome">
            <p>
              Pídeme cambiar, agregar, eliminar o regenerar paradas en <strong>{routeName || 'esta ruta'}</strong>. Antes de borrar siempre te pediré confirmación.
            </p>
            <div className="chat-quick-chips">
              {quickPrompts.map(prompt => (
                <button
                  key={prompt}
                  type="button"
                  className="chat-chip"
                  disabled={sending || !routeId}
                  onClick={() => void sendMessage(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {mensajes.map(msg => (
          <div key={msg.id} className={'chat-bubble-row ' + (msg.rol === 'user' ? 'chat-row-user' : 'chat-row-assistant')}>
            <div className={'chat-bubble ' + (msg.rol === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant')}>
              {msg.herramientas?.length > 0 && (
                <div className="chat-tool-tags">
                  {msg.herramientas.map((item, idx) => (
                    <span key={idx} className="chat-tool-tag">
                      <CheckCircle2 size={11} aria-hidden="true" /> {item}
                    </span>
                  ))}
                </div>
              )}
              <p>{msg.contenido}</p>
              {msg.rol === 'assistant' && msg.tokens_total > 0 && (
                <div className="chat-msg-usage">
                  <span>In {intFormat.format(msg.tokens_entrada)}</span>
                  <span>Out {intFormat.format(msg.tokens_salida)}</span>
                  <span>Tot {intFormat.format(msg.tokens_total)}</span>
                  <strong>{crcFormat.format(msg.costo_crc)}</strong>
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="chat-bubble-row chat-row-assistant">
            <div className="chat-bubble chat-bubble-assistant chat-typing">
              <Loader2 size={14} className="spin" aria-hidden="true" /> Consultando OpenAI y verificando paradas…
            </div>
          </div>
        )}
      </div>

      <form className="chat-composer" onSubmit={handleSubmit}>
        <input
          value={input}
          onChange={event => setInput(event.target.value)}
          placeholder={routeId ? 'Ej. Cambia la parada 2 al Parque Central…' : 'Selecciona una ruta primero'}
          maxLength={1200}
          disabled={!routeId || sending}
          aria-label="Mensaje para el agente de paradas"
        />
        <button
          type="submit"
          className="button button-primary button-sm chat-send-btn"
          disabled={!routeId || sending || !input.trim()}
          aria-label="Enviar mensaje"
        >
          {sending ? <Loader2 size={15} className="spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
        </button>
      </form>
    </section>
  )
}
