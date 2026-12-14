import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PolicyAdministration, UserAdministration } from '../admin/Administration'
import { AdminSupervision } from '../admin/AdminSupervision'
import { AdminDashboard, AdminIaAnalytics, AuditorDashboard } from '../admin/AuditGovernance'
import { CrudManager } from '../admin/CrudManager'
import { BillingPanel, IntegrationsPanel } from '../operations/FinanceAndApis'
import { AuthorizedContactsPanel, CustodyPanel, FamilyAbsencesPanel, MyUnitPanel } from '../operations/OperationsModules'
import { DriverBoarding, DriverTrips, FamilyTracking } from '../operations/Tracking'
import { TransportSetup } from '../operations/TransportSetup'
import { AccountGovernance } from './AccountGovernance'
import { AiAgents } from './AiAgents'
import { RagKnowledgeBase } from './RagKnowledgeBase'
import { FamilyDocuments } from './FamilyDocuments'
import { api } from '../../services/api'
import { Notice, Panel, Table } from '../../components/ui'

const crudPaths = new Set(['/admin/instituciones', '/admin/flota', '/admin/rutas', '/admin/estudiantes'])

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
          <Link className="button button-light" to="/familia/autorizados">Personas autorizadas</Link>
          <Link className="button button-light" to="/familia/ausencias">Avisar ausencia</Link>
          <Link className="button button-primary" to="/familia/pagos">Ver pagos</Link>
        </div>
      </Panel>
    </>
  )
}

export function LiveScreen({ path, token, user }) {
  if (path === '/admin') return <AdminDashboard token={token} />
  if (path === '/admin/analitica-ia') return <AdminIaAnalytics token={token} />
  if (path === '/admin/supervision') return <AdminSupervision token={token} />
  if (path === '/auditor') return <AuditorDashboard token={token} />
  if (path === '/admin/transporte') return <TransportSetup token={token} />
  if (path === '/admin/usuarios') return <UserAdministration token={token} user={user} />
  if (path === '/admin/politicas') return <PolicyAdministration token={token} />
  if (path === '/admin/integraciones') return <IntegrationsPanel token={token} />
  if (path === '/admin/pagos') return <BillingPanel token={token} admin />
  if (path === '/familia/pagos') return <BillingPanel token={token} />
  if (path === '/familia/autorizados') return <AuthorizedContactsPanel token={token} user={user} />
  if (path === '/familia/ausencias') return <FamilyAbsencesPanel token={token} />
  if (path === '/familia/estudiantes') return <FamilyTracking token={token} />
  if (path === '/familia/documentos') return <>
    <FamilyDocuments token={token} />
    <RagKnowledgeBase token={token} user={user} familyView />
  </>
  if (path === '/chofer/documentos') return <FamilyDocuments token={token} driverView />
  if (path === '/cuenta/gobernanza') return <AccountGovernance token={token} user={user} />
  if (path === '/chofer/en-ruta') return <DriverTrips token={token} />
  if (path === '/chofer/abordaje') return <DriverBoarding token={token} />
  if (path === '/chofer/custodia') return <CustodyPanel token={token} user={user} />
  if (path === '/chofer/gestion') return <TransportSetup token={token} driver />
  if (path === '/chofer/mensualidades') return <BillingPanel token={token} driver />
  if (path === '/chofer/mi-unidad') return <MyUnitPanel token={token} />
  if (path === '/ia/operacion' || path === '/ia/asistentes') return <AiAgents token={token} />
  if (path === '/familia') return <FamilyHome token={token} user={user} />
  if (crudPaths.has(path)) return <CrudManager key={path} path={path} token={token} />
  return <Panel title="Sección no encontrada"><p className="subtle">Esta ruta no está disponible.</p></Panel>
}
