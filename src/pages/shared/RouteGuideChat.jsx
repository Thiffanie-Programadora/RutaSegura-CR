import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { MessageCircle, Send, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Notice } from '../../components/ui'
import { ReadAloudButton } from '../../components/ReadAloud'
import { useSpeech } from '../../hooks/useSpeech'
import { api } from '../../services/api'

const profiles = {
  admin: {
    label: 'Administración',
    billingPath: '/admin/pagos',
    billingLabel: 'Abrir mensualidades',
    prompts: ['Ver mensualidades vencidas', 'Ver choferes y unidades', 'Consultar teléfonos autorizados', 'Ver estudiantes'],
  },
  chofer: {
    label: 'Chofer',
    billingPath: '/chofer/mensualidades',
    billingLabel: 'Abrir mis mensualidades',
    prompts: ['Ver estudiantes de mis rutas', '¿A qué hora salieron mis rutas?', 'Ver mensualidades pendientes', 'Ver estado de mis estudiantes'],
  },
  encargado: {
    label: 'Familia',
    billingPath: '/familia/pagos',
    billingLabel: 'Abrir Mis pagos',
    prompts: ['Ver mis mensualidades', '¿Cuánto debo?', 'Ver la ruta y la parada', '¿Qué estado tiene el estudiante hoy?'],
  },
}

const welcome = '¡Hola! Soy Ruti, tu asistente de RutaSegura CR. ¿Qué quieres consultar hoy?'
const voiceKey = 'rutasegura-ruti-voz'

function savedAutomaticReading() {
  try {
    return localStorage.getItem(voiceKey) === 'on'
  } catch {
    return false
  }
}

function Conversation({ profile, token, open, automatic }) {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [students, setStudents] = useState([])
  const [studentId, setStudentId] = useState('')
  const [topic, setTopic] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const tail = useRef(null)
  const request = useRef(null)
  const sequence = useRef(0)
  const { play, stop } = useSpeech()
  const latest = messages.at(-1)
  const readReply = useEffectEvent(message => {
    if (open && automatic && message?.from === 'assistant') {
      play({ id: message.id, group: 'ruti', text: message.text })
    }
  })
  useEffect(() => {
    readReply(latest)
  }, [latest])

  useEffect(() => {
    const end = tail.current
    if (end && messages.length) end.parentElement.scrollTop = end.parentElement.scrollHeight
  }, [messages])
  useEffect(() => () => request.current?.abort(), [])

  async function ask(question, allStudents = false) {
    const text = question.trim()
    if (text.length < 2 || request.current) return
    const controller = new AbortController()
    request.current = controller
    stop('ruti')
    setDraft('')
    if (allStudents) setStudentId('')
    setError('')
    setPending(true)
    const messageId = ++sequence.current
    setMessages(current => [...current.slice(-38), { id: `ruti-usuario-${messageId}`, from: 'user', text }])
    try {
      const result = await api('/ia/rutaguia', {
        method: 'POST', token, signal: controller.signal,
        body: {
          perfil: profile, pregunta: text,
          ...(!allStudents && studentId && { estudiante_id: Number(studentId) }),
          ...(topic && { tema_previo: topic }),
        },
      })
      if (controller.signal.aborted) return
      if (result.estudiantes) setStudents(result.estudiantes)
      if (result.estudiante_id) setStudentId(String(result.estudiante_id))
      setTopic(result.tema)
      setMessages(current => [...current, { id: `ruti-respuesta-${messageId}`, from: 'assistant', text: result.respuesta }])
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure.message)
        setDraft(text)
      }
    } finally {
      if (!controller.signal.aborted) setPending(false)
      request.current = null
    }
  }

  return <>
    {students.length > 0 && <label className="route-guide-context">
      Estudiante de la consulta
      <select value={studentId} disabled={pending} onChange={event => setStudentId(event.target.value)}>
        <option value="">Todos los disponibles</option>
        {students.map(student => <option key={student.id} value={student.id}>{student.nombre}</option>)}
      </select>
    </label>}
    <div className="route-guide-messages" role="log" aria-label="Conversación con Ruti">
      {messages.length === 0 && <div className="chat-bubble chat-bubble-assistant ruti-welcome">
        <strong className="ruti-message-author"><RutiAvatar />Ruti</strong>
        <p>{welcome}</p>
        <ReadAloudButton id="ruti-saludo" group="ruti" label="Escuchar saludo" getText={() => welcome} compact />
      </div>}
      {messages.map((message, index) => (
        <div className={`chat-bubble-row chat-row-${message.from}`} key={message.id}>
          <div className={`chat-bubble chat-bubble-${message.from}`}>
            {message.from === 'assistant'
              ? <strong className="ruti-message-author"><RutiAvatar />Ruti</strong>
              : <strong>Tú</strong>}
            <p>{message.text}</p>
            {message.from === 'assistant' && <ReadAloudButton id={message.id} group="ruti"
              label={`Escuchar respuesta ${Math.ceil(index / 2)} de Ruti`} getText={() => message.text} compact />}
            {message.from === 'assistant' && index === messages.length - 1 && topic === 'pagos' && (
              <div className="chat-quick-chips" aria-label="Opciones de mensualidades">
                <button type="button" className="chat-chip" disabled={pending} onClick={() => ask('Ver todas las mensualidades', true)}>
                  Ver todas las mensualidades
                </button>
                <Link className="chat-chip" to={profiles[profile].billingPath}>{profiles[profile].billingLabel}</Link>
              </div>
            )}
          </div>
        </div>
      ))}
      {pending && <p className="subtle" role="status">Consultando registros…</p>}
      <div ref={tail} />
    </div>
    {error && <Notice error>{error}</Notice>}
    {messages.length === 0 && <div className="chat-quick-chips route-guide-prompts" aria-label="Consultas sugeridas">
      {profiles[profile].prompts.map(prompt => (
        <button key={prompt} className="chat-chip" type="button" onClick={() => ask(prompt)} disabled={pending}>{prompt}</button>
      ))}
    </div>}
    <form className="chat-composer" onSubmit={event => { event.preventDefault(); void ask(draft) }}>
      <input value={draft} onChange={event => setDraft(event.target.value)} maxLength={400}
        aria-label="Pregunta para Ruti" placeholder="Escríbele a Ruti…" />
      <button className="button button-primary chat-send-btn" aria-label="Enviar mensaje" disabled={pending || draft.trim().length < 2}>
        <Send size={18} aria-hidden="true" />
      </button>
    </form>
  </>
}

