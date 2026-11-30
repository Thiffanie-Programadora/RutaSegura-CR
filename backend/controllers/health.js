import { sequelize } from '../config/database.js'

export async function getHealth(_request, response) {
  try {
    await sequelize.query('SELECT id FROM usuarios LIMIT 1')
    response.json({ estado: 'ok', baseDeDatos: 'disponible' })
  } catch {
    response.status(503).json({ estado: 'degradado', baseDeDatos: 'no_disponible' })
  }
}
