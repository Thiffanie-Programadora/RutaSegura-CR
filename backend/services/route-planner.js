import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit } from './accounts.js'
import { modelAnswer } from './agents.js'

const USER_AGENT = 'RutaSeguraCR/1.0 (transporte-estudiantil-cr)'
const OSRM_ROUTERS = [
  'https://router.project-osrm.org/route/v1/driving',
  'https://routing.openstreetmap.de/routed-car/route/v1/driving',
]
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

function haversineMeters(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(options.headers ?? {}) },
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function geocodePlaceCR(query) {
  const cleaned = String(query ?? '').trim()
  if (cleaned.length < 2) return null
  const q = /costa rica/i.test(cleaned) ? cleaned : `${cleaned}, Costa Rica`
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=cr&addressdetails=1&q=${encodeURIComponent(q)}`
  const rows = await fetchJsonWithTimeout(url, {}, 5000)
  const list = Array.isArray(rows) ? rows : []
  const hit = list.find(r => r.addresstype !== 'state' && r.type !== 'administrative')
    ?? list.find(r => r.addresstype !== 'state')
    ?? list[0]
  if (hit) {
    const lat = Number(hit.lat)
    const lng = Number(hit.lon)
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const shortName = hit.display_name?.split(',').slice(0, 2).map(s => s.trim()).join(', ') || cleaned
      return { lat, lng, label: shortName }
    }
  }
  const suggestions = await suggestPlacesCR(cleaned)
  if (suggestions[0]) {
    return { lat: suggestions[0].lat, lng: suggestions[0].lng, label: suggestions[0].etiqueta }
  }
  return null
}

function formatCrAddress(parts, primary) {
  const clean = []
  const seen = new Set([String(primary || '').toLowerCase()])
  for (const raw of parts) {
    const val = String(raw || '').trim()
    if (!val) continue
    const low = val.toLowerCase()
    if (seen.has(low)) continue
    seen.add(low)
    clean.push(val)
  }
  if (!clean.some(p => /costa rica/i.test(p))) clean.push('Costa Rica')
  return clean.join(', ')
}

export async function suggestPlacesCR(query) {
  const cleaned = String(query ?? '').trim()
  if (cleaned.length < 2) return []

  const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleaned)}&lat=9.93&lon=-84.08&bbox=-85.95,8.03,-82.55,11.22&limit=10`
  const photonPoiUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleaned)}&lat=9.93&lon=-84.08&bbox=-85.95,8.03,-82.55,11.22&osm_tag=tourism&osm_tag=amenity&osm_tag=leisure&osm_tag=shop&osm_tag=railway&limit=8`
  const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=10&countrycodes=cr&addressdetails=1&q=${encodeURIComponent(cleaned)}`

  const [nomRows, photon, photonPois] = await Promise.all([
    fetchJsonWithTimeout(nomUrl, {}, 4000),
    fetchJsonWithTimeout(photonUrl, {}, 3500),
    fetchJsonWithTimeout(photonPoiUrl, {}, 3500),
  ])

  const rawList = []

  // 1. Nominatim results first — rich official Costa Rica places, districts, cantons & landmarks
  for (const row of Array.isArray(nomRows) ? nomRows : []) {
    if (row.addresstype === 'state') continue
    const lat = Number(row.lat)
    const lng = Number(row.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const addr = row.address ?? {}
    const displayParts = String(row.display_name || '').split(',').map(s => s.trim()).filter(Boolean)
    const nombre = String(row.name || displayParts[0] || cleaned).trim()
    const detalle = formatCrAddress([
      addr.road,
      addr.neighbourhood || addr.suburb || addr.town || addr.village,
      addr.city || addr.county || addr.municipality,
      addr.state,
    ], nombre)
    rawList.push({
      id: `nom:${row.place_id ?? rawList.length}`,
      nombre,
      detalle,
      etiqueta: `${nombre}, ${detalle}`,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      rank: Number(row.importance || 0.4) + (row.class === 'amenity' || row.class === 'tourism' || row.class === 'shop' ? 0.25 : 0),
    })
  }

  // 2. Photon results — fast street, POI & commercial landmarks
  const allPhoton = [
    ...(Array.isArray(photon?.features) ? photon.features : []),
    ...(Array.isArray(photonPois?.features) ? photonPois.features : []),
  ]
  for (const feat of allPhoton) {
    const props = feat.properties ?? {}
    const coords = feat.geometry?.coordinates
    if (!Array.isArray(coords) || coords.length < 2) continue
    const lat = Number(coords[1])
    const lng = Number(coords[0])
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    if (lat < 8.0 || lat > 11.3 || lng < -86.0 || lng > -82.5) continue

    const nombre = String(props.name || props.street || props.city || props.county || '').trim()
    if (!nombre) continue
    const detalle = formatCrAddress([
      props.street,
      props.district || props.locality,
      props.city || props.county,
      props.state,
    ], nombre)
    const isPoi = ['amenity', 'tourism', 'leisure', 'shop', 'highway', 'railway'].includes(props.osm_key)
    rawList.push({
      id: `ph:${props.osm_type ?? 'p'}:${props.osm_id ?? rawList.length}:${lat.toFixed(4)}`,
      nombre,
      detalle,
      etiqueta: `${nombre}, ${detalle}`,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      rank: isPoi ? 0.65 : 0.35,
    })
  }

  // Sort by importance/landmark quality, deduplicate near-identical places, and cap repeated identical titles
  rawList.sort((a, b) => b.rank - a.rank)
  const results = []
  const countByName = new Map()

  for (const item of rawList) {
    const nameKey = item.nombre.toLowerCase()
    const tooCloseSameName = results.some(existing =>
      existing.nombre.toLowerCase() === nameKey && haversineMeters(existing.lat, existing.lng, item.lat, item.lng) < 900,
    )
    if (tooCloseSameName) continue
    const sameDetail = results.some(existing =>
      existing.nombre.toLowerCase() === nameKey && existing.detalle.toLowerCase() === item.detalle.toLowerCase(),
    )
    if (sameDetail) continue
    if ((countByName.get(nameKey) ?? 0) >= 2) continue

    countByName.set(nameKey, (countByName.get(nameKey) ?? 0) + 1)
    results.push({
      id: item.id,
      nombre: item.nombre,
      detalle: item.detalle,
      etiqueta: item.etiqueta,
      lat: item.lat,
      lng: item.lng,
    })
    if (results.length >= 6) break
  }

  return results
}

