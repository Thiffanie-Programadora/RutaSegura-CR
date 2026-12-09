import { sequelize } from '../config/database.js'
import { adminAnalytics, adminList, adminOverview, auditCounts, familyAbsences, familyAssignments, familyPayments, familyStudents } from '../models/operations.js'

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
