import { useEffect, useRef, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { SpeechContext, useSpeech } from '../hooks/useSpeech'
import { useCursorReading } from '../hooks/useCursorReading'

function localSpanishVoice(synthesis) {
  const voices = (synthesis?.getVoices() ?? [])
    .filter(voice => voice.localService && /^es(?:[-_]|$)/i.test(voice.lang))
  return voices.find(voice => /^es[-_]cr$/i.test(voice.lang)) ??
    voices.find(voice => /^es[-_](419|mx|us)$/i.test(voice.lang)) ??
    voices.find(voice => voice.default) ?? voices[0]
}

export function SpeechProvider({ children }) {
  const { pathname } = useLocation()
  const synthesis = typeof window.SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null
  const [state, setState] = useState(null)
  const [cursorEnabled, setCursorEnabled] = useState(false)
  const active = useRef(null)
  const audioContext = useRef(null)
  const speechWorker = useRef(null)
  const requestId = useRef(0)

  useCursorReading({
    enabled: cursorEnabled,
    pathname,
    read: text => play({ id: 'cursor-reader', group: 'cursor', text }),
    stop: () => stop('cursor'),
    disable: () => setCursorEnabled(false),
  })

  useEffect(() => {
    synthesis?.getVoices()
    return () => {
      const previous = active.current
      active.current = null
      previous?.cancel()
      setState(current => current?.pathname === pathname ? null : current)
    }
  }, [pathname, synthesis])

  useEffect(() => () => {
    speechWorker.current?.terminate()
    speechWorker.current = null
    const context = audioContext.current
    audioContext.current = null
    if (context) void context.close().catch(() => {})
  }, [])

  function stop(group) {
    if (active.current && (!group || active.current.group === group)) {
      const previous = active.current
      active.current = null
      previous.cancel()
    }
    setState(current => !group || current?.group === group ? null : current)
  }

  function getSpeechWorker() {
    return speechWorker.current ??= new Worker(new URL('../workers/spanish-voice.js', import.meta.url), { type: 'module' })
  }

  function play({ id, group, text }) {
    if (cursorEnabled && group !== 'cursor') return
    stop()
    function fail(message) {
      const previous = active.current
      active.current = null
      previous?.cancel()
      setState({ id, group, pathname, message })
    }
    const english = document.documentElement.lang === 'en'
    const voice = english
      ? synthesis?.getVoices().find(item => item.localService && /^en(?:[-_]|$)/i.test(item.lang))
      : localSpanishVoice(synthesis)
    const description = String(text ?? '').replace(/₡\s*([\d.,\u00a0\u202f ]*\d)/gu, (_, amount) =>
      amount.replace(/[\u00a0\u202f ]/g, '') + ' colones').trim()
    const lines = description.split(/\n+/).flatMap(line => line.trim().match(/.{1,180}(?:\s|$)|\S+/gu) ?? [])
    if (!lines.length) {
      fail('Todavía no hay contenido para leer.')
      return
    }
    if (!voice) {
      if (english) {
        fail('Enable an English voice on your device to listen to this page.')
        return
      }
      if (!window.AudioContext || !window.Worker) {
        fail('La lectura integrada requiere un navegador con reproducción de audio. Abre RutaSegura en Chrome o Edge.')
        return
      }
      let context
      let worker
      try {
        context = audioContext.current ??= new window.AudioContext()
        worker = getSpeechWorker()
      } catch {
        fail('No se pudo iniciar el lector en español. Vuelve a pulsar Escuchar.')
        return
      }
      let source
      let timer
      let index = 0
      let pendingId
      const playback = { group, cancel() {
        clearTimeout(timer)
        if (speechWorker.current === worker) {
          worker.onmessage = null
          worker.onerror = null
          worker.postMessage({ id: null })
        }
        if (source) {
          source.onended = null
          source.stop()
        }
      } }
      const current = () => active.current === playback
      const cannotPlay = () => {
        if (!current()) return
        speechWorker.current = null
        worker.terminate()
        fail('No se pudo iniciar la voz de Ruti. Recarga la página y vuelve a intentarlo.')
      }
      const readNext = () => {
        clearTimeout(timer)
        if (!current()) return
        if (index === lines.length) {
          stop(group)
          return
        }
        timer = setTimeout(cannotPlay, 90_000)
        pendingId = ++requestId.current
        worker.postMessage({ id: pendingId, text: lines[index].trim() })
      }
      active.current = playback
      setState({ id, group, pathname, playing: true, message: 'Preparando la voz en español. La primera carga puede tardar un poco.' })
      worker.onerror = cannotPlay
      worker.onmessage = async ({ data }) => {
        if (!current() || data.id !== pendingId) return
        clearTimeout(timer)
        if (data.error) return cannotPlay()
        try {
          const buffer = await context.decodeAudioData(data.audio)
          if (!current()) return
          source = context.createBufferSource()
          source.buffer = buffer
          source.connect(context.destination)
          source.onended = () => {
            source = null
            index++
            readNext()
          }
          source.start()
          if (index === 0) setState({ id, group, pathname, playing: true })
        } catch {
          cannotPlay()
        }
      }
      timer = setTimeout(cannotPlay, 15_000)
      void context.resume().then(readNext, cannotPlay)
      return
    }
    const playback = { group, utterance: null, cancel: () => synthesis.cancel() }
    active.current = playback
    setState({ id, group, pathname, playing: true })
    function next(index) {
      if (active.current !== playback) return
      if (index === lines.length) {
        active.current = null
        setState(null)
        return
      }
      const utterance = new window.SpeechSynthesisUtterance(lines[index].trim())
      playback.utterance = utterance
      utterance.voice = voice
      utterance.lang = voice.lang
      utterance.rate = 0.9
      utterance.onend = () => next(index + 1)
      utterance.onerror = () => {
        if (active.current === playback) fail('El dispositivo no pudo reproducir la lectura. Vuelve a pulsar Escuchar.')
      }
      try {
        synthesis.speak(utterance)
      } catch {
        fail('El dispositivo no pudo reproducir la lectura. Vuelve a pulsar Escuchar.')
      }
    }
    next(0)
  }

  function toggleCursor() {
    stop()
    if (!cursorEnabled && document.documentElement.lang !== 'en' && !localSpanishVoice(synthesis) && window.AudioContext) {
      try {
        const context = audioContext.current ??= new window.AudioContext()
        void context.resume().catch(() => {})
        if (window.Worker) getSpeechWorker().postMessage({ warmup: true })
      } catch {
        // The reader reports audio availability when an item is selected.
      }
    }
    setCursorEnabled(!cursorEnabled)
  }

  return <SpeechContext.Provider value={{
    state: state?.pathname === pathname ? state : null, play, stop, cursorEnabled, toggleCursor,
  }}>
    {children}
  </SpeechContext.Provider>
}

export function ReadAloudButton({ id, group, label, getText, compact = false }) {
  const { state, play, stop, cursorEnabled } = useSpeech()
  if (cursorEnabled) return null
  const playing = state?.id === id && state.playing
  return <span className="read-aloud-control">
    <button type="button" className="button button-light button-sm read-aloud-button"
      aria-label={playing ? 'Detener lectura' : label}
      title={playing ? 'Detener lectura' : label}
      onClick={() => playing ? stop(group) : play({ id, group, text: getText() })}>
      {playing ? <Square size={16} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
      {(!compact || playing) && <span>{playing ? 'Detener lectura' : label}</span>}
    </button>
    {state?.id === id && state.message && <span className="read-aloud-feedback" role="status">{state.message}</span>}
  </span>
}

export function CursorReadButton({ compact = false }) {
  const { state, cursorEnabled, toggleCursor } = useSpeech()
  const label = cursorEnabled ? 'Desactivar lectura con el cursor' : 'Activar lectura con el cursor'
  return <span className="read-aloud-control cursor-read-control" data-cursor-ignore>
    <button type="button" className="button button-light button-sm read-aloud-button"
      aria-label={label} title={label} aria-pressed={cursorEnabled} onClick={toggleCursor}>
      {cursorEnabled ? <Square size={16} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
      {!compact && <span>{cursorEnabled ? 'Detener lector' : 'Leer con el cursor'}</span>}
    </button>
    {cursorEnabled && state?.group === 'cursor' && state.message && (
      <span className="read-aloud-feedback" role="status">{state.message}</span>
    )}
  </span>
}
