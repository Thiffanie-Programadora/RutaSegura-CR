import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit } from './accounts.js'
import {
  buildRoadPolylineForStops,
  geocodePlaceCR,
  planRouteWithStops,
  replaceRouteStopsBatch,
} from './route-planner.js'

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions'
const EXCHANGE_TTL_MS = 60 * 60 * 1000
const MEMORY_WINDOW = 8
const MEMORY_TRIGGER = 14

let cachedExchange = null

const nowIso = () => new Date().toISOString()

function getPricingConfig() {
  const inputPer1M = Number(process.env.OPENAI_INPUT_PRICE_PER_1M ?? 2.5)
  const outputPer1M = Number(process.env.OPENAI_OUTPUT_PRICE_PER_1M ?? 10.0)
  return {
    model: (process.env.OPENAI_VISION_MODEL || 'gpt-4o').trim(),
    inputPer1M: Number.isFinite(inputPer1M) && inputPer1M >= 0 ? inputPer1M : 2.5,
    outputPer1M: Number.isFinite(outputPer1M) && outputPer1M >= 0 ? outputPer1M : 10.0,
  }
}

export async function getUsdToCrcRate() {
  const fallback = Number(process.env.EXCHANGE_FALLBACK_CRC ?? 515)
  const safeFallback = Number.isFinite(fallback) && fallback > 0 ? fallback : 515
  const now = Date.now()

  if (cachedExchange && (now - cachedExchange.fetchedAt) < EXCHANGE_TTL_MS) {
    return { ...cachedExchange, cached: true }
  }

  const url = (process.env.EXCHANGE_API_URL || 'https://api.hacienda.go.cr/indicadores/tc/dolar').trim()
  if (url) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'RutaSeguraCR/1.0' },
      })
      if (response.ok) {
        const data = await response.json()
        const rawRate = Number(
          data?.venta?.valor
          ?? data?.compra?.valor
          ?? data?.rates?.CRC
          ?? data?.conversion_rates?.CRC
          ?? data?.CRC
          ?? data?.crc
          ?? data?.rate,
        )
        if (Number.isFinite(rawRate) && rawRate > 100 && rawRate < 2000) {
          cachedExchange = {
            rate: Number(rawRate.toFixed(4)),
            source: url,
            fetchedAt: now,
            updatedAt: nowIso(),
          }
          return { ...cachedExchange, cached: false }
        }
      }
    } catch {
      // Fallback to MySQL cache or configured EXCHANGE_FALLBACK_CRC
    } finally {
      clearTimeout(timer)
    }
  }

  try {
    const [row] = await select('SELECT referencia, obtenido_en FROM tipos_cambio ORDER BY id DESC LIMIT 1')
    const dbRate = Number(row?.referencia)
    if (Number.isFinite(dbRate) && dbRate > 100 && dbRate < 2000) {
      cachedExchange = {
        rate: Number(dbRate.toFixed(4)),
        source: 'cache_mysql',
        fetchedAt: now,
        updatedAt: row.obtenido_en || nowIso(),
      }
      return { ...cachedExchange, cached: true }
    }
  } catch {
    // Ignore DB fallback error
  }

  cachedExchange = {
    rate: Number(safeFallback.toFixed(4)),
    source: 'respaldo_env',
    fetchedAt: now,
    updatedAt: nowIso(),
  }
  return { ...cachedExchange, cached: false }
}

export function computeUsageCost(inputTokens, outputTokens, crcRate) {
  const { inputPer1M, outputPer1M } = getPricingConfig()
  const inp = Math.max(0, Math.trunc(Number(inputTokens) || 0))
  const out = Math.max(0, Math.trunc(Number(outputTokens) || 0))
  const total = inp + out
  const costoUsd = (inp / 1_000_000) * inputPer1M + (out / 1_000_000) * outputPer1M
  const costoCrc = costoUsd * Number(crcRate || 515)
  return {
    tokens_entrada: inp,
    tokens_salida: out,
    tokens_total: total,
    costo_usd: Number(costoUsd.toFixed(6)),
    costo_crc: Number(costoCrc.toFixed(2)),
  }
}

async function assertRouteAccess(user, routeId) {
  const isAdmin = user.roles.includes('admin')
  const [route] = await select(`SELECT r.id, r.codigo, r.nombre, r.jornada, m.placa, m.chofer_id
    FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
    WHERE r.id=$id LIMIT 1`, { id: routeId })
  if (!route) throw new HttpError(404, 'recurso_no_encontrado', 'Ruta no encontrada.')
  if (!isAdmin && route.chofer_id !== user.id) {
    throw new HttpError(403, 'acceso_denegado', 'No tienes permiso para modificar las paradas de esta ruta.')
  }
  return route
}

async function ensureSession(userId, routeId) {
  const [existing] = await select(
    'SELECT * FROM chat_paradas_sesiones WHERE usuario_id=$userId AND ruta_id=$routeId LIMIT 1',
    { userId, routeId },
  )
  if (existing) return existing
  const stamp = nowIso()
  await write(`INSERT INTO chat_paradas_sesiones(usuario_id,ruta_id,creado_en,actualizado_en)
    VALUES ($userId,$routeId,$stamp,$stamp)`, { userId, routeId, stamp })
  const [created] = await select(
    'SELECT * FROM chat_paradas_sesiones WHERE usuario_id=$userId AND ruta_id=$routeId LIMIT 1',
    { userId, routeId },
  )
  return created
}

async function recordUserStopModification(userId, routeId, accion, detalle) {
  await write(`INSERT INTO paradas_modificaciones_usuario(usuario_id,ruta_id,accion,detalle_json,creado_en)
    VALUES ($userId,$routeId,$accion,$detalle,$stamp)`,
  {
    userId,
    routeId,
    accion,
    detalle: JSON.stringify(detalle).slice(0, 4000),
    stamp: nowIso(),
  })
}

