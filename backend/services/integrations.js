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
    await write(`INSERT INTO tasas_referencia (fecha,tasa_millonimos,consultado_en) VALUES ($fecha,$tasa,$consultado)
      ON DUPLICATE KEY UPDATE tasa_millonimos=VALUES(tasa_millonimos), consultado_en=VALUES(consultado_en)`, {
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

export async function latestHaciendaRate() {
  const [row] = await select('SELECT * FROM tipos_cambio ORDER BY fecha DESC LIMIT 1')
  return row ? {
    fecha: row.fecha,
    compra: row.compra_millonimos / 1_000_000,
    venta: row.venta_millonimos / 1_000_000,
    fuente: 'Ministerio de Hacienda CR (BCCR)',
    consultadoEn: row.consultado_en,
  } : null
}

export async function refreshHaciendaRate(fetcher = fetch) {
  const started = Date.now()
  let failure
  try {
    const data = await requestJson('https://api.hacienda.go.cr/indicadores/tc/dolar', {}, 6000, fetcher)
    const compra = Number(data?.compra?.valor)
    const venta = Number(data?.venta?.valor)
    const rawDate = String(data?.venta?.fecha || data?.compra?.fecha || '').slice(0, 10)
    const fecha = date(rawDate) ? rawDate : new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
    const compraM = Math.round(compra * 1_000_000)
    const ventaM = Math.round(venta * 1_000_000)
    if (!Number.isSafeInteger(compraM) || !Number.isSafeInteger(ventaM) || compraM <= 0 || ventaM < compraM) {
      throw new Error('Tipo de cambio de Hacienda inválido')
    }
    await write(`INSERT INTO tipos_cambio(fecha,compra_millonimos,venta_millonimos,consultado_en)
      VALUES ($fecha,$compra,$venta,$consultado)
      ON DUPLICATE KEY UPDATE compra_millonimos=VALUES(compra_millonimos),
        venta_millonimos=VALUES(venta_millonimos), consultado_en=VALUES(consultado_en)`, {
      fecha, compra: compraM, venta: ventaM, consultado: new Date().toISOString(),
    })
  } catch (error) {
    failure = error
  }
  await logIntegration('hacienda', 'tipo_cambio_dolar', started, failure)
  if (failure) {
    const cached = await latestHaciendaRate()
    if (cached) return cached
    throw new HttpError(502, 'hacienda_no_disponible', 'No se pudo consultar el tipo de cambio en Ministerio de Hacienda.')
  }
  return latestHaciendaRate()
}

export async function lookupHaciendaTaxpayer(rawId, fetcher = fetch) {
  const clean = String(rawId ?? '').replace(/[^0-9]/g, '')
  if (!/^[1-9][0-9]{8,11}$/.test(clean)) {
    throw new HttpError(400, 'identificacion_invalida', 'Ingresa una cédula o identificación costarricense válida (9 a 12 dígitos).')
  }
  const started = Date.now()
  let failure
  let payload
  try {
    const url = 'https://api.hacienda.go.cr/fe/ae?identificacion=' + encodeURIComponent(clean)
    payload = await requestJson(url, {}, 6000, fetcher)
  } catch (error) {
    failure = error
  }
  await logIntegration('hacienda', 'consulta_contribuyente', started, failure)
  if (failure) {
    throw new HttpError(502, 'hacienda_no_disponible', 'No se pudo consultar al contribuyente en Ministerio de Hacienda.')
  }
  return {
    identificacion: clean,
    nombre: payload?.nombre || 'No registrado',
    tipoIdentificacion: payload?.tipoIdentificacion || '—',
    regimen: payload?.regimen?.descripcion || '—',
    situacion: {
      estado: payload?.situacion?.estado || '—',
      moroso: payload?.situacion?.moroso || '—',
      omiso: payload?.situacion?.omiso || '—',
      administracionTributaria: payload?.situacion?.administracionTributaria || '—',
    },
    actividades: Array.isArray(payload?.actividades)
      ? payload.actividades.slice(0, 5).map(item => ({
          codigo: item.codigo,
          descripcion: item.descripcion,
          estado: item.estado,
        }))
      : [],
    consultadoEn: new Date().toISOString(),
  }
}

export function listIntegrationLogs() {
  return select(`SELECT id, integracion, operacion, iniciado_en, duracion_ms, estado, codigo_error
    FROM ejecuciones_integracion ORDER BY id DESC LIMIT 30`)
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
