import { Router } from 'express'
import {
  createOperationalReport,
  downloadOperationalReportCsv,
  getAdminAnalytics,
  getAdminOverview,
  getAuditCounts,
  getAutomaticExpiryAlerts,
  getFamilyAbsences,
  getFamilyAssignments,
  getFamilyPayments,
  getFamilyStudents,
  getOperationalReports,
  operationsList,
  operationsSummary,
} from '../controllers/operations.js'
import { allowRoles, authenticate } from '../middlewares/auth.js'

export const operationsRouter = Router()

operationsRouter.use(authenticate)
operationsRouter.get('/resumen', allowRoles('admin', 'auditor'), operationsSummary)
operationsRouter.get('/admin/panorama', allowRoles('admin'), getAdminOverview)
operationsRouter.get('/admin/estadisticas', allowRoles('admin', 'auditor'), getAdminAnalytics)
operationsRouter.get('/admin/reportes-24h', allowRoles('admin', 'auditor'), getOperationalReports)
operationsRouter.get('/admin/vencimientos-auto', allowRoles('admin', 'auditor'), getAutomaticExpiryAlerts)
operationsRouter.post('/admin/reportes-24h', allowRoles('admin'), createOperationalReport)
operationsRouter.get('/admin/reportes-24h/:id/csv', allowRoles('admin', 'auditor'), downloadOperationalReportCsv)
for (const module of ['flota', 'rutas', 'estudiantes', 'pagos', 'integraciones']) {
  operationsRouter.get('/admin/' + module, allowRoles('admin'), operationsList(module))
}
operationsRouter.get('/familia/estudiantes', allowRoles('encargado'), getFamilyStudents)
operationsRouter.get('/familia/pagos', allowRoles('encargado'), getFamilyPayments)
operationsRouter.get('/familia/ausencias', allowRoles('encargado'), getFamilyAbsences)
operationsRouter.get('/familia/asignaciones', allowRoles('encargado'), getFamilyAssignments)
operationsRouter.get('/auditoria', allowRoles('auditor'), getAuditCounts)
