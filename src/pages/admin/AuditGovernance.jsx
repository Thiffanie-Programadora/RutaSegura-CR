import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, BusFront, CalendarDays, FileCheck2, Route, ShieldCheck, Users } from 'lucide-react'
import { AiTokenUsagePanel } from '../../components/AiTokenUsagePanel'
import { ExpiryAgentPanel } from '../../components/ExpiryAgentPanel'
import { OperationalCharts } from '../../components/OperationalCharts'
import { Metrics, Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'

const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})
const fmtDate = value => (value ? formatDateTime.format(new Date(value)) : '—')

const requestTypes = {
  supresion: 'Supresión (baja)',
  acceso: 'Acceso',
  rectificacion: 'Rectificación',
  oposicion: 'Oposición',
}

const requestStates = {
  recibida: ['Recibida', 'gold'],
  en_revision: ['En revisión', 'navy'],
  programada: ['Programada', 'gold'],
  resuelta: ['Resuelta', 'teal'],
  rechazada: ['Rechazada', 'red'],
}

function RequestStatus({ estado }) {
  const [label, tone] = requestStates[estado] ?? [estado, 'navy']
  return <Status tone={tone}>{label}</Status>
}

export function AuditorDashboard({ token }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/operaciones/auditoria', { token, signal: controller.signal }),
      api('/auditoria/bitacora', { token, signal: controller.signal }),
      api('/auditoria/solicitudes', { token, signal: controller.signal }),
    ])
      .then(([counts, bitacora, solicitudes]) => {
        if (controller.signal.aborted) return
        setData({ resumen: counts.resumen, bitacora, solicitudes })
      })
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    return () => controller.abort()
  }, [token])

  return (
    <div className="gov-layout">
      {error && <Notice error>{error}</Notice>}
      {!data && !error && <Notice>Cargando registros de auditoría…</Notice>}
      {data && (
        <>
          <Metrics items={[
            ['Consentimientos', data.resumen.consentimientos, ShieldCheck],
            ['Eventos en bitácora', data.resumen.eventos, FileCheck2],
            ['Solicitudes abiertas', data.resumen.solicitudes, CalendarDays],
          ]} />

          <Panel title="Solicitudes de derechos y supresión (Solo lectura)">
            {data.solicitudes.length === 0 ? (
              <p className="subtle">No hay solicitudes registradas.</p>
            ) : (
              <Table
                headers={['#', 'Tipo', 'Estado', 'Solicitada', 'Programada', 'Resuelta']}
                rows={data.solicitudes.map(s => [
                  s.id,
                  '#' + s.id,
                  requestTypes[s.tipo] ?? s.tipo,
                  <RequestStatus estado={s.estado} />,
                  fmtDate(s.solicitada_en),
                  fmtDate(s.ejecutar_desde),
                  fmtDate(s.resuelta_en),
                ])}
              />
            )}
          </Panel>

          <Panel title="Bitácora de auditoría (Últimos 100 eventos)">
            {data.bitacora.length === 0 ? (
              <p className="subtle">No hay eventos registrados todavía.</p>
            ) : (
              <Table
                headers={['#', 'Acción', 'Recurso', 'Actor', 'Resultado', 'Fecha']}
                rows={data.bitacora.map(b => [
                  b.id,
                  '#' + b.id,
                  <span className="gov-mono">{b.accion}</span>,
                  b.recurso + (b.recurso_id ? ' #' + b.recurso_id : ''),
                  b.actor_id ? 'Usuario #' + b.actor_id : 'Sistema',
                  <Status tone={b.resultado === 'ok' ? 'teal' : 'red'}>{b.resultado}</Status>,
                  fmtDate(b.ocurrido_en),
                ])}
              />
            )}
          </Panel>
        </>
      )}
    </div>
  )
}

export function AdminIaAnalytics({ token }) {
  const [usage, setUsage] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/operaciones/admin/estadisticas', { token, signal: controller.signal })
      .then(res => {
        if (!controller.signal.aborted) {
          setUsage(res?.estadisticas?.consumoIa ?? null)
          setError('')
        }
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setError(failure.message)
      })
    return () => controller.abort()
  }, [token])

  return (
    <div className="gov-layout">
      {error && <Notice error>{error}</Notice>}
      {!usage && !error && <Notice>Cargando analítica global de IA…</Notice>}
      {usage && <AiTokenUsagePanel usage={usage} />}
    </div>
  )
}

