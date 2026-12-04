import { useEffect, useState } from 'react'
import { DollarSign, PlusCircle, Receipt, RefreshCw } from 'lucide-react'
import { Notice, Panel, Status, Table } from '../components/ui'
import { api } from '../services/api'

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
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/operaciones/admin/integraciones', { token, signal: controller.signal })
      .then(({ registros }) => { if (!controller.signal.aborted) setRows(registros) })
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    return () => controller.abort()
  }, [token])

  return (
    <div className="gov-layout">
      <ExchangeRateCard
        rate={exchange.rate}
        error={exchange.error}
        busy={exchange.busy}
        onRefresh={exchange.refresh}
        canRefresh
      />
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
  const [currentMonth] = useState(() => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 7))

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
            headers={['Estudiante', 'Periodo', 'Monto (CRC)', 'Ref. (USD)', 'Estado', 'Folio']}
            rows={payments.map(r => [
              r.id,
              r.nombre || 'Registro anonimizado',
              formatMonth(r.periodo),
              colones.format(r.monto_centimos / 100),
              toUsd(r.monto_centimos),
              paymentStatus(r.estado),
              r.folio || '—',
            ])}
          />
        )}
      </Panel>
    </div>
  )
}
