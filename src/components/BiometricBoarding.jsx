import { useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, Eye, Fingerprint, Loader2, ShieldCheck, Trash2, VideoOff } from 'lucide-react'
import { Notice, Status } from './ui'
import { api } from '../services/api'

let faceApiPromise = null

async function loadFaceEngine() {
  if (!faceApiPromise) {
    faceApiPromise = (async () => {
      const faceapi = await import('@vladmandic/face-api')
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models'),
        faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
      ])
      return faceapi
    })()
  }
  return faceApiPromise
}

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

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function eyeAspectRatio(eye) {
  const vertical1 = dist(eye[1], eye[5])
  const vertical2 = dist(eye[2], eye[4])
  const horizontal = dist(eye[0], eye[3]) || 1
  return (vertical1 + vertical2) / (2 * horizontal)
}

function headYawRatio(landmarks) {
  const leftEye = landmarks.getLeftEye()
  const rightEye = landmarks.getRightEye()
  const nose = landmarks.getNose()
  const leftX = leftEye[0].x
  const rightX = rightEye[3].x
  const noseX = nose[3].x
  const span = Math.abs(rightX - leftX) || 1
  return (noseX - leftX) / span
}

function serializeDescriptor(float32) {
  return JSON.stringify(Array.from(float32, v => Number(v.toFixed(4))))
}

