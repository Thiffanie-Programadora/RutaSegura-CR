import { useEffect, useRef, useState } from 'react'
import { Pencil, PlusCircle, Trash2, X } from 'lucide-react'
import { RouteStopsPlanner } from '../../components/RouteStopsPlanner'
import { Notice, Panel, Table } from '../../components/ui'
import { api } from '../../services/api'

const shiftLabel = value => (value === 'manana' ? 'Mañana' : 'Tarde')

const configs = {
  '/admin/instituciones': {
    title: 'Instituciones educativas',
    note: 'Administra escuelas y colegios atendidos por la flota de transporte estudiantil.',
    listPath: '/admin/instituciones',
    resourcePath: '/admin/instituciones',
    deps: {},
    headers: ['Código', 'Institución', 'Acciones'],
    fields: [
      { name: 'codigo', label: 'Código institucional', type: 'text', required: true },
      { name: 'nombre', label: 'Nombre de la institución', type: 'text', required: true },
    ],
    rowCells: r => [r.codigo || '—', r.nombre],
  },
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
    note: 'Los estudiantes no tienen usuario ni acceso propio al sistema; siempre se vinculan y gestionan mediante la cuenta de su padre, madre o encargado. Solo Administración puede modificar o eliminar estudiantes. Asigna una ruta para que aparezcan en «Abordaje».',
    listPath: '/operaciones/admin/estudiantes',
    resourcePath: '/admin/estudiantes',
    deps: {
      accounts: '/admin/usuarios',
      institutions: '/admin/instituciones',
      routes: '/operaciones/admin/rutas',
    },
    headers: ['Nombre', 'Institución', 'Encargado', 'Transporte asignado', 'Acciones'],
    fields: [
      { name: 'nombre', label: 'Nombre del estudiante', type: 'text', required: true },
      { name: 'encargado_id', label: 'Encargado familiar', type: 'select', source: 'guardians', required: true },
      { name: 'institucion_id', label: 'Institución educativa', type: 'select', source: 'institutions', required: true },
      { name: 'ruta_id', label: 'Ruta / Microbús (para aparecer en Abordaje)', type: 'select', source: 'routes', required: false, assignmentField: true, defaultFirstOption: true, emptyLabel: 'Sin ruta asignada' },
      { name: 'orden_parada', label: 'Número de parada', type: 'number', min: 1, max: 200, required: false, assignmentField: true, defaultWhenEmpty: 1 },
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
    routes: (deps.routes ?? []).map(item => ({
      id: item.id,
      label: `${item.nombre} · ${item.placa} (${shiftLabel(item.jornada)})`,
    })),
    shifts: [{ id: 'manana', label: 'Mañana' }, { id: 'tarde', label: 'Tarde' }],
  }

  function readPayload(form) {
    const raw = new FormData(form)
    const body = {}
    const assignment = {}
    for (const field of cfg.fields) {
      const value = String(raw.get(field.name) ?? '').trim()
      if (field.assignmentField) {
        if (value !== '') assignment[field.name] = Number(value)
        continue
      }
      body[field.name] = field.type === 'number' || (field.type === 'select' && field.source !== 'shifts')
        ? Number(value)
        : value
    }
    return { body, assignment }
  }

  async function assignStudentRoute(studentId, assignment) {
    if (!assignment.ruta_id) return false
    const route = (deps.routes ?? []).find(item => Number(item.id) === Number(assignment.ruta_id))
    const stopOrder = assignment.orden_parada || Number(route?.primera_parada) || 1
    await api('/admin/asignaciones', {
      token,
      method: 'PUT',
      body: {
        ruta_id: assignment.ruta_id,
        estudiante_id: studentId,
        orden_parada: stopOrder,
      },
    })
    return true
  }

  async function createRecord(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { body, assignment } = readPayload(form)
    setBusy(true)
    setCreateFeedback(null)
    try {
      const created = await api(cfg.resourcePath, { token, method: 'POST', body })
      if (path === '/admin/estudiantes' && assignment.ruta_id && created?.id) {
        try {
          await assignStudentRoute(created.id, assignment)
          setCreateFeedback({ message: 'Estudiante creado y asignado a la ruta correctamente.' })
        } catch (assignErr) {
          setCreateFeedback({
            error: true,
            message: `Estudiante creado, pero no se pudo asignar la ruta: ${assignErr.message}`,
          })
        }
      } else {
        setCreateFeedback({ message: 'Registro creado correctamente.' })
      }
      form.reset()
      reload(v => v + 1)
    } catch (failure) {
      setCreateFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit(event) {
    event.preventDefault()
    if (!editing) return
    const { body, assignment } = readPayload(event.currentTarget)
    setBusy(true)
    setEditError('')
    try {
      await api(`${cfg.resourcePath}/${editing.id}`, {
        token,
        method: 'PUT',
        body,
      })
      let assignedNow = false
      if (path === '/admin/estudiantes' && assignment.ruta_id) {
        const stopOrder = assignment.orden_parada || 1
        const changed = Number(assignment.ruta_id) !== Number(editing.ruta_id || 0)
          || Number(stopOrder) !== Number(editing.orden_parada || 0)
        if (changed) {
          await assignStudentRoute(editing.id, { ...assignment, orden_parada: stopOrder })
          assignedNow = true
        }
      }
      setTableFeedback({
        message: assignedNow
          ? `Registro «${editing.nombre || editing.placa || '#' + editing.id}» actualizado y asignado a la ruta.`
          : `Registro «${editing.nombre || editing.placa || '#' + editing.id}» actualizado correctamente.`,
      })
      setEditing(null)
      reload(v => v + 1)
    } catch (failure) {
      setEditError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(row) {
    const label = row.nombre || row.placa || `#${row.id}`
    if (!window.confirm(`¿Deseas eliminar «${label}»? Si tiene historial operativo o recibos asociados, el sistema impedirá borrarlo para proteger la integridad.`)) return
    setBusy(true)
    setTableFeedback(null)
    try {
      await api(`${cfg.resourcePath}/${row.id}`, { token, method: 'DELETE' })
      setTableFeedback({ message: `Registro «${label}» eliminado correctamente.` })
      if (editing?.id === row.id) setEditing(null)
      reload(v => v + 1)
    } catch (failure) {
      setTableFeedback({ error: true, message: failure.message })
    } finally {
      setBusy(false)
    }
  }

  function renderField(field, record) {
    const defaultSelectValue = record?.[field.name]
      ?? (field.defaultFirstOption ? (options[field.source]?.[0]?.id ?? '') : '')
    return (
      <label key={field.name}>
        {field.label}
        {field.type === 'select' ? (
          <select
            name={field.name}
            required={field.required}
            defaultValue={defaultSelectValue}
            disabled={busy}
          >
            <option value="" disabled={field.required}>
              {field.required
                ? (options[field.source]?.length ? 'Selecciona una opción' : 'Sin opciones disponibles')
                : (field.emptyLabel || 'Sin asignar')}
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
            defaultValue={record?.[field.name] ?? field.defaultWhenEmpty ?? ''}
            disabled={busy}
          />
        )}
      </label>
    )
  }

  return (
    <div className="gov-layout">
      <Panel title={`Nuevo registro · ${cfg.title}`}>
        {cfg.note && <p className="subtle">{cfg.note}</p>}
        <form key={`new-${path}-${refresh}-${options.routes.length}`} className="admin-form" onSubmit={createRecord}>
          <div className="form-row">
            {cfg.fields.map(field => renderField(field, null))}
          </div>
          {createFeedback && <Notice error={createFeedback.error}>{createFeedback.message}</Notice>}
          <div className="admin-actions">
            <button className="button button-primary" disabled={busy}>
              <PlusCircle size={16} aria-hidden="true" />
              {busy ? 'Guardando…' : 'Crear registro'}
            </button>
          </div>
        </form>
      </Panel>

      {path === '/admin/rutas' && (
        <RouteStopsPlanner
          token={token}
          routes={rows ?? []}
          onStopsSaved={() => reload(v => v + 1)}
        />
      )}

      <Panel title={cfg.title}>
        {error && <Notice error>{error}</Notice>}
        {tableFeedback && <div className="top-gap"><Notice error={tableFeedback.error}>{tableFeedback.message}</Notice></div>}
        {!rows && !error && <Notice>Cargando registros…</Notice>}
        {rows?.length === 0 && <p className="subtle">No hay registros para mostrar.</p>}
        {rows?.length > 0 && (
          <div className="top-gap">
            <Table
              headers={cfg.headers}
              rows={rows.map(row => [
                row.id,
                ...cfg.rowCells(row),
                <div className="inline-actions">
                  <button
                    type="button"
                    className="button button-light button-sm"
                    disabled={busy}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setEditError('')
                      setTableFeedback(null)
                      setEditing(row)
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" /> Editar
                  </button>
                  <button type="button" className="button button-light button-sm" disabled={busy} onClick={() => remove(row)}>
                    <Trash2 size={14} aria-hidden="true" /> Eliminar
                  </button>
                </div>,
              ])}
            />
          </div>
        )}
      </Panel>

      {editing && (
        <dialog
          ref={editDialog}
          className="admin-role-dialog"
          aria-labelledby="crud-edit-title"
          onCancel={event => {
            event.preventDefault()
            if (!busy) {
              setEditing(null)
              setEditError('')
            }
          }}
        >
          <h2 id="crud-edit-title">Editar · {editing.nombre || editing.placa || `Registro #${editing.id}`}</h2>
          <form key={`edit-${editing.id}`} className="admin-form" onSubmit={saveEdit}>
            {editError && <Notice error>{editError}</Notice>}
            {cfg.fields.map(field => renderField(field, editing))}
            <div className="admin-actions">
              <button className="button button-primary" disabled={busy}>
                <Pencil size={15} aria-hidden="true" />
                {busy ? 'Guardando…' : 'Guardar cambios'}
              </button>
              <button
                type="button"
                className="button button-light"
                disabled={busy}
                onClick={() => {
                  setEditing(null)
                  setEditError('')
                }}
              >
                <X size={15} aria-hidden="true" /> Cancelar
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  )
}
