import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { BellRing, CheckCircle2 } from 'lucide-react'
import { BiometricBoarding } from '../../components/BiometricBoarding'
import { LiveMap } from '../../components/LiveMap'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'

const interval = 5000
const driverTripsPath = '/operaciones/chofer/recorridos'
const boardingStages = { casa: 'Subida en casa', centro_educativo: 'Llegada al centro educativo', regreso: 'Subida de regreso' }
const boardingStageLabel = stage => boardingStages[stage] ?? 'Entrega de regreso'
const formatDate = new Intl.DateTimeFormat('es-CR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Costa_Rica' })

function useFeed(path, token, refresh) {
  const [state, setState] = useState({})
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    let timer
    async function poll() {
      try {
        const data = await api(path, { token, signal: controller.signal })
        if (!controller.signal.aborted) setState({ data, checkedAt: Date.now() })
      } catch (error) {
        if (controller.signal.aborted) return
        if ([401, 403, 404].includes(error.status)) {
          setState({ error: error.message })
          return
        }
        setState(previous => ({ ...previous, error: error.message }))
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, interval)
    }
    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [path, token, refresh])
  return state
}

function TrackingMap({ token, path, tripId, planPath }) {
  const { data, error, checkedAt } = useFeed(path, token)
  const [follow, setFollow] = useState(true)
  const [plan, setPlan] = useState({ trayecto: [], paradas: [] })
  const [planError, setPlanError] = useState('')
  const routePath = planPath || (tripId ? `/operaciones/recorridos/${tripId}/trazado` : '')

  useEffect(() => {
    if (!routePath) return
    const controller = new AbortController()
    api(routePath, { token, signal: controller.signal })
      .then(res => {
        if (!controller.signal.aborted && res) {
          setPlan({
            trayecto: res.trayecto ?? [],
            paradas: res.paradas ?? [],
            distancia_km: res.distancia_km,
            duracion_min: res.duracion_min,
            parada_programada: res.parada_programada,
            rutaDisponible: (res.trayecto?.length ?? 0) >= 2,
          })
        }
      })
      .catch(failure => {
        if (!controller.signal.aborted) setPlanError(failure.message)
      })
    return () => controller.abort()
  }, [routePath, token])

  const last = data?.at(-1)
  const stale = last && checkedAt - Date.parse(last.capturado_en) > 45_000
  return <>
    <LiveMap points={path ? data : undefined} plannedRoute={plan.trayecto} stops={plan.paradas} follow={follow} />
    <div className="tracking-details">
      {plan.trayecto.length > 1 && <span className="tracking-map-key">
        <i className="tracking-map-line" aria-hidden="true" /> Ruta programada por carretera
      </span>}
      {data?.length > 1 && <span className="tracking-map-key">
        <i className="tracking-map-line tracking-map-line-gps" aria-hidden="true" /> Puntos GPS registrados
      </span>}
      {path && <label><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} /> Seguir la unidad</label>}
      {plan.parada_programada != null && <span className="subtle">
        Parada asignada #{plan.parada_programada}{plan.paradas.some(stop => stop.latitud != null && stop.longitud != null) ? '' : ' · Sin coordenadas'}
      </span>}
      {plan.parada_programada == null && plan.paradas?.length > 0 && (
        <span className="subtle">
          {plan.paradas.length} paradas en ruta{plan.distancia_km ? ` · ${plan.distancia_km} km` : ''}
        </span>
      )}
      {planError && <Notice error>{planError}</Notice>}
      {!planError && plan.rutaDisponible === false && <span className="subtle">No hay un trazado por carretera disponible para esta ruta.</span>}
      {error && <Notice error>{error}</Notice>}
      {last ? <p role="status" className="subtle">
        {stale ? 'Señal sin actualizar. Último punto ' : 'Última posición '}{formatDate.format(new Date(last.capturado_en))}
      </p> : !error && <p role="status" className="subtle">
        {path ? 'Esperando la ubicación de la unidad.' : 'Ruta programada. La ubicación en vivo aparece durante un recorrido activo.'}
      </p>}
    </div>
  </>
}

