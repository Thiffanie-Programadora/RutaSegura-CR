import { initializeDatabase } from './bootstrap.js'
import { databasePath } from './env.js'

try {
  initializeDatabase({ demo: process.argv.includes('--demo') })
  console.log(`Base SQLite lista en ${databasePath}`)
} catch (error) {
  console.error('No se pudo inicializar la base SQLite:', error.message)
  process.exitCode = 1
}
