import { readdirSync, readFileSync } from 'node:fs'
import mysql from 'mysql2/promise'
import { dbConfig } from './env.js'

const migrationsDirectory = new URL('../../database/mysql/', import.meta.url)

function listMigrations() {
  const files = readdirSync(migrationsDirectory)
    .filter(file => /^\d{3}-[a-z0-9-]+\.sql$/.test(file))
    .sort()
  if (!files.length || files.some((file, index) => Number(file.slice(0, 3)) !== index + 1)) {
    throw new Error('Las migraciones MySQL deben estar numeradas consecutivamente desde 001.')
  }
  return files
}

export async function initializeDatabase({ demo = false } = {}) {
  const migrations = listMigrations()
  const dbName = (process.env.DB_NAME || dbConfig.database).trim()
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error('DB_NAME solo puede contener letras, números y guion bajo.')
  }

  const connection = await mysql.createConnection({
    host: (process.env.DB_HOST || dbConfig.host).trim(),
    port: Number(process.env.DB_PORT || dbConfig.port),
    user: (process.env.DB_USER || dbConfig.user).trim(),
    password: process.env.DB_PASSWORD ?? dbConfig.password,
    multipleStatements: true,
    allowPublicKeyRetrieval: true,
  })

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    )
    await connection.changeUser({ database: dbName })
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INT PRIMARY KEY,
        filename VARCHAR(120) NOT NULL,
        applied_at VARCHAR(30) NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `)

    const [appliedRows] = await connection.query('SELECT version FROM schema_migrations ORDER BY version')
    const applied = new Set(appliedRows.map(row => Number(row.version)))

    if (applied.size > 0 && demo) {
      throw new Error('Los datos demo requieren una base MySQL nueva. Elige otro DB_NAME.')
    }

    for (const file of migrations) {
      const version = Number(file.slice(0, 3))
      if (applied.has(version)) continue
      const sql = readFileSync(new URL(file, migrationsDirectory), 'utf8')
      if (sql.includes('-- @stmt')) {
        const blocks = sql.split('-- @stmt').map(chunk => chunk.trim()).filter(Boolean)
        for (const block of blocks) {
          await connection.query(block)
        }
      } else {
        await connection.query(sql)
      }
      await connection.query(
        'INSERT INTO schema_migrations (version, filename, applied_at) VALUES (?, ?, ?)',
        [version, file, new Date().toISOString()],
      )
    }

    if (demo) {
      const seedSql = readFileSync(new URL('../../database/mysql/seed.sql', import.meta.url), 'utf8')
      await connection.query(seedSql)
    }
  } finally {
    await connection.end()
  }
}
