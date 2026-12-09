import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  CheckCircle2,
  Eye,
  Fingerprint,
  Loader2,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  VideoOff,
} from 'lucide-react'
import { Notice, Status } from './ui'
import { api } from '../services/api'

const MATCH_THRESHOLD = 0.55
const DUPLICATE_THRESHOLD = 0.45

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

function mouthAspectRatio(mouth) {
  const vertical = (dist(mouth[13], mouth[19]) + dist(mouth[14], mouth[18]) + dist(mouth[15], mouth[17])) / 3
  const horizontal = dist(mouth[0], mouth[6]) || 1
  return vertical / horizontal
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

function averageDescriptors(descriptors) {
  const dim = descriptors[0].length
  const avg = new Float32Array(dim)
  for (const desc of descriptors) {
    for (let i = 0; i < dim; i++) avg[i] += desc[i]
  }
  let norm = 0
  for (let i = 0; i < dim; i++) {
    avg[i] /= descriptors.length
    norm += avg[i] * avg[i]
  }
  const len = Math.sqrt(norm) || 1
  for (let i = 0; i < dim; i++) avg[i] /= len
  return avg
}

function serializeDescriptor(float32) {
  return JSON.stringify(Array.from(float32, v => Number(v.toFixed(4))))
}

function calibratedSimilarity(distance) {
  return Math.max(0, Math.min(99, Math.round(Math.exp(-distance * distance * 1.4) * 100)))
}

function parseTemplateRows(rows) {
  const parsed = []
  for (const row of rows ?? []) {
    try {
      const arr = JSON.parse(row.plantilla)
      if (Array.isArray(arr) && arr.length === 128) {
        parsed.push({
          estudiante_id: row.estudiante_id,
          nombre: row.nombre,
          institucion: row.institucion,
          parada: row.parada,
          orden_programado: row.orden_programado,
          descriptor: new Float32Array(arr),
        })
      }
    } catch {
      // Ignora plantillas incompatibles
    }
  }
  return parsed
}

function matchDescriptor(liveDescriptor, templates, faceapi) {
  let best = null
  for (const tpl of templates) {
    const distance = faceapi.euclideanDistance(tpl.descriptor, liveDescriptor)
    if (!best || distance < best.distance) best = { ...tpl, distance }
  }
  if (!best) return { matched: false, hasTemplates: false, distance: null, confidence: 0 }
  const confidence = calibratedSimilarity(best.distance)
  if (best.distance < MATCH_THRESHOLD) {
    return {
      matched: true,
      hasTemplates: true,
      estudiante_id: best.estudiante_id,
      nombre: best.nombre,
      institucion: best.institucion,
      parada: best.parada,
      orden_programado: best.orden_programado,
      distance: best.distance,
      confidence,
    }
  }
  return { matched: false, hasTemplates: true, distance: best.distance, confidence }
}

function mapPointToCover(x, y, videoW, videoH, canvasW, canvasH) {
  const scale = Math.max(canvasW / videoW, canvasH / videoH)
  const offsetX = (canvasW - videoW * scale) / 2
  const offsetY = (canvasH - videoH * scale) / 2
  return {
    x: canvasW - (x * scale + offsetX),
    y: y * scale + offsetY,
  }
}

function drawFaceOverlay(canvas, video, detection, match, livenessPassed) {
  if (!canvas || !video || !video.videoWidth || !video.videoHeight) return
  const width = canvas.clientWidth || 440
  const height = canvas.clientHeight || 330
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, width, height)
  if (!detection) return

  const { box } = detection.detection
  const topLeft = mapPointToCover(box.x + box.width, box.y, video.videoWidth, video.videoHeight, width, height)
  const bottomRight = mapPointToCover(box.x, box.y + box.height, video.videoWidth, video.videoHeight, width, height)
  const bx = topLeft.x
  const by = topLeft.y
  const bw = bottomRight.x - topLeft.x
  const bh = bottomRight.y - topLeft.y

  const strokeColor = match?.matched
    ? '#2dd4a0'
    : match?.hasTemplates
      ? '#f5b953'
      : livenessPassed
        ? '#58c4dd'
        : '#f6dd9f'

  ctx.save()
  ctx.strokeStyle = strokeColor
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(bx, by, bw, bh, 12)
  ctx.stroke()

  // Puntos clave faciales (malla biométrica de 68 puntos)
  const pts = detection.landmarks?.positions ?? []
  ctx.fillStyle = strokeColor
  for (let i = 0; i < pts.length; i += 2) {
    const p = mapPointToCover(pts[i].x, pts[i].y, video.videoWidth, video.videoHeight, width, height)
    ctx.beginPath()
    ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2)
    ctx.fill()
  }

  // Etiqueta flotante con el nombre reconocido sobre el rostro
  const tagText = match?.matched
    ? `${match.nombre} · ${match.confidence}%`
    : match?.hasTemplates
      ? 'Rostro no registrado'
      : livenessPassed
        ? 'Rostro listo para registrar'
        : 'Verificando prueba de vida…'

  ctx.font = '600 13px system-ui, -apple-system, sans-serif'
  const textW = ctx.measureText(tagText).width
  const padX = 10
  const pillW = textW + padX * 2
  const pillH = 24
  const pillX = Math.max(8, Math.min(width - pillW - 8, bx + (bw - pillW) / 2))
  const pillY = by > 32 ? by - pillH - 6 : by + 6

  ctx.fillStyle = match?.matched ? 'rgba(10, 102, 87, 0.92)' : 'rgba(15, 34, 54, 0.88)'
  ctx.beginPath()
  ctx.roundRect(pillX, pillY, pillW, pillH, 8)
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'middle'
  ctx.fillText(tagText, pillX + padX, pillY + pillH / 2)
  ctx.restore()
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

