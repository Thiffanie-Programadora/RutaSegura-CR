import { QueryTypes, Transaction } from 'sequelize'
import { sequelize } from '../config/database.js'

export function select(sql, bind = {}, transaction) {
  return sequelize.query(sql, { bind, transaction, type: QueryTypes.SELECT })
}

export function write(sql, bind, transaction) {
  return sequelize.query(sql, { bind, transaction, type: QueryTypes.UPDATE })
}

export function authTransaction(callback) {
  return sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, callback)
}

export async function findAccount(correo) {
  const [row] = await select(
    "SELECT id, correo, nombre, clave_hash FROM usuarios WHERE correo=$correo AND estado='activo'",
    { correo },
  )
  return row
}

export async function accountRoles(id, transaction) {
  const rows = await select('SELECT rol FROM usuario_rol WHERE usuario_id=$id ORDER BY rol', { id }, transaction)
  return rows.map(row => row.rol)
}

export function currentPolicies(transaction) {
  return select(`
    SELECT id, tipo, version, contenido, publicada_en FROM (
      SELECT id, tipo, version, contenido, publicada_en,
        row_number() OVER (PARTITION BY tipo ORDER BY publicada_en DESC, id DESC) AS posicion
      FROM politicas WHERE publicada_en <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
    ) WHERE posicion=1 ORDER BY tipo
  `, {}, transaction)
}

export async function activeSession({ id, jti, now }) {
  const [user] = await select(`
    SELECT u.id, u.nombre, u.correo FROM sesiones s
    JOIN usuarios u ON u.id=s.usuario_id
    WHERE s.jti=$jti AND s.usuario_id=$id AND s.revocado_en IS NULL
      AND s.vence_en>$now AND u.estado='activo'
  `, { id, jti, now })
  return user
}
