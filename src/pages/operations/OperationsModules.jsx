import { useEffect, useState } from 'react'
import { CalendarOff, CheckCircle2, KeyRound, ShieldCheck, XCircle } from 'lucide-react'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'

const shift = value => (value === 'manana' ? 'Mañana' : 'Tarde')
const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})
const fmtDate = value => (value ? formatDateTime.format(new Date(value)) : '—')
const todayCR = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)

function FamilyCustody({ token }) {
  const [trips, setTrips] = useState(null)
  const [error, setError] = useState('')
  const [issued, setIssued] = useState({})
  const [busyKey, setBusyKey] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/operaciones/familia/recorridos', { token, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setTrips(data) })
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    return () => controller.abort()
  }, [token])

  async function requestPin(row) {
    const key = row.recorrido_id + ':' + row.estudiante_id
    setBusyKey(key)
    setError('')
    try {
      const data = await api('/operaciones/familia/recorridos/' + row.recorrido_id + '/custodia', {
        token,
        method: 'POST',
        body: { estudianteId: row.estudiante_id },
      })
      setIssued(current => ({ ...current, [key]: data }))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusyKey('')
    }
  }

  return (
    <Panel title="Emitir PIN de custodia (Familia)">
      <p className="subtle">
        Genera un código temporal de 6 dígitos válido por 10 minutos para entregar al chofer al recibir a tu estudiante.
      </p>
      {error && <div className="top-gap"><Notice error>{error}</Notice></div>}
      {!trips && !error && <div className="top-gap"><Notice>Cargando recorridos activos…</Notice></div>}
      {trips?.length === 0 && (
        <p className="subtle top-gap">No hay recorridos activos en este momento. Cuando el chofer inicie el recorrido podrás emitir tu PIN aquí.</p>
      )}
      {trips?.length > 0 && (
        <div className="custody-grid top-gap">
          {trips.map(row => {
            const key = row.recorrido_id + ':' + row.estudiante_id
            const pinData = issued[key]
            return (
              <article key={key} className="custody-card">
                <div className="strip">
                  <strong>{row.estudiante || 'Estudiante #' + row.estudiante_id}</strong>
                  <Status tone="teal">{row.ruta} · {shift(row.jornada)}</Status>
                </div>
                {pinData && (
                  <div className="custody-pin-box" role="status">
                    <span>Tu PIN de entrega (vence en {Math.round(pinData.expiraEn / 60)} min)</span>
                    <strong>{pinData.pin}</strong>
                  </div>
                )}
                <button
                  type="button"
                  className="button button-primary"
                  disabled={busyKey === key}
                  onClick={() => requestPin(row)}
                >
                  <KeyRound size={16} aria-hidden="true" />
                  {busyKey === key ? 'Generando PIN…' : pinData ? 'Generar nuevo PIN' : 'Emitir PIN de 6 dígitos'}
                </button>
              </article>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

function DriverCustody({ token }) {
  const [trips, setTrips] = useState(null)
  const [tripId, setTripId] = useState('')
  const [passengers, setPassengers] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [state, setState] = useState({})
  const [refresh, reload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api('/operaciones/chofer/recorridos', { token, signal: controller.signal })
      .then(rows => {
        if (controller.signal.aborted) return
        const open = rows.filter(r => r.inicio_en && !r.cierre_en)
        setTrips(open)
      })
      .catch(failure => { if (failure.name !== 'AbortError') setLoadError(failure.message) })
    return () => controller.abort()
  }, [token])

  const activeTrip = trips?.find(t => String(t.id) === tripId) ?? trips?.[0] ?? null

  useEffect(() => {
    if (!activeTrip) return
    const controller = new AbortController()
    api('/operaciones/chofer/recorridos/' + activeTrip.id + '/pasajeros', { token, signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setPassengers(rows) })
      .catch(failure => { if (failure.name !== 'AbortError') setLoadError(failure.message) })
    return () => controller.abort()
  }, [token, activeTrip, refresh])

  async function verify(event) {
    event.preventDefault()
    if (!activeTrip) return
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    setState({ busy: true })
    try {
      await api('/operaciones/chofer/recorridos/' + activeTrip.id + '/custodia', {
        token,
        method: 'POST',
        body: { estudianteId: Number(fields.estudianteId), pin: String(fields.pin).trim() },
      })
      form.reset()
      setState({ message: 'PIN validado y entrega de regreso confirmada correctamente.' })
      reload(v => v + 1)
    } catch (failure) {
      setState({ error: failure.message })
    }
  }

  return (
    <Panel title="Validar PIN de entrega (Chofer)">
      <p className="subtle">
        Confirma la entrega de regreso validando el código de 6 dígitos emitido por el encargado. Requiere haber marcado previamente la etapa «Subida de regreso» en Abordaje.
      </p>
      {loadError && <div className="top-gap"><Notice error>{loadError}</Notice></div>}
      {!trips && !loadError && <div className="top-gap"><Notice>Cargando recorridos en curso…</Notice></div>}
      {trips?.length === 0 && (
        <p className="subtle top-gap">Inicia un recorrido en «En ruta» para validar entregas por PIN.</p>
      )}
      {activeTrip && (
        <form className="admin-form top-gap" onSubmit={verify}>
          {trips.length > 1 && (
            <label>
              Recorrido en curso
              <select value={activeTrip.id} onChange={event => setTripId(event.target.value)}>
                {trips.map(t => <option key={t.id} value={t.id}>{t.nombre} · {t.placa}</option>)}
              </select>
            </label>
          )}
          <div className="form-row">
            <label>
              Estudiante
              <select name="estudianteId" required defaultValue="" disabled={state.busy || !passengers?.length}>
                <option value="" disabled>{passengers?.length ? 'Selecciona un estudiante' : 'Sin pasajeros en recorrido'}</option>
                {(passengers ?? []).map(p => (
                  <option key={p.estudiante_id} value={p.estudiante_id}>
                    {p.nombre} (Parada #{p.orden_programado})
                  </option>
                ))}
              </select>
            </label>
            <label>
              PIN de 6 dígitos del encargado
              <input
                name="pin"
                inputMode="numeric"
                pattern="\d{6}"
                minLength={6}
                maxLength={6}
                required
                placeholder="Ej. 482910"
                disabled={state.busy}
              />
            </label>
          </div>
          {state.error && <Notice error>{state.error}</Notice>}
          {state.message && <Notice>{state.message}</Notice>}
          <div className="admin-actions">
            <button className="button button-primary" disabled={state.busy || !passengers?.length}>
              <ShieldCheck size={16} aria-hidden="true" /> {state.busy ? 'Validando PIN…' : 'Confirmar entrega con PIN'}
            </button>
          </div>
        </form>
      )}
    </Panel>
  )
}

export function CustodyPanel({ token, user }) {
  const isFamily = user.roles?.includes('encargado')
  const isDriver = user.roles?.includes('chofer') || user.roles?.includes('admin')
  return (
    <div className="gov-layout">
      {isFamily && <FamilyCustody token={token} />}
      {isDriver && <DriverCustody token={token} />}
    </div>
  )
}

export function MyUnitPanel({ token }) {
  const [routes, setRoutes] = useState(null)
  const [trips, setTrips] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/operaciones/chofer/rutas', { token, signal: controller.signal }),
      api('/operaciones/chofer/recorridos', { token, signal: controller.signal }),
    ])
      .then(([r, t]) => {
        if (controller.signal.aborted) return
        setRoutes(r)
        setTrips(t)
      })
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    return () => controller.abort()
  }, [token])

  return (
    <div className="gov-layout">
      {error && <Notice error>{error}</Notice>}
      <Panel title="Unidades y rutas asignadas">
        {!routes && !error && <Notice>Cargando unidades asignadas…</Notice>}
        {routes?.length === 0 && <p className="subtle">Todavía no tienes unidades ni rutas asignadas.</p>}
        {routes?.length > 0 && (
          <Table
            headers={['Placa', 'Capacidad', 'Código', 'Ruta', 'Jornada']}
            rows={routes.map(r => [
              r.id,
              <span className="gov-mono">{r.placa}</span>,
              (r.capacidad_max ?? '—') + ' plazas',
              r.codigo || '—',
              r.nombre,
              shift(r.jornada),
            ])}
          />
        )}
      </Panel>

      <Panel title="Historial reciente de recorridos">
        {!trips && !error && <Notice>Cargando recorridos…</Notice>}
        {trips?.length === 0 && <p className="subtle">Aún no se han iniciado recorridos con esta unidad.</p>}
        {trips?.length > 0 && (
          <Table
            headers={['Fecha', 'Ruta', 'Unidad', 'Inicio', 'Cierre', 'Estado']}
            rows={trips.map(t => [
              t.id,
              t.fecha,
              t.nombre,
              <span className="gov-mono">{t.placa}</span>,
              fmtDate(t.inicio_en),
              fmtDate(t.cierre_en),
              t.cierre_en ? <Status tone="navy">Finalizado</Status> : <Status tone="teal">En curso</Status>,
            ])}
          />
        )}
      </Panel>
    </div>
  )
}

export function FamilyAbsencesPanel({ token }) {
  const [assignments, setAssignments] = useState(null)
  const [absences, setAbsences] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [state, setState] = useState({})
  const [busyCancel, setBusyCancel] = useState('')
  const [refresh, reload] = useState(0)
  const [today] = useState(todayCR)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/operaciones/familia/asignaciones', { token, signal: controller.signal }),
      api('/operaciones/familia/ausencias', { token, signal: controller.signal }),
    ])
      .then(([asig, aus]) => {
        if (controller.signal.aborted) return
        setAssignments(asig.registros)
        setAbsences(aus.registros)
        setLoadError('')
      })
      .catch(failure => { if (failure.name !== 'AbortError') setLoadError(failure.message) })
    return () => controller.abort()
  }, [token, refresh])

  async function submitAbsence(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const [estudianteId, rutaId] = String(fields.asignacion).split(':').map(Number)
    setState({ busy: true })
    try {
      await api('/operaciones/familia/ausencias', {
        token,
        method: 'PUT',
        body: { estudianteId, rutaId, fecha: String(fields.fecha) },
      })
      setState({ message: 'Aviso de ausencia registrado. El estudiante se excluirá de ese recorrido.' })
      reload(v => v + 1)
    } catch (failure) {
      setState({ error: failure.message })
    }
  }

  async function cancelAbsence(row) {
    const key = row.estudiante_id + ':' + row.ruta_id + ':' + row.fecha
    setBusyCancel(key)
    setState({})
    try {
      await api('/operaciones/familia/ausencias', {
        token,
        method: 'DELETE',
        body: { estudianteId: row.estudiante_id, rutaId: row.ruta_id, fecha: row.fecha },
      })
      setState({ message: 'Aviso de ausencia cancelado.' })
      reload(v => v + 1)
    } catch (failure) {
      setState({ error: failure.message })
    } finally {
      setBusyCancel('')
    }
  }

  return (
    <div className="gov-layout">
      <Panel title="Reportar ausencia anticipada">
        <p className="subtle">
          Avisa antes de que inicie el recorrido si tu estudiante no viajará en una fecha específica.
        </p>
        {loadError && <div className="top-gap"><Notice error>{loadError}</Notice></div>}
        <form className="admin-form top-gap" onSubmit={submitAbsence}>
          <div className="form-row">
            <label>
              Estudiante y ruta asignada
              <select name="asignacion" required defaultValue="" disabled={state.busy || !assignments?.length}>
                <option value="" disabled>{assignments?.length ? 'Selecciona estudiante y ruta' : 'Sin asignaciones activas'}</option>
                {(assignments ?? []).map(a => (
                  <option key={a.estudiante_id + ':' + a.ruta_id} value={a.estudiante_id + ':' + a.ruta_id}>
                    {a.nombre} · {a.ruta} ({shift(a.jornada)}, parada #{a.orden_parada})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fecha de ausencia
              <input name="fecha" type="date" required min={today} defaultValue={today} disabled={state.busy} />
            </label>
          </div>
          {state.error && <Notice error>{state.error}</Notice>}
          {state.message && <Notice><CheckCircle2 size={15} style={{ display: 'inline', verticalAlign: '-2px' }} /> {state.message}</Notice>}
          <div className="admin-actions">
            <button className="button button-primary" disabled={state.busy || !assignments?.length}>
              <CalendarOff size={16} aria-hidden="true" /> {state.busy ? 'Guardando…' : 'Registrar aviso de ausencia'}
            </button>
          </div>
        </form>
      </Panel>

      <Panel title="Avisos registrados">
        {!absences && !loadError && <Notice>Cargando avisos…</Notice>}
        {absences?.length === 0 && <p className="subtle">No hay avisos de ausencia activos.</p>}
        {absences?.length > 0 && (
          <Table
            headers={['Estudiante', 'Fecha', 'Ruta', 'Jornada', 'Acción']}
            rows={absences.map(r => {
              const key = r.estudiante_id + ':' + r.ruta_id + ':' + r.fecha
              return [
                key,
                r.nombre,
                r.fecha,
                r.ruta,
                shift(r.jornada),
                <button
                  type="button"
                  className="button button-light"
                  disabled={busyCancel === key}
                  onClick={() => cancelAbsence(r)}
                >
                  <XCircle size={15} aria-hidden="true" /> {busyCancel === key ? 'Cancelando…' : 'Cancelar'}
                </button>,
              ]
            })}
          />
        )}
      </Panel>
    </div>
  )
}
