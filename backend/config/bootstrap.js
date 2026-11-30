import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { databasePath } from './env.js'

function readBootstrap(file) {
  const script = readFileSync(new URL(`../../database/${file}`, import.meta.url), 'utf8')
  const start = /^(?:\s*--[^\n]*\n)*\s*PRAGMA foreign_keys = ON;\s*BEGIN IMMEDIATE;/i
  const end = /COMMIT;\s*$/i
  if (!start.test(script) || !end.test(script)) {
    throw new Error(`Formato de inicialización inesperado en ${file}.`)
  }
  return script.replace(start, '').replace(end, '')
}

export function initializeDatabase({ demo = false } = {}) {
  mkdirSync(dirname(databasePath), { recursive: true })
  const db = new DatabaseSync(databasePath)

  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;')
    try {
      const { user_version: version } = db.prepare('PRAGMA user_version').get()
      if (version !== 0 && version !== 1) {
        throw new Error(`Versión de esquema no compatible: ${version}.`)
      }

      if (version === 1 && demo) {
        throw new Error('Los datos demo requieren un archivo nuevo. Elige otra ruta con DATABASE_PATH.')
      }

      if (version === 0) {
        db.exec(readBootstrap('schema.sql'))
        if (demo) db.exec(readBootstrap('seed.sql'))
        db.exec('PRAGMA user_version = 1')
      }
      db.exec(`
        INSERT OR IGNORE INTO roles(codigo,nombre) VALUES
          ('admin','Administrador'), ('chofer','Chofer / Asistente'),
          ('encargado','Padre / Encargado'), ('auditor','Auditor')
      `)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  } finally {
    db.close()
  }
}
