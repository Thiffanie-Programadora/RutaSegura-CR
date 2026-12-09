import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { HttpError } from '../middlewares/errors.js'
import { authTransaction, currentPolicies, findAccount, select, write } from '../models/auth.js'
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
  return select(`SELECT u.id,u.nombre,u.correo,u.cedula,u.estado,u.creado_en,
    (SELECT GROUP_CONCAT(rol ORDER BY rol SEPARATOR ',') FROM usuario_rol WHERE usuario_id=u.id) AS roles
    FROM usuarios u ORDER BY u.id DESC LIMIT 100`)
}

export async function createUserByAdmin(actor, { nombre, correo, cedula, clave, roles, consentimiento }) {
  const cleanName = nombre.trim()
  const cleanEmail = correo.trim().toLowerCase()
  const normalizedCedula = cedula ? String(cedula).replace(/-/g, '').trim() : null
  if (normalizedCedula && !/^[1-9]\d{8}$/.test(normalizedCedula)) {
    throw new HttpError(400, 'datos_invalidos', 'La cédula debe tener 9 dígitos (sin iniciar en 0).')
  }
  const hash = await bcrypt.hash(clave, 12)
  return authTransaction(async tx => {
    const [duplicateEmail] = await select('SELECT id FROM usuarios WHERE lower(correo)=lower($correo) LIMIT 1',
      { correo: cleanEmail }, tx)
    if (duplicateEmail) throw new HttpError(409, 'correo_duplicado', 'Ya existe una cuenta registrada con ese correo electrónico.')
    if (normalizedCedula) {
      const [duplicateCedula] = await select('SELECT id FROM usuarios WHERE cedula=$cedula LIMIT 1',
        { cedula: normalizedCedula }, tx)
      if (duplicateCedula) throw new HttpError(409, 'cedula_duplicada', 'Ya existe una cuenta registrada con esa cédula.')
    }

    const policies = await currentPolicies(tx)
    const privacy = policies.find(policy => policy.tipo === 'privacidad')
    const terms = policies.find(policy => policy.tipo === 'terminos')
    if (consentimiento) {
      if (!privacy || !terms) {
        throw new HttpError(503, 'politicas_no_disponibles', 'Publica las políticas vigentes antes de registrar consentimiento.')
      }
      if (privacy.id !== consentimiento.privacidadId || terms.id !== consentimiento.terminosId) {
        throw new HttpError(409, 'politicas_actualizadas', 'Las políticas vigentes cambiaron; recarga antes de guardar.')
      }
    }

    await write(`INSERT INTO usuarios(nombre,correo,cedula,clave_hash,estado)
      VALUES ($nombre,$correo,$cedula,$hash,'activo')`,
    { nombre: cleanName, correo: cleanEmail, cedula: normalizedCedula, hash }, tx)
    const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
    for (const role of roles) {
      await write('INSERT INTO usuario_rol(usuario_id,rol) VALUES ($id,$role)', { id, role }, tx)
    }
    if (privacy && terms && (!consentimiento || consentimiento.aceptado)) {
      await write('INSERT IGNORE INTO consentimientos(usuario_id,politica_id) VALUES ($id,$privacyId),($id,$termsId)',
        { id, privacyId: privacy.id, termsId: terms.id }, tx)
    }
    await audit(actor, 'usuario_creado', 'usuarios', id, tx)
    const [created] = await select(`SELECT u.id,u.nombre,u.correo,u.cedula,u.estado,u.creado_en,
      (SELECT GROUP_CONCAT(rol ORDER BY rol SEPARATOR ',') FROM usuario_rol WHERE usuario_id=u.id) AS roles
      FROM usuarios u WHERE u.id=$id`, { id }, tx)
    return created
  })
}

