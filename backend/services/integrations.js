import { HttpError } from '../middlewares/errors.js'
import { date } from '../middlewares/input.js'
import { select, write } from '../models/auth.js'

export async function requestJson(url, options, timeout, fetcher = fetch) {
  const result = await fetcher(url, { ...options, signal: AbortSignal.timeout(timeout), redirect: 'error' })
  if (!result.ok) throw new Error('Respuesta externa inválida')
  return result.json()
}

export async function logIntegration(integracion, operacion, started, error) {
  await write(`INSERT INTO ejecuciones_integracion(integracion,operacion,iniciado_en,duracion_ms,estado,codigo_error)
    VALUES ($integracion,$operacion,$inicio,$duracion,$estado,$codigo)`, {
    integracion, operacion, inicio: new Date(started).toISOString(), duracion: Date.now() - started,
    estado: error ? (error.name === 'TimeoutError' ? 'timeout' : 'error') : 'ok',
    codigo: error ? 'respuesta_no_disponible' : null,
  })
}

export async function refreshExchangeRate(fetcher = fetch) {
  const started = Date.now()
  let failure
  try {
    const row = await requestJson('https://api.frankfurter.dev/v2/rate/USD/CRC', {}, 5000, fetcher)
    const tasa = Math.round(row?.rate * 1_000_000)
    if (!date(row?.date) || row.base !== 'USD' || row.quote !== 'CRC' ||
        typeof row.rate !== 'number' || !Number.isSafeInteger(tasa) || tasa <= 0) throw new Error('Tasa inválida')
    await write(`INSERT INTO tasas_referencia VALUES ($fecha,$tasa,$consultado)
      ON CONFLICT(fecha) DO UPDATE SET tasa_millonimos=excluded.tasa_millonimos, consultado_en=excluded.consultado_en`, {
      fecha: row.date, tasa, consultado: new Date().toISOString(),
    })
  } catch (error) {
    failure = error
  }
  await logIntegration('frankfurter', 'usd_crc', started, failure)
  if (failure) throw new HttpError(502, 'tipo_cambio_no_disponible', 'No se pudo actualizar el tipo de cambio.')
  return latestExchangeRate()
}

export async function latestExchangeRate() {
  const [rate] = await select('SELECT * FROM tasas_referencia ORDER BY fecha DESC LIMIT 1')
  return rate ? {
    fecha: rate.fecha, base: 'USD', moneda: 'CRC', referencia: rate.tasa_millonimos / 1_000_000,
    fuente: 'Frankfurter', consultadoEn: rate.consultado_en,
  } : null
}

export async function sendMail(message, fetcher = fetch) {
  if (!process.env.MAIL_WEBHOOK_URL || !process.env.MAIL_WEBHOOK_SECRET) {
    throw new HttpError(503, 'correo_no_disponible', 'El servicio de correo no está configurado.')
  }
  const started = Date.now()
  let failure
  try {
    const response = await fetcher(process.env.MAIL_WEBHOOK_URL, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.MAIL_WEBHOOK_SECRET },
      body: JSON.stringify(message),
    })
    if (!response.ok) throw new Error('Correo rechazado')
  } catch (error) {
    failure = error
  }
  await logIntegration('smtp', message.tipo, started, failure)
  if (failure) throw new HttpError(502, 'correo_no_disponible', 'No se pudo entregar el correo.')
}
