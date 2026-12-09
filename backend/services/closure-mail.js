import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { authTransaction, select, write } from '../models/auth.js'
import { sendMail } from './integrations.js'

function key() {
  const value = process.env.MAIL_OUTBOX_KEY ?? ''
  return /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, 'hex') : null
}

export async function enqueueClosureMail(id, email, tx) {
  const secret = key()
  if (!secret || !email || !process.env.MAIL_WEBHOOK_URL || !process.env.MAIL_WEBHOOK_SECRET) return
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret, nonce)
  cipher.setAAD(Buffer.from(String(id)))
  const data = Buffer.concat([cipher.update(email, 'utf8'), cipher.final()])
  const payload = Buffer.concat([nonce, cipher.getAuthTag(), data]).toString('base64')
  await write('INSERT INTO correos_baja(solicitud_id,contacto_cifrado,vence_en) VALUES ($id,$payload,$expires)',
    { id, payload, expires: Date.now() + 86400_000 }, tx)
}

export async function deliverClosureMails(deliver = sendMail) {
  const secret = key()
  const now = Date.now()
  await write('DELETE FROM correos_baja WHERE vence_en<=$now', { now })
  if (!secret) return 0
  const rows = await select('SELECT solicitud_id AS id FROM correos_baja WHERE procesar_desde<=$now LIMIT 50', { now })
  let sent = 0
  for (const { id } of rows) {
    const job = await authTransaction(async tx => {
      const [row] = await select(`SELECT contacto_cifrado FROM correos_baja
        WHERE solicitud_id=$id AND procesar_desde<=$now AND vence_en>$now FOR UPDATE`,
      { id, now }, tx)
      if (!row) return null
      await write('UPDATE correos_baja SET procesar_desde=$retry WHERE solicitud_id=$id',
        { id, retry: now + 300_000 }, tx)
      return row
    })
    if (!job) continue
    try {
      const payload = Buffer.from(job.contacto_cifrado, 'base64')
      const decipher = createDecipheriv('aes-256-gcm', secret, payload.subarray(0, 12))
      decipher.setAAD(Buffer.from(String(id)))
      decipher.setAuthTag(payload.subarray(12, 28))
      const email = Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8')
      await deliver({ tipo: 'supresion_resuelta', para: email, idempotencia: 'supresion_resuelta:' + id })
    } catch {
      continue
    }
    await authTransaction(async tx => {
      await write('DELETE FROM correos_baja WHERE solicitud_id=$id', { id }, tx)
      await write('UPDATE solicitudes_baja SET notificada_en=GREATEST(resuelta_en,$stamp) WHERE id=$id',
        { id, stamp: new Date().toISOString() }, tx)
    })
    sent++
  }
  return sent
}
