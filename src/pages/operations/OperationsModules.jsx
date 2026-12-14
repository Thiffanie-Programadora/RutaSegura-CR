import { useEffect, useRef, useState } from 'react'
import { CalendarOff, CheckCircle2, KeyRound, Pencil, PlusCircle, ShieldCheck, Trash2, UserCheck, X, XCircle } from 'lucide-react'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'
import { FamilyTracking } from './Tracking'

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
      {isFamily && <FamilyTracking token={token} />}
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
  const [editing, setEditing] = useState(null)
  const [editError, setEditError] = useState('')
  const [refresh, reload] = useState(0)
  const [today] = useState(todayCR)
  const editDialog = useRef(null)

  useEffect(() => {
    const dialog = editDialog.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [editing])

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

  async function updateAbsenceDate(event) {
    event.preventDefault()
    if (!editing) return
    const nextFecha = String(new FormData(event.currentTarget).get('fecha') ?? '').trim()
    if (!nextFecha || nextFecha === editing.fecha) {
      setEditing(null)
      return
    }
    setState({ busy: true })
    setEditError('')
    try {
      await api('/operaciones/familia/ausencias', {
        token,
        method: 'PUT',
        body: { estudianteId: editing.estudiante_id, rutaId: editing.ruta_id, fecha: nextFecha },
      })
      await api('/operaciones/familia/ausencias', {
        token,
        method: 'DELETE',
        body: { estudianteId: editing.estudiante_id, rutaId: editing.ruta_id, fecha: editing.fecha },
      })
      setEditing(null)
      setState({ message: 'Fecha de ausencia actualizada correctamente.' })
      reload(v => v + 1)
    } catch (failure) {
      setState({})
      setEditError(failure.message)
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
                <div className="crud-row-actions">
                  <button
                    type="button"
                    className="button button-light button-sm"
                    disabled={state.busy}
                    onClick={() => { setEditError(''); setEditing(r) }}
                  >
                    <Pencil size={14} aria-hidden="true" /> Editar
                  </button>
                  <button
                    type="button"
                    className="button button-light button-sm"
                    disabled={busyCancel === key}
                    onClick={() => cancelAbsence(r)}
                  >
                    <XCircle size={14} aria-hidden="true" /> {busyCancel === key ? 'Cancelando…' : 'Cancelar'}
                  </button>
                </div>,
              ]
            })}
          />
        )}
      </Panel>

      {editing && (
        <dialog
          ref={editDialog}
          className="admin-role-dialog"
          aria-labelledby="edit-absence-title"
          onCancel={event => { event.preventDefault(); if (!state.busy) setEditing(null) }}
        >
          <form className="admin-form" onSubmit={updateAbsenceDate}>
            <div className="admin-dialog-head">
              <h2 id="edit-absence-title">Cambiar fecha de ausencia</h2>
              <button type="button" className="button button-light" disabled={state.busy} aria-label="Cerrar" onClick={() => setEditing(null)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="subtle">
              Estudiante: <strong>{editing.nombre}</strong> · Ruta: <strong>{editing.ruta}</strong>
            </p>
            <label>
              Nueva fecha de ausencia
              <input name="fecha" type="date" required min={today} defaultValue={editing.fecha} disabled={state.busy} />
            </label>
            {editError && <Notice error>{editError}</Notice>}
            <div className="admin-actions">
              <button type="button" className="button button-light" disabled={state.busy} onClick={() => setEditing(null)}>Cancelar</button>
              <button type="submit" className="button button-primary" disabled={state.busy}>
                {state.busy ? 'Guardando…' : 'Guardar nueva fecha'}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  )
}

export function AuthorizedContactsPanel({ token, user }) {
  const isAdmin = user?.roles?.includes('admin')
  const [contacts, setContacts] = useState(null)
  const [students, setStudents] = useState([])
  const [loadError, setLoadError] = useState('')
  const [createFeedback, setCreateFeedback] = useState(null)
  const [tableFeedback, setTableFeedback] = useState(null)
  const [editing, setEditing] = useState(null)
  const [editError, setEditError] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, reload] = useState(0)
  const editDialog = useRef(null)

  useEffect(() => {
    const dialog = editDialog.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [editing])

  useEffect(() => {
    const controller = new AbortController()
    const studentPath = isAdmin ? '/operaciones/admin/estudiantes' : '/operaciones/familia/estudiantes'
    Promise.all([
      api('/operaciones/familia/autorizados', { token, signal: controller.signal }),
      api(studentPath, { token, signal: controller.signal }),
    ])
      .then(([contactsRes, studentsRes]) => {
        if (controller.signal.aborted) return
        setContacts(contactsRes)
        setStudents(studentsRes.registros ?? studentsRes)
        setLoadError('')
      })
      .catch(failure => { if (failure.name !== 'AbortError') setLoadError(failure.message) })
    return () => controller.abort()
  }, [token, isAdmin, refresh])

  function parseBody(form) {
    const raw = Object.fromEntries(new FormData(form))
    const body = {
      estudiante_id: Number(raw.estudiante_id),
      nombre: String(raw.nombre || '').trim(),
      parentesco: String(raw.parentesco || '').trim(),
      telefono: String(raw.telefono || '').trim(),
    }
    const cedula = String(raw.cedula || '').trim()
    const notas = String(raw.notas || '').trim()
    if (cedula) body.cedula = cedula
    if (notas) body.notas = notas
    return body
  }

  async function createContact(event) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setCreateFeedback(null)
    try {
      await api('/operaciones/familia/autorizados', {
        token,
        method: 'POST',
        body: parseBody(form),
      })
      form.reset()
      setCreateFeedback({ message: 'Persona autorizada registrada correctamente.' })
      reload(v => v + 1)
    } catch (failure) {
      setCreateFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  async function updateContact(event) {
    event.preventDefault()
    if (!editing) return
    setBusy(true)
    setEditError('')
    try {
      await api('/operaciones/familia/autorizados/' + editing.id, {
        token,
        method: 'PUT',
        body: parseBody(event.currentTarget),
      })
      setEditing(null)
      setTableFeedback({ message: 'Persona autorizada actualizada correctamente.' })
      reload(v => v + 1)
    } catch (failure) {
      setEditError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeContact(row) {
    if (!window.confirm(`¿Deseas eliminar a ${row.nombre} de las personas autorizadas?`)) return
    setBusy(true)
    setTableFeedback(null)
    try {
      await api('/operaciones/familia/autorizados/' + row.id, { token, method: 'DELETE' })
      setTableFeedback({ message: `${row.nombre} eliminado correctamente.` })
      reload(v => v + 1)
    } catch (failure) {
      setTableFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gov-layout">
      <Panel title="Registrar persona autorizada para recibir estudiante">
        <p className="subtle">
          Agrega familiares o adultos de confianza autorizados para recibir a tus estudiantes al regreso de la ruta.
        </p>
        {loadError && <div className="top-gap"><Notice error>{loadError}</Notice></div>}
        <form className="admin-form top-gap" onSubmit={createContact}>
          <div className="form-row">
            <label>
              Estudiante
              <select name="estudiante_id" required defaultValue="" disabled={busy || !students.length}>
                <option value="" disabled>{students.length ? 'Selecciona un estudiante' : 'Sin estudiantes vinculados'}</option>
                {students.map(st => <option key={st.id} value={st.id}>{st.nombre}</option>)}
              </select>
            </label>
            <label>
              Nombre completo
              <input name="nombre" required maxLength={120} placeholder="Ej. Ana María Morales" disabled={busy} />
            </label>
          </div>
          <div className="form-row">
            <label>
              Parentesco o relación
              <input name="parentesco" required maxLength={80} placeholder="Ej. Abuela materna, Tío" disabled={busy} />
            </label>
            <label>
              Teléfono
              <input name="telefono" required minLength={6} maxLength={32} placeholder="Ej. 8888-1234" disabled={busy} />
            </label>
          </div>
          <div className="form-row">
            <label>
              Cédula (opcional)
              <input name="cedula" maxLength={24} placeholder="Ej. 1-1234-5678" disabled={busy} />
            </label>
            <label>
              Observaciones (opcional)
              <input name="notas" maxLength={240} placeholder="Ej. Recoge los martes y jueves" disabled={busy} />
            </label>
          </div>
          {createFeedback && <Notice error={createFeedback.error}>{createFeedback.message}</Notice>}
          <div className="admin-actions">
            <button className="button button-primary" disabled={busy || !students.length}>
              <PlusCircle size={16} aria-hidden="true" /> {busy ? 'Guardando…' : 'Agregar autorizado'}
            </button>
          </div>
        </form>
      </Panel>

      <Panel title="Personas autorizadas registradas">
        {tableFeedback && <div className="top-gap"><Notice error={tableFeedback.error}>{tableFeedback.message}</Notice></div>}
        {!contacts && !loadError && <Notice>Cargando personas autorizadas…</Notice>}
        {contacts?.length === 0 && <p className="subtle">Todavía no has registrado personas autorizadas para retiro.</p>}
        {contacts?.length > 0 && (
          <Table
            headers={['Estudiante', 'Autorizado', 'Parentesco', 'Teléfono', 'Cédula', 'Notas', 'Acciones']}
            rows={contacts.map(row => [
              row.id,
              row.estudiante,
              row.nombre,
              row.parentesco,
              row.telefono,
              row.cedula || '—',
              row.notas || '—',
              <div className="crud-row-actions">
                <button
                  type="button"
                  className="button button-light button-sm"
                  disabled={busy}
                  onClick={() => { setEditError(''); setEditing(row) }}
                >
                  <Pencil size={14} aria-hidden="true" /> Editar
                </button>
                <button
                  type="button"
                  className="button button-light button-sm"
                  disabled={busy}
                  onClick={() => removeContact(row)}
                >
                  <Trash2 size={14} aria-hidden="true" /> Eliminar
                </button>
              </div>,
            ])}
          />
        )}
      </Panel>

      {editing && (
        <dialog
          ref={editDialog}
          className="admin-role-dialog"
          aria-labelledby="edit-contact-title"
          onCancel={event => { event.preventDefault(); if (!busy) setEditing(null) }}
        >
          <form className="admin-form" onSubmit={updateContact}>
            <div className="admin-dialog-head">
              <h2 id="edit-contact-title">
                <UserCheck size={18} style={{ display: 'inline', verticalAlign: '-3px', marginRight: '6px' }} aria-hidden="true" />
                Editar persona autorizada
              </h2>
              <button type="button" className="button button-light" disabled={busy} aria-label="Cerrar" onClick={() => setEditing(null)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="form-row">
              <label>
                Estudiante
                <select name="estudiante_id" required defaultValue={String(editing.estudiante_id)} disabled={busy}>
                  {students.map(st => <option key={st.id} value={st.id}>{st.nombre}</option>)}
                </select>
              </label>
              <label>
                Nombre completo
                <input name="nombre" required maxLength={120} defaultValue={editing.nombre} disabled={busy} />
              </label>
            </div>
            <div className="form-row">
              <label>
                Parentesco
                <input name="parentesco" required maxLength={80} defaultValue={editing.parentesco} disabled={busy} />
              </label>
              <label>
                Teléfono
                <input name="telefono" required minLength={6} maxLength={32} defaultValue={editing.telefono} disabled={busy} />
              </label>
            </div>
            <div className="form-row">
              <label>
                Cédula (opcional)
                <input name="cedula" maxLength={24} defaultValue={editing.cedula || ''} disabled={busy} />
              </label>
              <label>
                Observaciones (opcional)
                <input name="notas" maxLength={240} defaultValue={editing.notas || ''} disabled={busy} />
              </label>
            </div>
            {editError && <Notice error>{editError}</Notice>}
            <div className="admin-actions">
              <button type="button" className="button button-light" disabled={busy} onClick={() => setEditing(null)}>Cancelar</button>
              <button type="submit" className="button button-primary" disabled={busy}>
                {busy ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  )
}