async function reverseGeocodeLandmark(lat, lng) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&zoom=17&addressdetails=1&lat=${lat}&lon=${lng}`
  const data = await fetchJsonWithTimeout(url, {}, 3800)
  if (!data) return null
  const addr = data.address ?? {}
  const poi = addr.amenity || addr.school || addr.shop || addr.leisure || addr.building || addr.public_building
  const road = addr.road || addr.pedestrian || addr.residential
  const area = addr.neighbourhood || addr.suburb || addr.town || addr.village || addr.city_district || addr.city
  if (poi) {
    return {
      nombre: area ? `${poi}, ${area}` : poi,
      categoria: 'Zona reconocida',
    }
  }
  const parts = [road, area].filter(Boolean)
  const unique = [...new Set(parts)]
  if (unique.length) {
    return {
      nombre: unique.slice(0, 2).join(', '),
      categoria: 'Cruce / vía local',
    }
  }
  if (data.display_name) {
    return {
      nombre: data.display_name.split(',').slice(0, 2).map(s => s.trim()).join(', '),
      categoria: 'Zona local',
    }
  }
  return null
}

function classifyOsmElement(tags = {}) {
  const name = String(tags.name || tags.official_name || tags.short_name || '').trim()
  if (tags.highway === 'bus_stop' || tags.public_transport === 'platform' || tags.public_transport === 'stop_position') {
    return {
      priority: name ? 100 : 88,
      categoria: 'Parada oficial de bus',
      nombre: name ? `Parada ${name}` : 'Parada oficial de bus',
    }
  }
  if (!name || /\b(licorera|cantina|bar|casino|motel|club nocturno)\b/i.test(name)) return null

  if (['school', 'college', 'kindergarten', 'university'].includes(tags.amenity)) {
    return { priority: 94, categoria: 'Centro educativo', nombre: `Frente a ${name}` }
  }
  if (tags.amenity === 'place_of_worship') {
    return { priority: 92, categoria: 'Iglesia / referencia', nombre: `Frente a ${name}` }
  }
  if (['park', 'plaza', 'pitch'].includes(tags.leisure) || tags.place === 'square') {
    return { priority: 90, categoria: 'Parque / plaza', nombre: name }
  }
  if (['clinic', 'hospital', 'pharmacy', 'community_centre', 'townhall', 'police', 'bank', 'post_office'].includes(tags.amenity)) {
    return { priority: 88, categoria: 'Servicio público', nombre: `Frente a ${name}` }
  }
  if (['supermarket', 'mall', 'department_store', 'convenience', 'bakery', 'hardware', 'chemist', 'books', 'clothes'].includes(tags.shop)) {
    return { priority: 88, categoria: 'Zona comercial', nombre: `Frente a ${name}` }
  }
  if (['restaurant', 'fast_food', 'cafe'].includes(tags.amenity)) {
    return { priority: 82, categoria: 'Punto de referencia', nombre: `Frente a ${name}` }
  }
  if (['stadium', 'sports_centre', 'playground'].includes(tags.leisure)) {
    return { priority: 88, categoria: 'Zona deportiva / parque', nombre: name }
  }
  if (tags.amenity === 'fuel') {
    return { priority: 84, categoria: 'Estación de servicio', nombre: `Frente a ${name}` }
  }
  if (tags.amenity === 'marketplace' || tags.amenity === 'bus_station') {
    return { priority: 96, categoria: 'Zona de abordaje', nombre: name }
  }
  if (['commercial', 'retail', 'school', 'church', 'civic', 'public', 'hospital'].includes(tags.building)) {
    return { priority: 84, categoria: 'Zona reconocida', nombre: `Frente a ${name}` }
  }
  return null
}

function buildPolylineMetrics(coords) {
  const cum = [0]
  for (let i = 1; i < coords.length; i += 1) {
    cum.push(cum[i - 1] + haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]))
  }
  return { cum, total: cum[cum.length - 1] || 0 }
}

function projectToPolyline(lat, lng, coords, cum) {
  let bestDist = Infinity
  let bestAlong = 0
  let bestIdx = 0
  const stride = coords.length > 260 ? Math.ceil(coords.length / 260) : 1
  for (let i = 0; i < coords.length; i += stride) {
    const d = haversineMeters(lat, lng, coords[i][0], coords[i][1])
    if (d < bestDist) {
      bestDist = d
      bestAlong = cum[i]
      bestIdx = i
    }
  }
  // Refine locally around bestIdx
  const start = Math.max(0, bestIdx - stride)
  const end = Math.min(coords.length - 1, bestIdx + stride)
  for (let i = start; i <= end; i += 1) {
    const d = haversineMeters(lat, lng, coords[i][0], coords[i][1])
    if (d < bestDist) {
      bestDist = d
      bestAlong = cum[i]
      bestIdx = i
    }
  }
  return {
    distanceToRoute: bestDist,
    alongMeters: bestAlong,
    snappedLat: coords[bestIdx][0],
    snappedLng: coords[bestIdx][1],
  }
}

async function fetchPhotonRecognizedNear(lat, lng, coords, cum) {
  const url = `https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=20&radius=0.5`
  const data = await fetchJsonWithTimeout(url, {}, 3500)
  const features = Array.isArray(data?.features) ? data.features : []
  const candidates = []
  for (const feat of features) {
    const props = feat.properties ?? {}
    const geom = feat.geometry?.coordinates
    if (!Array.isArray(geom) || geom.length < 2) continue
    const tags = {}
    if (props.osm_key && props.osm_value) tags[props.osm_key] = props.osm_value
    if (props.name) tags.name = props.name
    const info = classifyOsmElement(tags)
    if (!info) continue
    const pLat = Number(geom[1])
    const pLng = Number(geom[0])
    const proj = projectToPolyline(pLat, pLng, coords, cum)
    if (proj.distanceToRoute > 260) continue
    candidates.push({
      id: `photon:${props.osm_type ?? 'N'}:${props.osm_id ?? `${pLat},${pLng}`}`,
      nombre: info.nombre,
      categoria: info.categoria,
      priority: info.priority,
      latitud: Number(proj.snappedLat.toFixed(6)),
      longitud: Number(proj.snappedLng.toFixed(6)),
      alongMeters: proj.alongMeters,
      distanceToRoute: proj.distanceToRoute,
    })
  }
  return candidates
}

async function fetchRecognizedStoppingCandidates(coords, cum) {
  if (coords.length < 2) return []
  let minLat = Infinity
  let maxLat = -Infinity
  let minLng = Infinity
  let maxLng = -Infinity
  for (const [lat, lng] of coords) {
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
    if (lng < minLng) minLng = lng
    if (lng > maxLng) maxLng = lng
  }

  // Expand bbox ~260 m around route, cap to avoid huge Overpass scans on cross-country lines
  const pad = 0.0026
  const s = (minLat - pad).toFixed(5)
  const w = (minLng - pad).toFixed(5)
  const n = (maxLat + pad).toFixed(5)
  const e = (maxLng + pad).toFixed(5)
  if ((maxLat - minLat) > 0.6 || (maxLng - minLng) > 0.6) return []

  const bbox = `${s},${w},${n},${e}`
  const query = `[out:json][timeout:8];
