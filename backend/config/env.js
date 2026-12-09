const port = Number(process.env.PORT ?? 3001)
const dbPort = Number(process.env.DB_PORT ?? 3306)

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT debe ser un entero entre 1 y 65535.')
}
if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
  throw new Error('DB_PORT debe ser un entero entre 1 y 65535.')
}

const dbName = (process.env.DB_NAME || 'rutasegura_cr').trim()
if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
  throw new Error('DB_NAME solo puede contener letras, números y guion bajo.')
}

export const dbConfig = {
  host: (process.env.DB_HOST || '127.0.0.1').trim(),
  port: dbPort,
  user: (process.env.DB_USER || 'root').trim(),
  password: process.env.DB_PASSWORD ?? '',
  database: dbName,
}

export const serverPort = port
