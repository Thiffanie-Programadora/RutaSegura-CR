import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { UniqueConstraintError } from 'sequelize'
import { HttpError } from '../middlewares/errors.js'
import { accountRoles, authTransaction, currentPolicies, findAccount, select, write } from '../models/auth.js'

const issuer = 'rutasegura-cr'
const audience = 'rutasegura-api'
const duration = 1800
const dummyHash = bcrypt.hashSync('comparacion-interna', 12)

export function jwtSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new HttpError(503, 'sesion_no_disponible', 'El servicio de sesión no está disponible.')
  }
  return secret
}

export function nowInSeconds() {
  return Math.floor(Date.now() / 1000)
}

export async function registerGuardian({ nombre, correo, cedula, clave, consentimiento }) {
  const hash = await bcrypt.hash(clave, 12)
  try {
    return await authTransaction(async transaction => {
      const policies = await currentPolicies(transaction)
      const privacy = policies.find(policy => policy.tipo === 'privacidad')
      const terms = policies.find(policy => policy.tipo === 'terminos')
      if (!privacy || !terms) {
        throw new HttpError(503, 'politicas_no_disponibles', 'El registro estará disponible cuando se publiquen ambos documentos.')
      }
      if (privacy.id !== consentimiento.privacidadId || terms.id !== consentimiento.terminosId) {
        throw new HttpError(409, 'politicas_actualizadas', 'Revisa y acepta las versiones vigentes de ambos documentos.')
      }

      await write(`
        INSERT INTO usuarios(nombre,correo,cedula,clave_hash,estado)
        VALUES ($nombre,$correo,$cedula,$hash,'activo')
      `, { nombre, correo, cedula, hash }, transaction)
      const [{ id }] = await select('SELECT last_insert_rowid() AS id', {}, transaction)
      await write("INSERT INTO usuario_rol(usuario_id,rol) VALUES ($id,'encargado')", { id }, transaction)
      await write(`
        INSERT INTO consentimientos(usuario_id,politica_id) VALUES ($id,$privacyId),($id,$termsId)
      `, { id, privacyId: privacy.id, termsId: terms.id }, transaction)

      return { id, nombre, correo, roles: ['encargado'] }
    })
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw new HttpError(409, 'registro_no_disponible', 'No se pudo completar el registro con esos datos.')
    }
    throw error
  }
}

function rejectedLogin() {
  return new HttpError(401, 'credenciales_invalidas', 'El correo o la contraseña no son válidos.')
}

export async function login({ correo, clave }) {
  const secret = jwtSecret()
  const account = await findAccount(correo)
  const matches = await bcrypt.compare(clave, account?.clave_hash ?? dummyHash)
  if (!account || !matches) throw rejectedLogin()

  const { id, nombre, clave_hash: hash } = account
  return authTransaction(async transaction => {
    const [active] = await select(
      "SELECT id FROM usuarios WHERE id=$id AND estado='activo' AND clave_hash=$hash",
      { id, hash }, transaction,
    )
    if (!active) throw rejectedLogin()
    const roles = await accountRoles(id, transaction)
    if (!roles.length) throw rejectedLogin()
    const jti = randomUUID()
    const iat = nowInSeconds()
    const token = jwt.sign({ iat, roles }, secret, {
      algorithm: 'HS256', issuer, audience, subject: String(id), jwtid: jti, expiresIn: duration,
    })
    await write('INSERT INTO sesiones(jti,usuario_id,emitido_en) VALUES ($jti,$id,$iat)', { jti, id, iat }, transaction)
    return { token, tipo: 'Bearer', expiraEn: duration, usuario: { id, nombre, correo: account.correo, roles } }
  })
}

export function verifyToken(token) {
  const secret = jwtSecret()
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'], issuer, audience })
    if (typeof payload !== 'object' || typeof payload.sub !== 'string' || !/^[1-9]\d*$/.test(payload.sub) ||
        !Number.isSafeInteger(Number(payload.sub)) || typeof payload.jti !== 'string' ||
        !Number.isInteger(payload.iat) || payload.exp - payload.iat !== duration) return null
    return { id: Number(payload.sub), jti: payload.jti }
  } catch {
    return null
  }
}

export async function revokeSession({ id, jti }) {
  await write(
    'UPDATE sesiones SET revocado_en=$now WHERE jti=$jti AND usuario_id=$id AND revocado_en IS NULL',
    { now: nowInSeconds(), id, jti },
  )
}
