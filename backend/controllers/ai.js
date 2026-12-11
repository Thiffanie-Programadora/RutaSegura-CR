import { listAgentExecutions, listAgents, runAgent } from '../services/agents.js'
import { getAutonomousAgentsFeed } from '../services/autonomous-agents.js'
import {
  deleteRagDocument,
  getGoogleDriveStatus,
  listRagDocuments,
  queryRagKnowledge,
  syncRagFromGoogleDrive,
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