const arrivalMessages = {
  llegada_recoger: '¡La microbús está llegando! Sal a entregar a tu estudiante en la parada.',
  llegada_entregar: '¡La microbús está llegando de regreso! Sal a recoger a tu estudiante.',
}

const familyStudentStages = [
  { etapa: 'casa', titulo: 'Abordó' },
  { etapa: 'centro_educativo', titulo: 'En la escuela' },
  { etapa: 'entrega_regreso', titulo: 'Entregado en casa' },
]

function FamilyStudentStatus({ token, studentId }) {
  const { data, error } = useFeed(`/operaciones/familia/estudiantes/${studentId}/estado`, token)
  const events = data?.eventos ?? []
  const latest = events[0]

  return <section className="student-trip-status" aria-label="Estado del estudiante hoy">
    <h3>Estado del estudiante hoy</h3>
    {error && <Notice error>{error}</Notice>}
    {!data && !error && <p className="subtle">Consultando estado…</p>}
    {data && <ol className="student-trip-stages">
      {familyStudentStages.map(({ etapa, titulo }) => {
        const event = events.find(row => row.etapa === etapa)
        const confirmed = event?.resultado === 'confirmado'
        const returning = !event && etapa === 'entrega_regreso' && latest?.etapa === 'regreso' ? latest : null
        const statusEvent = event ?? returning
        const missed = statusEvent?.resultado === 'no_abordo'
        return <li key={etapa}>
          <strong>{titulo}</strong>
          <Status tone={confirmed ? 'teal' : missed ? 'gold' : 'navy'}>
            {confirmed ? 'Confirmado' : missed ? 'No abordó' : returning ? 'En regreso' : 'Pendiente'}
          </Status>
          {statusEvent && <time className="subtle" dateTime={statusEvent.ocurrido_en}>{formatDate.format(new Date(statusEvent.ocurrido_en))}</time>}
        </li>
      })}
    </ol>}
  </section>
}

