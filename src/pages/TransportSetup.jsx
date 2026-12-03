import { useEffect, useState } from 'react'
import { Notice, Panel } from '../components/ui'
import { api } from '../services/api'

const sources = {
  accounts: '/admin/usuarios',
  institutions: '/admin/instituciones',
  vehicles: '/operaciones/admin/flota',
  routes: '/operaciones/admin/rutas',
  students: '/operaciones/admin/estudiantes',
}

const field = (name, label, type = 'text', limit) => ({ name, label, type, limit })
const select = (name, label, source) => ({ name, label, source })
const choice = (id, label) => ({ id, label })

const forms = [
  { title: 'Institución educativa', path: '/admin/instituciones',
    fields: [field('codigo', 'Código'), field('nombre', 'Nombre')] },
  { title: 'Microbús', path: '/admin/microbuses',
    fields: [field('placa', 'Placa'), field('capacidad_max', 'Capacidad', 'number', 50), select('chofer_id', 'Chofer', 'drivers')] },
  { title: 'Ruta', path: '/admin/rutas',
    fields: [field('codigo', 'Código'), field('nombre', 'Nombre'), select('microbus_id', 'Microbús', 'vehicles'),
      select('jornada', 'Jornada', 'shifts')] },
  { title: 'Parada', path: '/admin/rutas', routeStop: true, method: 'PUT',
    fields: [select('ruta_id', 'Ruta', 'routes'), field('orden', 'Orden de la parada', 'number', 200), field('nombre', 'Nombre de la parada')] },
  { title: 'Estudiante', path: '/admin/estudiantes',
    fields: [field('nombre', 'Nombre'), select('encargado_id', 'Encargado', 'guardians'),
      select('institucion_id', 'Institución', 'institutions')] },
  { title: 'Asignación a una ruta', path: '/admin/asignaciones', method: 'PUT',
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
    const body = Object.fromEntries(spec.fields.map(item => {
      const value = values.get(item.name)
      return [item.name, item.type === 'number' || (item.source && item.source !== 'shifts') ? Number(value) : value.trim()]
    }))
    const path = spec.routeStop ? spec.path + '/' + body.ruta_id + '/paradas' : spec.path
    if (spec.routeStop) delete body.ruta_id
    setState({ busy: true })
    try {
      await api(path, { token, method: spec.method ?? 'POST', body })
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
          </select> : <input name={item.name} required type={item.type} disabled={state.busy}
            min={item.type === 'number' ? 1 : undefined} max={item.limit} maxLength={item.type === 'text' ? 120 : undefined} />}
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

export function TransportSetup({ token }) {
  const [state, setState] = useState({})
  const [refresh, reload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all(Object.entries(sources).map(async ([key, path]) => {
      const data = await api(path, { token, signal: controller.signal })
      return [key, data.registros ?? data]
    })).then(rows => {
      if (!controller.signal.aborted) setState({ data: Object.fromEntries(rows) })
    }).catch(error => {
      if (!controller.signal.aborted) setState(current => ({ ...current, error: error.message }))
    })
    return () => controller.abort()
  }, [token, refresh])

  const data = state.data
  const accountOptions = role => data.accounts.filter(account =>
    account.estado === 'activo' && account.roles?.split(',').includes(role))
    .map(account => choice(account.id, account.nombre + ' · ' + account.correo))
  const options = data && {
    drivers: accountOptions('chofer'),
    guardians: accountOptions('encargado'),
    institutions: data.institutions.map(row => choice(row.id, row.nombre)),
    vehicles: data.vehicles.map(row => choice(row.id, row.placa)),
    routes: data.routes.map(row => choice(row.id, row.nombre)),
    students: data.students.map(row => choice(row.id, row.nombre)),
    shifts: [choice('manana', 'Mañana'), choice('tarde', 'Tarde')],
  }
  return <>
    {state.error && <Notice error>{state.error}</Notice>}
    {!data && !state.error && <Notice>Cargando configuración…</Notice>}
    {options && forms.map(spec => <SetupForm key={spec.title} spec={spec} options={options}
      token={token} onSave={() => reload(value => value + 1)} />)}
  </>
}
