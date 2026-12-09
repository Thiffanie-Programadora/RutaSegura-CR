import { initializeDatabase } from './bootstrap.js'
import { dbConfig } from './env.js'

try {
  await initializeDatabase({ demo: process.argv.includes('--demo') })
  console.log(`Base MySQL lista en ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`)
} catch (error) {
  console.error('No se pudo inicializar la base MySQL:', error.message)
  process.exitCode = 1
}
