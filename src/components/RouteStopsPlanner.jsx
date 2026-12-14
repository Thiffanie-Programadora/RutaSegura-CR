import { useCallback, useEffect, useRef, useState } from 'react'
import { control, divIcon, layerGroup, map as createMap, marker, polyline, tileLayer } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowUpDown, Crosshair, Loader2, MapPin, Navigation, RotateCcw, Save, Sparkles } from 'lucide-react'
import { StopsAgentChat } from './StopsAgentChat'
import { Notice, Panel } from './ui'
import { api } from '../services/api'

const defaultCenter = [9.898, -84.065]
const tiles = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const attribution = import.meta.env.VITE_MAP_ATTRIBUTION
  || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

function numberedIcon(order, total) {
  const roleClass = order === 1
    ? 'stop-pin-start'
    : (total > 1 && order === total ? 'stop-pin-end' : 'stop-pin-mid')
  return divIcon({
    className: 'route-stop-pin-wrap',
    html: `<span class="route-stop-pin ${roleClass}">${order}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

function PlaceInput({ token, label, kind, value, placeholder, disabled, onChangeText, onSelectPlace }) {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const skipNextFetch = useRef(false)

  useEffect(() => {
    const q = value.trim()
    if (skipNextFetch.current) {
      skipNextFetch.current = false
      return
    }
    if (q.length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setLoading(true)
      api(`/operaciones/rutas/sugerencias?q=${encodeURIComponent(q)}`, { token, signal: controller.signal })
        .then(rows => {
          if (controller.signal.aborted) return
          setItems(Array.isArray(rows) ? rows : [])
          setOpen(true)
        })
        .catch(() => {
          if (!controller.signal.aborted) setItems([])
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 220)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [value, token])

  const visibleItems = value.trim().length >= 2 ? items : []

  function pick(place) {
    skipNextFetch.current = true
    setOpen(false)
    setItems([])
    onSelectPlace(place)
  }

  return (
    <div className="rp-auto-wrap">
      <div className={'uber-field' + (open ? ' uber-field-focused' : '')}>
        <span className={'uber-marker ' + (kind === 'origin' ? 'uber-marker-dot' : 'uber-marker-sq')} aria-hidden="true" />
        <div className="uber-field-body">
          <span className="uber-field-label">{label}</span>
          <input
            value={value}
            onChange={event => {
              const next = event.target.value
              onChangeText(next)
              if (next.trim().length < 2) {
                setItems([])
                setLoading(false)
                setOpen(false)
              } else {
                setOpen(true)
              }
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 180)}
            onKeyDown={event => { if (event.key === 'Escape') setOpen(false) }}
            placeholder={placeholder}
            maxLength={140}
            disabled={disabled}
            autoComplete="off"
            aria-label={label}
          />
        </div>
        {loading && value.trim().length >= 2 && <Loader2 size={15} className="spin uber-field-spin" aria-hidden="true" />}
      </div>

      {open && visibleItems.length > 0 && (
        <ul className="uber-suggest-list" role="listbox" aria-label={`Sugerencias para ${label}`}>
          {visibleItems.map(place => (
            <li key={place.id}>
              <button
                type="button"
                className="uber-suggest-item"
                onMouseDown={event => { event.preventDefault(); pick(place) }}
              >
                <span className="uber-pin-circle" aria-hidden="true">
                  <MapPin size={16} />
                </span>
                <span className="uber-suggest-text">
                  <strong>{place.nombre}</strong>
                  <small>{place.detalle}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function RouteStopsPlanner({ token, routes = [], onStopsSaved }) {
  const mapBox = useRef(null)
  const mapRef = useRef(null)
  const overlayRef = useRef(null)
  const routeHaloRef = useRef(null)
  const routeLineRef = useRef(null)
  const pointsRef = useRef({ origin: null, dest: null })
  const stopsRef = useRef([])
  const planCoordsRef = useRef([])
  const activeRouteRef = useRef('')
  const onStopsSavedRef = useRef(onStopsSaved)
  const runPlannerRef = useRef(null)

  const [selectedRouteId, setSelectedRouteId] = useState('')
  const [originText, setOriginText] = useState('')
  const [destText, setDestText] = useState('')
  const [originCoord, setOriginCoord] = useState(null)
  const [destCoord, setDestCoord] = useState(null)
  const [plan, setPlan] = useState(null)
  const [stops, setStops] = useState([])
  const [dirtyStops, setDirtyStops] = useState(false)
  const [busyPlan, setBusyPlan] = useState(false)
  const [busySave, setBusySave] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const activeRouteId = selectedRouteId || (routes[0] ? String(routes[0].id) : '')
  const activeRoute = routes.find(r => String(r.id) === activeRouteId)

  useEffect(() => { stopsRef.current = stops }, [stops])
  useEffect(() => { planCoordsRef.current = plan?.trayecto ?? [] }, [plan])
  useEffect(() => { activeRouteRef.current = activeRouteId }, [activeRouteId])
  useEffect(() => { onStopsSavedRef.current = onStopsSaved }, [onStopsSaved])

  const drawOverlay = useCallback((coords, stopItems, fit = true) => {
    const instance = mapRef.current
    const overlay = overlayRef.current
    const halo = routeHaloRef.current
    const line = routeLineRef.current
    if (!instance || !overlay || !line || !halo) return

    overlay.clearLayers()
    const lineCoords = coords?.length >= 2 ? coords : []

    halo.setLatLngs(lineCoords)
    line.setLatLngs(lineCoords)

    const bounds = [...lineCoords]
    const total = stopItems.length
    for (const stop of stopItems) {
      if (stop.latitud == null || stop.longitud == null) continue
      const latlng = [Number(stop.latitud), Number(stop.longitud)]
      bounds.push(latlng)
      const pin = marker(latlng, {
        icon: numberedIcon(stop.orden, total),
        draggable: total >= 2,
      }).addTo(overlay)
      pin.bindTooltip(
        `#${stop.orden} · ${stop.nombre}${stop.categoria ? ` (${stop.categoria})` : ''}`,
        { direction: 'top', offset: [0, -12] },
      )
      pin.on('dragend', evt => {
        const pos = evt.target.getLatLng()
        const nextLat = Number(pos.lat.toFixed(6))
        const nextLng = Number(pos.lng.toFixed(6))
        const updated = stopsRef.current.map(item =>
          item.orden === stop.orden ? { ...item, latitud: nextLat, longitud: nextLng } : item,
        )
        const routeId = activeRouteRef.current
        stopsRef.current = updated
        planCoordsRef.current = []
        halo.setLatLngs([])
        line.setLatLngs([])
        setStops(updated)
        setDirtyStops(true)
        setPlan(prev => prev && { ...prev, trayecto: [], distancia_km: null, duracion_min: null })
        const waypoints = updated
          .filter(s => s.latitud != null && s.longitud != null)
          .map(s => ({ latitud: Number(s.latitud), longitud: Number(s.longitud) }))
        if (waypoints.length >= 2) {
          api('/operaciones/rutas/trayecto', { token, method: 'POST', body: { paradas: waypoints } })
            .then(road => {
              if (activeRouteRef.current !== routeId || stopsRef.current !== updated || !road?.trayecto?.length) return
              planCoordsRef.current = road.trayecto
              halo.setLatLngs(road.trayecto)
              line.setLatLngs(road.trayecto)
              setPlan(prev => ({ ...(prev ?? {}), ...road }))
            })
            .catch(() => {})
        }
      })
    }

    if (fit && bounds.length >= 2) {
      instance.fitBounds(bounds, { padding: [42, 42], maxZoom: 16 })
    } else if (fit && bounds.length === 1) {
      instance.setView(bounds[0], 14)
    }
  }, [token])

  const runPlanner = useCallback(async (payload) => {
    setBusyPlan(true)
    setFeedback(null)
    try {
      const result = await api('/operaciones/rutas/planificar', {
        token,
        method: 'POST',
        body: payload,
      })
      const generated = result.paradas ?? []
      setPlan(result)
      setStops(generated)
      setDirtyStops(false)
      drawOverlay(result.trayecto ?? [], generated, true)

      const targetRouteId = activeRouteRef.current
      if (targetRouteId && generated.length >= 2) {
        const cleanStops = generated.map((s, idx) => ({
          orden: idx + 1,
          nombre: String(s.nombre || `Parada ${idx + 1}`).trim().slice(0, 120),
          ...(s.latitud != null && s.longitud != null ? { latitud: Number(s.latitud), longitud: Number(s.longitud) } : {}),
        }))
        await api(`/operaciones/rutas/${targetRouteId}/paradas/lote`, {
          token,
          method: 'PUT',
          body: { paradas: cleanStops },
        })
        onStopsSavedRef.current?.()
      }
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusyPlan(false)
    }
  }, [token, drawOverlay])

  useEffect(() => {
    runPlannerRef.current = runPlanner
  }, [runPlanner])

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapBox.current) return
    const instance = createMap(mapBox.current, {
      zoomControl: false,
      scrollWheelZoom: true,
    }).setView(defaultCenter, 13)
    tileLayer(tiles, { attribution, maxZoom: 19 }).addTo(instance)
    control.zoom({ position: 'bottomright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(instance)

    const halo = polyline([], { color: '#0b253c', weight: 8, opacity: 0.22 }).addTo(instance)
    const line = polyline([], { color: '#008391', weight: 5, opacity: 0.95 }).addTo(instance)
    const overlay = layerGroup().addTo(instance)

    mapRef.current = instance
    routeHaloRef.current = halo
    routeLineRef.current = line
    overlayRef.current = overlay

    instance.on('click', event => {
      const { lat, lng } = event.latlng
      const current = pointsRef.current

      if (!current.origin || (current.origin && current.dest)) {
        pointsRef.current = { origin: { lat, lng }, dest: null }
        setPlan(null)
        setFeedback(null)
        const startStop = [{
          orden: 1,
          nombre: 'Punto de inicio',
          latitud: Number(lat.toFixed(6)),
          longitud: Number(lng.toFixed(6)),
          km: 0,
        }]
        setStops(startStop)
        drawOverlay([], startStop, false)
        return
      }

      const origin = current.origin
      pointsRef.current = { origin, dest: { lat, lng } }
      void runPlannerRef.current?.({
        origenLat: Number(origin.lat.toFixed(6)),
        origenLng: Number(origin.lng.toFixed(6)),
        destinoLat: Number(lat.toFixed(6)),
        destinoLng: Number(lng.toFixed(6)),
      })
    })

    return () => {
      instance.remove()
      mapRef.current = null
      routeHaloRef.current = null
      routeLineRef.current = null
      overlayRef.current = null
    }
  }, [drawOverlay])

  // Load saved stops + real road geometry for selected route
  useEffect(() => {
    if (!activeRouteId) return
    const controller = new AbortController()
    api(`/operaciones/rutas/${activeRouteId}/paradas`, { token, signal: controller.signal })
      .then(res => {
        if (controller.signal.aborted) return
        const saved = Array.isArray(res) ? res : (res?.paradas ?? [])
        const trayecto = Array.isArray(res) ? [] : (res?.trayecto ?? [])
        const valid = saved.filter(s => s.latitud != null && s.longitud != null)
        if (valid.length > 0) {
          setStops(saved)
          if (saved.length >= 2) {
            const first = saved[0]
            const last = saved[saved.length - 1]
            setOriginText(String(first.nombre || '').replace(/^Inicio\s*·\s*/i, ''))
            setDestText(String(last.nombre || '').replace(/^Destino\s*·\s*/i, ''))
            setOriginCoord(first.latitud != null ? { lat: Number(first.latitud), lng: Number(first.longitud) } : null)
            setDestCoord(last.latitud != null ? { lat: Number(last.latitud), lng: Number(last.longitud) } : null)
          }
          setPlan(trayecto.length >= 2 ? {
            trayecto,
            distancia_km: res.distancia_km,
            duracion_min: res.duracion_min,
          } : null)
          pointsRef.current = { origin: null, dest: null }
          drawOverlay(trayecto, valid, true)
        } else {
          setStops([])
          setOriginText('')
          setDestText('')
          setOriginCoord(null)
          setDestCoord(null)
          setPlan(null)
          drawOverlay([], [], false)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [activeRouteId, token, drawOverlay])

  async function handleTextPlan(event) {
    event.preventDefault()
    if (!originText.trim() || !destText.trim()) {
      setFeedback({ error: true, message: 'Escribe inicio y destino, o haz dos clics en el mapa.' })
      return
    }
    pointsRef.current = { origin: null, dest: null }
    await runPlanner({
      ...(originCoord
        ? { origenLat: originCoord.lat, origenLng: originCoord.lng, origenTexto: originText.trim() }
        : { origenTexto: originText.trim() }),
      ...(destCoord
        ? { destinoLat: destCoord.lat, destinoLng: destCoord.lng, destinoTexto: destText.trim() }
        : { destinoTexto: destText.trim() }),
    })
  }

  function selectOriginPlace(place) {
    const coord = { lat: place.lat, lng: place.lng }
    setOriginText(place.etiqueta)
    setOriginCoord(coord)
    pointsRef.current = { ...pointsRef.current, origin: coord }
    if (destCoord) {
      void runPlanner({
        origenLat: coord.lat,
        origenLng: coord.lng,
        origenTexto: place.etiqueta,
        destinoLat: destCoord.lat,
        destinoLng: destCoord.lng,
        destinoTexto: destText.trim() || undefined,
      })
    } else if (mapRef.current) {
      mapRef.current.flyTo([coord.lat, coord.lng], 14, { duration: 0.5 })
      drawOverlay([], [{ orden: 1, nombre: `Inicio · ${place.nombre}`, latitud: coord.lat, longitud: coord.lng }], false)
    }
  }

  function selectDestPlace(place) {
    const coord = { lat: place.lat, lng: place.lng }
    setDestText(place.etiqueta)
    setDestCoord(coord)
    pointsRef.current = { ...pointsRef.current, dest: coord }
    if (originCoord) {
      void runPlanner({
        origenLat: originCoord.lat,
        origenLng: originCoord.lng,
        origenTexto: originText.trim() || undefined,
        destinoLat: coord.lat,
        destinoLng: coord.lng,
        destinoTexto: place.etiqueta,
      })
    } else if (originText.trim()) {
      void runPlanner({
        origenTexto: originText.trim(),
        destinoLat: coord.lat,
        destinoLng: coord.lng,
        destinoTexto: place.etiqueta,
      })
    } else if (mapRef.current) {
      mapRef.current.flyTo([coord.lat, coord.lng], 14, { duration: 0.5 })
    }
  }

  function swapPlaces() {
    setOriginText(destText)
    setDestText(originText)
    setOriginCoord(destCoord)
    setDestCoord(originCoord)
  }

  function handleReset() {
    pointsRef.current = { origin: null, dest: null }
    setPlan(null)
    setStops([])
    setOriginText('')
    setDestText('')
    setOriginCoord(null)
    setDestCoord(null)
    setDirtyStops(false)
    setFeedback(null)
    drawOverlay([], [], false)
  }

  function focusStop(stop) {
    if (!mapRef.current || stop.latitud == null || stop.longitud == null) return
    mapRef.current.flyTo([Number(stop.latitud), Number(stop.longitud)], 16, { duration: 0.45 })
  }

  function renameStop(order, value) {
    setDirtyStops(true)
    setStops(current => {
      const updated = current.map(s => (s.orden === order ? { ...s, nombre: value } : s))
      drawOverlay(plan?.trayecto ?? [], updated, false)
      return updated
    })
  }

  async function saveStopsToRoute() {
    if (!activeRouteId) {
      setFeedback({ error: true, message: 'Crea o selecciona una ruta primero.' })
      return
    }
    const cleanStops = stops
      .filter(s => s.nombre && s.nombre.trim())
      .map((s, idx) => ({
        orden: idx + 1,
        nombre: s.nombre.trim().slice(0, 120),
        ...(s.latitud != null && s.longitud != null ? { latitud: Number(s.latitud), longitud: Number(s.longitud) } : {}),
      }))
    if (cleanStops.length < 2) {
      setFeedback({ error: true, message: 'Confirma primero la ruta de inicio a destino.' })
      return
    }

    setBusySave(true)
    setFeedback(null)
    try {
      await api(`/operaciones/rutas/${activeRouteId}/paradas/lote`, {
        token,
        method: 'PUT',
        body: { paradas: cleanStops },
      })
      setDirtyStops(false)
      onStopsSaved?.()
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusySave(false)
    }
  }

  const handleChatStopsChanged = useCallback(({ paradas, trayecto, distancia_km, duracion_min }) => {
    const valid = (paradas ?? []).filter(s => s.latitud != null && s.longitud != null)
    setStops(paradas ?? [])
    setDirtyStops(false)
    if (paradas?.length >= 2) {
      setOriginText(String(paradas[0].nombre || '').replace(/^Inicio\s*·\s*/i, ''))
      setDestText(String(paradas[paradas.length - 1].nombre || '').replace(/^Destino\s*·\s*/i, ''))
      if (paradas[0].latitud != null) setOriginCoord({ lat: Number(paradas[0].latitud), lng: Number(paradas[0].longitud) })
      const last = paradas[paradas.length - 1]
      if (last.latitud != null) setDestCoord({ lat: Number(last.latitud), lng: Number(last.longitud) })
    }
    setPlan(prev => ({
      ...(prev ?? {}),
      trayecto: trayecto ?? [],
      distancia_km: distancia_km ?? prev?.distancia_km,
      duracion_min: duracion_min ?? prev?.duracion_min,
    }))
    drawOverlay(trayecto ?? [], valid, true)
    onStopsSavedRef.current?.()
  }, [drawOverlay])

  return (
    <Panel className="rp-panel">
      <div className="rp-header">
        <div className="rp-header-title">
          <h2>Mapa de ruta, paradas y asistente IA</h2>
          <span>Traza tu ruta sobre carreteras de Costa Rica y ajusta cualquier parada hablando con el agente GPT-4o</span>
        </div>

        <div className="rp-header-controls">
          <label className="rp-pill-field">
            <span>Ruta</span>
            <select
              value={activeRouteId}
              onChange={event => { setSelectedRouteId(event.target.value); setFeedback(null); setDirtyStops(false) }}
              disabled={busyPlan || busySave || !routes.length}
            >
              {routes.length === 0 && <option value="">Sin rutas</option>}
              {routes.map(r => (
                <option key={r.id} value={r.id}>{r.nombre} · {r.placa}</option>
              ))}
            </select>
          </label>

          <button type="button" className="button button-light button-sm" onClick={handleReset} disabled={busyPlan || busySave}>
            <RotateCcw size={14} aria-hidden="true" /> Limpiar
          </button>
        </div>
      </div>

      <div className="rp-studio-grid">
        <div className="rp-left-column">
          <div className="rp-map-stage">
            <div
              ref={mapBox}
              className="live-map rp-map-canvas"
              aria-label="Mapa interactivo para trazar rutas y paradas automáticas"
            />

            <div className="rp-map-legend" aria-hidden="true">
              <span><i className="stop-pin-start" /> Inicio</span>
              <span><i className="stop-pin-mid" /> Parada</span>
              <span><i className="stop-pin-end" /> Destino</span>
            </div>
          </div>

          <div className="rp-route-controls-grid">
            <form className="rp-ab-card uber-ab-card" onSubmit={handleTextPlan}>
              <div className="uber-ab-stack">
                <div className="uber-connector-line" aria-hidden="true" />
                <PlaceInput
                  token={token}
                  label="Lugar de inicio"
                  kind="origin"
                  value={originText}
                  placeholder="Ej. Cartago, San Miguel, Desamparados..."
                  disabled={busyPlan}
                  onChangeText={val => { setOriginText(val); setOriginCoord(null) }}
                  onSelectPlace={selectOriginPlace}
                />
                <PlaceInput
                  token={token}
                  label="Destino de la ruta"
                  kind="dest"
                  value={destText}
                  placeholder="Ej. San José Centro, Curridabat..."
                  disabled={busyPlan}
                  onChangeText={val => { setDestText(val); setDestCoord(null) }}
                  onSelectPlace={selectDestPlace}
                />
                <button
                  type="button"
                  className="uber-swap-btn"
                  title="Invertir inicio y destino"
                  aria-label="Invertir inicio y destino"
                  onClick={swapPlaces}
                  disabled={busyPlan}
                >
                  <ArrowUpDown size={15} aria-hidden="true" />
                </button>
              </div>
              <button type="submit" className="button button-primary button-sm rp-trace-btn" disabled={busyPlan}>
                {busyPlan
                  ? <><Loader2 size={15} className="spin" aria-hidden="true" /> Confirmando ruta…</>
                  : <><Navigation size={15} aria-hidden="true" /> Confirmar ruta</>}
              </button>
              {feedback?.error && <Notice error>{feedback.message}</Notice>}
            </form>

            <div className="rp-stops-box">
              <div className="rp-stops-head">
                <strong>Paradas en ruta</strong>
                <span>
                  {plan?.distancia_km
                    ? `${plan.distancia_km} km · ~${plan.duracion_min} min · ${stops.length}`
                    : (stops.length ? `${stops.length} definidas` : 'Sin trazar')}
                </span>
              </div>

              {plan?.agente_ia?.recomendacion && (
                <div className="rp-agent-note">
                  <span className="rp-agent-pill">
                    <Sparkles size={12} aria-hidden="true" /> Agente de Paradas IA
                  </span>
                  <p>{plan.agente_ia.recomendacion}</p>
                </div>
              )}

              {stops.length === 0 ? (
                <p className="rp-empty-hint">
                  Confirma un origen y destino o pídele al asistente del chat que regenere paradas para esta ruta.
                </p>
              ) : (
                <div className="rp-timeline">
                  {stops.map((stop, idx) => {
                    const isFirst = idx === 0
                    const isLast = stops.length > 1 && idx === stops.length - 1
                    const pinClass = isFirst ? 'stop-pin-start' : (isLast ? 'stop-pin-end' : 'stop-pin-mid')
                    return (
                      <div key={stop.orden} className="rp-stop-row">
                        <div className="rp-stop-marker-col">
                          <span className={'route-stop-badge ' + pinClass}>{stop.orden}</span>
                          {idx < stops.length - 1 && <span className="rp-timeline-line" aria-hidden="true" />}
                        </div>
                        <div className="rp-stop-content">
                          <input
                            value={stop.nombre}
                            maxLength={120}
                            disabled={busySave}
                            aria-label={`Parada ${stop.orden}`}
                            onChange={event => renameStop(stop.orden, event.target.value)}
                          />
                          <div className="rp-stop-meta">
                            {stop.categoria && <span className="rp-stop-cat">{stop.categoria}</span>}
                            <span>
                              {stop.latitud != null && stop.longitud != null
                                ? `${Number(stop.latitud).toFixed(4)}, ${Number(stop.longitud).toFixed(4)}`
                                : 'Sin GPS'}
                            </span>
                            {stop.km != null && <span>· km {stop.km}</span>}
                          </div>
                        </div>
                        {stop.latitud != null && (
                          <button
                            type="button"
                            className="rp-focus-btn"
                            title="Ubicar en el mapa"
                            aria-label={`Ubicar parada ${stop.orden} en el mapa`}
                            onClick={() => focusStop(stop)}
                          >
                            <Crosshair size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {dirtyStops && stops.length >= 2 && (
                <button
                  type="button"
                  className="button button-primary rp-save-btn"
                  disabled={busySave || busyPlan || !activeRouteId}
                  onClick={saveStopsToRoute}
                >
                  <Save size={16} aria-hidden="true" />
                  {busySave
                    ? 'Guardando ajustes…'
                    : `Guardar ajustes en ${activeRoute?.nombre || 'la ruta'}`}
                </button>
              )}
            </div>
          </div>
        </div>

        <StopsAgentChat
          token={token}
          routeId={activeRouteId}
          routeName={activeRoute?.nombre}
          onStopsChanged={handleChatStopsChanged}
        />
      </div>
    </Panel>
  )
}
