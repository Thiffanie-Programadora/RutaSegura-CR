import { useCallback, useEffect, useRef, useState } from 'react'
import { control, divIcon, layerGroup, map as createMap, marker, polyline, tileLayer } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Loader2, MapPin, Navigation, RotateCcw, Save } from 'lucide-react'
import { Notice, Panel, Status } from './ui'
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
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })
}

export function RouteStopsPlanner({ token, routes = [], onStopsSaved }) {
  const mapBox = useRef(null)
  const mapRef = useRef(null)
  const overlayRef = useRef(null)
  const routeLineRef = useRef(null)
  const pointsRef = useRef({ origin: null, dest: null })
  const stopCountRef = useRef(5)

  const [selectedRouteId, setSelectedRouteId] = useState('')
  const [originText, setOriginText] = useState('')
  const [destText, setDestText] = useState('')
  const [stopCount, setStopCount] = useState(5)
  const [clickStage, setClickStage] = useState('origin') // 'origin' | 'dest' | 'done'
  const [plan, setPlan] = useState(null)
  const [stops, setStops] = useState([])
  const [busyPlan, setBusyPlan] = useState(false)
  const [busySave, setBusySave] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const activeRouteId = selectedRouteId || (routes[0] ? String(routes[0].id) : '')

  useEffect(() => {
    stopCountRef.current = stopCount
  }, [stopCount])

  const drawOverlay = useCallback((coords, stopItems, fit = true) => {
    const instance = mapRef.current
    const overlay = overlayRef.current
    const line = routeLineRef.current
    if (!instance || !overlay || !line) return

    overlay.clearLayers()
    line.setLatLngs(coords ?? [])

    const bounds = []
    for (const pt of coords ?? []) bounds.push(pt)

    const total = stopItems.length
    for (const stop of stopItems) {
      if (stop.latitud == null || stop.longitud == null) continue
      const latlng = [Number(stop.latitud), Number(stop.longitud)]
      bounds.push(latlng)
      const pin = marker(latlng, { icon: numberedIcon(stop.orden, total) }).addTo(overlay)
      pin.bindTooltip(`#${stop.orden} · ${stop.nombre}`, { direction: 'top', offset: [0, -10] })
    }

    if (fit && bounds.length >= 2) {
      instance.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 })
    } else if (fit && bounds.length === 1) {
      instance.setView(bounds[0], 14)
    }
  }, [])

  const runPlanner = useCallback(async (payload) => {
    setBusyPlan(true)
    setFeedback(null)
    try {
      const result = await api('/operaciones/rutas/planificar', {
        token,
        method: 'POST',
        body: payload,
      })
      setPlan(result)
      setStops(result.paradas ?? [])
      setClickStage('done')
      drawOverlay(result.trayecto ?? [], result.paradas ?? [], true)
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusyPlan(false)
    }
  }, [token, drawOverlay])

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapBox.current) return
    const instance = createMap(mapBox.current, {
      zoomControl: false,
      scrollWheelZoom: true,
    }).setView(defaultCenter, 13)
    tileLayer(tiles, { attribution, maxZoom: 19 }).addTo(instance)
    control.zoom({ zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(instance)

    const line = polyline([], { color: '#007987', weight: 5, opacity: 0.9 }).addTo(instance)
    const overlay = layerGroup().addTo(instance)

    mapRef.current = instance
    routeLineRef.current = line
    overlayRef.current = overlay

    instance.on('click', event => {
      const { lat, lng } = event.latlng
      const current = pointsRef.current

      if (!current.origin || (current.origin && current.dest)) {
        pointsRef.current = { origin: { lat, lng }, dest: null }
        setClickStage('dest')
        setPlan(null)
        setFeedback(null)
        const startStop = [{
          orden: 1,
          nombre: 'Punto de inicio (haz clic en el destino)',
          latitud: Number(lat.toFixed(6)),
          longitud: Number(lng.toFixed(6)),
        }]
        setStops(startStop)
        drawOverlay([], startStop, false)
        return
      }

      const origin = current.origin
      pointsRef.current = { origin, dest: { lat, lng } }
      void runPlanner({
        origenLat: Number(origin.lat.toFixed(6)),
        origenLng: Number(origin.lng.toFixed(6)),
        destinoLat: Number(lat.toFixed(6)),
        destinoLng: Number(lng.toFixed(6)),
        cantidadParadas: stopCountRef.current,
      })
    })

    return () => {
      instance.remove()
      mapRef.current = null
      routeLineRef.current = null
      overlayRef.current = null
    }
  }, [drawOverlay, runPlanner])

  // Load saved stops for the selected route
  useEffect(() => {
    if (!activeRouteId) return
    const controller = new AbortController()
    api(`/operaciones/rutas/${activeRouteId}/paradas`, { token, signal: controller.signal })
      .then(saved => {
        if (controller.signal.aborted) return
        const valid = (saved ?? []).filter(s => s.latitud != null && s.longitud != null)
        if (valid.length > 0) {
          setStops(saved)
          setPlan(null)
          pointsRef.current = { origin: null, dest: null }
          setClickStage('origin')
          drawOverlay(valid.map(s => [Number(s.latitud), Number(s.longitud)]), valid, true)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [activeRouteId, token, drawOverlay])

  async function handleTextPlan(event) {
    event.preventDefault()
    if (!originText.trim() || !destText.trim()) {
      setFeedback({ error: true, message: 'Escribe el inicio y el destino, o haz dos clics directos en el mapa.' })
      return
    }
    pointsRef.current = { origin: null, dest: null }
    await runPlanner({
      origenTexto: originText.trim(),
      destinoTexto: destText.trim(),
      cantidadParadas: stopCount,
    })
  }

  function handleReset() {
    pointsRef.current = { origin: null, dest: null }
    setPlan(null)
    setStops([])
    setClickStage('origin')
    setFeedback(null)
    drawOverlay([], [], false)
  }

  function renameStop(order, value) {
    setStops(current => {
      const updated = current.map(s => (s.orden === order ? { ...s, nombre: value } : s))
      drawOverlay(plan?.trayecto ?? updated.filter(s => s.latitud != null).map(s => [Number(s.latitud), Number(s.longitud)]), updated, false)
      return updated
    })
  }

  async function saveStopsToRoute() {
    if (!activeRouteId) {
      setFeedback({ error: true, message: 'Primero crea o selecciona una ruta para guardar las paradas.' })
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
      setFeedback({ error: true, message: 'Marca inicio y destino en el mapa para generar las paradas primero.' })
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
      const routeName = routes.find(r => String(r.id) === activeRouteId)?.nombre || 'la ruta'
      setFeedback({ message: `Se guardaron ${cleanStops.length} paradas con GPS en «${routeName}».` })
      onStopsSaved?.()
    } catch (failure) {
      setFeedback({ error: true, message: failure.message })
    } finally {
      setBusySave(false)
    }
  }

  const activeRoute = routes.find(r => String(r.id) === activeRouteId)

  return (
    <Panel title="Mapa interactivo · Trazado de ruta y paradas automáticas">
      <p className="subtle">
        Haz clic en el <strong>punto de inicio</strong> y luego en el <strong>destino</strong> sobre el mapa (o escríbelos abajo): el sistema traza la ruta real por carretera y genera automáticamente las paradas con GPS.
      </p>

      <form className="route-planner-controls top-gap" onSubmit={handleTextPlan}>
        <div className="form-row">
          <label>
            Ruta destino
            <select
              value={activeRouteId}
              onChange={event => { setSelectedRouteId(event.target.value); setFeedback(null) }}
              disabled={busyPlan || busySave || !routes.length}
            >
              {routes.length === 0 && <option value="">Crea primero una ruta arriba</option>}
              {routes.map(r => (
                <option key={r.id} value={r.id}>
                  {r.nombre} · {r.placa} ({r.jornada === 'manana' ? 'Mañana' : 'Tarde'})
                </option>
              ))}
            </select>
          </label>
          <label>
            Cantidad de paradas
            <select
              value={stopCount}
              onChange={event => setStopCount(Number(event.target.value))}
              disabled={busyPlan || busySave}
            >
              {[3, 4, 5, 6, 7, 8].map(n => (
                <option key={n} value={n}>{n} paradas</option>
              ))}
            </select>
          </label>
        </div>

        <div className="form-row">
          <label>
            Desde (inicio en Costa Rica)
            <input
              value={originText}
              onChange={event => setOriginText(event.target.value)}
              placeholder="Ej. San Miguel, Desamparados"
              maxLength={140}
              disabled={busyPlan}
            />
          </label>
          <label>
            Hasta (destino en Costa Rica)
            <input
              value={destText}
              onChange={event => setDestText(event.target.value)}
              placeholder="Ej. San Rafael Arriba, Desamparados"
              maxLength={140}
              disabled={busyPlan}
            />
          </label>
        </div>

        <div className="route-planner-toolbar">
          <button type="submit" className="button button-primary button-sm" disabled={busyPlan}>
            {busyPlan
              ? <><Loader2 size={15} className="spin" aria-hidden="true" /> Calculando ruta…</>
              : <><Navigation size={15} aria-hidden="true" /> Trazar ruta y generar {stopCount} paradas</>}
          </button>
          <button type="button" className="button button-light button-sm" onClick={handleReset} disabled={busyPlan || busySave}>
            <RotateCcw size={15} aria-hidden="true" /> Limpiar mapa
          </button>
          <span className="route-planner-hint">
            <MapPin size={14} aria-hidden="true" />
            {clickStage === 'origin' && 'Clic 1 en mapa: elige el inicio'}
            {clickStage === 'dest' && 'Clic 2 en mapa: elige el destino para generar las paradas'}
            {clickStage === 'done' && 'Ruta generada · haz clic en el mapa si deseas trazar otra'}
          </span>
        </div>
      </form>

      <div
        ref={mapBox}
        className="live-map route-planner-map top-gap"
        aria-label="Mapa interactivo para trazar rutas y paradas automáticas en Costa Rica"
      />

      {plan && (
        <div className="route-planner-summary top-gap">
          <Status tone="teal">{plan.paradas?.length ?? 0} paradas generadas</Status>
          <Status tone="navy">{plan.distancia_km} km</Status>
          <Status tone="navy">~{plan.duracion_min} min</Status>
          <span className="subtle">
            {plan.fuente === 'osrm_carretera' ? 'Ruta calculada sobre calles reales' : 'Trazado directo geodésico'}
          </span>
        </div>
      )}

      {feedback && <div className="top-gap"><Notice error={feedback.error}>{feedback.message}</Notice></div>}

      {stops.length > 0 && (
        <div className="route-stops-editor top-gap">
          <div className="route-stops-editor-head">
            <h3>Paradas de la ruta ({stops.length})</h3>
            {stops.length >= 2 && (
              <button
                type="button"
                className="button button-primary button-sm"
                disabled={busySave || busyPlan || !activeRouteId}
                onClick={saveStopsToRoute}
              >
                <Save size={15} aria-hidden="true" />
                {busySave
                  ? 'Guardando…'
                  : `Guardar ${stops.length} paradas en ${activeRoute?.nombre || 'la ruta'}`}
              </button>
            )}
          </div>

          <div className="route-stops-list">
            {stops.map(stop => (
              <div key={stop.orden} className="route-stop-item">
                <span className={
                  'route-stop-badge ' + (
                    stop.orden === 1
                      ? 'stop-pin-start'
                      : (stops.length > 1 && stop.orden === stops.length ? 'stop-pin-end' : 'stop-pin-mid')
                  )
                }>
                  {stop.orden}
                </span>
                <input
                  value={stop.nombre}
                  maxLength={120}
                  disabled={busySave}
                  aria-label={`Nombre parada ${stop.orden}`}
                  onChange={event => renameStop(stop.orden, event.target.value)}
                />
                <span className="route-stop-coords">
                  {stop.latitud != null && stop.longitud != null
                    ? `${Number(stop.latitud).toFixed(4)}, ${Number(stop.longitud).toFixed(4)}`
                    : 'Sin GPS'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  )
}
