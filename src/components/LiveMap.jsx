import { useEffect, useRef } from 'react'
import { circleMarker, control, divIcon, layerGroup, map, marker, polyline, tileLayer } from 'leaflet'
import 'leaflet/dist/leaflet.css'

const costaRica = [9.93, -84.18]
const tiles = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const attribution = import.meta.env.VITE_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

function stopPinIcon(order, total) {
  const roleClass = order === 1
    ? 'stop-pin-start'
    : (total > 1 && order === total ? 'stop-pin-end' : 'stop-pin-mid')
  return divIcon({
    className: 'route-stop-pin-wrap',
    html: `<span class="route-stop-pin ${roleClass}">${order}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

export function LiveMap({ points = [], plannedRoute = [], stops = [], overview = false, follow = true }) {
  const container = useRef(null)
  const layers = useRef(null)
  const fittedRoute = useRef(false)

  useEffect(() => {
    const instance = map(container.current, {
      zoomControl: false, scrollWheelZoom: !overview, dragging: !overview,
      doubleClickZoom: !overview, touchZoom: !overview, keyboard: !overview,
    }).setView(costaRica, overview ? 8 : 11)
    tileLayer(tiles, { attribution, maxZoom: 19 }).addTo(instance)
    if (!overview) control.zoom({ zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(instance)
    const plannedHalo = polyline([], { color: '#0b253c', weight: 8, opacity: 0.2 }).addTo(instance)
    const plannedLine = polyline([], { color: '#008391', weight: 5, opacity: 0.9 }).addTo(instance)
    const stopLayer = layerGroup().addTo(instance)
    const gpsLayer = layerGroup().addTo(instance)
    layers.current = { instance, plannedHalo, plannedLine, stopLayer, gpsLayer, unit: null }
    fittedRoute.current = false
    return () => { instance.remove(); layers.current = null }
  }, [overview])

  // Draw planned road route and numbered stops automatically
  useEffect(() => {
    const current = layers.current
    if (!current || overview) return
    current.stopLayer.clearLayers()
    const lineCoords = Array.isArray(plannedRoute) && plannedRoute.length >= 2 ? plannedRoute : []
    current.plannedHalo.setLatLngs(lineCoords)
    current.plannedLine.setLatLngs(lineCoords)

    const validStops = (stops ?? []).filter(s => s.latitud != null && s.longitud != null)
    const bounds = [...lineCoords]
    const total = validStops.length
    for (const stop of validStops) {
      const latlng = [Number(stop.latitud), Number(stop.longitud)]
      bounds.push(latlng)
      const pin = marker(latlng, { icon: stopPinIcon(stop.orden, total) }).addTo(current.stopLayer)
      const label = document.createElement('span')
      label.textContent = `#${stop.orden} · ${stop.nombre}`
      pin.bindTooltip(label, { direction: 'top', offset: [0, -10] })
    }

    if (!fittedRoute.current && bounds.length && !current.unit) {
      fittedRoute.current = true
      if (bounds.length === 1) current.instance.setView(bounds[0], 15)
      else current.instance.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 })
    }
  }, [plannedRoute, stops, overview])

  // Show GPS observations without interpolating a road between them.
  useEffect(() => {
    const current = layers.current
    if (!current || overview) return
    const positions = points.map(point => [point.latitud, point.longitud])
    current.gpsLayer.clearLayers()
    const position = positions.pop()
    for (const previous of positions) {
      circleMarker(previous, {
        radius: 3, stroke: false, fillColor: '#d97706', fillOpacity: 0.8, interactive: false,
      }).addTo(current.gpsLayer)
    }
    if (!position) {
      current.unit?.remove()
      current.unit = null
      return
    }
    if (!current.unit) {
      current.unit = circleMarker(position, {
        radius: 10, color: '#fff', weight: 3, fillColor: '#006978', fillOpacity: 1,
      }).addTo(current.instance)
      current.unit.bindTooltip('Ubicación actual de la unidad')
      if (!fittedRoute.current) current.instance.setView(position, 15)
    } else {
      current.unit.setLatLng(position)
      if (follow) current.instance.panTo(position, { animate: false })
    }
  }, [points, overview, follow])

  return <div ref={container} className={'live-map' + (overview ? ' live-map-overview' : '')}
    aria-label={overview ? 'Mapa de Costa Rica' : 'Mapa del recorrido, paradas y ubicación de la unidad'} />
}
