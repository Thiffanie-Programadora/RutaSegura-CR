import { useEffect, useRef, useState } from 'react'
import { LiveMap } from '../components/LiveMap'
import { Notice, Panel, Table } from '../components/ui'
import { api } from '../services/api'

const interval = 5000
const driverTripsPath = '/operaciones/chofer/recorridos'
const boardingStages = { casa: 'Subida en casa', centro_educativo: 'Llegada al centro educativo', regreso: 'Subida de regreso' }
const boardingStageLabel = stage => boardingStages[stage] ?? 'Entrega de regreso'
const formatDate = new Intl.DateTimeFormat('es-CR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Costa_Rica' })

function useFeed(path, token, refresh) {
  const [state, setState] = useState({})
  useEffect(() => {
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

function TrackingMap({ token, path }) {
  const { data, error, checkedAt } = useFeed(path, token)
  const [follow, setFollow] = useState(true)
  const last = data?.at(-1)
  const stale = last && checkedAt - Date.parse(last.capturado_en) > 45_000
  return <>
    <LiveMap points={data} follow={follow} />
    <div className="tracking-details">
      <label><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} /> Seguir la unidad</label>
      {error && <Notice error>{error}</Notice>}
      {last ? <p role="status" className="subtle">
        {stale ? 'Señal sin actualizar. Último punto ' : 'Última posición '}{formatDate.format(new Date(last.capturado_en))}
      </p> : !error && <p role="status" className="subtle">Esperando la ubicación de la unidad.</p>}
    </div>
  </>
}

export function FamilyTracking({ token }) {
  const { data, error } = useFeed('/operaciones/familia/recorridos', token)
  const [selection, setSelection] = useState('')
  const trips = [...new Map((data ?? []).map(row => [row.recorrido_id, row])).values()]
  const trip = trips.find(item => String(item.recorrido_id) === selection) ?? trips[0]
  return <Panel title="Seguimiento del transporte">
    {error && <Notice error>{error}</Notice>}
    {!data && !error && <Notice>Cargando recorridos…</Notice>}
    {data?.length === 0 && <p className="subtle">No hay recorridos activos vinculados a tu cuenta.</p>}
    {trip && <div className="admin-form">
      <label>Recorrido<select value={trip.recorrido_id} onChange={event => setSelection(event.target.value)}>
        {trips.map(row => <option key={row.recorrido_id} value={row.recorrido_id}>
          {row.ruta} · {row.jornada === 'manana' ? 'Mañana' : 'Tarde'}
        </option>)}
      </select></label>
      <TrackingMap key={trip.recorrido_id} token={token} path={'/operaciones/familia/recorridos/' + trip.recorrido_id + '/ubicaciones'} />
    </div>}
  </Panel>
}

function DriverTracking({ token, trip, onClose }) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)
  const [closing, setClosing] = useState(false)
  const stopCurrent = useRef(null)
  const tripPath = '/operaciones/chofer/recorridos/' + trip.id

  useEffect(() => () => stopCurrent.current?.(), [])

  function stop() {
    stopCurrent.current?.()
    stopCurrent.current = null
    setSharing(false)
    setMessage('')
  }

  function share() {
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
      if (sending || document.hidden || Date.now() - lastSent < interval || controller.signal.aborted) return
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
      <TrackingMap token={token} path={tripPath + '/ubicaciones'} />
      <div className="admin-actions">
        <button type="button" className="button button-primary" onClick={sharing ? stop : share} disabled={closing}>
          {sharing ? 'Pausar ubicación' : 'Compartir ubicación'}
        </button>
        <button type="button" className="button button-light" onClick={close} disabled={closing}>
          {closing ? 'Cerrando…' : 'Finalizar recorrido'}
        </button>
      </div>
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
      <DriverTracking key={trip.id} token={token} trip={trip} onClose={() => reload(value => value + 1)} />
    </>}
    {data && !trip && <Panel title="Iniciar recorrido">
      {routes.data?.length ? <form className="admin-form" onSubmit={start}>
        <label>Ruta<select name="rutaId" required>
          {routes.data.map(row => <option key={row.id} value={row.id}>{row.nombre} · {row.placa}</option>)}
        </select></label>
        <div className="admin-actions"><button className="button button-primary" disabled={pending}>{pending ? 'Iniciando…' : 'Iniciar recorrido'}</button></div>
      </form> : routes.data && <p className="subtle">Tu cuenta todavía no tiene rutas asignadas.</p>}
    </Panel>}
  </>
}

function BoardingManifest({ token, trip }) {
  const path = driverTripsPath + '/' + trip.id
  const [refresh, reload] = useState(0)
  const { data, error } = useFeed(path + '/pasajeros', token, refresh)
  const [stage, setStage] = useState('casa')
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function register(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget, event.nativeEvent.submitter)
    const student = data.find(row => row.estudiante_id === Number(fields.get('estudiante')))
    if (!student || pending) return
    setPending(true)
    setFeedback(null)
    try {
      await api(path + '/abordajes', { token, method: 'POST', body: {
        estudianteId: student.estudiante_id, etapa: stage, resultado: fields.get('resultado') || 'confirmado',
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
          <label>Estudiante<select name="estudiante" required disabled={pending}>
            {data.map(row => <option key={row.estudiante_id} value={row.estudiante_id}>{row.nombre}</option>)}
          </select></label>
          <label>Etapa<select value={stage} disabled={pending} onChange={event => setStage(event.target.value)}>
            {Object.entries(boardingStages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}
        <div className="admin-actions">
          <button className="button button-primary" name="resultado" value="confirmado" disabled={pending}>Confirmar etapa</button>
          {stage !== 'centro_educativo' && <button className="button button-light" name="resultado" value="no_abordo" disabled={pending}>No abordó</button>}
        </div>
      </form>
      <div className="top-gap">
        <Table headers={['Estudiante', 'Parada', 'Confirmado', 'No abordó']} rows={data.map(row => [
          row.estudiante_id, row.nombre, row.orden_programado,
          row.etapas?.split(',').map(boardingStageLabel).join(', ') || '—',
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