function RutiAvatar() {
  return <span className="ruti-avatar" aria-hidden="true">
    <img src={`${import.meta.env.BASE_URL}ruti-profile.jpeg`} alt="" width="2336" height="1752" />
  </span>
}

export function RouteGuideChat({ user, token, portalRole, initialOpen, aboveNavigation = false }) {
  const allowed = Object.keys(profiles).filter(profile => user.roles.includes(profile))
  const [selection, setSelection] = useState('')
  const [open, setOpen] = useState(initialOpen)
  const [automatic, setAutomatic] = useState(savedAutomaticReading)
  const launcher = useRef(null)
  const closeButton = useRef(null)
  const { state: speechState, play, stop, cursorEnabled } = useSpeech()
  const profile = allowed.includes(selection) ? selection : allowed.includes(portalRole) ? portalRole : allowed[0]

  useEffect(() => {
    if (open) closeButton.current?.focus()
  }, [open])

  function close() {
    stop('ruti')
    setOpen(false)
    launcher.current?.focus()
  }

  function toggleAutomatic(event) {
    const enabled = event.target.checked
    setAutomatic(enabled)
    try {
      localStorage.setItem(voiceKey, enabled ? 'on' : 'off')
    } catch {
      // The current session still keeps the preference.
    }
    if (enabled) play({ id: 'ruti-automatic', group: 'ruti', text: 'Lectura automática de Ruti activada.' })
    else stop('ruti')
  }

  if (!profile) return null

  return <div className={`ruti-widget${aboveNavigation ? ' ruti-widget-above-nav' : ''}`}>
    <section id="ruti-chat" className="ruti-panel" hidden={!open} aria-labelledby="ruti-chat-title"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}>
      <header className="ruti-header">
        <RutiAvatar />
        <div>
          <h2 id="ruti-chat-title">Ruti</h2>
          <p>Asistente de RutaSegura CR</p>
        </div>
        <button ref={closeButton} className="ruti-close" type="button" aria-label="Cerrar chat de Ruti" onClick={close}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {allowed.length > 1 && <label className="route-guide-context">
        Perfil de consulta
        <select value={profile} onChange={event => { stop('ruti'); setSelection(event.target.value) }}>
          {allowed.map(role => <option key={role} value={role}>{profiles[role].label}</option>)}
        </select>
      </label>}
      {!cursorEnabled && <div className="ruti-voice-preference">
        <label><input type="checkbox" checked={automatic} onChange={toggleAutomatic} /> Leer respuestas automáticamente</label>
        {speechState?.id === 'ruti-automatic' && speechState.message && (
          <span className="read-aloud-feedback" role="status">{speechState.message}</span>
        )}
      </div>}
      <Conversation key={profile} profile={profile} token={token} open={open} automatic={!cursorEnabled && automatic} />
    </section>
    <button ref={launcher} type="button" className="ruti-launcher" aria-expanded={open} aria-controls="ruti-chat"
      aria-label={open ? 'Cerrar chat de Ruti' : 'Abrir chat de Ruti'} onClick={open ? close : () => setOpen(true)}>
      <RutiAvatar />
      <span>Ruti</span>
      {open ? <X size={18} aria-hidden="true" /> : <MessageCircle size={18} aria-hidden="true" />}
    </button>
  </div>
}