(
  node["highway"="bus_stop"](${bbox});
  node["public_transport"="platform"](${bbox});
  node["amenity"~"school|college|kindergarten|place_of_worship|clinic|hospital|pharmacy|community_centre|townhall|bank|fuel|bus_station|marketplace"]["name"](${bbox});
  way["amenity"~"school|college|place_of_worship|hospital|marketplace"]["name"](${bbox});
  node["shop"~"supermarket|mall|convenience|bakery"]["name"](${bbox});
  way["leisure"~"park|plaza"]["name"](${bbox});
  node["leisure"~"park|plaza"]["name"](${bbox});
);
out center 250;`

  let payload
  try {
    payload = await Promise.any(OVERPASS_ENDPOINTS.map(async endpoint => {
      const res = await fetchJsonWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(query)}`,
        },
        4500,
      )
      if (!Array.isArray(res?.elements)) throw new Error('empty')
      return res
    }))
  } catch {
    payload = null
  }

  if (!Array.isArray(payload?.elements)) return []

  const candidates = []
  for (const el of payload.elements) {
    const lat = Number(el.lat ?? el.center?.lat)
    const lng = Number(el.lon ?? el.center?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    const info = classifyOsmElement(el.tags)
    if (!info) continue
    const proj = projectToPolyline(lat, lng, coords, cum)
    // Only keep stops/landmarks actually reachable along the route (<= 220 m off-route)
    if (proj.distanceToRoute > 220) continue
    candidates.push({
      id: `${el.type}:${el.id}`,
      nombre: info.nombre,
      categoria: info.categoria,
      priority: info.priority,
      latitud: Number(proj.snappedLat.toFixed(6)),
      longitud: Number(proj.snappedLng.toFixed(6)),
      alongMeters: proj.alongMeters,
      distanceToRoute: proj.distanceToRoute,
    })
  }
  return candidates
}