export function AdminDashboard({ token }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [refresh, reload] = useState(0)
  const [reviewState, setReviewState] = useState({})
  const [retState, setRetState] = useState({})
  const [selectedReq, setSelectedReq] = useState('')
  const [nextStatus, setNextStatus] = useState('en_revision')

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/operaciones/resumen', { token, signal: controller.signal }),
      api('/operaciones/admin/estadisticas', { token, signal: controller.signal }),
      api('/operaciones/admin/reportes-24h', { token, signal: controller.signal }),
      api('/operaciones/admin/vencimientos-auto', { token, signal: controller.signal }),
      api('/auditoria/solicitudes', { token, signal: controller.signal }),
      api('/auditoria/bitacora', { token, signal: controller.signal }),
    ])
      .then(([summary, analytics, reportes, vencimientos, solicitudes, bitacora]) => {
        if (controller.signal.aborted) return
        setData({
          resumen: summary.resumen,
          estadisticas: analytics.estadisticas,
          reportes,
          vencimientos: vencimientos.reporte,
          solicitudes,
          bitacora,
        })
        setError('')
      })
      .catch(failure => { if (failure.name !== 'AbortError') setError(failure.message) })
    return () => controller.abort()
  }, [token, refresh])

  useEffect(() => {
    const timer = setInterval(() => reload(v => v + 1), 5 * 60 * 1000)
    return () => clearInterval(timer)
  }, [])

  const openRequests = (data?.solicitudes ?? []).filter(s => ['recibida', 'en_revision', 'programada'].includes(s.estado))
  const openSuppressions = openRequests.filter(s => s.tipo === 'supresion')
  const currentReq = openRequests.find(s => String(s.id) === selectedReq) ?? openRequests[0] ?? null

  async function submitReview(event) {
    event.preventDefault()
    if (!currentReq) return
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    const body = { estado: fields.estado }
    if (fields.estado === 'programada') {
      body.ejecutarDesde = fields.ejecutarLocal
        ? new Date(fields.ejecutarLocal).toISOString()
        : new Date().toISOString()
    }
    setReviewState({ busy: true })
    try {
      await api('/admin/solicitudes/' + currentReq.id, { token, method: 'PUT', body })
      setReviewState({ message: `Solicitud #${currentReq.id} actualizada a "${fields.estado}".` })
      reload(v => v + 1)
    } catch (failure) {
      setReviewState({ error: failure.message })
    }
  }

  async function submitRetention(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    setRetState({ busy: true })
    try {
      await api('/admin/solicitudes/' + fields.solicitudId + '/retenciones', {
        token,
        method: 'PUT',
        body: {
          categoria: 'contabilidad',
          fundamento: String(fields.fundamento).trim(),
          conservarHasta: String(fields.conservarHasta),
        },
      })
      form.reset()
      setRetState({ message: `Retención contable guardada en solicitud #${fields.solicitudId}.` })
      reload(v => v + 1)
    } catch (failure) {
      setRetState({ error: failure.message })
    }
  }

  return (
    <div className="gov-layout">
      {error && <Notice error>{error}</Notice>}
      {!data && !error && <Notice>Cargando resumen operativo…</Notice>}
      {data && (
        <>
          <Metrics items={[
            ['Microbuses', data.resumen.microbuses, BusFront, {
              tone: 'navy',
              to: '/admin/flota',
              hint: 'Flota registrada activa',
            }],
            ['Rutas', data.resumen.rutas, Route, {
              tone: 'teal',
              to: '/admin/rutas',
              hint: `${data.estadisticas?.ocupacionRutas?.reduce((s, r) => s + r.asignados, 0) ?? 0} plazas asignadas`,
            }],
            ['Estudiantes', data.resumen.estudiantes, Users, {
              tone: 'gold',
              to: '/admin/estudiantes',
              hint: `${data.estadisticas?.biometria?.conFacial ?? 0} con biometría facial`,
            }],
            ['Recorridos activos', data.estadisticas?.totales?.recorridosActivos ?? 0, Activity, {
              tone: 'emerald',
              to: '/chofer/en-ruta',
              live: (data.estadisticas?.totales?.recorridosActivos ?? 0) > 0,
              hint: (data.estadisticas?.totales?.recorridosActivos ?? 0) > 0
                ? 'En seguimiento GPS ahora'
                : `${data.estadisticas?.totales?.recorridosTotal ?? 0} registrados en total`,
            }],
          ]} />

          <OperationalCharts
            stats={data.estadisticas}
            reports={data.reportes}
            token={token}
          />

          <ExpiryAgentPanel report={data.vencimientos} />

          <Panel title="Accesos directos de supervisión y control exclusivo">
            <p className="subtle">
              Solo Administración puede modificar o eliminar estudiantes, choferes y padres de familia, y supervisar en vivo toda la operación.
            </p>
            <div className="actions top-gap">
              <Link className="button button-primary" to="/admin/supervision">Ver todo: choferes y familias</Link>
              <Link className="button button-light" to="/ia/asistentes">Consultor Interno Admin AI</Link>
              <Link className="button button-light" to="/admin/usuarios">Editar / eliminar choferes y padres</Link>
              <Link className="button button-light" to="/admin/estudiantes">Editar / eliminar estudiantes</Link>
              <Link className="button button-light" to="/chofer/en-ruta">GPS en vivo de unidades</Link>
            </div>
          </Panel>

          <Panel title="Gestión de solicitudes Ley N.º 8968 y bajas">
            {data.solicitudes.length === 0 ? (
              <p className="subtle">No hay solicitudes registradas por usuarios.</p>
            ) : (
              <Table
                headers={['#', 'Tipo', 'Estado', 'Solicitada', 'Programada', 'Resuelta']}
                rows={data.solicitudes.map(s => [
                  s.id,
                  '#' + s.id,
                  requestTypes[s.tipo] ?? s.tipo,
                  <RequestStatus estado={s.estado} />,
                  fmtDate(s.solicitada_en),
                  fmtDate(s.ejecutar_desde),
                  fmtDate(s.resuelta_en),
                ])}
              />
            )}

            {openRequests.length > 0 && (
              <div className="form-row top-gap">
                <form className="admin-form" onSubmit={submitReview}>
                  <h3>Resolver o programar solicitud</h3>
                  <label>
                    Solicitud abierta
                    <select
                      value={currentReq?.id ?? ''}
                      onChange={event => {
                        setSelectedReq(event.target.value)
                        setNextStatus('en_revision')
                      }}
                    >
                      {openRequests.map(s => (
                        <option key={s.id} value={s.id}>
                          #{s.id} · {requestTypes[s.tipo] ?? s.tipo} ({s.estado})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Nuevo estado
                    <select name="estado" value={nextStatus} onChange={event => setNextStatus(event.target.value)} disabled={reviewState.busy}>
                      <option value="en_revision">En revisión</option>
                      {currentReq?.tipo === 'supresion' ? (
                        <option value="programada">Programada para supresión (WF-03)</option>
                      ) : (
                        <option value="resuelta">Resuelta</option>
                      )}
                      <option value="rechazada">Rechazada</option>
                    </select>
                  </label>
                  {nextStatus === 'programada' && (
                    <label>
                      Ejecutar desde (opcional, por defecto ahora)
                      <input name="ejecutarLocal" type="datetime-local" disabled={reviewState.busy} />
                    </label>
                  )}
                  {reviewState.error && <Notice error>{reviewState.error}</Notice>}
                  {reviewState.message && <Notice>{reviewState.message}</Notice>}
                  <div className="admin-actions">
                    <button className="button button-primary" disabled={reviewState.busy}>
                      {reviewState.busy ? 'Actualizando…' : 'Guardar resolución'}
                    </button>
                  </div>
                </form>

                {openSuppressions.length > 0 && (
                  <form className="admin-form" onSubmit={submitRetention}>
                    <h3>Registrar retención contable</h3>
                    <label>
                      Solicitud de supresión
                      <select name="solicitudId" required disabled={retState.busy}>
                        {openSuppressions.map(s => (
                          <option key={s.id} value={s.id}>#{s.id} · Supresión ({s.estado})</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Conservar registros contables hasta
                      <input name="conservarHasta" type="date" required disabled={retState.busy} />
                    </label>
                    <label>
                      Fundamento legal
                      <input
                        name="fundamento"
                        required
                        minLength={5}
                        maxLength={600}
                        placeholder="Ej. Obligación tributaria contable 5 años (CR)"
                        disabled={retState.busy}
                      />
                    </label>
                    {retState.error && <Notice error>{retState.error}</Notice>}
                    {retState.message && <Notice>{retState.message}</Notice>}
                    <div className="admin-actions">
                      <button className="button button-light" disabled={retState.busy}>
                        {retState.busy ? 'Guardando…' : 'Registrar retención'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </Panel>

          <Panel title="Actividad reciente en bitácora">
            {data.bitacora.length === 0 ? (
              <p className="subtle">Aún no hay eventos en bitácora.</p>
            ) : (
              <Table
                headers={['#', 'Acción', 'Recurso', 'Actor', 'Resultado', 'Fecha']}
                rows={data.bitacora.slice(0, 15).map(b => [
                  b.id,
                  '#' + b.id,
                  <span className="gov-mono">{b.accion}</span>,
                  b.recurso + (b.recurso_id ? ' #' + b.recurso_id : ''),
                  b.actor_id ? 'Usuario #' + b.actor_id : 'Sistema',
                  <Status tone={b.resultado === 'ok' ? 'teal' : 'red'}>{b.resultado}</Status>,
                  fmtDate(b.ocurrido_en),
                ])}
              />
            )}
          </Panel>
        </>
      )}
    </div>
  )
}
