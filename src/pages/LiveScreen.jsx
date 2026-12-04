import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AccountGovernance } from './AccountGovernance'
import { PolicyAdministration, UserAdministration } from './Administration'
import { AiAgents } from './AiAgents'
import { AdminDashboard, AuditorDashboard } from './AuditGovernance'
import { BillingPanel, IntegrationsPanel } from './FinanceAndApis'
import { CustodyPanel, FamilyAbsencesPanel, MyUnitPanel } from './OperationsModules'
import { DriverBoarding, DriverTrips, FamilyTracking } from './Tracking'
import { TransportSetup } from './TransportSetup'
import { api } from '../services/api'
import { Notice, Panel, Table } from '../components/ui'

const shift = value => (value === 'manana' ? 'Mañana' : 'Tarde')

const tables = {
  '/admin/flota': ['/admin/flota', ['Placa', 'Capacidad', 'Chofer'], r => [r.id, r.placa, r.capacidad_max + ' plazas', r.chofer || 'Sin nombre']],
  '/admin/rutas': ['/admin/rutas', ['Ruta', 'Jornada', 'Unidad', 'Paradas'], r => [r.id, r.nombre, shift(r.jornada), r.placa, r.paradas || 'Sin paradas']],
  '/admin/estudiantes': ['/admin/estudiantes', ['Nombre', 'Institución', 'Encargado'], r => [r.id, r.nombre, r.institucion, r.encargado || 'Sin nombre']],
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

function OperationTable({ config, token }) {
  const [path, headers, row] = config
  const state = useOperations(path, token)
  return (
    <Panel title="Registros disponibles">
      <DataState state={state}>
        {({ registros }) => (registros.length
          ? <Table headers={headers} rows={registros.map(row)} />
          : <p className="subtle">No hay registros para mostrar.</p>)}
      </DataState>
    </Panel>
  )
}

function FamilyHome({ token, user }) {
  const state = useOperations('/familia/estudiantes', token)
  return (
    <>
      <FamilyTracking token={token} />
      <Panel title={'Hola, ' + user.nombre}>
        <DataState state={state}>
          {({ registros }) => (registros.length
            ? <Table headers={['Estudiante', 'Institución']} rows={registros.map(r => [r.id, r.nombre, r.institucion])} />
            : <p className="subtle">Todavía no hay estudiantes vinculados a tu cuenta.</p>)}
        </DataState>
        <div className="actions top-gap">
          <Link className="button button-light" to="/chofer/custodia">Emitir PIN de custodia</Link>
          <Link className="button button-light" to="/familia/ausencias">Avisar ausencia</Link>
          <Link className="button button-primary" to="/familia/pagos">Ver pagos</Link>
        </div>
      </Panel>
    </>
  )
}

export function LiveScreen({ path, token, user }) {
  if (path === '/admin') return <AdminDashboard token={token} />
  if (path === '/auditor') return <AuditorDashboard token={token} />
  if (path === '/admin/transporte') return <TransportSetup token={token} />
  if (path === '/admin/usuarios') return <UserAdministration token={token} />
  if (path === '/admin/politicas') return <PolicyAdministration token={token} />
  if (path === '/admin/integraciones') return <IntegrationsPanel token={token} />
  if (path === '/admin/pagos') return <BillingPanel token={token} admin />
  if (path === '/familia/pagos') return <BillingPanel token={token} />
  if (path === '/familia/ausencias') return <FamilyAbsencesPanel token={token} />
  if (path === '/cuenta/gobernanza') return <AccountGovernance token={token} user={user} />
  if (path === '/chofer/en-ruta') return <DriverTrips token={token} />
  if (path === '/chofer/abordaje') return <DriverBoarding token={token} />
  if (path === '/chofer/custodia') return <CustodyPanel token={token} user={user} />
  if (path === '/chofer/gestion') return <TransportSetup token={token} driver />
  if (path === '/chofer/mensualidades') return <BillingPanel token={token} driver />
  if (path === '/chofer/mi-unidad') return <MyUnitPanel token={token} />
  if (path === '/ia/operacion') return <AiAgents token={token} user={user} mode="operacion" />
  if (path === '/ia/asistentes') return <AiAgents token={token} user={user} mode="asistentes" />
  if (path === '/familia') return <FamilyHome token={token} user={user} />
  if (tables[path]) return <OperationTable config={tables[path]} token={token} />
  return <Panel title="Sección no encontrada"><p className="subtle">Esta ruta no está disponible.</p></Panel>
}