export function BiometricBoarding({ token, tripId, student, passengers = [], stage, onConfirmed, onSelectStudent }) {
  const [mode, setMode] = useState('facial')
  const [enrolled, setEnrolled] = useState({ facial: null, huella: null })
  const [enrolledIds, setEnrolledIds] = useState([])
  const [templatesVersion, setTemplatesVersion] = useState(0)
  const [recognized, setRecognized] = useState(null)
  const [consent, setConsent] = useState(false)
  const [autoBoard, setAutoBoard] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [engineLoading, setEngineLoading] = useState(false)
  const [faceDetected, setFaceDetected] = useState(false)
  const [livenessPassed, setLivenessPassed] = useState(false)
  const [livenessPct, setLivenessPct] = useState(0)
  const [livenessHint, setLivenessHint] = useState('Mira a la cámara y parpadea o mueve suavemente la cabeza.')
  const [busyLabel, setBusyLabel] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [webauthnReady, setWebauthnReady] = useState(false)

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const faceApiRef = useRef(null)
  const tripTemplatesRef = useRef([])
  const livenessRef = useRef({ baselineEar: null, minEar: 1, maxEar: 0, minYaw: 1, maxYaw: 0, minMar: 1, maxMar: 0, frames: 0 })
  const livenessPassedRef = useRef(false)
  const recognizedRef = useRef(null)
  const studentIdRef = useRef(null)
  const autoSelectModeRef = useRef(true)
  const lastAutoIdRef = useRef(null)
  const autoBoardRef = useRef(false)
  const autoBoardCooldownRef = useRef(new Map())
  const passengersRef = useRef(passengers)
  const stageRef = useRef(stage)
  const onSelectStudentRef = useRef(onSelectStudent)
  const onConfirmedRef = useRef(onConfirmed)

  const busy = Boolean(busyLabel)
  const studentId = student?.estudiante_id ?? null
  const activeEnrolled = studentId ? enrolled : { facial: null, huella: null }
  const templatesCount = enrolledIds.length

  useEffect(() => {
    onSelectStudentRef.current = onSelectStudent
    onConfirmedRef.current = onConfirmed
    passengersRef.current = passengers
    stageRef.current = stage
    autoBoardRef.current = autoBoard
  }, [onSelectStudent, onConfirmed, passengers, stage, autoBoard])

  useEffect(() => {
    studentIdRef.current = studentId
    if (!studentId) {
      autoSelectModeRef.current = true
      lastAutoIdRef.current = null
    } else if (Number(studentId) !== Number(lastAutoIdRef.current)) {
      autoSelectModeRef.current = false
    }
  }, [studentId])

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
    if (!tripId) return
    const controller = new AbortController()
    api(`/operaciones/chofer/recorridos/${tripId}/biometria-facial`, { token, signal: controller.signal })
      .then(({ plantillas }) => {
        if (controller.signal.aborted) return
        const parsed = parseTemplateRows(plantillas)
        tripTemplatesRef.current = parsed
        setEnrolledIds(parsed.map(item => item.estudiante_id))
      })
      .catch(() => {})
    return () => controller.abort()
  }, [tripId, token, templatesVersion])

  useEffect(() => {
    if (!studentId) return
    const controller = new AbortController()
    api(`/operaciones/chofer/estudiantes/${studentId}/biometria`, { token, signal: controller.signal })
      .then(({ metodos }) => {
        if (controller.signal.aborted) return
        const next = { facial: null, huella: null }
        for (const item of metodos) next[item.metodo] = item
        setEnrolled(next)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [studentId, token])

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
  }, [])

  function isStageAlreadyConfirmed(targetStudentId, targetStage) {
    const row = (passengersRef.current ?? []).find(p => Number(p.estudiante_id) === Number(targetStudentId))
    return Boolean(row?.etapas?.split(',').includes(targetStage))
  }

  function resetLivenessTracker() {
    livenessRef.current = { baselineEar: null, minEar: 1, maxEar: 0, minYaw: 1, maxYaw: 0, minMar: 1, maxMar: 0, frames: 0 }
    livenessPassedRef.current = false
    setLivenessPassed(false)
    setLivenessPct(0)
    setLivenessHint('Mira a la cámara y parpadea o mueve suavemente la cabeza.')
  }

  function clearCanvas() {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx?.clearRect(0, 0, canvas.width, canvas.height)
  }

  // Bucle en vivo: malla 68 puntos + prueba de vida progresiva + identificación facial 1:N en tiempo real
  useEffect(() => {
    if (!cameraOn || mode !== 'facial' || busy) return
    let cancelled = false
    let timer
    let frameCount = 0

    async function tick() {
      if (cancelled) return
      const video = videoRef.current
      const faceapi = faceApiRef.current
      if (video && faceapi && video.readyState >= 2) {
        try {
          const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 })
          const shouldIdentify = tripTemplatesRef.current.length > 0 && (
            livenessPassedRef.current || frameCount === 0 || frameCount % 3 === 0
          )
          frameCount += 1

          const detection = shouldIdentify
            ? await faceapi.detectSingleFace(video, opts).withFaceLandmarks(true).withFaceDescriptor()
            : await faceapi.detectSingleFace(video, opts).withFaceLandmarks(true)

          if (cancelled) return
          if (detection) {
            setFaceDetected(true)
            if (!livenessPassedRef.current) {
              const ear = (eyeAspectRatio(detection.landmarks.getLeftEye()) + eyeAspectRatio(detection.landmarks.getRightEye())) / 2
              const yaw = headYawRatio(detection.landmarks)
              const mar = mouthAspectRatio(detection.landmarks.getMouth())
              const tracker = livenessRef.current
              tracker.frames += 1
              if (tracker.baselineEar === null) tracker.baselineEar = ear
              else if (tracker.frames <= 2) tracker.baselineEar = (tracker.baselineEar + ear) / 2
              tracker.minEar = Math.min(tracker.minEar, ear)
              tracker.maxEar = Math.max(tracker.maxEar, ear)
              tracker.minYaw = Math.min(tracker.minYaw, yaw)
              tracker.maxYaw = Math.max(tracker.maxYaw, yaw)
              tracker.minMar = Math.min(tracker.minMar, mar)
              tracker.maxMar = Math.max(tracker.maxMar, mar)

              const earDelta = tracker.maxEar - tracker.minEar
              const yawDelta = tracker.maxYaw - tracker.minYaw
              const marDelta = tracker.maxMar - tracker.minMar
              const blinkDrop = tracker.baselineEar ? (tracker.baselineEar - tracker.minEar) / tracker.baselineEar : 0

              const progress = Math.min(95, Math.round(Math.max(
                (earDelta / 0.045) * 100,
                (blinkDrop / 0.18) * 100,
                (yawDelta / 0.11) * 100,
                (marDelta / 0.09) * 100,
                tracker.frames >= 2 ? 20 : 10,
              )))
              setLivenessPct(progress)

              const blinked = earDelta >= 0.045 || blinkDrop >= 0.18
              const turned = yawDelta >= 0.11
              const movedMouth = marDelta >= 0.09
              if (tracker.frames >= 3 && (blinked || turned || movedMouth)) {
                livenessPassedRef.current = true
                setLivenessPassed(true)
                setLivenessPct(100)
                setLivenessHint(
                  blinked
                    ? 'Prueba de vida confirmada (parpadeo natural detectado).'
                    : turned
                      ? 'Prueba de vida confirmada (movimiento de cabeza detectado).'
                      : 'Prueba de vida confirmada (expresión facial natural detectada).',
                )
              }
            }

            let activeMatch = recognizedRef.current
            if (detection.descriptor) {
              activeMatch = matchDescriptor(detection.descriptor, tripTemplatesRef.current, faceapi)
              recognizedRef.current = activeMatch
              setRecognized(activeMatch)

              if (activeMatch.matched) {
                if (autoSelectModeRef.current && Number(studentIdRef.current) !== Number(activeMatch.estudiante_id)) {
                  lastAutoIdRef.current = activeMatch.estudiante_id
                  onSelectStudentRef.current?.(activeMatch.estudiante_id)
                }

                // Confirmación manos libres opcional cuando prueba de vida + rostro coinciden
                if (
                  autoBoardRef.current
                  && livenessPassedRef.current
                  && !isStageAlreadyConfirmed(activeMatch.estudiante_id, stageRef.current)
                ) {
                  const key = `${activeMatch.estudiante_id}:${stageRef.current}`
                  const lastAttempt = autoBoardCooldownRef.current.get(key) ?? 0
                  if (Date.now() - lastAttempt > 5000) {
                    autoBoardCooldownRef.current.set(key, Date.now())
                    setBusyLabel(`Confirmando abordaje de ${activeMatch.nombre}…`)
                    try {
                      await api(`/operaciones/chofer/recorridos/${tripId}/abordajes`, {
                        token,
                        method: 'POST',
                        body: {
                          estudianteId: activeMatch.estudiante_id,
                          etapa: stageRef.current,
                          resultado: 'confirmado',
                          metodo: 'facial',
                        },
                      })
                      setFeedback({
                        message: `Abordaje automático confirmado para ${activeMatch.nombre} (similitud ${activeMatch.confidence}%, dist. ${activeMatch.distance.toFixed(2)}).`,
                      })
                      onConfirmedRef.current?.(true)
                    } catch (err) {
                      setFeedback({ error: true, message: err.message })
                    } finally {
                      setBusyLabel('')
                    }
                  }
                }
              }
            }

            drawFaceOverlay(canvasRef.current, video, detection, activeMatch, livenessPassedRef.current)
          } else {
            setFaceDetected(false)
            recognizedRef.current = null
            setRecognized(null)
            clearCanvas()
          }
        } catch {
          // Reintenta en el siguiente fotograma
        }
      }
      if (!cancelled) timer = setTimeout(tick, livenessPassedRef.current ? 550 : 220)
    }

    timer = setTimeout(tick, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [cameraOn, mode, busy, templatesCount, tripId, token])

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    clearCanvas()
    setCameraOn(false)
    setFaceDetected(false)
    recognizedRef.current = null
    setRecognized(null)
    resetLivenessTracker()
  }

  async function startCamera() {
    setFeedback(null)
    recognizedRef.current = null
    setRecognized(null)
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
      resetLivenessTracker()
      setCameraOn(true)
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream
      })
    } catch {
      setFeedback({ error: true, message: 'No se pudo iniciar la cámara o cargar la red neuronal facial. Verifica los permisos del navegador.' })
    } finally {
      setEngineLoading(false)
    }
  }

  async function captureNeuralDescriptor() {
    const faceapi = faceApiRef.current
    const video = videoRef.current
    if (!faceapi || !video || !cameraOn) throw new Error('Enciende la cámara primero.')
    const detection = await faceapi
      .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }))
      .withFaceLandmarks(true)
      .withFaceDescriptor()
    if (!detection?.descriptor) {
      throw new Error('No se detectó un rostro humano claro frente a la cámara. Mira de frente con buena luz.')
    }
    return detection.descriptor
  }

  async function enrollFacial() {
    if (!student) {
      setFeedback({ error: true, message: 'Para registrar un rostro nuevo, selecciona primero al estudiante en los botones de ruta o en la lista superior.' })
      return
    }
    if (!consent) {
      setFeedback({ error: true, message: 'Marca la casilla de consentimiento informado del encargado (Ley N.º 8968) antes de registrar.' })
      return
    }
    if (!livenessPassed) {
      setFeedback({ error: true, message: 'Completa primero la prueba de vida (parpadea o mueve suavemente la cabeza).' })
      return
    }
    setFeedback(null)
    try {
      // Captura multi-muestra (3 fotogramas) para generar un vector 128-D promediado de alta precisión
      const samples = []
      for (let i = 1; i <= 3; i++) {
        setBusyLabel(`Capturando muestra facial ${i}/3…`)
        const sample = await captureNeuralDescriptor()
        samples.push(sample)
        if (i < 3) await pause(180)
      }
      const centroid = averageDescriptors(samples)

      // Protección contra duplicados accidentales en otro estudiante
      const otherTemplates = tripTemplatesRef.current.filter(item => item.estudiante_id !== student.estudiante_id)
      const duplicate = matchDescriptor(centroid, otherTemplates, faceApiRef.current)
      if (duplicate.matched && duplicate.distance < DUPLICATE_THRESHOLD) {
        const proceed = window.confirm(
          `Este rostro ya coincide con «${duplicate.nombre}» (similitud ${duplicate.confidence}%). ¿Deseas registrarlo también para «${student.nombre}»?`,
        )
        if (!proceed) return
      }

      setBusyLabel('Guardando vector 128-D en MySQL…')
      const plantilla = serializeDescriptor(centroid)
      await api(`/operaciones/chofer/estudiantes/${student.estudiante_id}/biometria`, {
        token,
        method: 'POST',
        body: { metodo: 'facial', plantilla, consentimiento: true },
      })
      setEnrolled(cur => ({ ...cur, facial: { metodo: 'facial', plantilla, registrado_en: new Date().toISOString() } }))
      const updatedTemplates = [
        ...otherTemplates,
        {
          estudiante_id: student.estudiante_id,
          nombre: student.nombre,
          institucion: null,
          parada: student.parada,
          orden_programado: student.orden_programado,
          descriptor: centroid,
        },
      ]
      tripTemplatesRef.current = updatedTemplates
      setEnrolledIds(updatedTemplates.map(item => item.estudiante_id))
      setTemplatesVersion(v => v + 1)

      const instantMatch = {
        matched: true,
        hasTemplates: true,
        estudiante_id: student.estudiante_id,
        nombre: student.nombre,
        parada: student.parada,
        orden_programado: student.orden_programado,
        distance: 0,
        confidence: 99,
      }
      recognizedRef.current = instantMatch
      setRecognized(instantMatch)
      setFeedback({
        message: `Rostro de ${student.nombre} registrado con alta precisión (3 muestras promediadas · 128-D, sin guardar foto). Ya puedes pasar a modo automático para reconocerlo.`,
      })
      onConfirmed?.(false)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusyLabel('')
    }
  }

  async function verifyFacialAndBoard() {
    if (!livenessPassed) {
      setFeedback({ error: true, message: 'Prueba de vida pendiente: parpadea o mueve suavemente la cabeza frente a la cámara.' })
      return
    }
    if (tripTemplatesRef.current.length === 0) {
      setFeedback({ error: true, message: 'Aún no hay ningún rostro registrado en este recorrido. Selecciona un estudiante y pulsa «Registrar rostro».' })
      return
    }
    setBusyLabel('Verificando identidad…')
    setFeedback(null)
    try {
      const liveDescriptor = await captureNeuralDescriptor()
      const match = matchDescriptor(liveDescriptor, tripTemplatesRef.current, faceApiRef.current)
      recognizedRef.current = match
      setRecognized(match)
      if (!match.matched) {
        setFeedback({
          error: true,
          message: `Rostro no reconocido en esta ruta (distancia mínima ${match.distance?.toFixed(2) ?? '—'} ≥ ${MATCH_THRESHOLD}). Registra el rostro del estudiante o mejora la iluminación.`,
        })
        return
      }
      lastAutoIdRef.current = match.estudiante_id
      onSelectStudent?.(match.estudiante_id)
      await api(`/operaciones/chofer/recorridos/${tripId}/abordajes`, {
        token,
        method: 'POST',
        body: { estudianteId: match.estudiante_id, etapa: stage, resultado: 'confirmado', metodo: 'facial' },
      })
      setFeedback({
        message: `Identidad confirmada: ${match.nombre} (similitud ${match.confidence}%, dist. ${match.distance.toFixed(2)}). Abordaje registrado en MySQL.`,
      })
      onConfirmed?.(true)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusyLabel('')
    }
  }

  async function enrollFingerprint() {
    if (!student) {
      setFeedback({ error: true, message: 'Selecciona primero al estudiante para registrar su huella dactilar.' })
      return
    }
    if (!consent) {
      setFeedback({ error: true, message: 'Confirma el consentimiento informado del encargado antes de registrar huella.' })
      return
    }
    if (!window.PublicKeyCredential || !navigator.credentials) {
      setFeedback({ error: true, message: 'Este navegador no soporta WebAuthn para lector de huella dactilar.' })
      return
    }
    setBusyLabel('Esperando lector de huella…')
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
      setBusyLabel('')
    }
  }

  async function verifyFingerprintAndBoard() {
    if (!student || !activeEnrolled.huella?.plantilla) {
      setFeedback({ error: true, message: 'Selecciona al estudiante y registra su huella dactilar primero.' })
      return
    }
    setBusyLabel('Verificando huella…')
    setFeedback(null)
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32))
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: window.location.hostname,
          allowCredentials: [{ type: 'public-key', id: fromBase64Url(activeEnrolled.huella.plantilla) }],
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
      setBusyLabel('')
    }
  }

  async function revoke(method) {
    if (!student) return
    if (!window.confirm(`¿Revocar y eliminar la plantilla de ${method} para ${student.nombre}?`)) return
    setBusyLabel('Revocando biometría…')
    setFeedback(null)
    try {
      await api(`/operaciones/chofer/estudiantes/${student.estudiante_id}/biometria/${method}`, {
        token,
        method: 'DELETE',
      })
      setEnrolled(cur => ({ ...cur, [method]: null }))
      if (method === 'facial') {
        const nextTemplates = tripTemplatesRef.current.filter(item => item.estudiante_id !== student.estudiante_id)
        tripTemplatesRef.current = nextTemplates
        setEnrolledIds(nextTemplates.map(item => item.estudiante_id))
        setTemplatesVersion(v => v + 1)
        if (recognizedRef.current?.estudiante_id === student.estudiante_id) {
          recognizedRef.current = null
          setRecognized(null)
        }
      }
      setFeedback({ message: `Plantilla biométrica (${method}) revocada y eliminada.` })
      onConfirmed?.(false)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusyLabel('')
    }
  }

  const recognizedRow = recognized?.matched
    ? passengers.find(p => Number(p.estudiante_id) === Number(recognized.estudiante_id))
    : null
  const recognizedAlreadyBoarded = Boolean(recognizedRow?.etapas?.split(',').includes(stage))

  return (
    <div className="biometric-box">
      <div className="biometric-head">
        <div>
          <h3>Verificación biométrica de abordaje</h3>
          <p className="subtle">
            {student
              ? <>Estudiante seleccionado: <strong>{student.nombre}</strong> · Red neuronal facial 128-D (3 muestras promediadas · Ley N.º 8968: sin guardar fotografías).</>
              : <><strong>Modo identificación automática:</strong> no hace falta elegir estudiante; enciende la cámara y el sistema reconocerá el nombre en vivo.</>}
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

      {passengers.length > 0 && (
        <div className="biometric-roster" aria-label="Estado biométrico de pasajeros">
          <button
            type="button"
            className={'biometric-pill' + (!student ? ' biometric-pill-active' : '')}
            disabled={busy}
            onClick={() => onSelectStudent?.('')}
          >
            <ScanFace size={14} aria-hidden="true" /> Modo automático
          </button>
          {passengers.map(p => {
            const hasFace = enrolledIds.includes(p.estudiante_id)
            const isSelected = Number(student?.estudiante_id) === Number(p.estudiante_id)
            return (
              <button
                key={p.estudiante_id}
                type="button"
                disabled={busy}
                className={
                  'biometric-pill'
                  + (isSelected ? ' biometric-pill-active' : hasFace ? ' biometric-pill-enrolled' : '')
                }
                onClick={() => onSelectStudent?.(p.estudiante_id)}
                title={hasFace ? 'Rostro 128-D registrado' : 'Sin rostro registrado aún'}
              >
                {hasFace && <CheckCircle2 size={13} aria-hidden="true" />}
                {p.nombre}
              </button>
            )
          })}
        </div>
      )}

      <div className="biometric-status-row">
        <Status tone={templatesCount > 0 ? 'teal' : 'navy'}>
          {templatesCount} / {passengers.length || templatesCount} rostros enrolados
        </Status>
        {student && (
          <>
            <Status tone={activeEnrolled.facial ? 'teal' : 'navy'}>
              {activeEnrolled.facial ? <><CheckCircle2 size={14} aria-hidden="true" /> Facial 128-D activa</> : 'Facial pendiente'}
            </Status>
            <Status tone={activeEnrolled.huella ? 'teal' : 'navy'}>
              {activeEnrolled.huella ? <><CheckCircle2 size={14} aria-hidden="true" /> Huella activa</> : 'Huella pendiente'}
            </Status>
          </>
        )}
        {cameraOn && (
          <>
            <Status tone={faceDetected ? 'teal' : 'gold'}>
              {faceDetected ? 'Rostro rastreado (68 pts)' : 'Buscando rostro…'}
            </Status>
            <Status tone={livenessPassed ? 'teal' : 'gold'}>
              <Eye size={14} aria-hidden="true" /> {livenessPassed ? 'Prueba de vida OK' : `Prueba de vida ${livenessPct}%`}
            </Status>
          </>
        )}
      </div>

      {mode === 'facial' ? (
        <div className="biometric-panel">
          <div className="biometric-stage-grid">
            <div className="biometric-camera-wrap">
              {cameraOn ? (
                <>
                  <video ref={videoRef} autoPlay playsInline muted className="biometric-video" />
                  <canvas ref={canvasRef} className="biometric-canvas" aria-hidden="true" />
                  <div className={'face-guide-oval' + (livenessPassed ? ' face-guide-ok' : '')} aria-hidden="true" />
                  {recognized && (
                    <div className={'face-id-badge ' + (recognized.matched ? 'face-id-badge-match' : 'face-id-badge-unknown')}>
                      {recognized.matched
                        ? `Identificado: ${recognized.nombre} (${recognized.confidence}%)`
                        : recognized.hasTemplates
                          ? 'Rostro no registrado en esta ruta'
                          : 'Registra al menos un rostro para identificar'}
                    </div>
                  )}
                </>
              ) : (
                <div className="biometric-placeholder">
                  {engineLoading ? <Loader2 size={28} className="spin" aria-hidden="true" /> : <ScanFace size={32} aria-hidden="true" />}
                  <span>
                    {engineLoading
                      ? 'Cargando red neuronal facial 128-D y malla de 68 puntos…'
                      : 'Enciende la cámara para identificar estudiantes automáticamente o enrolar un rostro'}
                  </span>
                </div>
              )}
            </div>

            <div className="biometric-controls">
              {cameraOn && (
                <div className="biometric-progress-wrap">
                  <div className="biometric-progress-label">
                    <span>{livenessHint}</span>
                    <span>{livenessPct}%</span>
                  </div>
                  <div className="biometric-progress-track">
                    <div className="biometric-progress-bar" style={{ width: `${livenessPct}%` }} />
                  </div>
                </div>
              )}

              {cameraOn && recognized?.matched && (
                <div className="biometric-match-card">
                  <span>
                    <UserCheck size={16} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                    Este rostro pertenece a <strong>{recognized.nombre}</strong>
                    {recognized.institucion ? ` · ${recognized.institucion}` : ''}
                    {recognized.parada ? ` · Parada: ${recognized.parada}` : recognized.orden_programado ? ` · Parada #${recognized.orden_programado}` : ''}
                    {` · Similitud ${recognized.confidence}%`}
                    {recognizedAlreadyBoarded ? ' · Ya confirmó esta etapa' : ''}
                  </span>
                  {Number(recognized.estudiante_id) !== Number(student?.estudiante_id || 0) && onSelectStudent && (
                    <button
                      type="button"
                      className="button button-light button-sm"
                      disabled={busy}
                      onClick={() => onSelectStudent(recognized.estudiante_id)}
                    >
                      Seleccionar
                    </button>
                  )}
                </div>
              )}

              {cameraOn && recognized && !recognized.matched && recognized.hasTemplates && (
                <div className="biometric-match-card biometric-match-card-unknown">
                  <span>
                    Rostro detectado, pero no coincide con ningún estudiante enrolado en esta ruta (dist. {recognized.distance?.toFixed(2)}).
                  </span>
                </div>
              )}

              <label className="check-row">
                <input type="checkbox" checked={autoBoard} onChange={event => setAutoBoard(event.target.checked)} disabled={busy} />
                <span>
                  <Sparkles size={14} aria-hidden="true" style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                  Confirmar abordaje automáticamente al reconocer el rostro (modo manos libres).
                </span>
              </label>

              {student && (
                <label className="check-row">
                  <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />
                  Confirmo consentimiento informado del encargado para registrar/actualizar biometría (Ley N.º 8968).
                </label>
              )}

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
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={busy || templatesCount === 0 || !livenessPassed}
                      onClick={verifyFacialAndBoard}
                    >
                      {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
                      {busyLabel
                        || (recognized?.matched
                          ? `Confirmar abordaje · ${recognized.nombre}`
                          : 'Identificar y confirmar abordaje')}
                    </button>
                    <button
                      type="button"
                      className="button button-light"
                      disabled={busy || !student || !livenessPassed}
                      onClick={enrollFacial}
                    >
                      {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}
                      {!student
                        ? 'Elige un estudiante para registrar'
                        : activeEnrolled.facial
                          ? `Actualizar rostro (${student.nombre})`
                          : `Registrar rostro (${student.nombre})`}
                    </button>
                  </>
                )}
                {student && activeEnrolled.facial && (
                  <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => revoke('facial')}>
                    <Trash2 size={14} aria-hidden="true" /> Revocar facial
                  </button>
                )}
              </div>
            </div>
          </div>

          {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}
        </div>
      ) : (
        <div className="biometric-panel">
          <p className="subtle">
            {!student
              ? 'Selecciona un estudiante arriba para registrar o verificar su huella dactilar (WebAuthn).'
              : webauthnReady
                ? 'Lector biométrico del dispositivo (Windows Hello / sensor de huella) detectado y listo.'
                : 'Este equipo no reporta lector de huella/Windows Hello configurado; puedes intentar vincular un autenticador USB o usar Biometría facial / PIN de custodia.'}
          </p>
          {student && (
            <label className="check-row">
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />
              Confirmo consentimiento informado del encargado para registrar huella dactilar (Ley N.º 8968).
            </label>
          )}
          <div className="inline-actions">
            <button type="button" className="button button-light" disabled={busy || !student} onClick={enrollFingerprint}>
              <Fingerprint size={16} aria-hidden="true" /> {activeEnrolled.huella ? 'Re-registrar huella' : 'Registrar huella dactilar'}
            </button>
            <button type="button" className="button button-primary" disabled={busy || !student || !activeEnrolled.huella} onClick={verifyFingerprintAndBoard}>
              <CheckCircle2 size={16} aria-hidden="true" /> Verificar huella y confirmar abordaje
            </button>
            {student && activeEnrolled.huella && (
              <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => revoke('huella')}>
                <Trash2 size={14} aria-hidden="true" /> Revocar huella
              </button>
            )}
          </div>
          {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}
        </div>
      )}
    </div>
  )
}
