import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit, confirmPassword } from './accounts.js'

export async function personalData(user, { clave }) {
  const hash = await confirmPassword(user.id, clave)
  const id = user.id
  return authTransaction(async tx => {
    const [perfil] = await select(`SELECT id,nombre,correo,cedula,creado_en FROM usuarios
      WHERE id=$id AND estado='activo' AND clave_hash=$hash`, { id, hash }, tx)
    if (!perfil) throw new HttpError(409, 'cuenta_actualizada', 'Vuelve a confirmar tu identidad.')
    const consentimientos = await select(`SELECT p.tipo,p.version,c.aceptado_en FROM consentimientos c
      JOIN politicas p ON p.id=c.politica_id WHERE c.usuario_id=$id ORDER BY c.aceptado_en`, { id }, tx)
    const estudiantes = await select('SELECT id,nombre,institucion_id FROM estudiantes WHERE encargado_id=$id', { id }, tx)
    const mensualidades = await select(`SELECT id,estudiante_id,periodo,monto_centimos,estado FROM estado_mensualidades
      WHERE responsable_id=$id ORDER BY periodo DESC`, { id }, tx)
    await audit(id, 'datos_propios_consultados', 'usuarios', id, tx)
    return { perfil, consentimientos, estudiantes, mensualidades }
  })
}

export async function changeName(user, { nombre, clave }) {
  const hash = await confirmPassword(user.id, clave)
  const id = user.id
  return authTransaction(async tx => {
    const [account] = await select("SELECT id FROM usuarios WHERE id=$id AND estado='activo' AND clave_hash=$hash", { id, hash }, tx)
    if (!account) throw new HttpError(409, 'cuenta_actualizada', 'Vuelve a confirmar tu identidad.')
    await write('UPDATE usuarios SET nombre=$nombre WHERE id=$id', { id, nombre: nombre.trim() }, tx)
    await audit(id, 'perfil_actualizado', 'usuarios', id, tx)
  })
}
