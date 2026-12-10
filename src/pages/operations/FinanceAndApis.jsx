import { useEffect, useRef, useState } from 'react'
import { Building2, DollarSign, Pencil, PlusCircle, Receipt, RefreshCw, Search, Trash2, X } from 'lucide-react'
import { Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'

const colones = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 2 })
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
const months = new Intl.DateTimeFormat('es-CR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const formatDateTime = new Intl.DateTimeFormat('es-CR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Costa_Rica' })

const formatMonth = value => months.format(new Date(value + 'T00:00:00Z'))
const paymentStatus = value => {
  const presentation = { pagado: ['Pagado', 'teal'], pendiente: ['Pendiente', 'gold'], moroso: ['Vencido', 'red'] }
  const [label, tone] = presentation[value] ?? [value, 'navy']
  return <Status tone={tone}>{label}</Status>
}

function useExchangeRate(token) {
  const [rate, setRate] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    api('/integraciones/tipo-cambio', { token, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setRate(data) })
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    return () => controller.abort()
  }, [token])

  async function refresh() {
    setBusy(true)
    setError('')
    try {
      const updated = await api('/integraciones/tipo-cambio', { token, method: 'POST' })
      setRate(updated)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return { rate, error, busy, refresh }
}

function ExchangeRateCard({ rate, error, busy, onRefresh, canRefresh }) {
  return (
    <Panel title="Tipo de cambio referencial USD / CRC">
      {error && <Notice error>{error}</Notice>}
      {!rate && !error && <Notice>Consultando referencia cambiaria…</Notice>}
      {rate && (
        <div className="rate-strip">
          <div className="rate-value">
            <span className="rate-icon"><DollarSign size={20} aria-hidden="true" /></span>
            <div>
              <span className="subtle">1 USD equivale a</span>
              <strong>{colones.format(rate.referencia)}</strong>
            </div>
          </div>
          <div className="rate-meta">
            <span>Fuente: <strong>{rate.fuente}</strong></span>
            <span>Fecha tasa: <strong>{rate.fecha}</strong></span>
            <span>Actualizado: <strong>{formatDateTime.format(new Date(rate.consultadoEn))}</strong></span>
          </div>
          {canRefresh && (
            <button type="button" className="button button-primary" disabled={busy} onClick={onRefresh}>
              <RefreshCw size={16} className={busy ? 'spin' : ''} aria-hidden="true" />
              {busy ? 'Actualizando…' : 'Actualizar desde Frankfurter'}
            </button>
          )}
        </div>
      )}
    </Panel>
  )
}

export function IntegrationsPanel({ token }) {
  const exchange = useExchangeRate(token)
  const [haciendaRate, setHaciendaRate] = useState(null)
  const [haciendaBusy, setHaciendaBusy] = useState(false)
  const [haciendaError, setHaciendaError] = useState('')
  const [rows, setRows] = useState(null)
  const [logs, setLogs] = useState(null)
  const [error, setError] = useState('')
  const [cedula, setCedula] = useState('')
  const [taxpayer, setTaxpayer] = useState(null)
  const [taxpayerBusy, setTaxpayerBusy] = useState(false)
  const [taxpayerError, setTaxpayerError] = useState('')
  const [logsRefresh, reloadLogs] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/operaciones/admin/integraciones', { token, signal: controller.signal }),
      api('/integraciones/historial', { token, signal: controller.signal }),
    ])
      .then(([intRes, logRes]) => {
        if (controller.signal.aborted) return
        setRows(intRes.registros)
        setLogs(logRes)
        setError('')
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setError(failure.message)
      })
    return () => controller.abort()
  }, [token, logsRefresh])

  useEffect(() => {
    const controller = new AbortController()
    api('/integraciones/hacienda/tipo-cambio', { token, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setHaciendaRate(data) })
      .catch(failure => { if (failure.name !== 'AbortError') setHaciendaError(failure.message) })
    return () => controller.abort()
  }, [token])

  async function refreshHacienda() {
    setHaciendaBusy(true)
    setHaciendaError('')
    try {
      const updated = await api('/integraciones/hacienda/tipo-cambio', { token, method: 'POST' })
      setHaciendaRate(updated)
      reloadLogs(v => v + 1)
    } catch (failure) {
      setHaciendaError(failure.message)
    } finally {
      setHaciendaBusy(false)
    }
  }

  async function searchTaxpayer(event) {
    event.preventDefault()
    const clean = cedula.replace(/[^0-9]/g, '')
    setTaxpayerBusy(true)
    setTaxpayerError('')
    setTaxpayer(null)
    try {
      const data = await api('/integraciones/hacienda/contribuyente/' + encodeURIComponent(clean), { token })
      setTaxpayer(data)
      reloadLogs(v => v + 1)
    } catch (failure) {
      setTaxpayerError(failure.message)
    } finally {
      setTaxpayerBusy(false)
    }
  }

  return (
    <div className="gov-layout">
      <Panel title="Tipo de cambio oficial CR · Ministerio de Hacienda (BCCR)">
        {haciendaError && <Notice error>{haciendaError}</Notice>}
        {!haciendaRate && !haciendaError && <Notice>Consultando Ministerio de Hacienda…</Notice>}
        {haciendaRate && (
          <div className="rate-strip">
            <div className="rate-value">
              <span className="rate-icon"><Building2 size={20} aria-hidden="true" /></span>
              <div>
                <span className="subtle">Compra / Venta oficial (USD → CRC)</span>
                <strong>{colones.format(haciendaRate.compra)} / {colones.format(haciendaRate.venta)}</strong>
              </div>
            </div>
            <div className="rate-meta">
              <span>Fuente: <strong>{haciendaRate.fuente}</strong></span>
              <span>Fecha: <strong>{haciendaRate.fecha}</strong></span>
              <span>Actualizado: <strong>{formatDateTime.format(new Date(haciendaRate.consultadoEn))}</strong></span>
            </div>
            <button type="button" className="button button-primary" disabled={haciendaBusy} onClick={refreshHacienda}>
              <RefreshCw size={16} className={haciendaBusy ? 'spin' : ''} aria-hidden="true" />
              {haciendaBusy ? 'Consultando…' : 'Actualizar desde Hacienda'}
            </button>
          </div>
        )}
      </Panel>

      <ExchangeRateCard
        rate={exchange.rate}
        error={exchange.error}
        busy={exchange.busy}
        onRefresh={async () => { await exchange.refresh(); reloadLogs(v => v + 1) }}
        canRefresh
      />

      <Panel title="Consulta de contribuyente · Ministerio de Hacienda CR">
        <p className="subtle">
          Valida en vivo la situación tributaria de un transportista o proveedor en Costa Rica mediante la API pública de Hacienda (`api.hacienda.go.cr`).
        </p>
        <form className="admin-form top-gap" onSubmit={searchTaxpayer}>
          <div className="form-row">
            <label>
              Cédula física o jurídica (9 a 12 dígitos)
              <input
                value={cedula}
                onChange={event => setCedula(event.target.value)}
                required
                placeholder="Ej. 3101012345 o 112345678"
                maxLength={16}
                disabled={taxpayerBusy}
              />
            </label>
          </div>
          <div className="admin-actions">
            <button className="button button-primary" disabled={taxpayerBusy}>
              <Search size={16} aria-hidden="true" />
              {taxpayerBusy ? 'Consultando Hacienda…' : 'Consultar en Hacienda'}
            </button>
          </div>
        </form>
        {taxpayerError && <div className="top-gap"><Notice error>{taxpayerError}</Notice></div>}
        {taxpayer && (
          <div className="ai-result top-gap">
            <div className="ai-result-meta">
              <Status tone="teal">Verificado en Hacienda CR</Status>
              <span className="ai-exec-id">ID: {taxpayer.identificacion}</span>
            </div>
            <p className="ai-result-text">
              <strong>{taxpayer.nombre}</strong> · Régimen: {taxpayer.regimen}
            </p>
            <p className="subtle">
              Estado: <strong>{taxpayer.situacion.estado}</strong> · Moroso: <strong>{taxpayer.situacion.moroso}</strong> · Omiso: <strong>{taxpayer.situacion.omiso}</strong> · Administración: <strong>{taxpayer.situacion.administracionTributaria}</strong>
            </p>
            {taxpayer.actividades?.length > 0 && (
              <div className="ai-sources">
                <h3>Actividades económicas registradas</h3>
                <ul>
                  {taxpayer.actividades.map(act => (
                    <li key={act.codigo}>
                      <strong>{act.codigo}</strong> · {act.descripcion} ({act.estado})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Servicios e integraciones configuradas">
        {error && <Notice error>{error}</Notice>}
        {!rows && !error && <Notice>Cargando integraciones…</Notice>}
        {rows?.length > 0 && (
          <Table
            headers={['Servicio', 'Estado', 'Espera máxima']}
            rows={rows.map(r => [
              r.id,
              r.nombre,
              <Status tone={r.habilitada ? 'teal' : 'navy'}>{r.habilitada ? 'Habilitado' : 'Deshabilitado'}</Status>,
              r.timeout_ms + ' ms',
            ])}
          />
        )}
      </Panel>

      <Panel title="Historial de llamadas a APIs externas">
        {!logs && !error && <Notice>Cargando bitácora de integraciones…</Notice>}
        {logs?.length === 0 && <p className="subtle">Todavía no hay llamadas registradas.</p>}
        {logs?.length > 0 && (
          <Table
            headers={['Integración', 'Operación', 'Estado', 'Duración', 'Fecha']}
            rows={logs.map(item => [
              item.id,
              item.integracion,
              item.operacion,
              <Status tone={item.estado === 'ok' ? 'teal' : 'red'}>{item.estado}</Status>,
              (item.duracion_ms ?? 0) + ' ms',
              formatDateTime.format(new Date(item.iniciado_en)),
            ])}
          />
        )}
      </Panel>
    </div>
  )
}

export function BillingPanel({ token, admin = false, driver = false }) {
  const canManage = admin || driver
  const exchange = useExchangeRate(token)
  const [payments, setPayments] = useState(null)
  const [students, setStudents] = useState([])
  const [loadError, setLoadError] = useState('')
  const [refreshKey, reload] = useState(0)

  const [billState, setBillState] = useState({})
  const [receiptState, setReceiptState] = useState({})
  const [editingBill, setEditingBill] = useState(null)
  const [editError, setEditError] = useState('')
  const editDialog = useRef(null)
  const [currentMonth] = useState(() => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 7))

  useEffect(() => {
    const dialog = editDialog.current
    if (!dialog) return
    dialog.showModal()
    return () => dialog.close()
  }, [editingBill])

  useEffect(() => {
    const controller = new AbortController()
    const loader = driver
      ? api('/operaciones/chofer/gestion', { token, signal: controller.signal }).then(workspace => ({
          pagos: workspace.mensualidades,
          estudiantes: workspace.estudiantes.filter(item => item.en_mi_ruta),
        }))
      : Promise.all([
          api(admin ? '/operaciones/admin/pagos' : '/operaciones/familia/pagos', { token, signal: controller.signal }),
          ...(admin ? [api('/operaciones/admin/estudiantes', { token, signal: controller.signal })] : []),
        ]).then(([pagosRes, estRes]) => ({
          pagos: pagosRes.registros,
          estudiantes: estRes?.registros ?? [],
        }))

    loader
      .then(({ pagos, estudiantes }) => {
        if (controller.signal.aborted) return
        setPayments(pagos)
        setStudents(estudiantes)
        setLoadError('')
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setLoadError(failure.message)
      })
    return () => controller.abort()
  }, [token, admin, driver, refreshKey])

  async function createBilling(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const student = students.find(item => item.id === Number(fields.estudiante_id))
    if (!student) {
      setBillState({ error: 'Selecciona un estudiante válido.' })
      return
    }
    const periodo = String(fields.mes).trim() + '-01'
    const monto_centimos = Math.round(Number(fields.monto_colones) * 100)
    setBillState({ busy: true })
    try {
      await api(driver ? '/operaciones/chofer/mensualidades' : '/admin/mensualidades', {
        token,
        method: 'POST',
        body: {
          estudiante_id: student.id,
          responsable_id: student.encargado_id,
          periodo,
          vence_el: String(fields.vence_el),
          monto_centimos,
        },
      })
      form.reset()
      setBillState({ message: 'Mensualidad emitida para ' + student.nombre + '.' })
      reload(v => v + 1)
    } catch (failure) {
      setBillState({ error: failure.message })
    }
  }

  async function registerReceipt(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const referencia = String(fields.referencia || '').trim()
    setReceiptState({ busy: true })
    try {
      await api(driver ? '/operaciones/chofer/recibos' : '/admin/recibos', {
        token,
        method: 'POST',
        body: {
          mensualidad_id: Number(fields.mensualidad_id),
          folio: String(fields.folio).trim(),
          pagado_en: new Date().toISOString(),
          ...(referencia && { referencia }),
        },
      })
      form.reset()
      setReceiptState({ message: 'Recibo registrado y mensualidad marcada como pagada.' })
      reload(v => v + 1)
    } catch (failure) {
      setReceiptState({ error: failure.message })
    }
  }

  async function updateBilling(event) {
    event.preventDefault()
    if (!editingBill) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    const student = students.find(item => item.id === Number(editingBill.estudiante_id))
    const responsableId = Number(editingBill.responsable_id || student?.encargado_id)
    if (!responsableId) {
      setEditError('No se pudo determinar el encargado responsable.')
      return
    }
    const periodo = String(fields.mes).trim() + '-01'
    const monto_centimos = Math.round(Number(fields.monto_colones) * 100)
    setBillState({ busy: true })
    setEditError('')
    try {
      await api((driver ? '/operaciones/chofer/mensualidades/' : '/admin/mensualidades/') + editingBill.id, {
        token,
        method: 'PUT',
        body: {
          estudiante_id: Number(editingBill.estudiante_id),
          responsable_id: responsableId,
          periodo,
          vence_el: String(fields.vence_el),
          monto_centimos,
        },
      })
      setEditingBill(null)
      setBillState({ message: 'Mensualidad actualizada correctamente.' })
      reload(v => v + 1)
    } catch (failure) {
      setBillState({})
      setEditError(failure.message)
    }
  }

  async function removeBilling(id) {
    if (!window.confirm('¿Deseas eliminar esta mensualidad pendiente?')) return
    setBillState({ busy: true })
    try {
      await api((driver ? '/operaciones/chofer/mensualidades/' : '/admin/mensualidades/') + id, {
        token,
        method: 'DELETE',
      })
      setBillState({ message: 'Mensualidad eliminada correctamente.' })
      reload(v => v + 1)
    } catch (failure) {
      setBillState({ error: failure.message })
    }
  }

  const refRate = exchange.rate?.referencia
  const toUsd = centimos => (refRate ? usd.format(centimos / 100 / refRate) : '—')
  const unpaid = (payments ?? []).filter(item => item.estado !== 'pagado')

  return (
    <div className="gov-layout">
      <ExchangeRateCard
        rate={exchange.rate}
        error={exchange.error}
        busy={exchange.busy}
        onRefresh={exchange.refresh}
        canRefresh={admin}
      />

      {canManage && (
        <div className="form-row">
          <Panel title="Emitir nueva mensualidad">
            <form className="admin-form" onSubmit={createBilling}>
              <label>
                Estudiante
                <select name="estudiante_id" required defaultValue="" disabled={billState.busy}>
                  <option value="" disabled>{students.length ? 'Selecciona un estudiante' : 'Sin estudiantes activos'}</option>
                  {students.map(st => (
                    <option key={st.id} value={st.id}>{st.nombre} · {st.encargado}</option>
                  ))}
                </select>
              </label>
              <div className="form-row">
                <label>Mes de cobro<input name="mes" type="month" required defaultValue={currentMonth} disabled={billState.busy} /></label>
                <label>Fecha límite<input name="vence_el" type="date" required disabled={billState.busy} /></label>
              </div>
              <label>Monto en colones (₡)<input name="monto_colones" type="number" min={1} max={1000000} step={1} required defaultValue={35000} disabled={billState.busy} /></label>
              {billState.error && <Notice error>{billState.error}</Notice>}
              {billState.message && <Notice>{billState.message}</Notice>}
              <div className="admin-actions">
                <button className="button button-primary" disabled={billState.busy || !students.length}>
                  <PlusCircle size={16} aria-hidden="true" /> {billState.busy ? 'Emitiendo…' : 'Emitir mensualidad'}
                </button>
              </div>
            </form>
          </Panel>

          <Panel title="Registrar recibo de pago">
            <form className="admin-form" onSubmit={registerReceipt}>
              <label>
                Mensualidad pendiente o vencida
                <select name="mensualidad_id" required defaultValue="" disabled={receiptState.busy}>
                  <option value="" disabled>{unpaid.length ? 'Selecciona una mensualidad' : 'Todas las mensualidades están pagadas'}</option>
                  {unpaid.map(item => (
                    <option key={item.id} value={item.id}>
                      #{item.id} · {item.nombre || 'Anonimizado'} · {formatMonth(item.periodo)} · {colones.format(item.monto_centimos / 100)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-row">
                <label>Folio del recibo<input name="folio" required maxLength={120} placeholder="Ej. REC-2026-001" disabled={receiptState.busy} /></label>
                <label>Referencia (opcional)<input name="referencia" maxLength={120} placeholder="Ej. SINPE 8845..." disabled={receiptState.busy} /></label>
              </div>
              {receiptState.error && <Notice error>{receiptState.error}</Notice>}
              {receiptState.message && <Notice>{receiptState.message}</Notice>}
              <div className="admin-actions">
                <button className="button button-primary" disabled={receiptState.busy || !unpaid.length}>
                  <Receipt size={16} aria-hidden="true" /> {receiptState.busy ? 'Registrando…' : 'Registrar pago'}
                </button>
              </div>
            </form>
          </Panel>
        </div>
      )}

      <Panel title={canManage ? 'Mensualidades registradas' : 'Historial de mensualidades'}>
        {loadError && <Notice error>{loadError}</Notice>}
        {!payments && !loadError && <Notice>Cargando mensualidades…</Notice>}
        {payments?.length === 0 && <p className="subtle">No hay mensualidades registradas todavía.</p>}
        {payments?.length > 0 && (
          <Table
            headers={canManage
              ? ['Estudiante', 'Periodo', 'Monto (CRC)', 'Ref. (USD)', 'Estado', 'Folio', 'Acción']
              : ['Estudiante', 'Periodo', 'Monto (CRC)', 'Ref. (USD)', 'Estado', 'Folio']}
            rows={payments.map(r => {
              const base = [
                r.id,
                r.nombre || 'Registro anonimizado',
                formatMonth(r.periodo),
                colones.format(r.monto_centimos / 100),
                toUsd(r.monto_centimos),
                paymentStatus(r.estado),
                r.folio || '—',
              ]
              if (canManage) {
                base.push(
                  r.estado === 'pagado' ? '—' : (
                    <div className="crud-row-actions">
                      <button
                        type="button"
                        className="button button-light button-sm"
                        disabled={billState.busy}
                        onClick={() => { setEditError(''); setEditingBill(r) }}
                      >
                        <Pencil size={14} aria-hidden="true" /> Editar
                      </button>
                      <button
                        type="button"
                        className="button button-light button-sm"
                        disabled={billState.busy}
                        onClick={() => removeBilling(r.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" /> Eliminar
                      </button>
                    </div>
                  )
                )
              }
              return base
            })}
          />
        )}
      </Panel>

      {editingBill && (
        <dialog
          ref={editDialog}
          className="admin-role-dialog"
          aria-labelledby="edit-bill-title"
          onCancel={event => { event.preventDefault(); if (!billState.busy) setEditingBill(null) }}
        >
          <form className="admin-form" onSubmit={updateBilling}>
            <div className="admin-dialog-head">
              <h2 id="edit-bill-title">Editar mensualidad #{editingBill.id}</h2>
              <button
                type="button"
                className="button button-light"
                disabled={billState.busy}
                aria-label="Cerrar"
                onClick={() => setEditingBill(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="subtle">Estudiante: <strong>{editingBill.nombre || 'Registro'}</strong></p>
            <div className="form-row">
              <label>
                Mes de cobro
                <input
                  name="mes"
                  type="month"
                  required
                  defaultValue={String(editingBill.periodo || '').slice(0, 7)}
                  disabled={billState.busy}
                />
              </label>
              <label>
                Fecha límite
                <input
                  name="vence_el"
                  type="date"
                  required
                  defaultValue={String(editingBill.vence_el || '').slice(0, 10)}
                  disabled={billState.busy}
                />
              </label>
            </div>
            <label>
              Monto en colones (₡)
              <input
                name="monto_colones"
                type="number"
                min={1}
                max={1000000}
                step={1}
                required
                defaultValue={Math.round(Number(editingBill.monto_centimos || 0) / 100)}
                disabled={billState.busy}
              />
            </label>
            {editError && <Notice error>{editError}</Notice>}
            <div className="admin-actions">
              <button type="button" className="button button-light" disabled={billState.busy} onClick={() => setEditingBill(null)}>
                Cancelar
              </button>
              <button type="submit" className="button button-primary" disabled={billState.busy}>
                {billState.busy ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  )
}
