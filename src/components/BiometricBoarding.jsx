import { useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, Fingerprint, ShieldCheck, Trash2, VideoOff } from 'lucide-react'
import { Notice, Status } from './ui'
import { api } from '../services/api'

function toBase64Url(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

function extractFacialDescriptor(video) {
  const width = video.videoWidth || 320
  const height = video.videoHeight || 240
  const side = Math.min(width, height) * 0.62
  const sx = (width - side) / 2
  const sy = (height - side) / 2
  const canvas = document.createElement('canvas')
  canvas.width = 8
  canvas.height = 8
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(video, sx, sy, side, side, 0, 0, 8, 8)
  const { data } = ctx.getImageData(0, 0, 8, 8)
  const values = []
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    values.push(lum)
  }
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length
  const centered = values.map(v => v - mean)
  const norm = Math.hypot(...centered) || 1
  return centered.map(v => Number((v / norm).toFixed(4)))
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  return dot / ((Math.sqrt(na) * Math.sqrt(nb)) || 1)
}

export function BiometricBoarding({ token, tripId, student, stage, onConfirmed }) {
  const [mode, setMode] = useState('facial')
  const [enrolled, setEnrolled] = useState({ facial: null, huella: null })
  const [consent, setConsent] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [webauthnReady, setWebauthnReady] = useState(false)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  useEffect(() => {
    let active = true
    if (typeof window !== 'undefined' && window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable) {
      window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
        .then(ok => { if (active) setWebauthnReady(Boolean(ok)) })
        .catch(() => { if (active) setWebauthnReady(false) })
    }
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!student) return
    const controller = new AbortController()
    api(`/operaciones/chofer/estudiantes/${student.estudiante_id}/biometria`, { token, signal: controller.signal })
      .then(({ metodos }) => {
        if (controller.signal.aborted) return
        const next = { facial: null, huella: null }
        for (const item of metodos) next[item.metodo] = item
        setEnrolled(next)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [student, token])

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
  }, [])

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraOn(false)
  }

  async function startCamera() {
    setFeedback(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setFeedback({ error: true, message: 'Tu navegador no permite acceso a la cámara. Usa HTTPS o localhost.' })
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOn(true)
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream
      })
    } catch {
      setFeedback({ error: true, message: 'Permite el acceso a la cámara web para usar biometría facial.' })
    }
  }

  async function enrollFacial() {
    if (!videoRef.current || !cameraOn) {
      setFeedback({ error: true, message: 'Primero enciende la cámara y centra el rostro.' })
      return
    }
    if (!consent) {
      setFeedback({ error: true, message: 'Confirma el consentimiento informado del encargado antes de registrar biometría.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const vector = extractFacialDescriptor(videoRef.current)
      const plantilla = JSON.stringify(vector)
      await api(`/operaciones/chofer/estudiantes/${student.estudiante_id}/biometria`, {
        token,
        method: 'POST',
        body: { metodo: 'facial', plantilla, consentimiento: true },
      })
      setEnrolled(cur => ({ ...cur, facial: { metodo: 'facial', plantilla, registrado_en: new Date().toISOString() } }))
      setFeedback({ message: `Plantilla matemática facial registrada para ${student.nombre} (sin almacenar fotografía).` })
      onConfirmed?.(false)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  async function verifyFacialAndBoard() {
    if (!videoRef.current || !cameraOn) {
      setFeedback({ error: true, message: 'Enciende la cámara para verificar el rostro en vivo.' })
      return
    }
    if (!enrolled.facial?.plantilla) {
      setFeedback({ error: true, message: 'Este estudiante aún no tiene biometría facial registrada.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const saved = JSON.parse(enrolled.facial.plantilla)
      const live = extractFacialDescriptor(videoRef.current)
      const score = cosineSimilarity(saved, live)
      const percent = Math.max(0, Math.min(100, Math.round(score * 100)))
      if (score < 0.78) {
        setFeedback({
          error: true,
          message: `Coincidencia facial insuficiente (${percent}%). Mejora la iluminación, centra el rostro o usa respaldo manual/PIN.`,
        })
        return
      }
      await api(`/operaciones/chofer/recorridos/${tripId}/abordajes`, {
        token,
        method: 'POST',
        body: { estudianteId: student.estudiante_id, etapa: stage, resultado: 'confirmado', metodo: 'facial' },
      })
      stopCamera()
      setFeedback({ message: `Abordaje confirmado por biometría facial (${percent}% de coincidencia) para ${student.nombre}.` })
      onConfirmed?.(true)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  async function enrollFingerprint() {
    if (!consent) {
      setFeedback({ error: true, message: 'Confirma el consentimiento informado del encargado antes de registrar huella.' })
      return
    }
    if (!window.PublicKeyCredential || !navigator.credentials) {
      setFeedback({ error: true, message: 'Este navegador no soporta WebAuthn para lector de huella dactilar.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32))
      const userId = new TextEncoder().encode(`rutasegura-est-${student.estudiante_id}`)
      const credential = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'RutaSegura CR', id: window.location.hostname },
          user: { id: userId, name: `est-${student.estudiante_id}@rutasegura.local`, displayName: student.nombre },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
          timeout: 60000,
          attestation: 'none',
        },
      })
      if (!credential?.rawId) throw new Error('No se obtuvo credencial del lector biométrico.')
      const plantilla = toBase64Url(credential.rawId)
      await api(`/operaciones/chofer/estudiantes/${student.estudiante_id}/biometria`, {
        token,
        method: 'POST',
        body: { metodo: 'huella', plantilla, consentimiento: true },
      })
      setEnrolled(cur => ({ ...cur, huella: { metodo: 'huella', plantilla, registrado_en: new Date().toISOString() } }))
      setFeedback({ message: `Lector de huella / biometría WebAuthn vinculado para ${student.nombre}.` })
      onConfirmed?.(false)
    } catch (failure) {
      setFeedback({
        error: true,
        message: failure.name === 'NotAllowedError'
          ? 'Verificación biométrica cancelada o sin lector de huella / Windows Hello configurado en este equipo.'
          : failure.message,
      })
    } finally {
      setBusy(false)
    }
  }

  async function verifyFingerprintAndBoard() {
    if (!enrolled.huella?.plantilla) {
      setFeedback({ error: true, message: 'Primero registra la huella dactilar para este estudiante.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32))
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: window.location.hostname,
          allowCredentials: [{ type: 'public-key', id: fromBase64Url(enrolled.huella.plantilla) }],
          userVerification: 'required',
          timeout: 60000,
        },
      })
      if (!assertion) throw new Error('No se completó la verificación de huella.')
      await api(`/operaciones/chofer/recorridos/${tripId}/abordajes`, {
        token,
        method: 'POST',
        body: { estudianteId: student.estudiante_id, etapa: stage, resultado: 'confirmado', metodo: 'huella' },
      })
      setFeedback({ message: `Abordaje confirmado con lector de huella dactilar para ${student.nombre}.` })
      onConfirmed?.(true)
    } catch (failure) {
      setFeedback({
        error: true,
        message: failure.name === 'NotAllowedError'
          ? 'Lectura de huella cancelada o rechazada por el dispositivo.'
          : failure.message,
      })
    } finally {
      setBusy(false)
    }
  }

  async function revoke(method) {
    if (!window.confirm(`¿Revocar y eliminar la plantilla de ${method} para ${student.nombre}?`)) return
    setBusy(true)
    setFeedback(null)
    try {
      await api(`/operaciones/chofer/estudiantes/${student.estudiante_id}/biometria/${method}`, {
        token,
        method: 'DELETE',
      })
      setEnrolled(cur => ({ ...cur, [method]: null }))
      setFeedback({ message: `Plantilla biométrica (${method}) revocada y eliminada.` })
      onConfirmed?.(false)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  if (!student) return null

  return (
    <div className="biometric-box">
      <div className="biometric-head">
        <div>
          <h3>Verificación biométrica de abordaje</h3>
          <p className="subtle">
            Estudiante seleccionado: <strong>{student.nombre}</strong> · Privacidad Ley N.º 8968: no se guardan fotos ni imágenes de huellas, solo plantillas matemáticas revocables.
          </p>
        </div>
        <div className="inline-actions">
          <button
            type="button"
            className={'button button-sm ' + (mode === 'facial' ? 'button-primary' : 'button-light')}
            onClick={() => { setMode('facial'); setFeedback(null) }}
          >
            <Camera size={15} aria-hidden="true" /> Biometría facial
          </button>
          <button
            type="button"
            className={'button button-sm ' + (mode === 'huella' ? 'button-primary' : 'button-light')}
            onClick={() => { stopCamera(); setMode('huella'); setFeedback(null) }}
          >
            <Fingerprint size={15} aria-hidden="true" /> Huella dactilar (WebAuthn)
          </button>
        </div>
      </div>

      <div className="biometric-status-row">
        <Status tone={enrolled.facial ? 'teal' : 'navy'}>
          {enrolled.facial ? <><CheckCircle2 size={14} aria-hidden="true" /> Facial registrada</> : 'Facial sin registrar'}
        </Status>
        <Status tone={enrolled.huella ? 'teal' : 'navy'}>
          {enrolled.huella ? <><CheckCircle2 size={14} aria-hidden="true" /> Huella registrada</> : 'Huella sin registrar'}
        </Status>
      </div>

      <label className="check-row">
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />
        Confirmo que el encargado legal otorgó consentimiento informado para verificación biométrica (Ley N.º 8968).
      </label>

      {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}

      {mode === 'facial' ? (
        <div className="biometric-panel">
          <div className="biometric-camera-wrap">
            {cameraOn ? (
              <>
                <video ref={videoRef} autoPlay playsInline muted className="biometric-video" />
                <div className="face-guide-oval" aria-hidden="true" />
              </>
            ) : (
              <div className="biometric-placeholder">
                <Camera size={28} aria-hidden="true" />
                <span>Enciende la cámara web para enrolar o verificar el rostro en tiempo real</span>
              </div>
            )}
          </div>
          <div className="inline-actions">
            {!cameraOn ? (
              <button type="button" className="button button-primary" disabled={busy} onClick={startCamera}>
                <Camera size={16} aria-hidden="true" /> Encender cámara
              </button>
            ) : (
              <>
                <button type="button" className="button button-light" disabled={busy} onClick={stopCamera}>
                  <VideoOff size={16} aria-hidden="true" /> Apagar cámara
                </button>
                <button type="button" className="button button-light" disabled={busy} onClick={enrollFacial}>
                  <ShieldCheck size={16} aria-hidden="true" /> {enrolled.facial ? 'Actualizar rostro' : 'Registrar rostro'}
                </button>
                <button type="button" className="button button-primary" disabled={busy || !enrolled.facial} onClick={verifyFacialAndBoard}>
                  <CheckCircle2 size={16} aria-hidden="true" /> Verificar y confirmar abordaje
                </button>
              </>
            )}
            {enrolled.facial && (
              <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => revoke('facial')}>
                <Trash2 size={14} aria-hidden="true" /> Revocar facial
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="biometric-panel">
          <p className="subtle">
            {webauthnReady
              ? 'Lector biométrico del dispositivo (Windows Hello / sensor de huella) detectado y listo.'
              : 'Este equipo no reporta lector de huella/Windows Hello configurado; puedes intentar vincular un autenticador USB o usar Biometría facial / PIN de custodia.'}
          </p>
          <div className="inline-actions">
            <button type="button" className="button button-light" disabled={busy} onClick={enrollFingerprint}>
              <Fingerprint size={16} aria-hidden="true" /> {enrolled.huella ? 'Re-registrar huella' : 'Registrar huella dactilar'}
            </button>
            <button type="button" className="button button-primary" disabled={busy || !enrolled.huella} onClick={verifyFingerprintAndBoard}>
              <CheckCircle2 size={16} aria-hidden="true" /> Verificar huella y confirmar abordaje
            </button>
            {enrolled.huella && (
              <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => revoke('huella')}>
                <Trash2 size={14} aria-hidden="true" /> Revocar huella
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
