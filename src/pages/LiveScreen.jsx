import { useEffect, useState } from 'react'
import { BusFront, CalendarDays, FileCheck2, Route, ShieldCheck, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { PolicyAdministration, UserAdministration } from './Administration'
import { DriverBoarding, DriverTrips, FamilyTracking } from './Tracking'
import { TransportSetup } from './TransportSetup'
import { api } from '../services/api'
import { PolicyList } from '../components/PolicyList'
import { usePolicies } from '../hooks/usePolicies'
import { Metrics, Notice, Panel, Status, Table } from '../components/ui'

const colones = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 2 })
const months = new Intl.DateTimeFormat('es-CR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const shift = value => value === 'manana' ? 'Mañana' : 'Tarde'
const date = value => months.format(new Date(value + 'T00:00:00Z'))
const status = value => {
  const presentation = { pagado: ['Pagado', 'teal'], pendiente: ['Pendiente', 'gold'], moroso: ['Vencido', 'red'] }
  return <Status tone={presentation[value][1]}>{presentation[value][0]}</Status>
}

const tables = {
  '/admin/flota': ['/admin/flota', ['Placa', 'Capacidad', 'Chofer'], r => [r.id, r.placa, r.capacidad_max + ' plazas', r.chofer || 'Sin nombre']],
  '/admin/rutas': ['/admin/rutas', ['Ruta', 'Jornada', 'Unidad', 'Paradas'], r => [r.id, r.nombre, shift(r.jornada), r.placa, r.paradas || 'Sin paradas']],
  '/admin/estudiantes': ['/admin/estudiantes', ['Nombre', 'Institución', 'Encargado'], r => [r.id, r.nombre, r.institucion, r.encargado || 'Sin nombre']],
  '/admin/pagos': ['/admin/pagos', ['Estudiante', 'Periodo', 'Monto', 'Estado'], r => [r.id, r.nombre || 'Registro anonimizado', date(r.periodo), colones.format(r.monto_centimos / 100), status(r.estado)]],
  '/admin/integraciones': ['/admin/integraciones', ['Servicio', 'Estado', 'Espera máxima'], r => [r.id, r.nombre, <Status tone={r.habilitada ? 'teal' : 'navy'}>{r.habilitada ? 'Habilitado' : 'Deshabilitado'}</Status>, r.timeout_ms + ' ms']],
  '/familia/pagos': ['/familia/pagos', ['Estudiante', 'Periodo', 'Monto', 'Estado', 'Folio'], r => [r.id, r.nombre || 'Registro anonimizado', date(r.periodo), colones.format(r.monto_centimos / 100), status(r.estado), r.folio || '—']],
  '/familia/ausencias': ['/familia/ausencias', ['Estudiante', 'Fecha', 'Ruta', 'Jornada'], r => [r.estudiante_id + '/' + r.ruta_id + '/' + r.fecha, r.nombre, r.fecha, r.ruta, shift(r.jornada)]],
}

function useOperations(path, token) {
  const [state, setState] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    api('/operaciones' + path, { token, signal: controller.signal })
      .then(data => setState({ data }))
      .catch(error => { if (error.name !== 'AbortError') setState({ error: error.message }) })
    return () => controller.abort()
  }, [path, token])
  return state
}

function DataState({ state, children }) {
  if (state.error) return <Notice error>{state.error}</Notice>
  if (!state.data) return <Notice>Cargando registros…</Notice>
  return children(state.data)
}

function OperationCounts({ token, auditor }) {
  const state = useOperations(auditor ? '/auditoria' : '/resumen', token)
  return <DataState state={state}>{({ resumen }) => <Metrics items={auditor ?
    [['Consentimientos', resumen.consentimientos, ShieldCheck], ['Eventos', resumen.eventos, FileCheck2], ['Solicitudes abiertas', resumen.solicitudes, CalendarDays]] :
    [['Microbuses', resumen.microbuses, BusFront], ['Rutas', resumen.rutas, Route], ['Estudiantes', resumen.estudiantes, Users]]} />}</DataState>
}

function OperationTable({ config, token }) {
  const [path, headers, row] = config
  const state = useOperations(path, token)
  return <Panel title={path === '/familia/ausencias' ? 'Avisos registrados' : 'Registros disponibles'}>
    <DataState state={state}>{({ registros }) => registros.length ?
      <Table headers={headers} rows={registros.map(row)} /> : <p className="subtle">No hay registros para mostrar.</p>}</DataState>
  </Panel>
}

function FamilyHome({ token, user }) {
  const state = useOperations('/familia/estudiantes', token)
  return <><FamilyTracking token={token} /><Panel title={'Hola, ' + user.nombre}>
    <DataState state={state}>{({ registros }) => registros.length ?
      <Table headers={['Estudiante', 'Institución']} rows={registros.map(r => [r.id, r.nombre, r.institucion])} /> :
      <p className="subtle">Todavía no hay estudiantes vinculados a tu cuenta.</p>}</DataState>
    <div className="actions top-gap"><Link className="button button-light" to="/familia/ausencias">Consultar ausencias</Link>
      <Link className="button button-primary" to="/familia/pagos">Ver pagos</Link></div>
  </Panel></>
}

function Governance({ user }) {
  const { policies, loading, error } = usePolicies()
  return <><Panel title="Perfil"><p>{user.nombre}</p><p className="subtle">{user.correo}</p></Panel>
    <Panel title="Privacidad y términos">
      {loading ? <Notice>Cargando documentos…</Notice> : error ? <Notice error>{error}</Notice> : policies.length ?
        <PolicyList policies={policies} /> : <Notice>Aún no hay documentos publicados.</Notice>}
    </Panel>
    <Panel title="Derechos sobre tus datos"><Notice>La solicitud de baja desde el portal está pendiente de integración.</Notice></Panel></>
}

export function LiveScreen({ path, token, user }) {
  if (path === '/admin/transporte') return <TransportSetup token={token} />
  if (path === '/admin/usuarios') return <UserAdministration token={token} />
  if (path === '/admin/politicas') return <PolicyAdministration token={token} />
  if (path === '/cuenta/gobernanza') return <Governance user={user} />
  if (path === '/chofer/en-ruta') return <DriverTrips token={token} />
  if (path === '/chofer/abordaje') return <DriverBoarding token={token} />
  if (path === '/familia') return <FamilyHome token={token} user={user} />
  if (path === '/admin' || path === '/auditor') return <OperationCounts token={token} auditor={path === '/auditor'} />
  if (tables[path]) return <OperationTable config={tables[path]} token={token} />
  return <Panel title="Módulo en preparación">
    <p className="subtle">Esta sección aún no está disponible.</p>
  </Panel>
}
