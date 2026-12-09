import { useEffect, useState } from 'react'
import { Pencil, PlusCircle, Trash2, X } from 'lucide-react'
import { Notice, Panel, Table } from '../../components/ui'
import { api } from '../../services/api'

const shiftLabel = value => (value === 'manana' ? 'Mañana' : 'Tarde')

const configs = {
  '/admin/flota': {
    title: 'Microbuses registrados',
    listPath: '/operaciones/admin/flota',
    resourcePath: '/admin/microbuses',
    deps: { accounts: '/admin/usuarios' },
    headers: ['Placa', 'Capacidad', 'Chofer', 'Acciones'],
    fields: [
      { name: 'placa', label: 'Placa', type: 'text', required: true },
      { name: 'capacidad_max', label: 'Capacidad (1–50)', type: 'number', min: 1, max: 50, required: true },
      { name: 'chofer_id', label: 'Chofer asignado', type: 'select', source: 'drivers', required: true },
    ],
    rowCells: r => [r.placa, r.capacidad_max + ' plazas', r.chofer || 'Sin nombre'],
  },
  '/admin/rutas': {
    title: 'Rutas y paradas',
    listPath: '/operaciones/admin/rutas',
    resourcePath: '/admin/rutas',
    deps: { vehicles: '/operaciones/admin/flota' },
    headers: ['Código', 'Ruta', 'Jornada', 'Unidad', 'Paradas', 'Acciones'],
    fields: [
      { name: 'codigo', label: 'Código', type: 'text', required: true },
      { name: 'nombre', label: 'Nombre de la ruta', type: 'text', required: true },
      { name: 'microbus_id', label: 'Microbús', type: 'select', source: 'vehicles', required: true },
      { name: 'jornada', label: 'Jornada', type: 'select', source: 'shifts', required: true },
    ],
    rowCells: r => [r.codigo || '—', r.nombre, shiftLabel(r.jornada), r.placa, r.paradas || 'Sin paradas'],
  },
  '/admin/estudiantes': {
    title: 'Estudiantes registrados',
    note: 'Los estudiantes no tienen usuario ni acceso propio al sistema; siempre se vinculan y gestionan mediante la cuenta de su padre, madre o encargado. Solo Administración puede modificar o eliminar estudiantes.',
    listPath: '/operaciones/admin/estudiantes',
    resourcePath: '/admin/estudiantes',
    deps: { accounts: '/admin/usuarios', institutions: '/admin/instituciones' },
    headers: ['Nombre', 'Institución', 'Encargado', 'Transporte asignado', 'Acciones'],
    fields: [
      { name: 'nombre', label: 'Nombre del estudiante', type: 'text', required: true },
      { name: 'encargado_id', label: 'Encargado familiar', type: 'select', source: 'guardians', required: true },
      { name: 'institucion_id', label: 'Institución educativa', type: 'select', source: 'institutions', required: true },
    ],
    rowCells: r => [
      r.nombre,
      r.institucion,
      r.encargado ? `${r.encargado}${r.encargado_correo ? ' · ' + r.encargado_correo : ''}` : 'Sin nombre',
      r.transporte || 'Sin ruta asignada',
    ],
  },
}

