import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Notice, Panel, Table } from '../../components/ui'
import { api } from '../../services/api'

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
  const [refresh, reload] = useState(0)

  async function deleteDriverItem(endpoint, label) {
    if (!window.confirm(`¿Deseas eliminar ${label}?`)) return
    setActionMsg(null)
    try {
      await api(endpoint, { token, method: 'DELETE' })
      setActionMsg({ message: `${label} eliminado correctamente.` })
      reload(value => value + 1)
    } catch (failure) {
      setActionMsg({ error: true, message: failure.message })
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

  return <div className="gov-layout">
    {state.error && <Notice error>{state.error}</Notice>}
    {!data && !state.error && <Notice>Cargando configuración…</Notice>}
    {driver && data && (
      <Panel title="Resumen de mis rutas y estudiantes">
        <p className="subtle">
          Aquí administras tu propio servicio de transporte: rutas, paradas (con coordenadas opcionales para aviso automático de llegada), estudiantes y asignaciones.
        </p>
        {actionMsg && <div className="top-gap"><Notice error={actionMsg.error}>{actionMsg.message}</Notice></div>}
        {data.routes.length > 0 ? (
          <div className="top-gap">
            <Table
              headers={['Ruta', 'Jornada', 'Unidad', 'Paradas', 'Acciones']}
              rows={data.routes.map(r => [
                r.id,
                r.nombre,
                r.jornada === 'manana' ? 'Mañana' : 'Tarde',
                r.placa,
                r.paradas || 'Sin paradas',
                <button
                  type="button"
                  className="button button-light button-sm"
                  onClick={() => deleteDriverItem(`/operaciones/chofer/rutas/${r.id}`, `la ruta ${r.nombre}`)}
                >
                  <Trash2 size={14} aria-hidden="true" /> Eliminar
                </button>,
              ])}
            />
          </div>
        ) : (
          <p className="subtle top-gap">Todavía no has registrado rutas para tu unidad.</p>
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
    {options && activeForms.map(spec => <SetupForm key={spec.title} spec={spec} options={options}
      token={token} onSave={() => reload(value => value + 1)} />)}
  </div>
}