function safeRoadStepCandidates(steps, coords, cum) {
  const out = []
  for (const step of steps ?? []) {
    const name = String(step.name || '').trim()
    if (!name) continue
    // Avoid unsafe expressways/highways for random student stops
    if (/autopista|circunvalaci[oó]n|general ca[nñ]as|pr[oó]spero fern[aá]ndez|florencio del castillo|ruta 27|ruta 39/i.test(name)) {
      continue
    }
    const loc = step.maneuver?.location
    if (!Array.isArray(loc) || loc.length < 2) continue
    const lat = Number(loc[1])
    const lng = Number(loc[0])
    const proj = projectToPolyline(lat, lng, coords, cum)
    out.push({
      id: `step:${name}:${Math.round(proj.alongMeters)}`,
      nombre: `Cruce ${name}`,
      categoria: 'Cruce seguro',
      priority: 45,
      latitud: Number(proj.snappedLat.toFixed(6)),
      longitud: Number(proj.snappedLng.toFixed(6)),
      alongMeters: proj.alongMeters,
      distanceToRoute: proj.distanceToRoute,
    })
  }
  return out
}

function interpolateAlongPolyline(coords, cum, total, fraction) {
  if (!coords.length) return null
  if (coords.length === 1 || fraction <= 0 || total <= 0) {
    return { lat: coords[0][0], lng: coords[0][1], meters: 0 }
  }
  if (fraction >= 1) {
    const last = coords[coords.length - 1]
    return { lat: last[0], lng: last[1], meters: total }
  }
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
    meters: target,
  }
}

