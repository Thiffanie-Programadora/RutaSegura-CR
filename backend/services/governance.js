import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit, confirmPassword, ensureAnotherAdmin, newToken, tokenHash } from './accounts.js'
import { deliverClosureMails, enqueueClosureMail } from './closure-mail.js'
import { nowInSeconds } from './auth.js'

const missing = () => new HttpError(404, 'solicitud_no_encontrada', 'Solicitud no encontrada.')
const conflict = () => new HttpError(409, 'solicitud_no_disponible', 'La solicitud no admite esta operación.')

export async function createRequest(user, { tipo, clave }) {
  const hash = await confirmPassword(user.id, clave)
  const id = user.id
  const token = tipo === 'supresion' ? newToken() : null
  return authTransaction(async tx => {
    const [active] = await select("SELECT id FROM usuarios WHERE id=$id AND estado='activo' AND clave_hash=$hash", { id, hash }, tx)
    if (!active) throw conflict()
    if (token) {
      const [open] = await select(`SELECT id FROM solicitudes_baja WHERE titular_id=$id AND tipo='supresion'
        AND estado IN ('recibida','en_revision','programada')`, { id }, tx)
      if (open) throw conflict()
    }
    const now = new Date().toISOString()
    await write(`INSERT INTO solicitudes_baja(titular_id,tipo,solicitada_en,reautenticado_en,estado)
      VALUES ($id,$tipo,$now,$now,'recibida')`, { id, tipo, now }, tx)
    const [{ solicitud }] = await select('SELECT LAST_INSERT_ID() AS solicitud', {}, tx)
    if (token) await write('INSERT INTO comprobantes_baja VALUES ($hash,$solicitud)', { hash: tokenHash(token), solicitud }, tx)
    await audit(id, 'solicitud_recibida', 'solicitudes_baja', solicitud, tx)
    return { id: solicitud, estado: 'recibida', comprobante: token }
  })
}

export function listRequests(id) {
  return select(`SELECT id,tipo,estado,solicitada_en,resuelta_en,ejecutar_desde
    FROM solicitudes_baja ${id ? 'WHERE titular_id=$id' : ''} ORDER BY id DESC LIMIT 100`, id ? { id } : {})
}

export async function receiptStatus(token) {
  const [row] = await select(`SELECT s.estado,s.resuelta_en FROM comprobantes_baja c
    JOIN solicitudes_baja s ON s.id=c.solicitud_id WHERE c.token_hash=$hash`, { hash: tokenHash(token) })
  if (!row) throw missing()
  return row
}

export function reviewRequest(actor, id, { estado, ejecutarDesde }) {
  return authTransaction(async tx => {
    const [row] = await select('SELECT tipo,estado,titular_id FROM solicitudes_baja WHERE id=$id', { id }, tx)
    if (!row) throw missing()
    if (!['recibida', 'en_revision', 'programada'].includes(row.estado) ||
        (estado === 'programada' && row.tipo !== 'supresion') ||
        (estado === 'resuelta' && row.tipo === 'supresion')) throw conflict()
    const now = new Date().toISOString()
    const resolved = ['resuelta', 'rechazada'].includes(estado)
    await write(`UPDATE solicitudes_baja SET estado=$estado,ejecutar_desde=$execute,resuelta_en=$resolved WHERE id=$id`,
      { id, estado, execute: estado === 'programada' ? ejecutarDesde : null, resolved: resolved ? now : null }, tx)
    await audit(actor, 'solicitud_' + estado, 'solicitudes_baja', id, tx)
    if (resolved) await queueNotification(row.titular_id, id, 'solicitud_' + estado, tx)
  })
}

export async function queueNotification(destinatario, id, tipo, tx) {
  const source = tipo === 'abordaje'
  await write(`INSERT IGNORE INTO notificaciones(destinatario_id,abordaje_id,solicitud_id,clave_idempotencia,tipo)
    VALUES ($destinatario,$abordaje,$solicitud,$key,$tipo)`,
  { destinatario, abordaje: source ? id : null, solicitud: source ? null : id, key: tipo + ':' + id, tipo }, tx)
}

export function saveRetention(actor, id, { categoria, fundamento, conservarHasta }) {
  return authTransaction(async tx => {
    const [row] = await select("SELECT id FROM solicitudes_baja WHERE id=$id AND tipo='supresion' AND estado IN ('recibida','en_revision','programada')", { id }, tx)
    if (!row) throw conflict()
    await write(`INSERT INTO retenciones(solicitud_id,categoria,fundamento,conservar_hasta)
      VALUES ($id,$categoria,$fundamento,$conservarHasta)
      ON DUPLICATE KEY UPDATE fundamento=VALUES(fundamento),conservar_hasta=VALUES(conservar_hasta)`,
    { id, categoria, fundamento, conservarHasta }, tx)
    await audit(actor, 'retencion_registrada', 'solicitudes_baja', id, tx)
  })
}

