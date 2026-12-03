import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const endpoint = 'http://127.0.0.1:8089/v1/chat/completions'
const runtime = fileURLToPath(new URL('../data/ia.local/runtime/llama-server.exe', import.meta.url))
const weights = fileURLToPath(new URL('../data/ia.local/model.gguf', import.meta.url))
const { AI_API_URL, AI_API_KEY, AI_MODEL } = process.env

if (AI_API_URL !== endpoint || !AI_API_KEY || !AI_MODEL || !existsSync(runtime) || !existsSync(weights)) {
  console.error('Revisa la configuración de IA local y los archivos en backend/data/ia.local.')
  process.exitCode = 1
} else {
  const environment = { LLAMA_API_KEY: AI_API_KEY }
  for (const key of ['Path', 'SystemRoot', 'TEMP', 'TMP']) {
    if (process.env[key]) environment[key] = process.env[key]
  }
  const server = spawn(runtime, [
    '-m', weights, '--alias', AI_MODEL, '--host', '127.0.0.1', '--port', '8089',
    '--ctx-size', '2048', '--threads', '6', '--parallel', '1', '--gpu-layers', '0',
    '--no-webui', '--no-slots', '--no-cache-prompt',
  ], { env: environment, stdio: 'inherit' })
  server.once('error', error => {
    console.error('No se pudo iniciar el motor local:', error.code)
    process.exitCode = 1
  })
  server.once('exit', code => { process.exitCode = code ?? 1 })
}
