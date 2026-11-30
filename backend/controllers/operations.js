import { sequelize } from '../config/database.js'

export async function operationsSummary(_request, response) {
  const [[summary]] = await sequelize.query(`
    SELECT (SELECT count(*) FROM rutas) AS rutas,
           (SELECT count(*) FROM microbuses) AS microbuses,
           (SELECT count(*) FROM estudiantes WHERE anonimizado_en IS NULL) AS estudiantes
  `)
  response.json({ resumen: summary })
}
