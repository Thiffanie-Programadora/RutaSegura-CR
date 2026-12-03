import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { HttpError } from '../middlewares/errors.js'
import { authTransaction, findAccount, select, write } from '../models/auth.js'
import { nowInSeconds } from './auth.js'
import { sendMail } from './integrations.js'

export const tokenHash = value => createHash('sha256').update(value).digest('hex')
export const newToken = () => randomBytes(32).toString('hex')

export async function requestReset({ correo }, deliver = sendMail) {
  if (!process.env.MAIL_WEBHOOK_URL || !process.env.MAIL_WEBHOOK_SECRET) {
    throw new HttpError(503, 'correo_no_disponible', 'El servicio de recuperación no está configurado.')
  }
  const account = await findAccount(correo.trim())
  if (!account) return
  const token = newToken()
  const hash = tokenHash(token)
  const now = nowInSeconds()
  await write('INSERT INTO recuperaciones(token_hash,usuario_id,emitido_en) VALUES ($hash,$id,$now)',
    { hash, id: account.id, now })
  try {
    await deliver({ tipo: 'recuperar_clave', para: account.correo, token, expiraEn: 900 })
  } catch {
    await write('DELETE FROM recuperaciones WHERE token_hash=$hash AND usado_en IS NULL', { hash })
  }
}

export async function resetPassword({ token, clave }) {
  const passwordHash = await bcrypt.hash(clave, 12)
  const hash = tokenHash(token)
  return authTransaction(async tx => {
    const now = nowInSeconds()
    const [row] = await select(`SELECT r.usuario_id AS id FROM recuperaciones r JOIN usuarios u ON u.id=r.usuario_id
      WHERE r.token_hash=$hash AND r.usado_en IS NULL AND r.vence_en>$now AND u.estado='activo'`,
    { hash, now }, tx)
    if (!row) throw new HttpError(400, 'token_invalido', 'El código no es válido o ya venció.')
    await write('UPDATE usuarios SET clave_hash=$passwordHash WHERE id=$id', { ...row, passwordHash }, tx)
    await write('DELETE FROM recuperaciones WHERE usuario_id=$id', row, tx)
    await write('UPDATE sesiones SET revocado_en=$now WHERE usuario_id=$id AND revocado_en IS NULL', { ...row, now }, tx)
  })
}

export async function confirmPassword(id, clave) {
  const [account] = await select("SELECT clave_hash FROM usuarios WHERE id=$id AND estado='activo'", { id })
  if (!account || !await bcrypt.compare(clave, account.clave_hash)) {
    throw new HttpError(403, 'identidad_no_confirmada', 'La contraseña no coincide.')
  }
  return account.clave_hash
}

export function listUsers() {
  return select(`SELECT u.id,u.nombre,u.correo,u.estado,
    (SELECT group_concat(rol, ',' ORDER BY rol) FROM usuario_rol WHERE usuario_id=u.id) AS roles
    FROM usuarios u ORDER BY u.id DESC LIMIT 100`)
}

export function updateRoles(actor, id, roles) {
  return authTransaction(async tx => {
    const [user] = await select("SELECT id FROM usuarios WHERE id=$id AND estado='activo'", { id }, tx)
    if (!user) throw new HttpError(404, 'usuario_no_encontrado', 'Usuario activo no encontrado.')
    const [current] = await select("SELECT rol FROM usuario_rol WHERE usuario_id=$id AND rol='admin'", { id }, tx)
    if (current && !roles.includes('admin')) await ensureAnotherAdmin(id, tx)
    await write('DELETE FROM usuario_rol WHERE usuario_id=$id', { id }, tx)
    for (const role of roles) {
      await write('INSERT INTO usuario_rol VALUES ($id,$role)', { id, role }, tx)
    }
    await audit(actor, 'roles_actualizados', 'usuarios', id, tx)
  })
}

export async function ensureAnotherAdmin(id, tx) {
  const [other] = await select(`SELECT u.id FROM usuarios u JOIN usuario_rol r ON r.usuario_id=u.id
    WHERE u.id<>$id AND u.estado='activo' AND r.rol='admin' LIMIT 1`, { id }, tx)
  if (!other) throw new HttpError(409, 'ultimo_admin', 'El sistema requiere al menos otro administrador activo.')
}

export function audit(actor, action, resource, id, tx) {
  return write(`INSERT INTO bitacoras(actor_id,accion,recurso,recurso_id,resultado)
    VALUES ($actor,$action,$resource,$id,'ok')`, { actor, action, resource, id: String(id) }, tx)
}
