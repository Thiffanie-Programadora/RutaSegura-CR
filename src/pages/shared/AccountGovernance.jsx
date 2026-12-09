import { useEffect, useState } from 'react'
import { Bell, Check, Copy, FileSearch, ShieldAlert, Trash2, UserPen } from 'lucide-react'
import { PolicyList } from '../../components/PolicyList'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { usePolicies } from '../../hooks/usePolicies'
import { api } from '../../services/api'

const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})
const colones = new Intl.NumberFormat('es-CR', {
  style: 'currency',
  currency: 'CRC',
  maximumFractionDigits: 2,
})

const requestTypes = {
  supresion: 'Eliminación de cuenta y datos (Supresión)',
  acceso: 'Acceso a datos personales',
  rectificacion: 'Rectificación de datos',
  oposicion: 'Oposición al tratamiento',
}

const requestStates = {
  recibida: ['Recibida', 'gold'],
  en_revision: ['En revisión', 'navy'],
  programada: ['Programada', 'gold'],
  resuelta: ['Resuelta', 'teal'],
  rechazada: ['Rechazada', 'red'],
}

const notificationLabels = {
  abordaje: 'Aviso de abordaje',
  llegada_recoger: 'Llegada próxima · Salir a entregar estudiante',
  llegada_entregar: 'Llegada próxima · Salir a recoger estudiante',
  solicitud_resuelta: 'Solicitud resuelta',
  solicitud_rechazada: 'Solicitud rechazada',
}

function fmtDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : formatDateTime.format(date)
}

function RequestStatusBadge({ estado }) {
  const [label, tone] = requestStates[estado] ?? [estado, 'navy']
  return <Status tone={tone}>{label}</Status>
}

