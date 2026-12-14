import { useEffect, useRef, useState } from 'react'
import { Pencil, Trash2, X } from 'lucide-react'
import { RouteStopsPlanner } from '../../components/RouteStopsPlanner'
import { Notice, Panel, Table } from '../../components/ui'
import { api } from '../../services/api'
import { DriverStudentRoute } from './Tracking'

const sources = {
  accounts: '/admin/usuarios',
  institutions: '/admin/instituciones',
  vehicles: '/operaciones/admin/flota',
  routes: '/operaciones/admin/rutas',
  students: '/operaciones/admin/estudiantes',
}

const field = (name, label, type = 'text', limit, optional = false) => ({ name, label, type, limit, optional })
const select = (name, label, source) => ({ name, label, source })
const choice = (id, label) => ({ id, label })

const adminForms = [
  { title: 'Institución educativa', path: '/admin/instituciones',
    fields: [field('codigo', 'Código'), field('nombre', 'Nombre')] },
  { title: 'Microbús', path: '/admin/microbuses',
    fields: [field('placa', 'Placa'), field('capacidad_max', 'Capacidad', 'number', 50), select('chofer_id', 'Chofer', 'drivers')] },
  { title: 'Ruta', path: '/admin/rutas',
    fields: [field('codigo', 'Código'), field('nombre', 'Nombre'), select('microbus_id', 'Microbús', 'vehicles'),
      select('jornada', 'Jornada', 'shifts')] },
  { title: 'Parada', path: '/admin/rutas', routeStop: true, method: 'PUT',
    fields: [
      select('ruta_id', 'Ruta', 'routes'),
      field('orden', 'Orden de la parada', 'number', 200),
      field('nombre', 'Nombre de la parada'),
      field('latitud', 'Latitud GPS (opcional)', 'decimal', 90, true),
      field('longitud', 'Longitud GPS (opcional)', 'decimal', 180, true),
    ] },
  { title: 'Estudiante', path: '/admin/estudiantes', assignRoute: true,
    fields: [
      field('nombre', 'Nombre'),
      select('encargado_id', 'Encargado', 'guardians'),
      select('institucion_id', 'Institución', 'institutions'),
      select('ruta_id', 'Ruta asignada', 'routes'),
      field('orden_parada', 'Orden de parada', 'number', 200),
    ] },
  { title: 'Asignación a una ruta', path: '/admin/asignaciones', method: 'PUT',
    fields: [select('ruta_id', 'Ruta', 'routes'), select('estudiante_id', 'Estudiante', 'students'),
      field('orden_parada', 'Orden de la parada asignada', 'number', 200)] },
]

const driverForms = [
  { title: 'Institución educativa', path: '/operaciones/chofer/instituciones',
    fields: [field('codigo', 'Código'), field('nombre', 'Nombre')] },
  { title: 'Ruta', path: '/operaciones/chofer/rutas',
    fields: [field('codigo', 'Código'), field('nombre', 'Nombre'), select('microbus_id', 'Microbús', 'vehicles'),
      select('jornada', 'Jornada', 'shifts')] },
  { title: 'Parada', path: '/operaciones/chofer/rutas', routeStop: true, method: 'PUT',
    fields: [
      select('ruta_id', 'Ruta', 'routes'),
      field('orden', 'Orden de la parada', 'number', 200),
      field('nombre', 'Nombre de la parada'),
      field('latitud', 'Latitud GPS (opcional)', 'decimal', 90, true),
      field('longitud', 'Longitud GPS (opcional)', 'decimal', 180, true),
    ] },
  { title: 'Estudiante', path: '/operaciones/chofer/estudiantes',
    fields: [
      field('nombre', 'Nombre del estudiante'),
      field('encargado_correo', 'Correo del encargado registrado', 'email'),
      select('institucion_id', 'Institución', 'institutions'),
      select('ruta_id', 'Ruta de tu unidad', 'routes'),
      field('orden_parada', 'Orden de parada', 'number', 200),
    ] },
  { title: 'Cambiar parada / asignación en ruta', path: '/operaciones/chofer/asignaciones', method: 'PUT',
    fields: [select('ruta_id', 'Ruta', 'routes'), select('estudiante_id', 'Estudiante', 'students'),
      field('orden_parada', 'Orden de la parada asignada', 'number', 200)] },
]