function adaptiveStopCount(distanceMeters) {
  const km = Number(distanceMeters || 0) / 1000
  if (km < 1.2) return 2
  if (km < 2.5) return 3
  if (km < 4.5) return 4
  return 5
}

async function fetchRoadRoute(waypoints, withSteps = false) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) return null
  const coordStr = waypoints.map(([lat, lng]) => `${Number(lng)},${Number(lat)}`).join(';')
  const params = `overview=full&geometries=geojson${withSteps ? '&steps=true' : ''}`
  try {
    return await Promise.any(OSRM_ROUTERS.map(async base => {
      const data = await fetchJsonWithTimeout(`${base}/${coordStr}?${params}`, {}, 8000)
      const route = data?.code === 'Ok' ? data.routes?.[0] : null
      if (!route?.geometry?.coordinates?.length || route.geometry.coordinates.length < 2) {
        throw new Error('no_route')
      }
      return {
        trayecto: route.geometry.coordinates.map(([lng, lat]) => [Number(lat), Number(lng)]),
        distancia_m: Number(route.distance || 0),
        duracion_s: Number(route.duration || 0),
        steps: (route.legs ?? []).flatMap(leg => leg.steps ?? []),
      }
    }))
  } catch {
    return null
  }
}

export async function buildRoadPolylineForStops(paradas) {
  const valid = (paradas ?? []).filter(s => s.latitud != null && s.longitud != null)
  if (valid.length < 2) return { trayecto: [], distancia_km: 0, duracion_min: 0 }
  const road = await fetchRoadRoute(valid.map(s => [s.latitud, s.longitud]), false)
  if (!road) return { trayecto: [], distancia_km: 0, duracion_min: 0 }
  return {
    trayecto: road.trayecto,
    distancia_km: Number((road.distancia_m / 1000).toFixed(2)),
    duracion_min: Math.max(1, Math.round(road.duracion_s / 60)),
  }
}