export function AccountGovernance({ token, user }) {
  const { policies, loading: policiesLoading, error: policiesError } = usePolicies()
  const [displayName, setDisplayName] = useState(user.nombre)
  const [requests, setRequests] = useState(null)
  const [notifications, setNotifications] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [refresh, reload] = useState(0)

  // Rectificación de nombre
  const [nameInput, setNameInput] = useState(user.nombre)
  const [namePassword, setNamePassword] = useState('')
  const [nameState, setNameState] = useState({})

  // Consulta de datos personales
  const [dataPassword, setDataPassword] = useState('')
  const [personalState, setPersonalState] = useState({})

  // Solicitud ARCO / Baja
  const [reqType, setReqType] = useState('supresion')
  const [reqPassword, setReqPassword] = useState('')
  const [reqState, setReqState] = useState({})
  const [copied, setCopied] = useState(false)

  // Consulta por comprobante
  const [receiptCode, setReceiptCode] = useState('')
  const [receiptState, setReceiptState] = useState({})

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/cuenta/solicitudes', { token, signal: controller.signal }),
      api('/cuenta/notificaciones', { token, signal: controller.signal }),
    ])
      .then(([reqs, notifs]) => {
        if (controller.signal.aborted) return
        setRequests(reqs)
        setNotifications(notifs)
        setLoadError('')
      })
      .catch(error => {
        if (error.name !== 'AbortError') setLoadError(error.message)
      })
    return () => controller.abort()
  }, [token, refresh])

  async function saveName(event) {
    event.preventDefault()
    setNameState({ busy: true })
    try {
      await api('/cuenta/perfil', {
        token,
        method: 'PUT',
        body: { nombre: nameInput.trim(), clave: namePassword },
      })
      setDisplayName(nameInput.trim())
      setNamePassword('')
      setNameState({ message: 'Tu nombre fue actualizado correctamente.' })
    } catch (error) {
      setNameState({ error: error.message })
    }
  }

  async function loadPersonalData(event) {
    event.preventDefault()
    setPersonalState({ busy: true })
    try {
      const data = await api('/cuenta/datos', {
        token,
        method: 'POST',
        body: { clave: dataPassword },
      })
      setDataPassword('')
      setPersonalState({ data })
    } catch (error) {
      setPersonalState({ error: error.message })
    }
  }

  async function submitRequest(event) {
    event.preventDefault()
    setReqState({ busy: true })
    setCopied(false)
    try {
      const created = await api('/cuenta/solicitudes', {
        token,
        method: 'POST',
        body: { tipo: reqType, clave: reqPassword },
      })
      setReqPassword('')
      setReqState({ created })
      if (created.comprobante) setReceiptCode(created.comprobante)
      reload(value => value + 1)
    } catch (error) {
      setReqState({ error: error.message })
    }
  }

  async function checkReceipt(event) {
    event.preventDefault()
    setReceiptState({ busy: true })
    try {
      const data = await api('/cuenta/comprobante', {
        method: 'POST',
        body: { comprobante: receiptCode.trim() },
      })
      setReceiptState({ data })
    } catch (error) {
      setReceiptState({ error: error.message })
    }
  }

  async function copyReceipt(code) {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="gov-layout">
      {/* Perfil y rectificación */}
      <Panel title="Mi perfil y rectificación de nombre">
        <div className="gov-profile-summary">
          <div>
            <strong>{displayName}</strong>
            <p className="subtle">{user.correo}</p>
          </div>
          <div className="stack-badges">
            {user.roles?.map(role => <Status key={role} tone="navy">{role}</Status>)}
          </div>
        </div>
        <form className="admin-form top-gap" onSubmit={saveName}>
          <div className="form-row">
            <label>
              Nombre completo
              <input
                value={nameInput}
                onChange={event => setNameInput(event.target.value)}
                required
                maxLength={120}
                disabled={nameState.busy}
              />
            </label>
            <label>
              Confirma tu contraseña actual
              <input
                type="password"
                value={namePassword}
                onChange={event => setNamePassword(event.target.value)}
                required
                autoComplete="current-password"
                placeholder="Ingresa tu contraseña"
                disabled={nameState.busy}
              />
            </label>
          </div>
          {nameState.error && <Notice error>{nameState.error}</Notice>}
          {nameState.message && <Notice>{nameState.message}</Notice>}
          <div className="admin-actions">
            <button className="button button-primary" disabled={nameState.busy}>
              <UserPen size={16} aria-hidden="true" /> {nameState.busy ? 'Guardando…' : 'Actualizar nombre'}
            </button>
          </div>
        </form>
      </Panel>

      {/* Derecho de acceso */}
      <Panel title="Consultar mis datos personales (Derecho de acceso)">
        <p className="subtle">
          Confirma tu contraseña para ver el resumen completo de los datos personales, consentimientos, estudiantes y cobros asociados a tu cuenta.
        </p>
        <form className="admin-form top-gap" onSubmit={loadPersonalData}>
          <label>
            Contraseña actual
            <input
              type="password"
              value={dataPassword}
              onChange={event => setDataPassword(event.target.value)}
              required
              autoComplete="current-password"
              placeholder="Confirma tu identidad"
              disabled={personalState.busy}
            />
          </label>
          {personalState.error && <Notice error>{personalState.error}</Notice>}
          <div className="admin-actions">
            <button className="button button-light" disabled={personalState.busy}>
              <FileSearch size={16} aria-hidden="true" /> {personalState.busy ? 'Consultando…' : 'Consultar mis datos'}
            </button>
          </div>
        </form>

        {personalState.data && (
          <div className="gov-data-dump top-gap">
            <div className="gov-kv-grid">
              <div><span>Nombre</span><strong>{personalState.data.perfil.nombre}</strong></div>
              <div><span>Correo</span><strong>{personalState.data.perfil.correo}</strong></div>
              <div><span>Cédula</span><strong className="gov-mono">{personalState.data.perfil.cedula || 'No registrada'}</strong></div>
              <div><span>Cuenta creada</span><strong>{fmtDate(personalState.data.perfil.creado_en)}</strong></div>
            </div>

            {personalState.data.consentimientos?.length > 0 && (
              <div>
                <h3>Consentimientos aceptados</h3>
                <Table
                  headers={['Documento', 'Versión', 'Fecha de aceptación']}
                  rows={personalState.data.consentimientos.map((c, idx) => [
                    idx,
                    c.tipo === 'privacidad' ? 'Política de privacidad' : 'Términos y condiciones',
                    c.version,
                    fmtDate(c.aceptado_en),
                  ])}
                />
              </div>
            )}

            {personalState.data.estudiantes?.length > 0 && (
              <div>
                <h3>Estudiantes vinculados ({personalState.data.estudiantes.length})</h3>
                <Table
                  headers={['ID', 'Nombre']}
                  rows={personalState.data.estudiantes.map(e => [e.id, e.id, e.nombre])}
                />
              </div>
            )}

            {personalState.data.mensualidades?.length > 0 && (
              <div>
                <h3>Mensualidades registradas ({personalState.data.mensualidades.length})</h3>
                <Table
                  headers={['Periodo', 'Monto', 'Estado']}
                  rows={personalState.data.mensualidades.map(m => [
                    m.id,
                    m.periodo,
                    colones.format(m.monto_centimos / 100),
                    m.estado,
                  ])}
                />
              </div>
            )}
          </div>
        )}
      </Panel>

      {/* Solicitud de baja y derechos Ley 8968 */}
      <Panel title="Eliminación de cuenta y derechos Ley N.º 8968" className="gov-danger-panel">
        <div className="gov-info-banner">
          <ShieldAlert size={20} aria-hidden="true" />
          <div>
            <strong>¿Qué ocurre al solicitar la eliminación de tu cuenta?</strong>
            <p className="subtle">
              Tras confirmar tu contraseña, la solicitud queda registrada en la base de datos y se entrega un comprobante único.
              Al ejecutarse la baja, se anonimizan tu nombre, correo, cédula, credenciales y vínculos de estudiantes.
              Únicamente se conservan los registros contables exigidos por obligación tributaria (explicando su fundamento y fecha límite), y recibirás una confirmación por correo al finalizar.
            </p>
          </div>
        </div>

        <form className="admin-form top-gap" onSubmit={submitRequest}>
          <div className="form-row">
            <label>
              Tipo de solicitud
              <select value={reqType} onChange={event => setReqType(event.target.value)} disabled={reqState.busy}>
                {Object.entries(requestTypes).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              Confirma tu contraseña actual
              <input
                type="password"
                value={reqPassword}
                onChange={event => setReqPassword(event.target.value)}
                required
                autoComplete="current-password"
                placeholder="Verificación obligatoria de identidad"
                disabled={reqState.busy}
              />
            </label>
          </div>
          {reqState.error && <Notice error>{reqState.error}</Notice>}
          <div className="admin-actions">
            <button
              className={'button ' + (reqType === 'supresion' ? 'button-danger' : 'button-primary')}
              disabled={reqState.busy}
            >
              <Trash2 size={16} aria-hidden="true" />
              {reqState.busy ? 'Registrando solicitud…' : reqType === 'supresion' ? 'Solicitar eliminación de cuenta' : 'Enviar solicitud'}
            </button>
          </div>
        </form>

        {reqState.created && (
          <div className="gov-receipt-box top-gap" role="status">
            <strong>Solicitud #{reqState.created.id} registrada ({reqState.created.estado}).</strong>
            {reqState.created.comprobante && (
              <>
                <p className="subtle">
                  Guarda este comprobante de baja. Con él podrás verificar el estado del proceso incluso después de que tu cuenta sea anonimizada:
                </p>
                <div className="gov-receipt-code">
                  <code>{reqState.created.comprobante}</code>
                  <button type="button" className="button button-light" onClick={() => copyReceipt(reqState.created.comprobante)}>
                    {copied ? <><Check size={15} /> Copiado</> : <><Copy size={15} /> Copiar</>}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </Panel>

      {/* Mis solicitudes + consulta por comprobante */}
      <Panel title="Historial de solicitudes y consulta por comprobante">
        {loadError && <Notice error>{loadError}</Notice>}
        {!requests && !loadError && <Notice>Cargando solicitudes…</Notice>}
        {requests?.length === 0 && <p className="subtle">Todavía no has registrado solicitudes de privacidad o baja.</p>}
        {requests?.length > 0 && (
          <Table
            headers={['#', 'Tipo', 'Estado', 'Solicitada', 'Programada', 'Resuelta']}
            rows={requests.map(item => [
              item.id,
              '#' + item.id,
              requestTypes[item.tipo] ?? item.tipo,
              <RequestStatusBadge estado={item.estado} />,
              fmtDate(item.solicitada_en),
              fmtDate(item.ejecutar_desde),
              fmtDate(item.resuelta_en),
            ])}
          />
        )}

        <form className="admin-form top-gap" onSubmit={checkReceipt}>
          <label>
            Consultar estado con comprobante de baja (64 caracteres)
            <input
              value={receiptCode}
              onChange={event => setReceiptCode(event.target.value)}
              placeholder="Pega aquí el comprobante hexadecimal"
              minLength={64}
              maxLength={64}
              required
              disabled={receiptState.busy}
            />
          </label>
          {receiptState.error && <Notice error>{receiptState.error}</Notice>}
          {receiptState.data && (
            <Notice>
              Estado del comprobante: <strong>{requestStates[receiptState.data.estado]?.[0] ?? receiptState.data.estado}</strong>
              {receiptState.data.resuelta_en ? ` · Resuelta el ${fmtDate(receiptState.data.resuelta_en)}` : ''}
            </Notice>
          )}
          <div className="admin-actions">
            <button className="button button-light" disabled={receiptState.busy}>
              {receiptState.busy ? 'Verificando…' : 'Verificar comprobante'}
            </button>
          </div>
        </form>
      </Panel>

      {/* Avisos y notificaciones */}
      <Panel title="Mis avisos y notificaciones">
        {!notifications && !loadError && <Notice>Cargando avisos…</Notice>}
        {notifications?.length === 0 && (
          <p className="subtle"><Bell size={15} style={{ display: 'inline', verticalAlign: '-2px' }} /> Aún no tienes avisos publicados en tu cuenta.</p>
        )}
        {notifications?.length > 0 && (
          <Table
            headers={['Tipo', 'Detalle', 'Enviado']}
            rows={notifications.map(item => [
              item.id,
              notificationLabels[item.tipo] ?? item.tipo,
              item.etapa ? `${item.etapa} (${item.resultado})` : (item.estado_solicitud || 'Confirmado'),
              fmtDate(item.enviado_en || item.creado_en),
            ])}
          />
        )}
      </Panel>

      {/* Políticas vigentes */}
      <Panel title="Política de privacidad y términos vigentes">
        {policiesLoading ? <Notice>Cargando documentos…</Notice> : policiesError ? <Notice error>{policiesError}</Notice> : policies.length ? (
          <PolicyList policies={policies} />
        ) : <Notice>Aún no hay documentos publicados.</Notice>}
      </Panel>
    </div>
  )
}
