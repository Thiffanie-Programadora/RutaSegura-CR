import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit } from './accounts.js'

const USER_AGENT = 'RutaSeguraCR/1.0 (transporte-estudiantil-cr)'

function haversineMeters(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function geocodePlaceCR(query) {
  const cleaned = String(query ?? '').trim()
  if (cleaned.length < 2) return null
  const q = /costa rica/i.test(cleaned) ? cleaned : `${cleaned}, Costa Rica`
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=cr&addressdetails=1&q=${encodeURIComponent(q)}`
  const rows = await fetchJsonWithTimeout(url, 5500)
  const hit = Array.isArray(rows) ? rows[0] : null
  if (!hit) return null
  const lat = Number(hit.lat)
  const lng = Number(hit.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const shortName = hit.display_name?.split(',').slice(0, 2).map(s => s.trim()).join(', ') || cleaned
  return { lat, lng, label: shortName }
}

async function reverseGeocodeLabel(lat, lng) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&zoom=16&addressdetails=1&lat=${lat}&lon=${lng}`
  const data = await fetchJsonWithTimeout(url, 4000)
  if (!data) return null
  const addr = data.address ?? {}
  const parts = [
    addr.road || addr.pedestrian || addr.residential || addr.amenity || addr.neighbourhood || addr.suburb,
    addr.suburb || addr.town || addr.village || addr.city_district || addr.city,
  ].filter(Boolean)
  const unique = [...new Set(parts)]
  if (unique.length) return unique.slice(0, 2).join(', ')
  if (data.display_name) return data.display_name.split(',').slice(0, 2).map(s => s.trim()).join(', ')
  return null
}

function nearestStepName(lat, lng, steps) {
  if (!steps?.length) return null
  let bestName = null
  let bestDist = Infinity
  for (const step of steps) {
    const name = String(step.name || step.ref || '').trim()
    if (!name) continue
    const loc = step.maneuver?.location
    if (!Array.isArray(loc) || loc.length < 2) continue
    const dist = haversineMeters(lat, lng, Number(loc[1]), Number(loc[0]))
    if (dist < bestDist) {
      bestDist = dist
      bestName = name
    }
  }
  return bestDist <= 1200 ? bestName : null
}

function interpolateAlongPolyline(coords, fraction) {
  if (!coords.length) return null
  if (coords.length === 1 || fraction <= 0) return { lat: coords[0][0], lng: coords[0][1], km: 0 }
  if (fraction >= 1) {
    let total = 0
    for (let i = 1; i < coords.length; i += 1) {
      total += haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1])
    }
    const last = coords[coords.length - 1]
    return { lat: last[0], lng: last[1], km: total / 1000 }
  }

  const cum = [0]
  for (let i = 1; i < coords.length; i += 1) {
    const seg = haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1])
    cum.push(cum[i - 1] + seg)
  }
  const total = cum[cum.length - 1]
  if (total <= 0) return { lat: coords[0][0], lng: coords[0][1], km: 0 }

  const target = total * fraction
  let idx = 1
  while (idx < cum.length - 1 && cum[idx] < target) idx += 1
  const prevDist = cum[idx - 1]
  const segLen = Math.max(0.0001, cum[idx] - prevDist)
  const ratio = Math.max(0, Math.min(1, (target - prevDist) / segLen))
  const [lat1, lng1] = coords[idx - 1]
  const [lat2, lng2] = coords[idx]
  return {
    lat: lat1 + (lat2 - lat1) * ratio,
    lng: lng1 + (lng2 - lng1) * ratio,
    km: target / 1000,
  }
}

