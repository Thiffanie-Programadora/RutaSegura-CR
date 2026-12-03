import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { databasePath } from './env.js'

const migrationsDirectory = new URL('../../database/migrations/', import.meta.url)

function listMigrations() {
  const files = readdirSync(migrationsDirectory).filter(file => file.endsWith('.sql')).sort()
  if (!files.length || files.some((file, index) => {
    const match = /^(\d{3})-[a-z0-9-]+\.sql$/.exec(file)
    return !match || Number(match[1]) !== index + 1
  })) {
    throw new Error('Las migraciones SQL deben estar numeradas consecutivamente desde 001.')
  }
  return files
}

function loadDemo(db) {
  const script = readFileSync(new URL('../../database/seed.sql', import.meta.url), 'utf8')
  const start = /^(?:\s*--[^\n]*\n)*\s*PRAGMA foreign_keys = ON;\s*BEGIN IMMEDIATE;/i
  const end = /COMMIT;\s*$/i
  if (!start.test(script) || !end.test(script)) {
    throw new Error('Formato de inicialización inesperado en seed.sql.')
  }
  db.exec(script.replace(start, '').replace(end, ''))
}

export function initializeDatabase({ demo = false } = {}) {
  const migrations = listMigrations()
  mkdirSync(dirname(databasePath), { recursive: true })
  const db = new DatabaseSync(databasePath)

  try {
    // Table rebuilds preserve row IDs and may temporarily leave inbound references unresolved.
    db.exec('PRAGMA foreign_keys = OFF; PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE;')
    try {
      const { user_version: version } = db.prepare('PRAGMA user_version').get()
      if (version < 0 || version > migrations.length) {
        throw new Error(`Versión de esquema no compatible: ${version}.`)
      }

      if (version !== 0 && demo) {
        throw new Error('Los datos demo requieren un archivo nuevo. Elige otra ruta con DATABASE_PATH.')
      }

      for (const file of migrations.slice(version)) {
        db.exec(readFileSync(new URL(file, migrationsDirectory), 'utf8'))
      }
      if (demo) loadDemo(db)
      db.exec(`PRAGMA user_version = ${migrations.length}`)
      db.exec(`
        INSERT OR IGNORE INTO roles(codigo,nombre) VALUES
          ('admin','Administrador'), ('chofer','Chofer / Asistente'),
          ('encargado','Padre / Encargado'), ('auditor','Auditor')
      `)
      if (db.prepare('PRAGMA foreign_key_check').get()) {
        throw new Error('La migración dejó referencias inválidas en la base de datos.')
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  } finally {
    db.close()
  }
}