export function CrudManager({ path, token }) {
  const cfg = configs[path]
  const [rows, setRows] = useState(null)
  const [deps, setDeps] = useState({})
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)
  const [refresh, reload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const depEntries = Object.entries(cfg.deps)
    Promise.all([
      api(cfg.listPath, { token, signal: controller.signal }),
      ...depEntries.map(([, depPath]) => api(depPath, { token, signal: controller.signal })),
    ])
      .then(([listRes, ...depResults]) => {
        if (controller.signal.aborted) return
        setRows(listRes.registros ?? listRes)
        const mapped = {}
        depEntries.forEach(([key], index) => {
          mapped[key] = depResults[index].registros ?? depResults[index]
        })
        setDeps(mapped)
        setError('')
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setError(failure.message)
      })
    return () => controller.abort()
  }, [cfg, token, refresh])

  const accountOptions = role =>
    (deps.accounts ?? [])
      .filter(acc => acc.estado === 'activo' && acc.roles?.split(',').includes(role))
      .map(acc => ({ id: acc.id, label: `${acc.nombre} · ${acc.correo}` }))

  const options = {
    drivers: accountOptions('chofer'),
    guardians: accountOptions('encargado'),
    institutions: (deps.institutions ?? []).map(item => ({ id: item.id, label: item.nombre })),
    vehicles: (deps.vehicles ?? []).map(item => ({ id: item.id, label: item.placa })),
    shifts: [{ id: 'manana', label: 'Mañana' }, { id: 'tarde', label: 'Tarde' }],
  }

  async function save(event) {
    event.preventDefault()
    const form = event.currentTarget
    const raw = new FormData(form)
    const body = {}
    for (const field of cfg.fields) {
      const value = String(raw.get(field.name) ?? '').trim()
      body[field.name] = field.type === 'number' || (field.type === 'select' && field.source !== 'shifts')
        ? Number(value)
        : value
    }
    setBusy(true)
    setFeedback(null)
    try {
      const target = editing ? `${cfg.resourcePath}/${editing.id}` : cfg.resourcePath
      await api(target, { token, method: editing ? 'PUT' : 'POST', body })
      setFeedback({ message: editing ? 'Registro actualizado correctamente.' : 'Registro creado correctamente.' })
      setEditing(null)
      form.reset()
      reload(v => v + 1)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  async function remove(row) {
    if (!window.confirm('¿Deseas eliminar este registro? Si tiene historial operativo o recibos asociados, el sistema impedirá borrarlo para proteger la integridad.')) return
    setBusy(true)
    setFeedback(null)
    try {
      await api(`${cfg.resourcePath}/${row.id}`, { token, method: 'DELETE' })
      setFeedback({ message: 'Registro eliminado correctamente.' })
      if (editing?.id === row.id) setEditing(null)
      reload(v => v + 1)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gov-layout">
      <Panel title={editing ? `Editar registro #${editing.id}` : `Nuevo registro · ${cfg.title}`}>
        {cfg.note && <p className="subtle">{cfg.note}</p>}
        <form key={editing ? `edit-${editing.id}` : `new-${refresh}`} className="admin-form" onSubmit={save}>
          <div className="form-row">
            {cfg.fields.map(field => (
              <label key={field.name}>
                {field.label}
                {field.type === 'select' ? (
                  <select
                    name={field.name}
                    required={field.required}
                    defaultValue={editing?.[field.name] ?? ''}
                    disabled={busy}
                  >
                    <option value="" disabled>
                      {options[field.source]?.length ? 'Selecciona una opción' : 'Sin opciones disponibles'}
                    </option>
                    {(options[field.source] ?? []).map(opt => (
                      <option key={opt.id} value={opt.id}>{opt.label}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    name={field.name}
                    type={field.type}
                    required={field.required}
                    min={field.min}
                    max={field.max}
                    maxLength={field.type === 'text' ? 120 : undefined}
                    defaultValue={editing?.[field.name] ?? ''}
                    disabled={busy}
                  />
                )}
              </label>
            ))}
          </div>
          {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}
          <div className="admin-actions">
            <button className="button button-primary" disabled={busy}>
              <PlusCircle size={16} aria-hidden="true" />
              {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear registro'}
            </button>
            {editing && (
              <button type="button" className="button button-light" disabled={busy} onClick={() => setEditing(null)}>
                <X size={16} aria-hidden="true" /> Cancelar edición
              </button>
            )}
          </div>
        </form>
      </Panel>

      <Panel title={cfg.title}>
        {error && <Notice error>{error}</Notice>}
        {!rows && !error && <Notice>Cargando registros…</Notice>}
        {rows?.length === 0 && <p className="subtle">No hay registros para mostrar.</p>}
        {rows?.length > 0 && (
          <Table
            headers={cfg.headers}
            rows={rows.map(row => [
              row.id,
              ...cfg.rowCells(row),
              <div className="inline-actions">
                <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => { setEditing(row); setFeedback(null) }}>
                  <Pencil size={14} aria-hidden="true" /> Editar
                </button>
                <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => remove(row)}>
                  <Trash2 size={14} aria-hidden="true" /> Eliminar
                </button>
              </div>,
            ])}
          />
        )}
      </Panel>
    </div>
  )
}