async function runStopRecommenderAgent({ user, distanceKm, durationMin, paradas, recognizedCount }) {
  const started = Date.now()
  const middle = paradas.slice(1, -1)
  const fallback = middle.length > 0
    ? `Agente de Paradas IA recomendó ${paradas.length} paradas en ${distanceKm} km (~${durationMin} min), priorizando zonas seguras y puntos reconocidos (${middle.map(p => p.nombre).join(' · ')}).`
    : `Agente de Paradas IA recomendó ruta directa de ${paradas.length} paradas en ${distanceKm} km (~${durationMin} min) al tratarse de un trayecto corto.`

  let recomendacion = fallback
  let modelo = 'agente-paradas-geoespacial'

  try {
    const task = 'Eres el Agente Recomendador de Paradas de RutaSegura CR. En UNA sola oración breve en español (máximo 190 caracteres), explica por qué las paradas reales verificadas adjuntas son seguras y convenientes para estudiantes en Costa Rica. No inventes calles ni datos personales.'
    const payload = {
      distancia_km: distanceKm,
      duracion_min: durationMin,
      total_paradas: paradas.length,
      zonas_reconocidas: recognizedCount,
      paradas: paradas.map(p => ({ orden: p.orden, nombre: p.nombre, categoria: p.categoria, km: p.km })),
    }
    const aiRes = await Promise.race([
      modelAnswer(task, payload),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500)),
    ])
    if (aiRes?.respuesta && aiRes.respuesta.trim().length >= 12) {
      recomendacion = aiRes.respuesta.trim().slice(0, 260)
      modelo = process.env.AI_MODEL || 'llama-local'
    }
  } catch {
    // Respuesta estructurada garantizada con herramientas geoespaciales OSM + OSRM
  }

  const duration = Math.max(1, Date.now() - started)
  let ejecucionId = null
  try {
    const [meta] = await select("SELECT version_esquema FROM agentes_ia WHERE codigo='ruta_optima' LIMIT 1")
    if (meta) {
      await write(`INSERT INTO ejecuciones_ia(agente,solicitante_id,version_esquema,modelo,iniciado_en,duracion_ms,estado,salida_anonimizada)
        VALUES ('ruta_optima',$user,$version,$modelo,$started,$duration,'ok',$salida)`,
      {
        user: user?.id ?? null,
        version: meta.version_esquema,
        modelo,
        started: new Date(started).toISOString(),
        duration,
        salida: recomendacion.slice(0, 1000),
      })
      const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id')
      ejecucionId = Number(id)
    }
  } catch {
    // No bloquear el trazado si falla el registro de auditoría
  }

  return {
    codigo: 'ruta_optima',
    nombre: 'Agente Recomendador de Paradas IA',
    modelo,
    recomendacion,
    ejecucion_id: ejecucionId,
  }
}