function SetupForm({ spec, options, token, onSave }) {
  const [state, setState] = useState({})
  const unavailable = spec.fields.some(item => item.source && options[item.source].length === 0)

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const body = {}
    for (const item of spec.fields) {
      const raw = values.get(item.name)
      const trimmed = typeof raw === 'string' ? raw.trim() : raw
      if (item.optional && (trimmed === '' || trimmed == null)) continue
      if (item.type === 'number' || item.type === 'decimal' || (item.source && item.source !== 'shifts')) {
        body[item.name] = Number(trimmed)
      } else {
        body[item.name] = trimmed
      }
    }
    const path = spec.routeStop ? spec.path + '/' + body.ruta_id + '/paradas' : spec.path
    if (spec.routeStop) delete body.ruta_id
    const routeAssignment = spec.assignRoute
      ? { ruta_id: body.ruta_id, orden_parada: body.orden_parada || 1 }
      : null
    if (spec.assignRoute) {
      delete body.ruta_id
      delete body.orden_parada
    }
    setState({ busy: true })
    try {
      const created = await api(path, { token, method: spec.method ?? 'POST', body })
      if (routeAssignment?.ruta_id && created?.id) {
        await api('/admin/asignaciones', {
          token,
          method: 'PUT',
          body: { ...routeAssignment, estudiante_id: created.id },
        })
      }
      form.reset()
      setState({ saved: true })
      onSave()
    } catch (error) {
      setState({ error: error.message })
    }
  }

  return <Panel title={spec.title}>
    <form className="admin-form" onSubmit={submit}>
      <div className="form-row">
        {spec.fields.map(item => <label key={item.name}>{item.label}
          {item.source ? <select name={item.name} required defaultValue="" disabled={state.busy}>
            <option value="" disabled>{options[item.source].length ? 'Selecciona una opción' : 'Sin registros disponibles'}</option>
            {options[item.source].map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select> : <input
            name={item.name}
            required={!item.optional}
            type={item.type === 'decimal' ? 'number' : item.type}
            step={item.type === 'decimal' ? 'any' : undefined}
            disabled={state.busy}
            min={item.type === 'number' ? 1 : item.type === 'decimal' ? -item.limit : undefined}
            max={item.limit}
            maxLength={item.type === 'text' ? 120 : undefined}
            placeholder={item.type === 'decimal' ? (item.name === 'latitud' ? 'Ej. 9.9333' : 'Ej. -84.0833') : undefined}
          />}
        </label>)}
      </div>
      {state.error && <Notice error>{state.error}</Notice>}
      {state.saved && <Notice>Registro guardado.</Notice>}
      <div className="admin-actions"><button className="button button-primary" disabled={state.busy || unavailable}>
        {state.busy ? 'Guardando…' : 'Guardar'}
      </button></div>
    </form>
  </Panel>
}

