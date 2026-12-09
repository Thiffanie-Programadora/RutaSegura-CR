import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, Pencil, Trash2, UserPlus } from 'lucide-react'
import { PolicyList } from '../../components/PolicyList'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { usePolicies } from '../../hooks/usePolicies'
import { roles } from '../../routes/portal-config'
import { api } from '../../services/api'

const roleLabels = { ...Object.fromEntries(Object.entries(roles).map(([code, { label }]) => [code, label])), admin: 'Administrador' }
const accountStatus = { activo: ['Activo', 'teal'], pendiente: ['Pendiente', 'gold'], anonimizado: ['Anonimizado', 'navy'] }
const splitRoles = value => value ? value.split(',') : []

const roleFilters = [
  ['todos', 'Todos'],
  ['chofer', 'Choferes'],
  ['encargado', 'Padres / Encargados'],
  ['admin', 'Administradores'],
  ['auditor', 'Auditores'],
]

export function UserAdministration({ token, user }) {
  const { policies } = usePolicies()
  const [accounts, setAccounts] = useState(null)
  const [filter, setFilter] = useState('todos')
  const [editing, setEditing] = useState(null)
  const [formName, setFormName] = useState('')
  const [formEmail, setFormEmail] = useState('')
  const [formCedula, setFormCedula] = useState('')
  const [selected, setSelected] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [createRole, setCreateRole] = useState('encargado')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [createState, setCreateState] = useState({})
  const roleDialog = useRef(null)

  useEffect(() => {
    const dialog = roleDialog.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [editing])

  useEffect(() => {
    const controller = new AbortController()
    api('/admin/usuarios', { token, signal: controller.signal })
      .then(setAccounts)
      .catch(error => { if (error.name !== 'AbortError') setError(error.message) })
    return () => controller.abort()
  }, [token])

  function edit(account) {
    setEditing(account)
    setFormName(account.nombre ?? '')
    setFormEmail(account.correo ?? '')
    setFormCedula(account.cedula ?? '')
    setSelected(splitRoles(account.roles))
    setError('')
    setFeedback('')
  }

  async function createAccount(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const privacy = policies.find(p => p.tipo === 'privacidad')
    const terms = policies.find(p => p.tipo === 'terminos')
    setCreateState({ busy: true })
    try {
      const body = {
        nombre: String(values.nombre).trim(),
        correo: String(values.correo).trim(),
        cedula: String(values.cedula || '').trim() || null,
        clave: String(values.clave),
        roles: [createRole],
        ...(privacy && terms ? {
          consentimiento: {
            aceptado: true,
            privacidadId: privacy.id,
            terminosId: terms.id,
          },
        } : {}),
      }
      const created = await api('/admin/usuarios', { token, method: 'POST', body })
      setAccounts(current => [created, ...(current ?? [])])
      form.reset()
      setCreateState({
        message: `Cuenta de ${roleLabels[createRole] ?? createRole} creada para ${created.nombre} (${created.correo}).`,
      })
    } catch (failure) {
      setCreateState({ error: failure.message })
    }
  }

  async function save(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const updated = await api('/admin/usuarios/' + editing.id, {
        token,
        method: 'PUT',
        body: {
          nombre: formName.trim(),
          correo: formEmail.trim(),
          cedula: formCedula.trim() || null,
          roles: selected,
        },
      })
      setAccounts(current => current.map(account => account.id === editing.id ? updated : account))
      setFeedback('Datos y roles actualizados para ' + updated.nombre + '.')
      setEditing(null)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(account) {
    if (!window.confirm(`¿Deseas eliminar la cuenta de ${account.nombre || account.correo}? Esta acción es exclusiva de Administración.`)) return
    setError('')
    setFeedback('')
    setBusy(true)
    try {
      await api('/admin/usuarios/' + account.id, { token, method: 'DELETE' })
      setAccounts(current => current.filter(item => item.id !== account.id))
      setFeedback('Usuario eliminado correctamente.')
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  const visibleAccounts = (accounts ?? []).filter(account =>
    filter === 'todos' ? true : splitRoles(account.roles).includes(filter),
  )

  return <div className="gov-layout">
    <Panel title="Crear usuario (Familiares y Choferes · Exclusivo Administración)">
      <p className="subtle">
        Solo Administración crea cuentas de padres de familia (encargados), choferes y demás perfiles. Los estudiantes no tienen usuario propio: se vinculan a la cuenta de su padre o encargado en «Estudiantes».
      </p>
      <form className="admin-form top-gap" onSubmit={createAccount}>
        <div className="form-row">
          <label>
            Tipo de cuenta
            <select value={createRole} onChange={event => setCreateRole(event.target.value)} disabled={createState.busy}>
              <option value="encargado">Padre / Madre / Encargado (Familiar)</option>
              <option value="chofer">Chofer / Asistente</option>
              <option value="auditor">Auditor</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <label>
            Nombre completo
            <input name="nombre" required maxLength={120} placeholder="Ej. María González" disabled={createState.busy} />
          </label>
        </div>
        <div className="form-row">
          <label>
            Correo electrónico
            <input name="correo" type="email" required maxLength={254} placeholder="nombre@correo.cr" disabled={createState.busy} />
          </label>
          <label>
            Cédula (9 dígitos, opcional)
            <input name="cedula" pattern="[1-9][0-9]{8}|[1-9]-[0-9]{4}-[0-9]{4}" maxLength={11} placeholder="Ej. 1-2345-6789" disabled={createState.busy} />
          </label>
        </div>
        <label>
          Contraseña inicial (mínimo 12 caracteres)
          <span className="password-field">
            <input
              name="clave"
              type={showNewPassword ? 'text' : 'password'}
              required
              minLength={12}
              maxLength={72}
              autoComplete="new-password"
              placeholder="Asigna una contraseña segura para entregar al usuario"
              disabled={createState.busy}
            />
            <button
              type="button"
              aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              onClick={() => setShowNewPassword(v => !v)}
            >
              {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>
        <label className="check-row">
          <input type="checkbox" required disabled={createState.busy} />
          Confirmo que el titular aceptó la Política de Privacidad y los Términos vigentes (Ley N.º 8968).
        </label>
        {createState.error && <Notice error>{createState.error}</Notice>}
        {createState.message && <Notice>{createState.message}</Notice>}
        <div className="admin-actions">
          <button className="button button-primary" disabled={createState.busy}>
            <UserPlus size={16} aria-hidden="true" />
            {createState.busy ? 'Creando usuario…' : 'Crear usuario'}
          </button>
        </div>
      </form>
    </Panel>

    <Panel title="Gestión exclusiva de usuarios (Choferes, Padres de familia y Administración)">
      <p className="subtle">
        Solo Administración puede crear, modificar datos/roles o eliminar cuentas de choferes, padres de familia y demás usuarios. Los estudiantes no tienen usuario propio: se vinculan siempre a la cuenta de su padre, madre o encargado en «Estudiantes».
      </p>
      <div className="actions top-gap">
        {roleFilters.map(([code, label]) => (
          <button
            key={code}
            type="button"
            className={filter === code ? 'button button-primary' : 'button button-light'}
            onClick={() => setFilter(code)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && !editing && <div className="top-gap"><Notice error>{error}</Notice></div>}
      {feedback && <div className="top-gap"><Notice>{feedback}</Notice></div>}
      {!accounts && !error && <div className="top-gap"><Notice>Cargando usuarios…</Notice></div>}
      {accounts && visibleAccounts.length === 0 && <p className="subtle top-gap">No hay usuarios para el filtro seleccionado.</p>}
      {visibleAccounts.length > 0 && <div className="top-gap"><Table headers={['Nombre', 'Correo', 'Cédula', 'Estado', 'Roles', 'Acciones']}
        rows={visibleAccounts.map(account => {
          const [label, tone] = accountStatus[account.estado] ?? [account.estado, 'navy']
          const isSelf = user?.id === account.id
          return [
            account.id,
            account.nombre || '—',
            account.correo || '—',
            account.cedula || '—',
            <Status tone={tone}>{label}</Status>,
            splitRoles(account.roles).map(role => roleLabels[role] ?? role).join(', ') || '—',
            account.estado === 'activo' ? (
              <div className="inline-actions">
                <button
                  type="button"
                  className="button button-light button-sm"
                  disabled={busy}
                  aria-haspopup="dialog"
                  aria-label={'Editar usuario ' + account.nombre}
                  onClick={() => edit(account)}
                >
                  <Pencil size={14} aria-hidden="true" /> Editar
                </button>
                {!isSelf && (
                  <button
                    type="button"
                    className="button button-light button-sm"
                    disabled={busy}
                    aria-label={'Eliminar usuario ' + account.nombre}
                    onClick={() => remove(account)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Eliminar
                  </button>
                )}
              </div>
            ) : '—',
          ]
        })} /></div>}
    </Panel>
    {editing && <dialog ref={roleDialog} className="admin-role-dialog" aria-labelledby="admin-role-title"
      onCancel={event => {
        event.preventDefault()
        if (!busy) { setEditing(null); setError('') }
      }}>
      <h2 id="admin-role-title">Editar usuario · {editing.nombre}</h2>
      <form className="admin-form" onSubmit={save}>
        {error && <Notice error>{error}</Notice>}
        <label>
          Nombre completo
          <input value={formName} onChange={event => setFormName(event.target.value)} required maxLength={120} disabled={busy} />
        </label>
        <label>
          Correo electrónico
          <input type="email" value={formEmail} onChange={event => setFormEmail(event.target.value)} required maxLength={254} disabled={busy} />
        </label>
        <label>
          Cédula (9 dígitos, opcional)
          <input
            value={formCedula}
            onChange={event => setFormCedula(event.target.value)}
            pattern="[1-9][0-9]{8}|[1-9]-[0-9]{4}-[0-9]{4}"
            maxLength={11}
            placeholder="Ej. 1-2345-6789"
            disabled={busy}
          />
        </label>
        <fieldset className="admin-roles" disabled={busy}>
          <legend className="sr-only">Roles de la cuenta</legend>
          {Object.entries(roleLabels).map(([role, label]) => <label key={role}>
            <input type="checkbox" checked={selected.includes(role)} onChange={event => {
              const checked = event.target.checked
              setSelected(current => checked ? [...current, role] : current.filter(value => value !== role))
            }} />{label}
          </label>)}
        </fieldset>
        <div className="admin-actions">
          <button className="button button-primary" disabled={busy || selected.length === 0}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
          <button type="button" className="button button-light" disabled={busy} onClick={() => { setEditing(null); setError('') }}>Cancelar</button>
        </div>
      </form>
    </dialog>}
  </div>
}

export function PolicyAdministration({ token }) {
  const [policies, setPolicies] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    api('/auth/politicas', { signal: controller.signal })
      .then(({ politicas }) => setPolicies(politicas))
      .catch(error => { if (error.name !== 'AbortError') setLoadError(error.message) })
    return () => controller.abort()
  }, [])

  async function publish(event) {
    event.preventDefault()
    const form = event.currentTarget
    const input = Object.fromEntries(new FormData(form))
    const body = { tipo: input.tipo, version: input.version.trim(), contenido: input.contenido.trim() }
    setError('')
    setFeedback('')
    setBusy(true)
    try {
      await api('/admin/politicas', { token, method: 'POST', body })
      form.reset()
      setFeedback('Versión ' + body.version + ' publicada.')
      try {
        const { politicas } = await api('/auth/politicas')
        setPolicies(politicas)
        setLoadError('')
      } catch (error) {
        setLoadError(error.message)
      }
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <Panel title="Publicar una versión">
      <form className="admin-form" onSubmit={publish}>
        <p className="subtle">La nueva versión estará disponible para el registro. Para corregir un documento publicado, crea otra versión.</p>
        <div className="form-row">
          <label>Documento<select name="tipo" disabled={busy}><option value="privacidad">Política de privacidad</option><option value="terminos">Términos y condiciones</option></select></label>
          <label>Versión<input name="version" required maxLength={120} disabled={busy} placeholder="Ejemplo: 1.0" /></label>
        </div>
        <label>Contenido<textarea name="contenido" required minLength={20} maxLength={12000} rows={9} disabled={busy} /></label>
        {error && <Notice error>{error}</Notice>}
        {feedback && <Notice>{feedback}</Notice>}
        <div className="admin-actions"><button className="button button-primary" disabled={busy}>{busy ? 'Publicando…' : 'Publicar versión'}</button></div>
      </form>
    </Panel>
    <Panel title="Documentos vigentes">
      {loadError ? <Notice error>{loadError}</Notice> : !policies ? <Notice>Cargando documentos…</Notice> :
        policies.length ? <PolicyList policies={policies} defaultOpen /> : <p className="subtle">Todavía no hay documentos publicados.</p>}
    </Panel>
  </>
}