export async function planRouteWithStops(input, user = null) {
  const requestedCount = Number(input.cantidadParadas)
  const explicitCount = Number.isFinite(requestedCount) && requestedCount >= 2 && requestedCount <= 10
    ? Math.trunc(requestedCount)
    : null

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

  const road = await fetchRoadRoute([[origin.lat, origin.lng], [dest.lat, dest.lng]], true)
  if (!road) {
    throw new HttpError(502, 'ruta_no_disponible', 'No se pudo calcular la ruta por carretera entre esos dos puntos. Verifica que ambos tengan acceso vial e inténtalo de nuevo.')
  }
  const polyline = road.trayecto
  const distanceMeters = road.distancia_m
  const durationSeconds = road.duracion_s
  const steps = road.steps
  const source = 'osrm_carretera'

  const { cum, total } = buildPolylineMetrics(polyline)
  const stopCount = explicitCount ?? adaptiveStopCount(distanceMeters || total)
  const slotSamples = Array.from({ length: stopCount }, (_, i) => {
    const f = stopCount === 1 ? 0 : i / (stopCount - 1)
    return interpolateAlongPolyline(polyline, cum, total, f)
  })
  const [osmCandidates, ...photonBuckets] = await Promise.all([
    fetchRecognizedStoppingCandidates(polyline, cum),
    ...slotSamples.map(pt => fetchPhotonRecognizedNear(pt.lat, pt.lng, polyline, cum)),
  ])
  const photonCandidates = photonBuckets.flat()
  const stepCandidates = safeRoadStepCandidates(steps, polyline, cum)
  const allCandidates = [...osmCandidates, ...photonCandidates, ...stepCandidates]

  const minSpacing = Math.max(140, total / Math.max(stopCount * 2.1, 3))
  const slotWindow = Math.max(320, total / Math.max(stopCount - 1, 1) * 0.58)

  const startCoord = polyline[0]
  const endCoord = polyline[polyline.length - 1]
  const [startRev, endRev] = await Promise.all([
    origin.label ? Promise.resolve(null) : reverseGeocodeLandmark(startCoord[0], startCoord[1]),
    dest.label ? Promise.resolve(null) : reverseGeocodeLandmark(endCoord[0], endCoord[1]),
  ])

  const startName = origin.label
    ? `Inicio · ${origin.label}`
    : (startRev?.nombre ? `Inicio · ${startRev.nombre}` : 'Punto de inicio')
  const endName = dest.label
    ? `Destino · ${dest.label}`
    : (endRev?.nombre ? `Destino · ${endRev.nombre}` : 'Punto final')

  const startStop = {
    orden: 1,
    nombre: startName.slice(0, 120),
    categoria: 'Punto de inicio',
    latitud: Number(startCoord[0].toFixed(6)),
    longitud: Number(startCoord[1].toFixed(6)),
    km: 0,
  }
  const endStop = {
    orden: stopCount,
    nombre: endName.slice(0, 120),
    categoria: 'Punto final',
    latitud: Number(endCoord[0].toFixed(6)),
    longitud: Number(endCoord[1].toFixed(6)),
    km: Number((total / 1000).toFixed(2)),
  }

  const chosenPositions = [0, total]
  const usedNames = new Set([startStop.nombre.toLowerCase(), endStop.nombre.toLowerCase()])
  const middleStops = []

  for (let i = 1; i < stopCount - 1; i += 1) {
    const fraction = i / (stopCount - 1)
    const targetMeters = total * fraction

    let best = null
    let bestScore = -Infinity

    for (const cand of allCandidates) {
      const deltaAlong = Math.abs(cand.alongMeters - targetMeters)
      if (deltaAlong > slotWindow) continue
      if (chosenPositions.some(pos => Math.abs(pos - cand.alongMeters) < minSpacing)) continue
      const normName = cand.nombre.toLowerCase()
      if (usedNames.has(normName) && cand.priority < 95) continue

      const alongPenalty = (deltaAlong / Math.max(1, slotWindow)) * 28
      const offRoutePenalty = (cand.distanceToRoute / 220) * 18
      const score = cand.priority - alongPenalty - offRoutePenalty
      if (score > bestScore) {
        bestScore = score
        best = cand
      }
    }

    if (best) {
      chosenPositions.push(best.alongMeters)
      usedNames.add(best.nombre.toLowerCase())
      middleStops.push({
        nombre: best.nombre.slice(0, 120),
        categoria: best.categoria,
        latitud: best.latitud,
        longitud: best.longitud,
        km: Number((best.alongMeters / 1000).toFixed(2)),
      })
      continue
    }

    const pt = interpolateAlongPolyline(polyline, cum, total, fraction)
    const lat = Number(pt.lat.toFixed(6))
    const lng = Number(pt.lng.toFixed(6))
    chosenPositions.push(pt.meters)

    const rev = await reverseGeocodeLandmark(lat, lng)
    const label = rev?.nombre || `Parada ${i + 1} · Sector km ${(pt.meters / 1000).toFixed(1)}`
    middleStops.push({
      nombre: label.slice(0, 120),
      categoria: rev?.categoria || 'Zona local',
      latitud: lat,
      longitud: lng,
      km: Number((pt.meters / 1000).toFixed(2)),
    })
  }

  middleStops.sort((a, b) => a.km - b.km)
  const paradas = [startStop, ...middleStops, endStop].map((stop, idx) => ({ ...stop, orden: idx + 1 }))
  const recognizedCount = paradas.filter(p => p.categoria && !p.categoria.includes('local')).length
  const distanceKm = Number((distanceMeters / 1000).toFixed(2))
  const durationMin = Math.max(1, Math.round(durationSeconds / 60))

  const agenteIa = await runStopRecommenderAgent({
    user,
    distanceKm,
    durationMin,
    paradas,
    recognizedCount,
  })

  return {
    fuente: source,
    distancia_km: distanceKm,
    duracion_min: durationMin,
    zonas_reconocidas: recognizedCount,
    trayecto: polyline,
    paradas,
    agente_ia: agenteIa,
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
  const paradas = await select(`SELECT orden, nombre, latitud, longitud FROM paradas
    WHERE ruta_id=$id ORDER BY orden ASC LIMIT 200`, { id: routeId })
  const road = await buildRoadPolylineForStops(paradas)
  return {
    paradas,
    trayecto: road.trayecto,
    distancia_km: road.distancia_km,
    duracion_min: road.duracion_min,
  }
}

export async function getTripPlannedRoute(user, tripId, studentId = null) {
  const isAdmin = user.roles.includes('admin')
  const [trip] = await select(`SELECT c.id, c.ruta_id, c.operador_id, c.inicio_en, c.cierre_en, r.nombre AS ruta
    FROM recorridos c JOIN rutas r ON r.id=c.ruta_id
    WHERE c.id=$tripId LIMIT 1`, { tripId })
  if (!trip) throw new HttpError(404, 'recurso_no_encontrado', 'Recorrido no encontrado.')

  let allowed = isAdmin || trip.operador_id === user.id
  let familyStops
  if (!allowed && trip.inicio_en && !trip.cierre_en && user.roles.includes('encargado')) {
    familyStops = await select(`SELECT DISTINCT p.orden_programado FROM pasajeros_recorrido p
      JOIN estudiantes e ON e.id=p.estudiante_id
      WHERE p.recorrido_id=$tripId AND e.encargado_id=$userId AND e.anonimizado_en IS NULL
        AND ($studentId IS NULL OR p.estudiante_id=$studentId)`,
    { tripId, userId: user.id, studentId })
    allowed = familyStops.length > 0
  }
  if (!allowed) throw new HttpError(403, 'acceso_denegado', 'No tienes permiso para ver este recorrido.')

  const paradas = await select(`SELECT orden, nombre, latitud, longitud FROM paradas
    WHERE ruta_id=$rutaId ORDER BY orden ASC LIMIT 200`, { rutaId: trip.ruta_id })
  const road = await buildRoadPolylineForStops(paradas)
  return {
    ruta_id: trip.ruta_id,
    ruta: trip.ruta,
    ...(familyStops?.length === 1 && { parada_programada: familyStops[0].orden_programado }),
    paradas: familyStops
      ? paradas.filter(stop => familyStops.some(row => Number(row.orden_programado) === Number(stop.orden)))
        .map(stop => ({ ...stop, nombre: 'Parada del estudiante' }))
      : paradas,
    trayecto: road.trayecto,
    distancia_km: road.distancia_km,
    duracion_min: road.duracion_min,
  }
}

export async function getStudentRouteMap(user, studentId, routeId, family) {
  const [assignment] = await select(`SELECT a.orden_parada, r.nombre AS ruta
    FROM asignaciones a JOIN estudiantes e ON e.id=a.estudiante_id
    JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
    WHERE a.estudiante_id=$studentId AND a.ruta_id=$routeId AND e.anonimizado_en IS NULL
      AND (($family=1 AND e.encargado_id=$userId) OR ($family=0 AND m.chofer_id=$userId))
    LIMIT 1`, { studentId, routeId, family: Number(family), userId: user.id })
  if (!assignment) throw new HttpError(404, 'ruta_estudiante_no_encontrada', 'No hay una ruta con esa asignación para tu cuenta.')
  const stops = await select(`SELECT orden,nombre,latitud,longitud FROM paradas
    WHERE ruta_id=$routeId ORDER BY orden LIMIT 200`, { routeId })
  const road = await buildRoadPolylineForStops(stops)
  const selectedStop = stops.find(stop => Number(stop.orden) === Number(assignment.orden_parada))
  const coordinates = stops.filter(stop => stop.latitud != null && stop.longitud != null)
    .map(stop => [stop.latitud, stop.longitud])
  const aproximado = road.trayecto.length === 0 && coordinates.length >= 2
  return {
    ...road,
    trayecto: aproximado ? coordinates : road.trayecto,
    aproximado,
    ruta: assignment.ruta,
    paradas: selectedStop ? [{ ...selectedStop, nombre: 'Parada del estudiante' }] : [],
    parada_programada: assignment.orden_parada,
  }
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