export function TransportSetup({ token, driver = false }) {
  const [state, setState] = useState({})
  const [actionMsg, setActionMsg] = useState(null)
  const [editingRoute, setEditingRoute] = useState(null)
  const [editingStop, setEditingStop] = useState(null)
  const [editingAssign, setEditingAssign] = useState(null)
  const [viewingAssignment, setViewingAssignment] = useState(null)
  const [modalError, setModalError] = useState('')
  const [modalBusy, setModalBusy] = useState(false)
  const [refresh, reload] = useState(0)
  const routeDialog = useRef(null)
  const stopDialog = useRef(null)
  const assignDialog = useRef(null)

  useEffect(() => {
    const dialog = routeDialog.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [editingRoute])

  useEffect(() => {
    const dialog = stopDialog.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [editingStop])

  useEffect(() => {
    const dialog = assignDialog.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [editingAssign])

  async function deleteDriverItem(endpoint, label, body) {
    if (!window.confirm(`¿Deseas eliminar ${label}?`)) return
    setActionMsg(null)
    try {
      await api(endpoint, { token, method: 'DELETE', ...(body ? { body } : {}) })
      setActionMsg({ message: `${label} eliminado correctamente.` })
      reload(value => value + 1)
    } catch (failure) {
      setActionMsg({ error: true, message: failure.message })
    }
  }

  async function saveRouteEdit(event) {
    event.preventDefault()
    if (!editingRoute) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setModalBusy(true)
    setModalError('')
    try {
      await api(`/operaciones/chofer/rutas/${editingRoute.id}`, {
        token,
        method: 'PUT',
        body: {
          codigo: String(values.codigo || '').trim(),
          nombre: String(values.nombre || '').trim(),
          microbus_id: Number(values.microbus_id),
          jornada: String(values.jornada),
        },
      })
      setEditingRoute(null)
      setActionMsg({ message: 'Ruta actualizada correctamente.' })
      reload(value => value + 1)
    } catch (failure) {
      setModalError(failure.message)
    } finally {
      setModalBusy(false)
    }
  }

  async function saveStopEdit(event) {
    event.preventDefault()
    if (!editingStop) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const body = {
      orden: Number(editingStop.orden),
      nombre: String(values.nombre || '').trim(),
    }
    if (String(values.latitud || '').trim() !== '') body.latitud = Number(values.latitud)
    if (String(values.longitud || '').trim() !== '') body.longitud = Number(values.longitud)
    setModalBusy(true)
    setModalError('')
    try {
      await api(`/operaciones/chofer/rutas/${editingStop.ruta_id}/paradas`, {
        token,
        method: 'PUT',
        body,
      })
      setEditingStop(null)
      setActionMsg({ message: `Parada #${editingStop.orden} actualizada correctamente.` })
      reload(value => value + 1)
    } catch (failure) {
      setModalError(failure.message)
    } finally {
      setModalBusy(false)
    }
  }

  async function saveAssignEdit(event) {
    event.preventDefault()
    if (!editingAssign) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setModalBusy(true)
    setModalError('')
    try {
      await api('/operaciones/chofer/asignaciones', {
        token,
        method: 'PUT',
        body: {
          ruta_id: Number(values.ruta_id),
          estudiante_id: Number(editingAssign.estudiante_id),
          orden_parada: Number(values.orden_parada),
        },
      })
      setEditingAssign(null)
      setActionMsg({ message: 'Asignación actualizada correctamente.' })
      reload(value => value + 1)
    } catch (failure) {
      setModalError(failure.message)
    } finally {
      setModalBusy(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    const loader = driver
      ? api('/operaciones/chofer/gestion', { token, signal: controller.signal }).then(workspace => ({
          accounts: [],
          guardians: workspace.encargados,
          institutions: workspace.instituciones,
          vehicles: workspace.microbuses,
          routes: workspace.rutas,
          students: workspace.estudiantes,
          stops: workspace.paradasDetalle ?? [],
          assignments: workspace.asignacionesDetalle ?? [],
        }))
      : Promise.all(Object.entries(sources).map(async ([key, path]) => {
          const data = await api(path, { token, signal: controller.signal })
          return [key, data.registros ?? data]
        })).then(rows => Object.fromEntries(rows))

    loader.then(loaded => {
      if (!controller.signal.aborted) setState({ data: loaded })
    }).catch(error => {
      if (!controller.signal.aborted) setState(current => ({ ...current, error: error.message }))
    })
    return () => controller.abort()
  }, [token, driver, refresh])

  const data = state.data
  const accountOptions = role => (data.accounts ?? []).filter(account =>
    account.estado === 'activo' && account.roles?.split(',').includes(role))
    .map(account => choice(account.id, account.nombre + ' · ' + account.correo))
  const options = data && {
    drivers: accountOptions('chofer'),
    guardians: driver
      ? (data.guardians ?? []).map(account => choice(account.id, account.nombre + ' · ' + account.correo))
      : accountOptions('encargado'),
    institutions: data.institutions.map(row => choice(row.id, row.nombre)),
    vehicles: data.vehicles.map(row => choice(row.id, row.placa)),
    routes: data.routes.map(row => choice(row.id, row.nombre)),
    students: data.students.map(row => choice(row.id, row.nombre)),
    shifts: [choice('manana', 'Mañana'), choice('tarde', 'Tarde')],
  }
  const activeForms = driver ? driverForms : adminForms
  const selectedAssignment = driver && data?.assignments.find(a => `${a.ruta_id}:${a.estudiante_id}` === viewingAssignment)

  return <div className="gov-layout">
    {state.error && <Notice error>{state.error}</Notice>}
    {!data && !state.error && <Notice>Cargando configuración…</Notice>}
    {driver && data && (
      <RouteStopsPlanner
        token={token}
        routes={data.routes ?? []}
        onStopsSaved={() => reload(value => value + 1)}
      />
    )}
    {driver && data && (
      <Panel title="Resumen de mis rutas y estudiantes">
        <p className="subtle">
          Aquí administras tu propio servicio de transporte: rutas, paradas (con coordenadas opcionales para aviso automático de llegada), estudiantes y asignaciones.
        </p>
        {actionMsg && <div className="top-gap"><Notice error={actionMsg.error}>{actionMsg.message}</Notice></div>}
        {data.routes.length > 0 ? (
          <div className="top-gap">
            <Table
              headers={['Código', 'Ruta', 'Jornada', 'Unidad', 'Paradas', 'Acciones']}
              rows={data.routes.map(r => [
                r.id,
                r.codigo || '—',
                r.nombre,
                r.jornada === 'manana' ? 'Mañana' : 'Tarde',
                r.placa,
                r.paradas || 'Sin paradas',
                <div className="crud-row-actions">
                  <button
                    type="button"
                    className="button button-light button-sm"
                    onClick={() => { setModalError(''); setEditingRoute(r) }}
                  >
                    <Pencil size={14} aria-hidden="true" /> Editar
                  </button>
                  <button
                    type="button"
                    className="button button-light button-sm"
                    onClick={() => deleteDriverItem(`/operaciones/chofer/rutas/${r.id}`, `la ruta ${r.nombre}`)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Eliminar
                  </button>
                </div>,
              ])}
            />
          </div>
        ) : (
          <p className="subtle top-gap">Todavía no has registrado rutas para tu unidad.</p>
        )}
        {data.stops?.length > 0 && (
          <div className="top-gap">
            <h3>Paradas registradas</h3>
            <Table
              headers={['Ruta', 'Orden', 'Parada', 'GPS', 'Acciones']}
              rows={data.stops.map(stop => [
                `${stop.ruta_id}:${stop.orden}`,
                stop.ruta,
                `#${stop.orden}`,
                stop.nombre,
                stop.latitud != null && stop.longitud != null ? `${Number(stop.latitud).toFixed(4)}, ${Number(stop.longitud).toFixed(4)}` : 'Sin GPS',
                <div className="crud-row-actions">
                  <button
                    type="button"
                    className="button button-light button-sm"
                    onClick={() => { setModalError(''); setEditingStop(stop) }}
                  >
                    <Pencil size={14} aria-hidden="true" /> Editar
                  </button>
                  <button
                    type="button"
                    className="button button-light button-sm"
                    onClick={() => deleteDriverItem(`/operaciones/chofer/rutas/${stop.ruta_id}/paradas/${stop.orden}`, `la parada #${stop.orden} (${stop.nombre})`)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Eliminar
                  </button>
                </div>,
              ])}
            />
          </div>
        )}
        {data.assignments?.length > 0 && (
          <div className="top-gap">
            <h3>Asignaciones activas en mis rutas</h3>
            <Table
              headers={['Estudiante', 'Ruta', 'Parada', 'Acciones']}
              rows={data.assignments.map(a => [
                `${a.ruta_id}:${a.estudiante_id}`,
                a.estudiante,
                a.ruta,
                `Parada #${a.orden_parada}`,
                <div className="crud-row-actions">
                  <button
                    type="button"
                    className="button button-light button-sm"
                    onClick={() => setViewingAssignment(`${a.ruta_id}:${a.estudiante_id}`)}
                  >
                    Ver en mapa
                  </button>
                  <button
                    type="button"
                    className="button button-light button-sm"
                    onClick={() => { setModalError(''); setEditingAssign(a) }}
                  >
                    <Pencil size={14} aria-hidden="true" /> Editar
                  </button>
                  <button
                    type="button"
                    className="button button-light button-sm"
                    onClick={() => deleteDriverItem('/operaciones/chofer/asignaciones', `la asignación de ${a.estudiante}`, { ruta_id: a.ruta_id, estudiante_id: a.estudiante_id })}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Quitar
                  </button>
                </div>,
              ])}
            />
          </div>
        )}
        {data.students.length > 0 && (
          <div className="top-gap">
            <Table
              headers={['Estudiante', 'Institución', 'Encargado']}
              rows={data.students.map(st => [
                st.id,
                st.nombre,
                st.institucion,
                st.encargado,
              ])}
            />
            <p className="subtle top-gap">
              La modificación o eliminación de estudiantes, choferes y padres de familia es exclusiva de Administración.
            </p>
          </div>
        )}
      </Panel>
    )}
    {selectedAssignment && <DriverStudentRoute key={viewingAssignment} token={token} assignment={selectedAssignment} />}
    {options && activeForms.map(spec => <SetupForm key={spec.title} spec={spec} options={options}
      token={token} onSave={() => reload(value => value + 1)} />)}

    {editingRoute && options && (
      <dialog
        ref={routeDialog}
        className="admin-role-dialog"
        aria-labelledby="edit-driver-route-title"
        onCancel={event => { event.preventDefault(); if (!modalBusy) setEditingRoute(null) }}
      >
        <form className="admin-form" onSubmit={saveRouteEdit}>
          <div className="admin-dialog-head">
            <h2 id="edit-driver-route-title">Editar ruta</h2>
            <button type="button" className="button button-light" disabled={modalBusy} aria-label="Cerrar" onClick={() => setEditingRoute(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="form-row">
            <label>Código<input name="codigo" required maxLength={120} defaultValue={editingRoute.codigo || ''} disabled={modalBusy} /></label>
            <label>Nombre de la ruta<input name="nombre" required maxLength={120} defaultValue={editingRoute.nombre || ''} disabled={modalBusy} /></label>
          </div>
          <div className="form-row">
            <label>
              Microbús
              <select name="microbus_id" required defaultValue={String(editingRoute.microbus_id || '')} disabled={modalBusy}>
                {options.vehicles.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </label>
            <label>
              Jornada
              <select name="jornada" required defaultValue={editingRoute.jornada || 'manana'} disabled={modalBusy}>
                {options.shifts.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          </div>
          {modalError && <Notice error>{modalError}</Notice>}
          <div className="admin-actions">
            <button type="button" className="button button-light" disabled={modalBusy} onClick={() => setEditingRoute(null)}>Cancelar</button>
            <button type="submit" className="button button-primary" disabled={modalBusy}>{modalBusy ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </form>
      </dialog>
    )}

    {editingStop && (
      <dialog
        ref={stopDialog}
        className="admin-role-dialog"
        aria-labelledby="edit-driver-stop-title"
        onCancel={event => { event.preventDefault(); if (!modalBusy) setEditingStop(null) }}
      >
        <form className="admin-form" onSubmit={saveStopEdit}>
          <div className="admin-dialog-head">
            <h2 id="edit-driver-stop-title">Editar parada #{editingStop.orden}</h2>
            <button type="button" className="button button-light" disabled={modalBusy} aria-label="Cerrar" onClick={() => setEditingStop(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <p className="subtle">Ruta: <strong>{editingStop.ruta}</strong></p>
          <label>Nombre de la parada<input name="nombre" required maxLength={120} defaultValue={editingStop.nombre || ''} disabled={modalBusy} /></label>
          <div className="form-row">
            <label>Latitud GPS (opcional)<input name="latitud" type="number" step="any" min={-90} max={90} defaultValue={editingStop.latitud ?? ''} disabled={modalBusy} /></label>
            <label>Longitud GPS (opcional)<input name="longitud" type="number" step="any" min={-180} max={180} defaultValue={editingStop.longitud ?? ''} disabled={modalBusy} /></label>
          </div>
          {modalError && <Notice error>{modalError}</Notice>}
          <div className="admin-actions">
            <button type="button" className="button button-light" disabled={modalBusy} onClick={() => setEditingStop(null)}>Cancelar</button>
            <button type="submit" className="button button-primary" disabled={modalBusy}>{modalBusy ? 'Guardando…' : 'Guardar parada'}</button>
          </div>
        </form>
      </dialog>
    )}

    {editingAssign && options && (
      <dialog
        ref={assignDialog}
        className="admin-role-dialog"
        aria-labelledby="edit-driver-assign-title"
        onCancel={event => { event.preventDefault(); if (!modalBusy) setEditingAssign(null) }}
      >
        <form className="admin-form" onSubmit={saveAssignEdit}>
          <div className="admin-dialog-head">
            <h2 id="edit-driver-assign-title">Editar asignación</h2>
            <button type="button" className="button button-light" disabled={modalBusy} aria-label="Cerrar" onClick={() => setEditingAssign(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <p className="subtle">Estudiante: <strong>{editingAssign.estudiante}</strong></p>
          <div className="form-row">
            <label>
              Ruta
              <select name="ruta_id" required defaultValue={String(editingAssign.ruta_id)} disabled={modalBusy}>
                {options.routes.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            <label>
              Orden de parada
              <input name="orden_parada" type="number" min={1} max={200} required defaultValue={editingAssign.orden_parada} disabled={modalBusy} />
            </label>
          </div>
          {modalError && <Notice error>{modalError}</Notice>}
          <div className="admin-actions">
            <button type="button" className="button button-light" disabled={modalBusy} onClick={() => setEditingAssign(null)}>Cancelar</button>
            <button type="submit" className="button button-primary" disabled={modalBusy}>{modalBusy ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </form>
      </dialog>
    )}
  </div>
}
