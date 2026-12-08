import {
  latestExchangeRate,
  latestHaciendaRate,
  listIntegrationLogs,
  lookupHaciendaTaxpayer,
  refreshExchangeRate,
  refreshHaciendaRate,
} from '../services/integrations.js'

export async function getExchangeRate(_req, res) {
  res.json(await latestExchangeRate() ?? await refreshExchangeRate())
}

export async function syncExchangeRate(_req, res) {
  res.json(await refreshExchangeRate())
}

export async function getHaciendaRate(_req, res) {
  res.json(await latestHaciendaRate() ?? await refreshHaciendaRate())
}

export async function syncHaciendaRate(_req, res) {
  res.json(await refreshHaciendaRate())
}

export async function getHaciendaTaxpayer(req, res) {
  res.json(await lookupHaciendaTaxpayer(req.params.cedula))
}

export async function getIntegrationHistory(_req, res) {
  res.json(await listIntegrationLogs())
}