export function FamilyTracking({ token }) {
  const { data, error } = useFeed('/operaciones/familia/recorridos', token)
  const assignments = useFeed('/operaciones/familia/asignaciones', token)
  const notifications = useFeed('/cuenta/notificaciones', token)
  const [selection, setSelection] = useState('')
  const notifiedIds = useRef(new Set())
  const keyOf = row => `${row.estudiante_id}:${row.ruta_id}`
  const activeKeys = new Set((data ?? []).map(keyOf))
  const planned = assignments.data?.registros ?? []
  const options = new Map(planned.map(row => [keyOf(row), row]))
  for (const trip of data ?? []) {
    if (!options.has(keyOf(trip))) options.set(keyOf(trip), { ...trip, nombre: trip.estudiante })
  }
  const selected = options.get(selection) ?? options.get(activeKeys.values().next().value) ?? options.values().next().value
  const trip = selected && data?.find(row => keyOf(row) === keyOf(selected))
  const recentArrivals = (notifications.data ?? []).filter(item => {
    if (!arrivalMessages[item.tipo]) return false
    const ageMs = (notifications.checkedAt ?? 0) - Date.parse(item.enviado_en || item.creado_en)
    return Number.isFinite(ageMs) && ageMs >= -60_000 && ageMs <= 45 * 60_000
  })

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    for (const item of recentArrivals) {
      if (notifiedIds.current.has(item.id)) continue
      notifiedIds.current.add(item.id)
      new Notification('RutaSegura CR · Aviso de llegada', { body: arrivalMessages[item.tipo] })
    }
  }, [recentArrivals])

  return <Panel title="Ruta por estudiante">
    {recentArrivals.length > 0 && (
      <div className="arrival-banner" role="alert">
        <BellRing size={20} aria-hidden="true" />
        <div>
          <strong>Aviso del chofer en tiempo real</strong>
          <p>{arrivalMessages[recentArrivals[0].tipo]}</p>
          <small>Enviado: {formatDate.format(new Date(recentArrivals[0].enviado_en || recentArrivals[0].creado_en))}</small>
        </div>
      </div>
    )}
    {error && <Notice error>{error}</Notice>}
    {assignments.error && <Notice error>{assignments.error}</Notice>}
    {!assignments.data && !assignments.error && !selected && <Notice>Cargando rutas asignadas…</Notice>}
    {assignments.data && !selected && <p className="subtle">Todavía no hay rutas asignadas a tus estudiantes.</p>}
    {selected && <div className="admin-form">
      <section aria-label="Rutas asignadas, solo consulta">
        <div className="family-route-heading">
          <h3>Rutas asignadas</h3>
          <Status tone="navy">Solo consulta</Status>
        </div>
        <ul className="family-route-options">
          {[...options.entries()].map(([key, row]) => (
            <li key={key}>
              <button type="button" aria-pressed={key === keyOf(selected)} onClick={() => setSelection(key)}>
                <strong>{row.ruta}</strong>
                <span>{row.nombre} · {row.jornada === 'manana' ? 'Mañana' : 'Tarde'}</span>
                <span>Parada #{row.orden_parada}{activeKeys.has(key) ? ' · En recorrido' : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <FamilyStudentStatus key={selected.estudiante_id} token={token} studentId={selected.estudiante_id} />
      <TrackingMap
        key={`${keyOf(selected)}:${trip?.recorrido_id ?? ''}`}
        token={token}
        tripId={trip?.recorrido_id}
        planPath={trip
          ? `/operaciones/recorridos/${trip.recorrido_id}/trazado?estudiante_id=${selected.estudiante_id}`
          : `/operaciones/familia/estudiantes/${selected.estudiante_id}/mapa?ruta_id=${selected.ruta_id}`}
        path={trip && `/operaciones/familia/recorridos/${trip.recorrido_id}/ubicaciones`}
      />
    </div>}
  </Panel>
}

export function DriverStudentRoute({ token, assignment }) {
  const { data, error } = useFeed(driverTripsPath, token)
  const trip = data?.find(row => Number(row.ruta_id) === Number(assignment.ruta_id) && row.inicio_en && !row.cierre_en)
  return <Panel title={`Ruta de ${assignment.estudiante}`}>
    {error && <Notice error>{error}</Notice>}
    <TrackingMap
      key={trip?.id ?? 'programada'}
      token={token}
      planPath={`/operaciones/chofer/estudiantes/${assignment.estudiante_id}/mapa?ruta_id=${assignment.ruta_id}`}
      path={trip && `${driverTripsPath}/${trip.id}/ubicaciones`}
    />
  </Panel>
}

function DriverTracking({ token, trip, onClose, shareOnStart, onAutoShare }) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)
  const [closing, setClosing] = useState(false)
  const [alertBusy, setAlertBusy] = useState('')
  const [alertFeedback, setAlertFeedback] = useState(null)
  const [manifestRefresh, reloadManifest] = useState(0)
  const stopCurrent = useRef(null)
  const tripPath = '/operaciones/chofer/recorridos/' + trip.id
  const passengers = useFeed(tripPath + '/pasajeros', token, manifestRefresh)

  useEffect(() => () => stopCurrent.current?.(), [])

  const beginSharing = useEffectEvent(() => {
    share()
    onAutoShare()
  })
  useEffect(() => {
    if (!shareOnStart) return
    const timer = setTimeout(() => beginSharing(), 0)
    return () => clearTimeout(timer)
  }, [shareOnStart])

  async function notifyArrival(student, motivo) {
    const key = student.estudiante_id + ':' + motivo
    setAlertBusy(key)
    setAlertFeedback(null)
    try {
      await api(tripPath + '/llegada', {
        token,
        method: 'POST',
        body: { estudianteId: student.estudiante_id, motivo },
      })
      setAlertFeedback({
        message:
          motivo === 'recoger'
            ? `Aviso enviado al encargado de ${student.nombre} para que salga a entregarlo.`
            : `Aviso enviado al encargado de ${student.nombre} para que salga a recogerlo.`,
      })
      reloadManifest(v => v + 1)
    } catch (failure) {
      setAlertFeedback({ error: true, message: failure.message })
    } finally {
      setAlertBusy('')
    }
  }

  function stop() {
    stopCurrent.current?.()
    stopCurrent.current = null
    setSharing(false)
    setMessage('')
  }

  function share() {
    if (stopCurrent.current) return
    if (!window.isSecureContext || !navigator.geolocation) {
      setError('Para compartir GPS, abre RutaSegura por HTTPS en el dispositivo de la unidad.')
      return
    }
    setError('')
    setMessage('Esperando la posición del dispositivo…')
    setSharing(true)
    const controller = new AbortController()
    let sending = false
    let lastSent = 0
    const watcher = navigator.geolocation.watchPosition(async position => {
      if (sending || Date.now() - lastSent < interval || controller.signal.aborted) return
      sending = true
      try {
        await api(tripPath + '/ubicacion', {
          token, method: 'POST', signal: controller.signal,
          body: { latitud: position.coords.latitude, longitud: position.coords.longitude },
        })
        if (controller.signal.aborted) return
        lastSent = Date.now()
        setError('')
        setMessage('Ubicación compartida con las familias de este recorrido.')
      } catch (error) {
        if (controller.signal.aborted) return
        if ([401, 403, 404, 409].includes(error.status)) stop()
        setError(error.message)
      } finally {
        sending = false
      }
    }, failure => {
      if (controller.signal.aborted) return
      if (failure.code === 1) stop()
      setError(failure.code === 1 ? 'Permite el acceso a la ubicación en el navegador para compartirla.' :
        'El dispositivo todavía no tiene señal GPS.')
    }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 })
    stopCurrent.current = () => {
      navigator.geolocation.clearWatch(watcher)
      controller.abort()
    }
  }

  async function close() {
    stop()
    setClosing(true)
    setError('')
    try {
      await api(tripPath + '/cierre', { token, method: 'POST' })
      onClose()
    } catch (error) {
      setError(error.message)
    } finally {
      setClosing(false)
    }
  }

  return <Panel title={trip.nombre}>
    <div className="admin-form">
      {message && <Notice>{message}</Notice>}
      {error && <Notice error>{error}</Notice>}
      <TrackingMap token={token} tripId={trip.id} path={tripPath + '/ubicaciones'} />
      <div className="admin-actions">
        <button type="button" className="button button-primary" onClick={sharing ? stop : share} disabled={closing}>
          {sharing ? 'Pausar ubicación' : 'Compartir ubicación'}
        </button>
        <button type="button" className="button button-light" onClick={close} disabled={closing}>
          {closing ? 'Cerrando…' : 'Finalizar recorrido'}
        </button>
      </div>
    </div>

    <div className="driver-arrival-section">
      <div className="driver-arrival-head">
        <h3>Avisar llegada al encargado</h3>
        <p className="subtle">
          Cuando te acerques a la parada (250 m por GPS) la app avisa automáticamente, o puedes notificar con un toque para que salgan a entregar o recoger al estudiante.
        </p>
      </div>
      {alertFeedback && <Notice error={alertFeedback.error}>{alertFeedback.message}</Notice>}
      {passengers.data?.length > 0 ? (
        <div className="driver-arrival-list">
          {passengers.data.map(student => (
            <div key={student.estudiante_id} className="driver-arrival-row">
              <div>
                <strong>{student.nombre}</strong>
                <span className="subtle">
                  Parada #{student.orden_programado}{student.parada ? ' · ' + student.parada : ''}
                </span>
              </div>
              <div className="driver-arrival-actions">
                {student.aviso_llegada && (
                  <Status tone="teal"><CheckCircle2 size={14} aria-hidden="true" /> Aviso enviado</Status>
                )}
                <button
                  type="button"
                  className="button button-primary"
                  disabled={Boolean(alertBusy)}
                  onClick={() => notifyArrival(student, 'recoger')}
                >
                  <BellRing size={15} aria-hidden="true" />
                  {alertBusy === student.estudiante_id + ':recoger' ? 'Avisando…' : 'Salir a entregar'}
                </button>
                <button
                  type="button"
                  className="button button-light"
                  disabled={Boolean(alertBusy)}
                  onClick={() => notifyArrival(student, 'entregar')}
                >
                  <BellRing size={15} aria-hidden="true" />
                  {alertBusy === student.estudiante_id + ':entregar' ? 'Avisando…' : 'Salir a recoger'}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="subtle">No hay pasajeros programados en este recorrido.</p>
      )}
    </div>
  </Panel>
}

export function DriverTrips({ token }) {
  const [refresh, reload] = useState(0)
  const { data, error } = useFeed(driverTripsPath, token, refresh)
  const routes = useFeed('/operaciones/chofer/rutas', token, refresh)
  const [pending, setPending] = useState(false)
  const [operationError, setOperationError] = useState('')
  const [selection, setSelection] = useState('')
  const [newlyStartedTrip, setNewlyStartedTrip] = useState('')
  const trips = data?.filter(row => row.inicio_en && !row.cierre_en) ?? []
  const trip = trips.find(row => String(row.id) === selection) ?? trips[0]

  async function start(event) {
    event.preventDefault()
    const rutaId = Number(new FormData(event.currentTarget).get('rutaId'))
    setPending(true)
    setOperationError('')
    try {
      const result = await api(driverTripsPath, { token, method: 'POST', body: { rutaId } })
      setSelection(String(result.id))
      setNewlyStartedTrip(String(result.id))
      reload(value => value + 1)
    } catch (error) {
      setOperationError(error.message)
    } finally {
      setPending(false)
    }
  }

  return <>
    {(operationError || error || routes.error) && <Notice error>{operationError || error || routes.error}</Notice>}
    {!data && !error && <Notice>Cargando recorridos…</Notice>}
    {trip && <>
      {trips.length > 1 && <label>Recorrido activo<select value={trip.id} onChange={event => setSelection(event.target.value)}>
        {trips.map(row => <option key={row.id} value={row.id}>{row.nombre} · {row.placa}</option>)}
      </select></label>}
      <DriverTracking
        key={trip.id}
        token={token}
        trip={trip}
        shareOnStart={newlyStartedTrip === String(trip.id)}
        onAutoShare={() => setNewlyStartedTrip('')}
        onClose={() => reload(value => value + 1)}
      />
    </>}
    {data && !trip && <Panel title="Iniciar recorrido">
      {routes.data?.length ? <form className="admin-form" onSubmit={start}>
        <label>Ruta<select name="rutaId" required>
          {routes.data.map(row => <option key={row.id} value={row.id}>{row.nombre} · {row.placa}</option>)}
        </select></label>
        <div className="admin-actions"><button className="button button-primary" disabled={pending}>{pending ? 'Iniciando…' : 'Iniciar recorrido y compartir ubicación'}</button></div>
      </form> : routes.data && <p className="subtle">Tu cuenta todavía no tiene rutas asignadas.</p>}
    </Panel>}
  </>
}

const methodLabels = { manual: 'Manual', facial: 'Facial', huella: 'Huella', pin: 'PIN' }

function formatConfirmedStages(row) {
  if (row.etapas_metodo) {
    return row.etapas_metodo.split(',').map(entry => {
      const [st, method] = entry.split(':')
      return `${boardingStageLabel(st)} (${methodLabels[method] ?? method})`
    }).join(', ')
  }
  return row.etapas?.split(',').map(boardingStageLabel).join(', ') || '—'
}

function BoardingManifest({ token, trip }) {
  const path = driverTripsPath + '/' + trip.id
  const [refresh, reload] = useState(0)
  const { data, error } = useFeed(path + '/pasajeros', token, refresh)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [stage, setStage] = useState('casa')
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const currentStudent = selectedStudentId
    ? (data?.find(row => String(row.estudiante_id) === String(selectedStudentId)) ?? null)
    : null

  async function register(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget, event.nativeEvent.submitter)
    const student = data.find(row => row.estudiante_id === Number(fields.get('estudiante')))
    if (!student || pending) return
    setPending(true)
    setFeedback(null)
    try {
      await api(path + '/abordajes', { token, method: 'POST', body: {
        estudianteId: student.estudiante_id, etapa: stage, resultado: fields.get('resultado') || 'confirmado', metodo: 'manual',
      } })
      setFeedback({ message: 'Registro guardado para ' + student.nombre + '.' })
      reload(value => value + 1)
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    } finally {
      setPending(false)
    }
  }

  return <Panel title={trip.nombre}>
    {error && <Notice error>{error}</Notice>}
    {!data && !error && <Notice>Cargando pasajeros…</Notice>}
    {data?.length === 0 && <p className="subtle">Este recorrido no tiene pasajeros programados.</p>}
    {!!data?.length && <>
      <form className="admin-form" onSubmit={register}>
        <div className="form-row">
          <label>Estudiante<select
            name="estudiante"
            disabled={pending}
            value={currentStudent?.estudiante_id ?? ''}
            onChange={event => setSelectedStudentId(event.target.value)}
          >
            <option value="">— Sin seleccionar (identificación automática por cámara) —</option>
            {data.map(row => <option key={row.estudiante_id} value={row.estudiante_id}>{row.nombre}</option>)}
          </select></label>
          <label>Etapa<select value={stage} disabled={pending} onChange={event => setStage(event.target.value)}>
            {Object.entries(boardingStages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}
        <div className="admin-actions">
          <button className="button button-primary" name="resultado" value="confirmado" disabled={pending || !currentStudent}>Confirmar etapa (Manual)</button>
          {stage !== 'centro_educativo' && <button className="button button-light" name="resultado" value="no_abordo" disabled={pending || !currentStudent}>No abordó</button>}
        </div>
      </form>

      <BiometricBoarding
        token={token}
        tripId={trip.id}
        student={currentStudent}
        passengers={data}
        stage={stage}
        onSelectStudent={id => setSelectedStudentId(id ? String(id) : '')}
        onConfirmed={() => reload(value => value + 1)}
      />

      <div className="top-gap">
        <Table headers={['Estudiante', 'Parada', 'Biometría', 'Confirmado (método)', 'No abordó']} rows={data.map(row => [
          row.estudiante_id,
          row.nombre,
          row.orden_programado,
          row.biometria_metodos ? row.biometria_metodos.split(',').map(m => methodLabels[m] ?? m).join(' + ') : 'Sin enrolar',
          formatConfirmedStages(row),
          row.etapas_no_abordo?.split(',').map(boardingStageLabel).join(', ') || '—',
        ])} />
      </div>
    </>}
  </Panel>
}

export function DriverBoarding({ token }) {
  const { data, error } = useFeed(driverTripsPath, token)
  const [selection, setSelection] = useState('')
  const trips = data?.filter(row => row.inicio_en && !row.cierre_en) ?? []
  const trip = trips.find(row => String(row.id) === selection) ?? trips[0]
  return <>
    {error && <Notice error>{error}</Notice>}
    {!data && !error && <Notice>Cargando recorridos…</Notice>}
    {data && !trip && <Panel title="Recorrido activo"><p className="subtle">Inicia un recorrido en «En ruta» para registrar abordajes.</p></Panel>}
    {trips.length > 1 && <label>Recorrido activo<select value={trip.id} onChange={event => setSelection(event.target.value)}>
      {trips.map(row => <option key={row.id} value={row.id}>{row.nombre} · {row.placa}</option>)}
    </select></label>}
    {trip && <BoardingManifest key={trip.id} token={token} trip={trip} />}
  </>
}