async function getCurrentStops(routeId) {
  return select(
    'SELECT orden, nombre, latitud, longitud FROM paradas WHERE ruta_id=$routeId ORDER BY orden ASC LIMIT 200',
    { routeId },
  )
}

async function callOpenAI(messages, tools = null, apiKey = process.env.OPENAI_API_KEY) {
  const key = String(apiKey || '').trim()
  if (!key) {
    throw new HttpError(
      503,
      'openai_no_configurado',
      'Falta configurar OPENAI_API_KEY en backend/.env para usar el chat con OpenAI (gpt-4o).',
    )
  }
  const { model } = getPricingConfig()
  const controller = new AbortController()
  const timeoutMs = Math.max(8000, Number(process.env.OPENAI_TIMEOUT_MS || 35000))
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const body = {
      model,
      messages,
      temperature: 0.2,
      ...(tools?.length ? { tools, tool_choice: 'auto' } : {}),
    }
    const response = await fetch(OPENAI_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
    })

    const data = await response.json().catch(() => null)
    if (!response.ok) {
      const apiMsg = data?.error?.message || `Error HTTP ${response.status} de OpenAI`
      throw new HttpError(502, 'openai_error', `OpenAI rechazó la solicitud: ${apiMsg}`)
    }
    const choice = data?.choices?.[0]
    if (!choice?.message) {
      throw new HttpError(502, 'openai_error', 'Respuesta vacía del modelo de OpenAI.')
    }
    return {
      message: choice.message,
      model: data.model || model,
      usage: {
        prompt_tokens: Number(data?.usage?.prompt_tokens ?? 0),
        completion_tokens: Number(data?.usage?.completion_tokens ?? 0),
        total_tokens: Number(data?.usage?.total_tokens ?? 0),
      },
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (error?.name === 'AbortError') {
      throw new HttpError(504, 'openai_timeout', 'OpenAI tardó demasiado en responder. Inténtalo de nuevo.')
    }
    throw new HttpError(502, 'openai_error', 'No se pudo conectar con la API de OpenAI.')
  } finally {
    clearTimeout(timer)
  }
}

