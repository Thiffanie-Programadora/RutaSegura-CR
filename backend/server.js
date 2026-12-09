import { app } from './app.js'
import { initializeDatabase } from './config/bootstrap.js'
import { sequelize } from './config/database.js'
import { serverPort } from './config/env.js'

try {
  await initializeDatabase()
  await sequelize.authenticate()
  const server = app.listen(serverPort, '127.0.0.1', () => {
    console.log(`RutaSegura CR: http://127.0.0.1:${serverPort}/api/health`)
  })
  server.once('error', async (error) => {
    console.error('No se pudo abrir el puerto del backend:', error.message)
    process.exitCode = 1
    await sequelize.close()
  })
} catch (error) {
  console.error('No se pudo iniciar el backend:', error.message)
  process.exitCode = 1
  await sequelize.close()
}
