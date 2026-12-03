import { useEffect, useRef } from 'react'
import { circleMarker, control, map, polyline, tileLayer } from 'leaflet'
import 'leaflet/dist/leaflet.css'

const costaRica = [9.93, -84.18]
const tiles = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const attribution = import.meta.env.VITE_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

export function LiveMap({ points = [], overview = false, follow = true }) {
  const container = useRef(null)
  const layers = useRef(null)

  useEffect(() => {
    const instance = map(container.current, {
      zoomControl: false, scrollWheelZoom: false, dragging: !overview,
      doubleClickZoom: !overview, touchZoom: !overview, keyboard: !overview,
    }).setView(costaRica, overview ? 8 : 9)
    tileLayer(tiles, { attribution, maxZoom: 19 }).addTo(instance)
    if (!overview) control.zoom({ zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(instance)
    const route = polyline([], { color: '#007987', weight: 5 }).addTo(instance)
    layers.current = { instance, route, unit: null }
    return () => { instance.remove(); layers.current = null }
  }, [overview])

  useEffect(() => {
    const current = layers.current
    if (!current || overview) return
    const path = points.map(point => [point.latitud, point.longitud])
    current.route.setLatLngs(path)
    const position = path.at(-1)
    if (!position) {
      current.unit?.remove()
      current.unit = null
      return
    }
    if (!current.unit) {
      current.unit = circleMarker(position, {
        radius: 10, color: '#fff', weight: 3, fillColor: '#006978', fillOpacity: 1,
      }).addTo(current.instance)
      current.unit.bindTooltip('Ubicación de la unidad')
      current.instance.setView(position, 15)
    } else {
      current.unit.setLatLng(position)
      if (follow) current.instance.panTo(position, { animate: false })
    }
  }, [points, overview, follow])

  return <div ref={container} className={'live-map' + (overview ? ' live-map-overview' : '')}
    aria-label={overview ? 'Mapa de Costa Rica' : 'Mapa del recorrido y ubicación de la unidad'} />
}
