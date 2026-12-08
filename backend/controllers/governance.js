import { requestReset, resetPassword } from '../services/accounts.js'
import { listAudit, listNotifications } from '../services/administration.js'
import { createRequest, listRequests, receiptStatus } from '../services/governance.js'
import { changeName, personalData } from '../services/profile.js'

export async function requestPasswordReset(req, res) {
  await requestReset(req.input)
  res.sendStatus(204)
}

export async function confirmPasswordReset(req, res) {
  await resetPassword(req.input)
  res.sendStatus(204)
}

export async function getPersonalData(req, res) {
  res.json(await personalData(req.user, req.input))
}

export async function updateProfileName(req, res) {
  await changeName(req.user, req.input)
  res.sendStatus(204)
}

export async function getMyNotifications(req, res) {
  res.json(await listNotifications(req.user.id))
}

export async function getMyRequests(req, res) {
  res.json(await listRequests(req.user.id))
}

export async function submitGovernanceRequest(req, res) {
  res.status(201).json(await createRequest(req.user, req.input))
}

export async function checkReceiptStatus(req, res) {
  res.set('Cache-Control', 'no-store').json(await receiptStatus(req.input.comprobante))
}

export async function getAuditLog(_req, res) {
  res.json(await listAudit())
}

export async function getAllRequests(_req, res) {
  res.json(await listRequests())
}
