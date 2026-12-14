import { listAgentExecutions, listAgents, runAgent } from '../services/agents.js'
import { getAutonomousAgentsFeed } from '../services/autonomous-agents.js'
import { askInternalChat } from '../services/internal-chat.js'
import {
  deleteRagDocument,
  downloadFamilyDriveDocument,
  getGoogleDriveStatus,
  listRagDocuments,
  listFamilyDriveDocuments,
  queryRagKnowledge,
  reviewFamilyDriveDocument,
  syncRagFromGoogleDrive,
  uploadRagDocumentToDrive,
  uploadStudentDocument,
} from '../services/rag.js'

export async function getAgents(req, res) {
  res.json(await listAgents(req.user.id))
}

export async function getAutonomousAgents(req, res) {
  res.json(await getAutonomousAgentsFeed(req.user))
}

export async function getAgentHistory(req, res) {
  res.json(await listAgentExecutions(req.user))
}

export async function executeAgent(req, res) {
  res.json(await runAgent(req.params.codigo, req.user, req.input))
}

export async function askRouteGuide(req, res) {
  res.json(await askInternalChat(req.user, req.input))
}

export async function getRagDocuments(_req, res) {
  res.json({ documentos: await listRagDocuments() })
}

export async function askRag(req, res) {
  res.json(await queryRagKnowledge(req.user, req.input.pregunta))
}

export async function removeRagDocument(req, res) {
  await deleteRagDocument(req.user.id, req.resourceId)
  res.sendStatus(204)
}

export function getDriveStatus(_req, res) {
  res.json(getGoogleDriveStatus())
}

export async function syncDriveRag(req, res) {
  res.json(await syncRagFromGoogleDrive(req.user.id, req.input ?? {}))
}

export async function uploadDriveRag(req, res) {
  const result = await uploadRagDocumentToDrive({
    nombre: req.query.nombre,
    reemplazar: req.query.reemplazar,
    contenido: req.body,
  })
  if (result.conflicto) return res.status(409).json(result)
  res.status(result.reemplazado ? 200 : 201).json(result)
}

export async function uploadFamilyDocument(req, res) {
  const result = await uploadStudentDocument(req.user, {
    nombre: req.query.nombre,
    estudiante: req.query.estudiante,
    reemplazar: req.query.reemplazar,
    contenido: req.body,
  })
  res.status(201).json(result)
}

export async function reviewFamilyDocument(req, res) {
  res.json(await reviewFamilyDriveDocument(req.user, req.params.id))
}

export function getFamilyDocuments(driverView) {
  return async function (req, res) {
    res.json(await listFamilyDriveDocuments(req.user, driverView))
  }
}

export function downloadFamilyDocument(driverView) {
  return async function (req, res) {
    const file = await downloadFamilyDriveDocument(req.user, driverView, req.params.id)
    res.attachment(file.nombre).type('application/octet-stream').send(file.contenido)
  }
}