export function updateUser(actor, id, { nombre, correo, cedula, roles }) {
  const cleanName = nombre.trim()
  const cleanEmail = correo.trim().toLowerCase()
  const cleanCedula = cedula ? String(cedula).replace(/-/g, '').trim() : null
  return authTransaction(async tx => {
    const [user] = await select("SELECT id FROM usuarios WHERE id=$id AND estado='activo'", { id }, tx)
    if (!user) throw new HttpError(404, 'usuario_no_encontrado', 'Usuario activo no encontrado.')
    const [duplicateEmail] = await select('SELECT id FROM usuarios WHERE lower(correo)=lower($correo) AND id<>$id LIMIT 1',
      { correo: cleanEmail, id }, tx)
    if (duplicateEmail) throw new HttpError(409, 'correo_duplicado', 'Ya existe otra cuenta con ese correo electrónico.')
    if (cleanCedula) {
      const [duplicateCedula] = await select('SELECT id FROM usuarios WHERE cedula=$cedula AND id<>$id LIMIT 1',
        { cedula: cleanCedula, id }, tx)
      if (duplicateCedula) throw new HttpError(409, 'cedula_duplicada', 'Ya existe otra cuenta con esa cédula.')
    }
    if (Array.isArray(roles)) {
      const [current] = await select("SELECT rol FROM usuario_rol WHERE usuario_id=$id AND rol='admin'", { id }, tx)
      if (current && !roles.includes('admin')) await ensureAnotherAdmin(id, tx)
      await write('DELETE FROM usuario_rol WHERE usuario_id=$id', { id }, tx)
      for (const role of roles) {
        await write('INSERT INTO usuario_rol VALUES ($id,$role)', { id, role }, tx)
      }
    }
    await write('UPDATE usuarios SET nombre=$nombre, correo=$correo, cedula=$cedula WHERE id=$id',
      { id, nombre: cleanName, correo: cleanEmail, cedula: cleanCedula }, tx)
    await audit(actor, 'usuario_actualizado', 'usuarios', id, tx)
    const [updated] = await select(`SELECT u.id,u.nombre,u.correo,u.cedula,u.estado,u.creado_en,
      (SELECT GROUP_CONCAT(rol ORDER BY rol SEPARATOR ',') FROM usuario_rol WHERE usuario_id=u.id) AS roles
      FROM usuarios u WHERE u.id=$id`, { id }, tx)
    return updated
  })
}

export function deleteUser(actor, id) {
  if (actor === id) {
    throw new HttpError(409, 'autoeliminacion_prohibida', 'No puedes eliminar tu propia cuenta administrativa.')
  }
  return authTransaction(async tx => {
    const [user] = await select('SELECT id, estado FROM usuarios WHERE id=$id', { id }, tx)
    if (!user) throw new HttpError(404, 'usuario_no_encontrado', 'Usuario no encontrado.')
    const [isAdmin] = await select("SELECT rol FROM usuario_rol WHERE usuario_id=$id AND rol='admin'", { id }, tx)
    if (isAdmin) await ensureAnotherAdmin(id, tx)

    const [hasBus] = await select('SELECT id FROM microbuses WHERE chofer_id=$id LIMIT 1', { id }, tx)
    if (hasBus) throw new HttpError(409, 'usuario_con_microbuses', 'No se puede eliminar este chofer porque tiene microbuses asignados. Reasigna o elimina primero sus unidades.')
    const [hasStudent] = await select('SELECT id FROM estudiantes WHERE encargado_id=$id LIMIT 1', { id }, tx)
    if (hasStudent) throw new HttpError(409, 'usuario_con_estudiantes', 'No se puede eliminar este encargado porque tiene estudiantes vinculados. Reasigna o elimina primero sus estudiantes.')
    const [hasBilling] = await select('SELECT id FROM mensualidades WHERE responsable_id=$id LIMIT 1', { id }, tx)
    if (hasBilling) throw new HttpError(409, 'usuario_con_mensualidades', 'No se puede eliminar este usuario porque tiene mensualidades registradas.')
    const [hasTrips] = await select('SELECT id FROM recorridos WHERE operador_id=$id LIMIT 1', { id }, tx)
    const [hasBoardings] = await select('SELECT id FROM abordajes WHERE registrado_por=$id LIMIT 1', { id }, tx)
    if (hasTrips || hasBoardings) {
      throw new HttpError(409, 'usuario_con_historial', 'No se puede eliminar este chofer porque tiene historial de recorridos o abordajes registrados.')
    }
    const [hasPrivacyReq] = await select('SELECT id FROM solicitudes_baja WHERE titular_id=$id LIMIT 1', { id }, tx)
    if (hasPrivacyReq) {
      throw new HttpError(409, 'usuario_con_solicitudes', 'Este usuario tiene solicitudes Ley 8968 registradas y debe gestionarse mediante el flujo de supresión.')
    }

    for (const table of ['sesiones', 'recuperaciones', 'usuario_rol', 'consentimientos', 'validaciones_tributarias']) {
      await write('DELETE FROM ' + table + ' WHERE usuario_id=$id', { id }, tx)
    }
    await write('DELETE FROM notificaciones WHERE destinatario_id=$id', { id }, tx)
    await write('DELETE FROM custodia_pines WHERE encargado_id=$id', { id }, tx)
    await write('UPDATE ausencias SET avisado_por=NULL WHERE avisado_por=$id', { id }, tx)
    await write('UPDATE ejecuciones_ia SET solicitante_id=NULL WHERE solicitante_id=$id', { id }, tx)
    await write('UPDATE bitacoras SET actor_id=NULL WHERE actor_id=$id', { id }, tx)
    await write('DELETE FROM usuarios WHERE id=$id', { id }, tx)
    await audit(actor, 'usuario_eliminado', 'usuarios', id, tx)
  })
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