const STOP_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'listar_paradas',
      description: 'Lista las paradas actuales de la ruta seleccionada con su número de orden, nombre y coordenadas GPS.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cambiar_parada',
      description: 'Modifica el nombre y/o reubica una parada existente en Costa Rica. Si el usuario indica un lugar (ej. Parque Central de Desamparados), pásalo en nuevo_lugar para geocodificarlo automáticamente.',
      parameters: {
        type: 'object',
        properties: {
          orden: { type: 'integer', minimum: 1, maximum: 200, description: 'Número de orden de la parada a modificar.' },
          nuevo_nombre: { type: 'string', description: 'Nuevo nombre legible de la parada.' },
          nuevo_lugar: { type: 'string', description: 'Nombre o dirección del nuevo lugar en Costa Rica para reubicar la parada en el mapa.' },
          latitud: { type: 'number', description: 'Latitud GPS opcional si se conoce exactamente.' },
          longitud: { type: 'number', description: 'Longitud GPS opcional si se conoce exactamente.' },
        },
        required: ['orden'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'agregar_parada',
      description: 'Agrega una nueva parada a la ruta en la posición indicada (o al final) y la ubica en Costa Rica.',
      parameters: {
        type: 'object',
        properties: {
          nombre: { type: 'string', description: 'Nombre visible de la nueva parada.' },
          lugar: { type: 'string', description: 'Lugar o dirección en Costa Rica para ubicar la parada con GPS.' },
          posicion: { type: 'integer', minimum: 1, maximum: 200, description: 'Posición deseada (1 = inicio). Si se omite, se agrega antes del destino o al final.' },
          latitud: { type: 'number', description: 'Latitud GPS opcional.' },
          longitud: { type: 'number', description: 'Longitud GPS opcional.' },
        },
        required: ['nombre'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'preparar_eliminacion_parada',
      description: 'Paso OBLIGATORIO antes de borrar una parada. Verifica la parada y registra la solicitud pendiente para pedir confirmación explícita al usuario.',
      parameters: {
        type: 'object',
        properties: {
          orden: { type: 'integer', minimum: 1, maximum: 200, description: 'Número de orden de la parada que el usuario desea eliminar.' },
        },
        required: ['orden'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'eliminar_parada',
      description: 'Elimina definitivamente una parada SOLO después de que el usuario haya confirmado explícitamente la eliminación en un mensaje posterior.',
      parameters: {
        type: 'object',
        properties: {
          orden: { type: 'integer', minimum: 1, maximum: 200, description: 'Número de orden de la parada a eliminar.' },
          confirmado: { type: 'boolean', description: 'Debe ser true únicamente si el usuario ya confirmó explícitamente.' },
        },
        required: ['orden', 'confirmado'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'regenerar_paradas',
      description: 'Regenera automáticamente las paradas de la ruta siguiendo carreteras reales de Costa Rica y zonas reconocidas seguras. Usa origen/destino nuevos o mantiene los extremos actuales si no se especifican.',
      parameters: {
        type: 'object',
        properties: {
          origen: { type: 'string', description: 'Nuevo punto de inicio opcional en Costa Rica.' },
          destino: { type: 'string', description: 'Nuevo punto de destino opcional en Costa Rica.' },
          cantidad: { type: 'integer', minimum: 2, maximum: 8, description: 'Cantidad deseada de paradas (opcional; si se omite se adapta automáticamente a la distancia).' },
        },
        additionalProperties: false,
      },
    },
  },
]

async function executeStopTool(toolName, args, ctx) {
  const { user, route, session } = ctx
  const routeId = route.id

  if (toolName === 'listar_paradas') {
    const stops = await getCurrentStops(routeId)
    return {
      ok: true,
      ruta: route.nombre,
      total: stops.length,
      paradas: stops,
    }
  }

  if (toolName === 'cambiar_parada') {
    const orden = Math.trunc(Number(args.orden))
    const stops = await getCurrentStops(routeId)
    const target = stops.find(s => Number(s.orden) === orden)
    if (!target) {
      return { ok: false, error: `No existe la parada #${orden} en la ruta «${route.nombre}».` }
    }

    let latitud = Number.isFinite(args.latitud) ? Number(args.latitud) : (target.latitud != null ? Number(target.latitud) : null)
    let longitud = Number.isFinite(args.longitud) ? Number(args.longitud) : (target.longitud != null ? Number(target.longitud) : null)
    let nombre = String(args.nuevo_nombre || '').trim()

    if (args.nuevo_lugar && (!Number.isFinite(args.latitud) || !Number.isFinite(args.longitud))) {
      const geo = await geocodePlaceCR(args.nuevo_lugar)
      if (!geo) {
        return { ok: false, error: `No se pudo ubicar «${args.nuevo_lugar}» en Costa Rica. Indica una referencia más precisa.` }
      }
      latitud = Number(geo.lat.toFixed(6))
      longitud = Number(geo.lng.toFixed(6))
      if (!nombre) nombre = geo.label
    }
    if (!nombre) nombre = target.nombre
    nombre = nombre.slice(0, 120)

    await write(
      'UPDATE paradas SET nombre=$nombre, latitud=$latitud, longitud=$longitud WHERE ruta_id=$routeId AND orden=$orden',
      { nombre, latitud, longitud, routeId, orden },
    )
    await audit(user.id, 'parada_editada_ia', 'paradas', `${routeId}:${orden}`)
    await recordUserStopModification(user.id, routeId, 'cambiar_parada', { orden, anterior: target, nuevo: { nombre, latitud, longitud } })
    ctx.mutated = true
    ctx.toolSummaries.push(`Parada #${orden} actualizada a «${nombre}»`)
    return { ok: true, parada: { orden, nombre, latitud, longitud } }
  }

  if (toolName === 'agregar_parada') {
    const stops = await getCurrentStops(routeId)
    let latitud = Number.isFinite(args.latitud) ? Number(args.latitud) : null
    let longitud = Number.isFinite(args.longitud) ? Number(args.longitud) : null
    const placeQuery = String(args.lugar || args.nombre || '').trim()

    if ((latitud == null || longitud == null) && placeQuery) {
      const geo = await geocodePlaceCR(placeQuery)
      if (geo) {
        latitud = Number(geo.lat.toFixed(6))
        longitud = Number(geo.lng.toFixed(6))
      }
    }

    const nombre = String(args.nombre || placeQuery || 'Nueva parada').trim().slice(0, 120)
    const defaultPos = stops.length >= 2 ? stops.length : stops.length + 1
    const insertAt = Number.isFinite(args.posicion)
      ? Math.max(1, Math.min(stops.length + 1, Math.trunc(Number(args.posicion))))
      : defaultPos

    const nextList = [...stops]
    nextList.splice(insertAt - 1, 0, { nombre, latitud, longitud })
    const reindexed = nextList.map((s, idx) => ({
      orden: idx + 1,
      nombre: String(s.nombre).trim().slice(0, 120),
      latitud: s.latitud != null ? Number(s.latitud) : null,
      longitud: s.longitud != null ? Number(s.longitud) : null,
    }))

    await authTransaction(async tx => {
      // Shift temporary high orders to avoid PK collision on (ruta_id, orden)
      await write('UPDATE paradas SET orden = orden + 1000 WHERE ruta_id=$routeId', { routeId }, tx)
      await write('DELETE FROM paradas WHERE ruta_id=$routeId', { routeId }, tx)
      for (const item of reindexed) {
        await write(`INSERT INTO paradas (ruta_id, orden, nombre, latitud, longitud)
          VALUES ($routeId, $orden, $nombre, $latitud, $longitud)`, { routeId, ...item }, tx)
      }
      await write('UPDATE asignaciones SET orden_parada = orden_parada + 1 WHERE ruta_id=$routeId AND orden_parada >= $insertAt',
        { routeId, insertAt }, tx)
    })

    await audit(user.id, 'parada_agregada_ia', 'paradas', `${routeId}:${insertAt}`)
    await recordUserStopModification(user.id, routeId, 'agregar_parada', { posicion: insertAt, nombre, latitud, longitud })
    ctx.mutated = true
    ctx.toolSummaries.push(`Nueva parada #${insertAt} agregada: «${nombre}»`)
    return { ok: true, insertada: { orden: insertAt, nombre, latitud, longitud }, total: reindexed.length }
  }

  if (toolName === 'preparar_eliminacion_parada') {
    const orden = Math.trunc(Number(args.orden))
    const stops = await getCurrentStops(routeId)
    const target = stops.find(s => Number(s.orden) === orden)
    if (!target) {
      return { ok: false, error: `No existe la parada #${orden} en la ruta «${route.nombre}».` }
    }
    if (stops.length <= 2) {
      return { ok: false, error: 'Una ruta debe mantener al menos 2 paradas (inicio y destino).' }
    }
    const [assigned] = await select(
      'SELECT COUNT(*) AS total FROM asignaciones WHERE ruta_id=$routeId AND orden_parada=$orden',
      { routeId, orden },
    )
    if (Number(assigned?.total || 0) > 0) {
      return {
        ok: false,
        error: `La parada #${orden} («${target.nombre}») tiene ${assigned.total} estudiante(s) asignado(s). Reasígnalos antes de eliminarla.`,
      }
    }

    const pending = { orden, nombre: target.nombre, solicitado_en: nowIso() }
    await write(
      'UPDATE chat_paradas_sesiones SET confirmacion_pendiente_json=$pending, actualizado_en=$stamp WHERE id=$id',
      { pending: JSON.stringify(pending), stamp: nowIso(), id: session.id },
    )
    session.confirmacion_pendiente_json = JSON.stringify(pending)
    ctx.toolSummaries.push(`Confirmación solicitada para eliminar parada #${orden}`)
    return {
      ok: true,
      requiere_confirmacion: true,
      parada: pending,
      instruccion: `Pide confirmación explícita al usuario antes de borrar la parada #${orden} («${target.nombre}»).`,
    }
  }

  if (toolName === 'eliminar_parada') {
    const orden = Math.trunc(Number(args.orden))
    let pending
    try {
      pending = session.confirmacion_pendiente_json ? JSON.parse(session.confirmacion_pendiente_json) : null
    } catch {
      pending = null
    }

    // Strict server-side confirmation guard: cannot delete without prior confirmation turn
    if (args.confirmado !== true || !pending || Number(pending.orden) !== orden || !ctx.hadPendingAtTurnStart) {
      const stops = await getCurrentStops(routeId)
      const target = stops.find(s => Number(s.orden) === orden)
      if (!target) {
        return { ok: false, error: `No existe la parada #${orden} en esta ruta.` }
      }
      const nextPending = { orden, nombre: target.nombre, solicitado_en: nowIso() }
      await write(
        'UPDATE chat_paradas_sesiones SET confirmacion_pendiente_json=$pending, actualizado_en=$stamp WHERE id=$id',
        { pending: JSON.stringify(nextPending), stamp: nowIso(), id: session.id },
      )
      session.confirmacion_pendiente_json = JSON.stringify(nextPending)
      ctx.toolSummaries.push(`Confirmación requerida antes de eliminar parada #${orden}`)
      return {
        ok: false,
        requiere_confirmacion: true,
        parada: nextPending,
        error: `Debes confirmar primero con el usuario si realmente desea eliminar la parada #${orden} («${target.nombre}»).`,
      }
    }

    const stops = await getCurrentStops(routeId)
    const target = stops.find(s => Number(s.orden) === orden)
    if (!target) {
      return { ok: false, error: `La parada #${orden} ya no existe.` }
    }
    if (stops.length <= 2) {
      return { ok: false, error: 'Una ruta debe tener al menos 2 paradas (inicio y destino).' }
    }
    const [assigned] = await select(
      'SELECT COUNT(*) AS total FROM asignaciones WHERE ruta_id=$routeId AND orden_parada=$orden',
      { routeId, orden },
    )
    if (Number(assigned?.total || 0) > 0) {
      return { ok: false, error: `No se puede eliminar la parada #${orden} porque tiene estudiantes asignados.` }
    }

    const remaining = stops
      .filter(s => Number(s.orden) !== orden)
      .map((s, idx) => ({
        orden: idx + 1,
        nombre: s.nombre,
        latitud: s.latitud != null ? Number(s.latitud) : null,
        longitud: s.longitud != null ? Number(s.longitud) : null,
      }))

    await authTransaction(async tx => {
      await write('DELETE FROM paradas WHERE ruta_id=$routeId', { routeId }, tx)
      for (const item of remaining) {
        await write(`INSERT INTO paradas (ruta_id, orden, nombre, latitud, longitud)
          VALUES ($routeId, $orden, $nombre, $latitud, $longitud)`, { routeId, ...item }, tx)
      }
      await write('UPDATE asignaciones SET orden_parada = orden_parada - 1 WHERE ruta_id=$routeId AND orden_parada > $orden',
        { routeId, orden }, tx)
      await write('UPDATE chat_paradas_sesiones SET confirmacion_pendiente_json=NULL, actualizado_en=$stamp WHERE id=$id',
        { stamp: nowIso(), id: session.id }, tx)
    })

    session.confirmacion_pendiente_json = null
    await audit(user.id, 'parada_eliminada_ia', 'paradas', `${routeId}:${orden}`)
    await recordUserStopModification(user.id, routeId, 'eliminar_parada', { eliminada: target, restantes: remaining.length })
    ctx.mutated = true
    ctx.toolSummaries.push(`Parada #${orden} («${target.nombre}») eliminada`)
    return { ok: true, eliminada: target, paradas_restantes: remaining.length }
  }

  if (toolName === 'regenerar_paradas') {
    const current = await getCurrentStops(routeId)
    const valid = current.filter(s => s.latitud != null && s.longitud != null)
    const payload = {}

    if (args.origen) {
      payload.origenTexto = String(args.origen).trim()
    } else if (valid[0]) {
      payload.origenLat = Number(valid[0].latitud)
      payload.origenLng = Number(valid[0].longitud)
      payload.origenTexto = valid[0].nombre.replace(/^Inicio\s*·\s*/i, '')
    }

    if (args.destino) {
      payload.destinoTexto = String(args.destino).trim()
    } else if (valid.length >= 2) {
      const last = valid[valid.length - 1]
      payload.destinoLat = Number(last.latitud)
      payload.destinoLng = Number(last.longitud)
      payload.destinoTexto = last.nombre.replace(/^Destino\s*·\s*/i, '')
    }

    if (Number.isFinite(args.cantidad)) {
      payload.cantidadParadas = Math.max(2, Math.min(8, Math.trunc(Number(args.cantidad))))
    }

    if (!payload.origenTexto && payload.origenLat == null) {
      return { ok: false, error: 'Indica el punto de inicio y destino en Costa Rica para regenerar las paradas.' }
    }
    if (!payload.destinoTexto && payload.destinoLat == null) {
      return { ok: false, error: 'Indica el destino en Costa Rica para regenerar las paradas.' }
    }

    const planned = await planRouteWithStops(payload, user)
    await replaceRouteStopsBatch(user, routeId, planned.paradas)
    await recordUserStopModification(user.id, routeId, 'regenerar_paradas', {
      distancia_km: planned.distancia_km,
      total: planned.paradas.length,
      paradas: planned.paradas,
    })
    ctx.mutated = true
    ctx.regeneratedPlan = planned
    ctx.toolSummaries.push(`Ruta regenerada con ${planned.paradas.length} paradas (${planned.distancia_km} km)`)
    return {
      ok: true,
      distancia_km: planned.distancia_km,
      duracion_min: planned.duracion_min,
      paradas: planned.paradas,
    }
  }

  return { ok: false, error: `Herramienta desconocida: ${toolName}` }
}

async function condenseMemoryIfNeeded(session, crcRate) {
  const allMsgs = await select(
    'SELECT id, rol, contenido FROM chat_paradas_mensajes WHERE sesion_id=$id ORDER BY id ASC',
    { id: session.id },
  )
  const summarizedCount = Number(session.mensajes_resumidos || 0)
  const unsummarized = allMsgs.slice(summarizedCount)
  if (unsummarized.length <= MEMORY_TRIGGER) return null

  const toCondense = unsummarized.slice(0, unsummarized.length - MEMORY_WINDOW)
  if (!toCondense.length) return null

  const transcript = toCondense
    .map(m => `${m.rol === 'user' ? 'Usuario' : 'Agente'}: ${m.contenido}`)
    .join('\n')
    .slice(0, 6000)

  const summaryPrompt = [
    {
      role: 'system',
      content: 'Resume brevemente en español (máximo 120 palabras) los acuerdos, preferencias y cambios de paradas realizados en esta conversación previa para mantener memoria a largo plazo.',
    },
    {
      role: 'user',
      content: `${session.resumen_memoria ? `Resumen previo:\n${session.resumen_memoria}\n\n` : ''}Nuevos mensajes a resumir:\n${transcript}`,
    },
  ]

  try {
    const res = await callOpenAI(summaryPrompt, null)
    const nextSummary = String(res.message.content || '').trim().slice(0, 1500)
    const cost = computeUsageCost(res.usage.prompt_tokens, res.usage.completion_tokens, crcRate)
    const newCount = summarizedCount + toCondense.length
    await write(`UPDATE chat_paradas_sesiones
      SET resumen_memoria=$summary,
          mensajes_resumidos=$count,
          tokens_entrada_acum = tokens_entrada_acum + $inp,
          tokens_salida_acum = tokens_salida_acum + $out,
          tokens_total_acum = tokens_total_acum + $tot,
          costo_usd_acum = costo_usd_acum + $usd,
          costo_crc_acum = costo_crc_acum + $crc,
          actualizado_en=$stamp
      WHERE id=$id`,
    {
      summary: nextSummary,
      count: newCount,
      inp: cost.tokens_entrada,
      out: cost.tokens_salida,
      tot: cost.tokens_total,
      usd: cost.costo_usd,
      crc: cost.costo_crc,
      stamp: nowIso(),
      id: session.id,
    })
    return {
      resumen_memoria: nextSummary,
      mensajes_resumidos: newCount,
      usageCost: cost,
    }
  } catch {
    return null
  }
}

export async function getStopsChatSession(user, routeId) {
  const route = await assertRouteAccess(user, routeId)
  const session = await ensureSession(user.id, routeId)
  const [messages, exchange] = await Promise.all([
    select(`SELECT id, rol, contenido, herramientas_json, tokens_entrada, tokens_salida, tokens_total,
        costo_usd, costo_crc, tipo_cambio_crc, modelo, creado_en
      FROM chat_paradas_mensajes
      WHERE sesion_id=$id ORDER BY id ASC LIMIT 200`, { id: session.id }),
    getUsdToCrcRate(),
  ])
  const pricing = getPricingConfig()

  return {
    ruta: { id: route.id, nombre: route.nombre, placa: route.placa },
    openai_configurado: Boolean(String(process.env.OPENAI_API_KEY || '').trim()),
    modelo: pricing.model,
    precios_usd_1m: { entrada: pricing.inputPer1M, salida: pricing.outputPer1M },
    tipo_cambio: { valor_crc: exchange.rate, fuente: exchange.source, actualizado_en: exchange.updatedAt },
    memoria: {
      resumen: session.resumen_memoria || null,
      mensajes_resumidos: Number(session.mensajes_resumidos || 0),
      confirmacion_pendiente: session.confirmacion_pendiente_json ? JSON.parse(session.confirmacion_pendiente_json) : null,
    },
    acumulado: {
      tokens_entrada: Number(session.tokens_entrada_acum || 0),
      tokens_salida: Number(session.tokens_salida_acum || 0),
      tokens_total: Number(session.tokens_total_acum || 0),
      costo_usd: Number(session.costo_usd_acum || 0),
      costo_crc: Number(session.costo_crc_acum || 0),
    },
    mensajes: messages.map(m => ({
      id: Number(m.id),
      rol: m.rol,
      contenido: m.contenido,
      herramientas: m.herramientas_json ? JSON.parse(m.herramientas_json) : [],
      tokens_entrada: Number(m.tokens_entrada || 0),
      tokens_salida: Number(m.tokens_salida || 0),
      tokens_total: Number(m.tokens_total || 0),
      costo_usd: Number(m.costo_usd || 0),
      costo_crc: Number(m.costo_crc || 0),
      tipo_cambio_crc: Number(m.tipo_cambio_crc || 0),
      modelo: m.modelo,
      creado_en: m.creado_en,
    })),
  }
}

export async function clearStopsChatSession(user, routeId) {
  await assertRouteAccess(user, routeId)
  const session = await ensureSession(user.id, routeId)
  await authTransaction(async tx => {
    await write('DELETE FROM chat_paradas_mensajes WHERE sesion_id=$id', { id: session.id }, tx)
    await write(`UPDATE chat_paradas_sesiones
      SET resumen_memoria=NULL,
          mensajes_resumidos=0,
          confirmacion_pendiente_json=NULL,
          actualizado_en=$stamp
      WHERE id=$id`, { stamp: nowIso(), id: session.id }, tx)
  })
  return getStopsChatSession(user, routeId)
}

async function runLocalFallbackAgent(cleanText, ctx) {
  const text = cleanText.trim()
  const lower = text.toLowerCase()

  // 1. Check pending deletion confirmation first
  let pending
  try {
    pending = ctx.session.confirmacion_pendiente_json
      ? JSON.parse(ctx.session.confirmacion_pendiente_json)
      : null
  } catch {
    pending = null
  }

  if (ctx.hadPendingAtTurnStart && pending) {
    if (/\b(no|cancel|cancela|mejor no|dejala|déjala)\b/i.test(lower)) {
      await write(
        'UPDATE chat_paradas_sesiones SET confirmacion_pendiente_json=NULL, actualizado_en=$stamp WHERE id=$id',
        { stamp: nowIso(), id: ctx.session.id },
      )
      ctx.session.confirmacion_pendiente_json = null
      return `Entendido, cancelé la eliminación. La parada #${pending.orden} («${pending.nombre}») se mantiene sin cambios.`
    }
    if (/\b(s[ií]|confirmo|confirmar|dale|ok|claro|borra|elimina|procede|adelante)\b/i.test(lower)) {
      const res = await executeStopTool('eliminar_parada', { orden: pending.orden, confirmado: true }, ctx)
      if (!res.ok) return res.error
      return `Listo, eliminé la parada #${pending.orden} («${pending.nombre}»). Quedan ${res.paradas_restantes} paradas actualizadas en el mapa.`
    }
  }

  // 2. Create or regenerate route from Origin to Destination
  const cleanPlace = value => String(value || '')
    .replace(/^(?:en\s+)?(?:el|la|los|las)\s+/i, '')
    .replace(/\s+con\s+\d+\s+paradas?$/i, '')
    .replace(/[.?!]+$/, '')
    .trim()

  const startEndMatch = text.match(
    /(?:inicie|inicia|empiece|empieza|comience|comienza|salga|sale|parta|parte)\s+(?:en|desde|de)\s+(.+?)\s+(?:y\s+)?(?:termine|termina|finalice|finaliza|llegue|llega|acabe|hasta)\s+(?:en\s+|al\s+|a\s+|hasta\s+)?(.+)$/i,
  )
  const routeFromTo = text.match(/(?:\b(?:de|desde)\s+)([^,\n]+?)(?:\s+(?:al|a|hasta|hacia)\s+)(.+)$/i)
  const wantsCreateOrRegen = /\b(crea|créame|creame|traza|genera|regenera|recalcula|ruta|recorrido|inicie|empiece|termine)\b/i.test(lower)
  const qtyMatch = lower.match(/(\d+)\s*paradas?/)
  const cantidad = qtyMatch ? Number(qtyMatch[1]) : undefined

  const extracted = startEndMatch || (wantsCreateOrRegen ? routeFromTo : null)
  if (extracted) {
    const origen = cleanPlace(extracted[1])
    const destino = cleanPlace(extracted[2])
    const res = await executeStopTool('regenerar_paradas', { origen, destino, ...(cantidad ? { cantidad } : {}) }, ctx)
    if (!res.ok) return res.error
    const list = (res.paradas ?? []).map(p => `${p.orden}. ${p.nombre}`).join('\n')
    return `Listo, tracé la ruta por carretera de ${origen} a ${destino} (${res.distancia_km} km · ~${res.duracion_min} min) y guardé ${res.paradas.length} paradas:\n${list}`
  }

  if (/\b(regenera|recalcula|vuelve a generar|rehace)\b/i.test(lower)) {
    const res = await executeStopTool('regenerar_paradas', { ...(cantidad ? { cantidad } : {}) }, ctx)
    if (!res.ok) return res.error
    const list = (res.paradas ?? []).map(p => `${p.orden}. ${p.nombre}`).join('\n')
    return `Regeneré automáticamente ${res.paradas.length} paradas (${res.distancia_km} km · ~${res.duracion_min} min) sobre la carretera real:\n${list}`
  }

  // 3. Delete stop (always requires confirmation first!)
  if (/\b(elimina|borra|quita|remueve)\b/i.test(lower)) {
    const numMatch = lower.match(/(?:parada\s*#?\s*|#\s*|la\s+)(\d+)/)
    if (!numMatch) {
      return 'Indícame el número de parada que deseas eliminar (por ejemplo: «Elimina la parada 3»).'
    }
    const orden = Number(numMatch[1])
    const res = await executeStopTool('preparar_eliminacion_parada', { orden }, ctx)
    if (!res.ok) return res.error
    return `¿Confirmas que deseas eliminar la parada #${res.parada.orden} («${res.parada.nombre}»)? Responde «Sí» para confirmar o «No» para cancelar.`
  }

  // 4. Change / move / rename stop
  if (/\b(cambia|modifica|edita|mueve|reubica|reemplaza|actualiza|renombra)\b/i.test(lower)) {
    const match = text.match(/(?:parada\s*#?\s*|#\s*|la\s+)(\d+)\s*(?:a|al|por|hacia|en|para)\s+(.+)$/i)
    if (!match) {
      return 'Indícame qué número de parada cambiar y a qué lugar (por ejemplo: «Cambia la parada 2 al Parque Central de Desamparados»).'
    }
    const orden = Number(match[1])
    const targetPlace = match[2].replace(/[.?!]+$/, '').trim()
    const res = await executeStopTool('cambiar_parada', { orden, nuevo_lugar: targetPlace, nuevo_nombre: targetPlace }, ctx)
    if (!res.ok) return res.error
    return `Actualicé la parada #${orden} a «${res.parada.nombre}» y ya la ajusté en el mapa.`
  }

  // 5. Add stop
  if (/\b(agrega|añade|anade|inserta|incluye|nueva parada|poner una parada|pon una parada)\b/i.test(lower)) {
    const posMatch = text.match(/(?:posici[oó]n|orden|puesto)\s*#?\s*(\d+)/i)
    const posicion = posMatch ? Number(posMatch[1]) : undefined
    const cleanedPlace = text
      .replace(/^.*?\b(?:parada)\b\s*(?:en|frente a|frente al|cerca de|cerca del|por)?\s*/i, '')
      .replace(/\s*(?:en\s+)?(?:la\s+)?(?:posici[oó]n|orden|puesto)\s*#?\s*\d+.*$/i, '')
      .replace(/[.?!]+$/, '')
      .trim()
    if (cleanedPlace.length < 2) {
      return 'Indícame el lugar de Costa Rica donde deseas agregar la nueva parada (por ejemplo: «Agrega una parada frente al Mall Paseo Metrópoli»).'
    }
    const res = await executeStopTool('agregar_parada', { nombre: cleanedPlace, lugar: cleanedPlace, ...(posicion ? { posicion } : {}) }, ctx)
    if (!res.ok) return res.error
    return `Agregué la parada #${res.insertada.orden} («${res.insertada.nombre}») y actualicé el recorrido en el mapa.`
  }

  // 6. List stops (default helpful response)
  const listed = await executeStopTool('listar_paradas', {}, ctx)
  if (!listed.paradas?.length) {
    return `La ruta «${ctx.route.nombre}» aún no tiene paradas. Puedes pedirme algo como «Créame una ruta de Alajuela a Desamparados» y las genero automáticamente.`
  }
  const lines = listed.paradas.map(p => `${p.orden}. ${p.nombre}`).join('\n')
  return `Paradas actuales de «${ctx.route.nombre}» (${listed.total}):\n${lines}\n\nPuedes pedirme cambiar, agregar, eliminar o regenerar cualquier parada.`
}

export async function sendStopsChatMessage(user, routeId, userText) {
  const route = await assertRouteAccess(user, routeId)
  const session = await ensureSession(user.id, routeId)
  const cleanText = String(userText || '').trim()
  if (cleanText.length < 1 || cleanText.length > 1200) {
    throw new HttpError(400, 'datos_invalidos', 'El mensaje debe tener entre 1 y 1200 caracteres.')
  }

  const exchange = await getUsdToCrcRate()
  const hadPendingAtTurnStart = Boolean(session.confirmacion_pendiente_json)
  const stopsBefore = await getCurrentStops(routeId)

  // Condense older messages before building the OpenAI prompt if conversation grew long
  const condensed = await condenseMemoryIfNeeded(session, exchange.rate)
  const activeSummary = condensed?.resumen_memoria ?? session.resumen_memoria
  const activeSummarizedCount = condensed?.mensajes_resumidos ?? Number(session.mensajes_resumidos || 0)

  const recentRows = await select(
    'SELECT rol, contenido FROM chat_paradas_mensajes WHERE sesion_id=$id ORDER BY id DESC LIMIT 12',
    { id: session.id },
  )
  recentRows.reverse()

  const stopsContext = stopsBefore.length
    ? stopsBefore.map(s => `#${s.orden}: ${s.nombre} (${s.latitud ?? 'sin lat'}, ${s.longitud ?? 'sin lng'})`).join('\n')
    : 'Sin paradas registradas todavía.'

  const pendingInfo = session.confirmacion_pendiente_json
    ? `\nConfirmación pendiente de borrado: ${session.confirmacion_pendiente_json}. Si el usuario confirma explícitamente (ej. "sí", "confirmo", "bórrala"), llama eliminar_parada con confirmado=true; si cancela, aclara que no se borró nada.`
    : ''

  const systemPrompt = `Eres el Asistente de Paradas de RutaSegura CR para transporte estudiantil en Costa Rica.
Responde SIEMPRE en español claro, cordial y conciso.
Ruta activa: «${route.nombre}» (unidad ${route.placa}, jornada ${route.jornada === 'manana' ? 'Mañana' : 'Tarde'}).
Paradas actuales en MySQL:
${stopsContext}
${activeSummary ? `\nMemoria resumida de la conversación previa:\n${activeSummary}` : ''}${pendingInfo}

Reglas obligatorias:
1. Usa las herramientas (function calling) cada vez que el usuario quiera cambiar, agregar, eliminar o regenerar paradas. Nunca finjas que hiciste un cambio sin llamar la herramienta.
2. ANTES de eliminar cualquier parada, SIEMPRE llama primero a preparar_eliminacion_parada y pide confirmación explícita al usuario mencionando el número y nombre de la parada. Solo llama eliminar_parada(confirmado=true) cuando el usuario confirme en un mensaje posterior.
3. Prioriza zonas seguras y reconocidas en Costa Rica (paradas oficiales, escuelas, parques, iglesias, supermercados). Nunca inventes coordenadas si puedes pasar el nombre del lugar en nuevo_lugar / lugar.`

  const openAiMessages = [
    { role: 'system', content: systemPrompt },
    ...recentRows.map(m => ({ role: m.rol, content: m.contenido })),
    { role: 'user', content: cleanText },
  ]

  // Persist user message immediately
  const userStamp = nowIso()
  await write(`INSERT INTO chat_paradas_mensajes(sesion_id,usuario_id,ruta_id,rol,contenido,creado_en)
    VALUES ($sid,$uid,$rid,'user',$contenido,$stamp)`,
  { sid: session.id, uid: user.id, rid: routeId, contenido: cleanText, stamp: userStamp })

  const ctx = {
    user,
    route,
    session,
    hadPendingAtTurnStart,
    mutated: false,
    regeneratedPlan: null,
    toolSummaries: [],
  }

  let totalIn = 0
  let totalOut = 0
  let usedModel = getPricingConfig().model
  let finalReply = ''
  let usedFallback = false

  try {
    for (let round = 0; round < 4; round += 1) {
      const completion = await callOpenAI(openAiMessages, STOP_TOOLS)
      usedModel = completion.model
      totalIn += completion.usage.prompt_tokens
      totalOut += completion.usage.completion_tokens

      const msg = completion.message
      const toolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : []

      if (toolCalls.length === 0) {
        finalReply = String(msg.content || '').trim()
        break
      }

      openAiMessages.push({
        role: 'assistant',
        content: msg.content ?? '',
        tool_calls: toolCalls,
      })

      for (const tc of toolCalls) {
        let parsedArgs
        try {
          parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {}
        } catch {
          parsedArgs = {}
        }
        const toolResult = await executeStopTool(tc.function?.name, parsedArgs, ctx)
        openAiMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        })
      }
    }
  } catch (openAiFailure) {
    // If OpenAI key is rejected/unavailable, execute the exact same real tools via local Spanish fallback agent
    if (openAiFailure instanceof HttpError && [502, 503, 504].includes(openAiFailure.status)) {
      usedFallback = true
      usedModel = `${getPricingConfig().model} (respaldo local)`
      finalReply = await runLocalFallbackAgent(cleanText, ctx)
      totalIn = Math.max(12, Math.ceil((systemPrompt.length + cleanText.length) / 4))
      totalOut = Math.max(8, Math.ceil(finalReply.length / 4))
    } else {
      throw openAiFailure
    }
  }

  if (!finalReply) {
    finalReply = ctx.toolSummaries.length
      ? `Listo: ${ctx.toolSummaries.join('. ')}.`
      : 'No pude completar la respuesta. Intenta formular nuevamente tu solicitud sobre las paradas.'
  }

  const rawCost = computeUsageCost(totalIn, totalOut, exchange.rate)
  const msgCost = usedFallback
    ? { ...rawCost, costo_usd: 0, costo_crc: 0 }
    : rawCost
  const assistantStamp = nowIso()

  await authTransaction(async tx => {
    await write(`INSERT INTO chat_paradas_mensajes
      (sesion_id,usuario_id,ruta_id,rol,contenido,herramientas_json,tokens_entrada,tokens_salida,tokens_total,costo_usd,costo_crc,tipo_cambio_crc,modelo,creado_en)
      VALUES ($sid,$uid,$rid,'assistant',$contenido,$tools,$inp,$out,$tot,$usd,$crc,$tc,$modelo,$stamp)`,
    {
      sid: session.id,
      uid: user.id,
      rid: routeId,
      contenido: finalReply,
      tools: ctx.toolSummaries.length ? JSON.stringify(ctx.toolSummaries) : null,
      inp: msgCost.tokens_entrada,
      out: msgCost.tokens_salida,
      tot: msgCost.tokens_total,
      usd: msgCost.costo_usd,
      crc: msgCost.costo_crc,
      tc: exchange.rate,
      modelo: usedModel,
      stamp: assistantStamp,
    }, tx)

    await write(`UPDATE chat_paradas_sesiones
      SET tokens_entrada_acum = tokens_entrada_acum + $inp,
          tokens_salida_acum = tokens_salida_acum + $out,
          tokens_total_acum = tokens_total_acum + $tot,
          costo_usd_acum = costo_usd_acum + $usd,
          costo_crc_acum = costo_crc_acum + $crc,
          actualizado_en = $stamp
      WHERE id=$sid`,
    {
      inp: msgCost.tokens_entrada,
      out: msgCost.tokens_salida,
      tot: msgCost.tokens_total,
      usd: msgCost.costo_usd,
      crc: msgCost.costo_crc,
      stamp: assistantStamp,
      sid: session.id,
    }, tx)
  })

  // Refresh stops + real road polyline if any stop changed
  let paradasActualizadas = null
  let trayectoActualizado = null
  let distanciaKm = null
  let duracionMin = null

  if (ctx.mutated) {
    paradasActualizadas = await getCurrentStops(routeId)
    if (ctx.regeneratedPlan?.trayecto?.length >= 2) {
      trayectoActualizado = ctx.regeneratedPlan.trayecto
      distanciaKm = ctx.regeneratedPlan.distancia_km
      duracionMin = ctx.regeneratedPlan.duracion_min
    } else {
      const road = await buildRoadPolylineForStops(paradasActualizadas)
      trayectoActualizado = road.trayecto
      distanciaKm = road.distancia_km
      duracionMin = road.duracion_min
    }
  }

  const updatedState = await getStopsChatSession(user, routeId)
  return {
    ...updatedState,
    memoria: {
      ...updatedState.memoria,
      resumen: activeSummary || updatedState.memoria.resumen,
      mensajes_resumidos: activeSummarizedCount,
    },
    paradas_modificadas: ctx.mutated,
    ...(ctx.mutated ? {
      paradas: paradasActualizadas,
      trayecto: trayectoActualizado,
      distancia_km: distanciaKm,
      duracion_min: duracionMin,
    } : {}),
  }
}
