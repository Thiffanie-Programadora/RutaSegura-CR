import { listAgentExecutions, listAgents, runAgent } from '../services/agents.js'

export async function getAgents(req, res) {
  res.json(await listAgents(req.user.id))
}

export async function getAgentHistory(req, res) {
  res.json(await listAgentExecutions(req.user))
}

export async function executeAgent(req, res) {
  res.json(await runAgent(req.params.codigo, req.user, req.input))
}
