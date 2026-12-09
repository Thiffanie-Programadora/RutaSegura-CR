import bcrypt from 'bcryptjs'
import { initializeDatabase } from './bootstrap.js'
import { sequelize } from './database.js'
import { email, password, string } from '../middlewares/input.js'
import { authTransaction, select, write } from '../models/auth.js'

try {
  const { ADMIN_EMAIL: correo, ADMIN_PASSWORD: clave, ADMIN_NAME: nombre } = process.env
  if (!email(correo) || !password(clave) || !string(1, 120)(nombre)) {
    throw new Error('Configura ADMIN_EMAIL, ADMIN_NAME y ADMIN_PASSWORD (12 a 72 bytes).')
  }
  await initializeDatabase()
  const hash = await bcrypt.hash(clave, 12)
  await authTransaction(async tx => {
    const [row] = await select("SELECT r.usuario_id FROM usuario_rol r JOIN usuarios u ON u.id=r.usuario_id WHERE r.rol='admin' AND u.estado='activo' LIMIT 1", {}, tx)
    if (row) throw new Error('Ya existe un administrador. Usa la API de roles para conceder el rol a otra cuenta.')
    await write("INSERT INTO usuarios(nombre,correo,clave_hash,estado) VALUES ($nombre,$correo,$hash,'activo')",
      { nombre: nombre.trim(), correo: correo.trim(), hash }, tx)
    const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
    await write("INSERT INTO usuario_rol VALUES ($id,'admin')", { id }, tx)
  })
  console.log('Administrador inicial creado.')
} catch (error) {
  console.error('No se pudo crear el administrador:', error.name === 'Error' ? error.message : error.name)
  process.exitCode = 1
} finally {
  await sequelize.close()
}