export async function processSuppression() {
  const now = new Date().toISOString()
  const rows = await select(`SELECT id FROM solicitudes_baja WHERE tipo='supresion' AND estado='programada'
    AND ejecutar_desde<=$now ORDER BY id LIMIT 50`, { now })
  const result = { resueltas: 0, pendientes: 0 }
  for (const row of rows) {
    try {
      if (await suppress(row.id)) result.resueltas++
    } catch (error) {
      if (!(error instanceof HttpError) || error.code !== 'ultimo_admin') throw error
      result.pendientes++
    }
  }
  return { ...result, retencionesVencidas: await purgeExpiredBilling(), correosEnviados: await deliverClosureMails() }
}

function suppress(requestId) {
  return authTransaction(async tx => {
    const now = new Date().toISOString()
    const today = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
    const [row] = await select(`SELECT titular_id AS id FROM solicitudes_baja WHERE id=$requestId AND estado='programada'
      AND ejecutar_desde<=$now`, { requestId, now }, tx)
    if (!row) return false
    const id = row.id
    const [admin] = await select("SELECT rol FROM usuario_rol WHERE usuario_id=$id AND rol='admin'", { id: row.id }, tx)
    if (admin) await ensureAnotherAdmin(row.id, tx)
    const [retained] = await select(`SELECT id FROM retenciones WHERE solicitud_id=$requestId
      AND categoria='contabilidad' AND conservar_hasta>=$today`, { requestId, today }, tx)
    if (!retained) await deleteBilling(id, tx)
    await write(`UPDATE custodia_pines SET revocado_en=GREATEST(emitido_en,$seconds)
      WHERE (encargado_id=$id OR estudiante_id IN (SELECT id FROM estudiantes WHERE encargado_id=$id))
        AND usado_en IS NULL AND revocado_en IS NULL`, { id, seconds: nowInSeconds() }, tx)
    await write('DELETE FROM biometria_estudiantes WHERE estudiante_id IN (SELECT id FROM estudiantes WHERE encargado_id=$id)', { id }, tx)
    await write('DELETE FROM asignaciones WHERE estudiante_id IN (SELECT id FROM estudiantes WHERE encargado_id=$id)', { id }, tx)
    await write( `UPDATE estudiantes SET nombre=NULL,encargado_id=NULL,institucion_id=NULL,anonimizado_en=$now
      WHERE encargado_id=$id`, { id, now }, tx)
    for (const table of ['sesiones', 'recuperaciones', 'usuario_rol', 'validaciones_tributarias']) {
      await write('DELETE FROM ' + table + ' WHERE usuario_id=$id', { id }, tx)
    }
    await write('UPDATE ejecuciones_ia SET solicitante_id=NULL WHERE solicitante_id=$id', { id }, tx)
    await write('UPDATE bitacoras SET actor_id=NULL WHERE actor_id=$id', { id }, tx)
    await write("UPDATE notificaciones SET estado='fallida' WHERE destinatario_id=$id AND estado='pendiente'", { id }, tx)
    const [contact] = await select('SELECT correo FROM usuarios WHERE id=$id', { id }, tx)
    await enqueueClosureMail(requestId, contact?.correo, tx)
    await write("UPDATE usuarios SET nombre=NULL,correo=NULL,cedula=NULL,clave_hash=NULL,estado='anonimizado' WHERE id=$id", { id }, tx)
    await write("UPDATE solicitudes_baja SET estado='resuelta',resuelta_en=$now WHERE id=$requestId", { requestId, now }, tx)
    await audit(null, 'supresion_ejecutada', 'solicitudes_baja', requestId, tx)
    return true
  })
}

function purgeExpiredBilling() {
  return authTransaction(async tx => {
    const today = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
    const rows = await select(`SELECT DISTINCT s.id,s.titular_id FROM solicitudes_baja s
      JOIN retenciones r ON r.solicitud_id=s.id AND r.categoria='contabilidad'
      WHERE s.tipo='supresion' AND s.estado='resuelta' AND r.conservar_hasta<$today
        AND EXISTS (SELECT id FROM mensualidades WHERE responsable_id=s.titular_id)
      ORDER BY s.id LIMIT 50`, { today }, tx)
    for (const { id, titular_id: owner } of rows) {
      await deleteBilling(owner, tx)
      await audit(null, 'retencion_vencida', 'solicitudes_baja', id, tx)
    }
    return rows.length
  })
}

async function deleteBilling(id, tx) {
  await write('DELETE FROM recibos WHERE mensualidad_id IN (SELECT id FROM mensualidades WHERE responsable_id=$id)', { id }, tx)
  await write('DELETE FROM mensualidades WHERE responsable_id=$id', { id }, tx)
}