export function BiometricBoarding({ token, tripId, student, stage, onConfirmed }) {
  const [mode, setMode] = useState('facial')
  const [enrolled, setEnrolled] = useState({ facial: null, huella: null })
  const [consent, setConsent] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [engineLoading, setEngineLoading] = useState(false)
  const [faceDetected, setFaceDetected] = useState(false)
  const [livenessPassed, setLivenessPassed] = useState(false)
  const [livenessHint, setLivenessHint] = useState('Parpadea o gira levemente la cabeza para superar la prueba de vida.')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [webauthnReady, setWebauthnReady] = useState(false)

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const faceApiRef = useRef(null)
  const livenessRef = useRef({ minEar: 1, maxEar: 0, minYaw: 1, maxYaw: 0, frames: 0 })
  const studentId = student?.estudiante_id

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
    if (!studentId) return
    const controller = new AbortController()
    livenessRef.current = { minEar: 1, maxEar: 0, minYaw: 1, maxYaw: 0, frames: 0 }
    api(`/operaciones/chofer/estudiantes/${studentId}/biometria`, { token, signal: controller.signal })
      .then(({ metodos }) => {
        if (controller.signal.aborted) return
        const next = { facial: null, huella: null }
        for (const item of metodos) next[item.metodo] = item
        setEnrolled(next)
        setLivenessPassed(false)
        setLivenessHint('Parpadea o gira levemente la cabeza para superar la prueba de vida.')
      })
      .catch(() => {})
    return () => controller.abort()
  }, [studentId, token])

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
  }, [])

  // Bucle real de detección facial (68 puntos) y prueba de vida (anti-fotografía)
  useEffect(() => {
    if (!cameraOn || mode !== 'facial' || livenessPassed || busy) return
    let cancelled = false
    let timer

    async function tick() {
      if (cancelled) return
      const video = videoRef.current
      const faceapi = faceApiRef.current
      if (video && faceapi && video.readyState >= 2) {
        try {
          const detection = await faceapi
            .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }))
            .withFaceLandmarks(true)
          if (cancelled) return
          if (detection) {
            setFaceDetected(true)
            const ear = (eyeAspectRatio(detection.landmarks.getLeftEye()) + eyeAspectRatio(detection.landmarks.getRightEye())) / 2
            const yaw = headYawRatio(detection.landmarks)
            const tracker = livenessRef.current
            tracker.frames += 1
            tracker.minEar = Math.min(tracker.minEar, ear)
            tracker.maxEar = Math.max(tracker.maxEar, ear)
            tracker.minYaw = Math.min(tracker.minYaw, yaw)
            tracker.maxYaw = Math.max(tracker.maxYaw, yaw)

            const blinked = tracker.maxEar - tracker.minEar >= 0.055 && tracker.minEar < 0.27
            const turned = tracker.maxYaw - tracker.minYaw >= 0.14
            if (tracker.frames >= 3 && (blinked || turned)) {
              setLivenessPassed(true)
              setLivenessHint(blinked ? 'Prueba de vida confirmada (parpadeo natural detectado).' : 'Prueba de vida confirmada (movimiento facial detectado).')
            }
          } else {
            setFaceDetected(false)
          }
        } catch {
          // Reintenta en el siguiente fotograma si el video aún inicializa
        }
      }
      if (!cancelled) timer = setTimeout(tick, 280)
    }

    timer = setTimeout(tick, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [cameraOn, mode, livenessPassed, busy])

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraOn(false)
    setFaceDetected(false)
    setLivenessPassed(false)
    livenessRef.current = { minEar: 1, maxEar: 0, minYaw: 1, maxYaw: 0, frames: 0 }
  }

  async function startCamera() {
    setFeedback(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setFeedback({ error: true, message: 'Tu navegador no permite acceso a la cámara. Usa HTTPS o localhost.' })
      return
    }
    setEngineLoading(true)
    try {
      const [faceapi, stream] = await Promise.all([
        loadFaceEngine(),
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        }),
      ])
      faceApiRef.current = faceapi
      streamRef.current = stream
      livenessRef.current = { minEar: 1, maxEar: 0, minYaw: 1, maxYaw: 0, frames: 0 }
      setLivenessPassed(false)
      setLivenessHint('Parpadea o gira levemente la cabeza para superar la prueba de vida.')
      setCameraOn(true)
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream
      })
    } catch {
      setFeedback({ error: true, message: 'No se pudo iniciar la cámara o cargar los modelos neuronales faciales.' })
    } finally {
      setEngineLoading(false)
    }
  }

  async function captureNeuralDescriptor() {
    const faceapi = faceApiRef.current
    const video = videoRef.current
    if (!faceapi || !video || !cameraOn) throw new Error('Enciende la cámara primero.')
    const detection = await faceapi
      .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
      .withFaceLandmarks(true)
      .withFaceDescriptor()
    if (!detection?.descriptor) {
      throw new Error('No se detectó un rostro humano claro frente a la cámara. Mira de frente con buena luz.')
    }
    return detection.descriptor
  }

  async function enrollFacial() {
    if (!consent) {
      setFeedback({ error: true, message: 'Confirma el consentimiento informado del encargado antes de registrar biometría.' })
      return
    }
    if (!livenessPassed) {
      setFeedback({ error: true, message: 'Completa primero la prueba de vida (parpadea o gira suavemente la cabeza).' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const descriptor = await captureNeuralDescriptor()
      const plantilla = serializeDescriptor(descriptor)
      await api(`/operaciones/chofer/estudiantes/${student.estudiante_id}/biometria`, {
        token,
        method: 'POST',
        body: { metodo: 'facial', plantilla, consentimiento: true },
      })
      setEnrolled(cur => ({ ...cur, facial: { metodo: 'facial', plantilla, registrado_en: new Date().toISOString() } }))
      setFeedback({ message: `Vector biométrico facial de 128 dimensiones registrado para ${student.nombre} (sin guardar fotografía).` })
      onConfirmed?.(false)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  async function verifyFacialAndBoard() {
    if (!enrolled.facial?.plantilla) {
      setFeedback({ error: true, message: 'Este estudiante aún no tiene biometría facial registrada.' })
      return
    }
    if (!livenessPassed) {
      setFeedback({ error: true, message: 'Prueba de vida pendiente: parpadea o mueve levemente la cabeza frente a la cámara.' })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const savedArr = JSON.parse(enrolled.facial.plantilla)
      if (!Array.isArray(savedArr) || savedArr.length !== 128) {
        setFeedback({ error: true, message: 'La plantilla anterior requiere actualizarse. Pulsa «Actualizar rostro» para registrar el vector neuronal de 128 dimensiones.' })
        return
      }
      const liveDescriptor = await captureNeuralDescriptor()
      const savedDescriptor = new Float32Array(savedArr)
      const distance = faceApiRef.current.euclideanDistance(savedDescriptor, liveDescriptor)
      const confidence = Math.max(0, Math.min(100, Math.round((1 - distance) * 100)))
      if (distance >= 0.55) {
        setFeedback({
          error: true,
          message: `Rostro no coincide con ${student.nombre} (distancia euclidiana ${distance.toFixed(2)} ≥ 0.55). Abordaje no confirmado.`,
        })
        return
      }
      await api(`/operaciones/chofer/recorridos/${tripId}/abordajes`, {
        token,
        method: 'POST',
        body: { estudianteId: student.estudiante_id, etapa: stage, resultado: 'confirmado', metodo: 'facial' },
      })
      stopCamera()
      setFeedback({
        message: `Abordaje confirmado por red neuronal facial para ${student.nombre} (similitud ${confidence}%, distancia ${distance.toFixed(2)}).`,
      })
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
            Estudiante seleccionado: <strong>{student.nombre}</strong> · Red neuronal facial 128-D con prueba de vida anti-foto y huella WebAuthn (Ley N.º 8968: sin guardar fotografías).
          </p>
        </div>
        <div className="inline-actions">
          <button
            type="button"
            className={'button button-sm ' + (mode === 'facial' ? 'button-primary' : 'button-light')}
            onClick={() => { setMode('facial'); setFeedback(null) }}
          >
            <Camera size={15} aria-hidden="true" /> Biometría facial (128-D)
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
          {enrolled.facial ? <><CheckCircle2 size={14} aria-hidden="true" /> Facial 128-D registrada</> : 'Facial sin registrar'}
        </Status>
        <Status tone={enrolled.huella ? 'teal' : 'navy'}>
          {enrolled.huella ? <><CheckCircle2 size={14} aria-hidden="true" /> Huella registrada</> : 'Huella sin registrar'}
        </Status>
        {cameraOn && (
          <>
            <Status tone={faceDetected ? 'teal' : 'gold'}>
              {faceDetected ? 'Rostro detectado (68 puntos)' : 'Buscando rostro humano…'}
            </Status>
            <Status tone={livenessPassed ? 'teal' : 'gold'}>
              <Eye size={14} aria-hidden="true" /> {livenessPassed ? 'Prueba de vida superada' : 'Prueba de vida pendiente'}
            </Status>
          </>
        )}
      </div>

      <label className="check-row">
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />
        Confirmo que el encargado legal otorgó consentimiento informado para verificación biométrica (Ley N.º 8968).
      </label>

      {cameraOn && mode === 'facial' && <p className="subtle">{livenessHint}</p>}
      {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}

      {mode === 'facial' ? (
        <div className="biometric-panel">
          <div className="biometric-camera-wrap">
            {cameraOn ? (
              <>
                <video ref={videoRef} autoPlay playsInline muted className="biometric-video" />
                <div className={'face-guide-oval' + (livenessPassed ? ' face-guide-ok' : '')} aria-hidden="true" />
              </>
            ) : (
              <div className="biometric-placeholder">
                {engineLoading ? <Loader2 size={28} className="spin" aria-hidden="true" /> : <Camera size={28} aria-hidden="true" />}
                <span>
                  {engineLoading
                    ? 'Cargando red neuronal de reconocimiento facial y 68 puntos…'
                    : 'Enciende la cámara web para detección facial 128-D con prueba de vida'}
                </span>
              </div>
            )}
          </div>
          <div className="inline-actions">
            {!cameraOn ? (
              <button type="button" className="button button-primary" disabled={busy || engineLoading} onClick={startCamera}>
                {engineLoading ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}
                {engineLoading ? 'Cargando modelos…' : 'Encender cámara'}
              </button>
            ) : (
              <>
                <button type="button" className="button button-light" disabled={busy} onClick={stopCamera}>
                  <VideoOff size={16} aria-hidden="true" /> Apagar cámara
                </button>
                <button type="button" className="button button-light" disabled={busy || !livenessPassed} onClick={enrollFacial}>
                  {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}
                  {busy ? 'Procesando…' : enrolled.facial ? 'Actualizar rostro' : 'Registrar rostro'}
                </button>
                <button type="button" className="button button-primary" disabled={busy || !enrolled.facial || !livenessPassed} onClick={verifyFacialAndBoard}>
                  {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
                  {busy ? 'Verificando…' : 'Verificar y confirmar abordaje'}
                </button>
              </>
            )}
            {enrolled.facial && (
              <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => revoke('facial')}>
                <Trash2 size={14} aria-hidden="true" /> Revocar facial
              </button>
            )}
          </div>
          {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}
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
