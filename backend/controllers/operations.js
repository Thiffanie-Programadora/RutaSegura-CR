import { sequelize } from '../config/database.js'
import { HttpError } from '../middlewares/errors.js'
import { adminAnalytics, adminList, adminOverview, auditCounts, familyAbsences, familyAssignments, familyPayments, familyStudents } from '../models/operations.js'
import { buildOperationalReportCsv, generateOperationalReport, getAutomaticExpiryReport, listOperationalReports } from '../services/reports.js'

export async function operationsSummary(_request, response) {
  const [[summary]] = await sequelize.query(`
    SELECT (SELECT count(*) FROM rutas) AS rutas,
           (SELECT count(*) FROM microbuses) AS microbuses,
           (SELECT count(*) FROM estudiantes WHERE anonimizado_en IS NULL) AS estudiantes
  `)
  response.json({ resumen: summary })
}

export function operationsList(module) {
  return async (_request, response) => response.json({ registros: await adminList(module) })
}

export async function getAdminOverview(_request, response) {
  response.json({ panorama: await adminOverview() })
}

export async function getAdminAnalytics(_request, response) {
  response.json({ estadisticas: await adminAnalytics() })
}

export async function getOperationalReports(_request, response) {
  response.json(await listOperationalReports(30))
}

export async function getAutomaticExpiryAlerts(_request, response) {
  response.json({ reporte: await getAutomaticExpiryReport(30) })
}

export async function createOperationalReport(request, response) {
  const origen = request.body?.origen === 'workflow_n8n' ? 'workflow_n8n' : 'manual'
  const reporte = await generateOperationalReport(request.user.id, origen)
  response.status(201).json({ reporte })
}

export async function downloadOperationalReportCsv(request, response) {
  const reportId = Number(request.params.id)
  if (!Number.isSafeInteger(reportId) || reportId < 1) {
    throw new HttpError(400, 'datos_invalidos', 'Identificador de reporte inválido.')
  }
  const seccion = String(request.query.seccion || 'general')
  const { filename, csv } = await buildOperationalReportCsv(reportId, seccion)
  response.setHeader('Content-Type', 'text/csv; charset=utf-8')
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  response.send(csv)
}

export async function getFamilyStudents(request, response) {
  response.json({ registros: await familyStudents(request.user.id) })
}

export async function getFamilyPayments(request, response) {
  response.json({ registros: await familyPayments(request.user.id) })
}

export async function getFamilyAbsences(request, response) {
  response.json({ registros: await familyAbsences(request.user.id) })
}

export async function getFamilyAssignments(request, response) {
  response.json({ registros: await familyAssignments(request.user.id) })
}

export async function getAuditCounts(_request, response) {
  const [resumen] = await auditCounts()
  response.json({ resumen })
}