export async function planRouteWithStops(input) {
  const stopCount = Math.max(2, Math.min(10, Number(input.cantidadParadas) || 5))

  let origin = null
  let dest = null

  if (Number.isFinite(input.origenLat) && Number.isFinite(input.origenLng)) {
    origin = { lat: Number(input.origenLat), lng: Number(input.origenLng), label: String(input.origenTexto || '').trim() || null }
  } else if (input.origenTexto) {
    origin = await geocodePlaceCR(input.origenTexto)
    if (!origin) throw new HttpError(400, 'ubicacion_no_encontrada', `No se encontró el punto de inicio «${input.origenTexto}» en Costa Rica.`)
  }

  if (Number.isFinite(input.destinoLat) && Number.isFinite(input.destinoLng)) {
    dest = { lat: Number(input.destinoLat), lng: Number(input.destinoLng), label: String(input.destinoTexto || '').trim() || null }
  } else if (input.destinoTexto) {
    dest = await geocodePlaceCR(input.destinoTexto)
    if (!dest) throw new HttpError(400, 'ubicacion_no_encontrada', `No se encontró el destino «${input.destinoTexto}» en Costa Rica.`)
  }

  if (!origin || !dest) {
    throw new HttpError(400, 'datos_invalidos', 'Indica el punto de inicio y el punto final en el mapa o por texto.')
  }

  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson&steps=true`
  const osrm = await fetchJsonWithTimeout(osrmUrl, 6500)
  const route = osrm?.code === 'Ok' ? osrm.routes?.[0] : null

  let polyline = []
  let distanceMeters
  let durationSeconds
  let steps = []
  let source = 'osrm_carretera'

  if (route?.geometry?.coordinates?.length >= 2) {
    polyline = route.geometry.coordinates.map(([lng, lat]) => [Number(lat), Number(lng)])
    distanceMeters = Number(route.distance || 0)
    durationSeconds = Number(route.duration || 0)
    steps = route.legs?.[0]?.steps ?? []
  } else {
    source = 'trazado_directo'
    const segments = 24
    for (let i = 0; i <= segments; i += 1) {
      const f = i / segments
      polyline.push([
        origin.lat + (dest.lat - origin.lat) * f,
        origin.lng + (dest.lng - origin.lng) * f,
      ])
    }
    distanceMeters = haversineMeters(origin.lat, origin.lng, dest.lat, dest.lng)
    durationSeconds = Math.round((distanceMeters / 1000) / 30 * 3600)
  }

  const rawPoints = []
  for (let i = 0; i < stopCount; i += 1) {
    const fraction = stopCount === 1 ? 0 : i / (stopCount - 1)
    const pt = interpolateAlongPolyline(polyline, fraction)
    rawPoints.push({
      orden: i + 1,
      latitud: Number(pt.lat.toFixed(6)),
      longitud: Number(pt.lng.toFixed(6)),
      km: Number(pt.km.toFixed(2)),
    })
  }

  const usedNames = new Set()
  const paradas = []
  for (let i = 0; i < rawPoints.length; i += 1) {
    const p = rawPoints[i]
    let baseName
    if (i === 0 && origin.label) {
      baseName = origin.label
    } else if (i === rawPoints.length - 1 && dest.label) {
      baseName = dest.label
    } else {
      baseName = nearestStepName(p.latitud, p.longitud, steps)
      if (!baseName) {
        baseName = await reverseGeocodeLabel(p.latitud, p.longitud)
      }
    }

    let nombre
    if (i === 0) {
      nombre = baseName ? `Inicio · ${baseName}` : 'Parada 1 · Punto de inicio'
    } else if (i === rawPoints.length - 1) {
      nombre = baseName ? `Destino · ${baseName}` : `Parada ${p.orden} · Punto final`
    } else if (baseName && !usedNames.has(baseName.toLowerCase())) {
      nombre = `Parada ${p.orden} · ${baseName}`
    } else if (baseName) {
      nombre = `Parada ${p.orden} · ${baseName} (km ${p.km})`
    } else {
      nombre = `Parada ${p.orden} · Sector km ${p.km}`
    }

    if (baseName) usedNames.add(baseName.toLowerCase())
    paradas.push({
      orden: p.orden,
      nombre: nombre.slice(0, 120),
      latitud: p.latitud,
      longitud: p.longitud,
      km: p.km,
    })
  }

  return {
    fuente: source,
    distancia_km: Number((distanceMeters / 1000).toFixed(2)),
    duracion_min: Math.max(1, Math.round(durationSeconds / 60)),
    trayecto: polyline,
    paradas,
  }
}

export async function listRouteStops(user, routeId) {
  const isAdmin = user.roles.includes('admin')
  const [route] = await select(`SELECT r.id, r.nombre, m.chofer_id FROM rutas r
    JOIN microbuses m ON m.id=r.microbus_id WHERE r.id=$id LIMIT 1`, { id: routeId })
  if (!route) throw new HttpError(404, 'recurso_no_encontrado', 'Ruta no encontrada.')
  if (!isAdmin && route.chofer_id !== user.id) {
    throw new HttpError(403, 'acceso_denegado', 'Solo puedes ver paradas de tus propias rutas.')
  }
  return select(`SELECT orden, nombre, latitud, longitud FROM paradas
    WHERE ruta_id=$id ORDER BY orden ASC LIMIT 200`, { id: routeId })
}

export async function replaceRouteStopsBatch(user, routeId, paradas) {
  const isAdmin = user.roles.includes('admin')
  return authTransaction(async tx => {
    const [route] = await select(`SELECT r.id, r.nombre, m.chofer_id FROM rutas r
      JOIN microbuses m ON m.id=r.microbus_id WHERE r.id=$id LIMIT 1`, { id: routeId }, tx)
    if (!route) throw new HttpError(404, 'recurso_no_encontrado', 'Ruta no encontrada.')
    if (!isAdmin && route.chofer_id !== user.id) {
      throw new HttpError(403, 'acceso_denegado', 'Solo puedes modificar paradas de tus propias rutas.')
    }

    const incomingOrders = new Set(paradas.map(p => Number(p.orden)))
    for (const stop of paradas) {
      await write(`INSERT INTO paradas (ruta_id, orden, nombre, latitud, longitud)
        VALUES ($rutaId, $orden, $nombre, $latitud, $longitud)
        ON DUPLICATE KEY UPDATE nombre=VALUES(nombre), latitud=VALUES(latitud), longitud=VALUES(longitud)`,
      {
        rutaId: routeId,
        orden: Number(stop.orden),
        nombre: String(stop.nombre).trim().slice(0, 120),
        latitud: stop.latitud ?? null,
        longitud: stop.longitud ?? null,
      }, tx)
    }

    const existing = await select('SELECT orden FROM paradas WHERE ruta_id=$rutaId ORDER BY orden ASC', { rutaId: routeId }, tx)
    const assigned = await select('SELECT DISTINCT orden_parada FROM asignaciones WHERE ruta_id=$rutaId', { rutaId: routeId }, tx)
    const assignedSet = new Set(assigned.map(a => Number(a.orden_parada)))
    for (const row of existing) {
      const ord = Number(row.orden)
      if (!incomingOrders.has(ord) && !assignedSet.has(ord)) {
        await write('DELETE FROM paradas WHERE ruta_id=$rutaId AND orden=$orden', { rutaId: routeId, orden: ord }, tx)
      }
    }

    await audit(user.id, 'paradas_lote_guardadas', 'paradas', `${routeId}:${paradas.length}`, tx)
    return select('SELECT orden, nombre, latitud, longitud FROM paradas WHERE ruta_id=$id ORDER BY orden ASC', { id: routeId }, tx)
  })
}
