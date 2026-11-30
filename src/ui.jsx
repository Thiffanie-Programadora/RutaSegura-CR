import { BusFront, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'

export function Brand({ to = '/', compact = false }) {
  return <Link to={to} className="brand" aria-label="RutaSegura CR, inicio">
    <span className="brand-mark"><img src="/rutasegura-logo.png" alt="" width="478" height="346" /></span>
    <span>RutaSegura <strong>CR</strong>{!compact && <small>Transporte estudiantil</small>}</span>
  </Link>
}

export function Status({ children, tone = 'teal' }) {
  return <span className={'status status-' + tone}>{children}</span>
}

export function Panel({ title, children, className = '' }) {
  return <section className={'panel ' + className}>{title && <h2>{title}</h2>}{children}</section>
}

export function Metrics({ items }) {
  return <div className="metrics">{items.map(([label, value, Icon]) => <div className="metric" key={label}>
    {Icon && <span className="metric-icon"><Icon size={19} /></span>}
    <span>{label}</span><strong>{value}</strong>
  </div>)}</div>
}

export function Table({ headers, rows }) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={headers.join(', ')}>
    <table><thead><tr>{headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{rows.map(([key, ...cells]) => <tr key={key}>{cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody></table>
  </div>
}

export function Notice({ children, error = false }) {
  return <div className={'notice' + (error ? ' notice-error' : '')} role={error ? 'alert' : 'status'}>{children}</div>
}

export function RouteMap({ decorative = false }) {
  return <div className={'route-map' + (decorative ? ' route-map-decorative' : '')}
    role={decorative ? undefined : 'img'} aria-hidden={decorative || undefined}
    aria-label={decorative ? undefined : 'Mapa esquemático de un recorrido de demostración entre Santa Ana y la escuela'}>
    <div className="map-block block-one" /><div className="map-block block-two" /><div className="map-block block-three" />
    <div className="map-road road-one" /><div className="map-road road-two" /><div className="map-road road-three" />
    <div className="route-line" />
    <div className="map-marker map-marker-bus"><BusFront size={19} /></div>
    <div className="map-marker map-marker-school"><MapPin size={19} /></div>
    <span className="map-label map-label-bus">Santa Ana</span><span className="map-label map-label-school">Escuela</span>

  </div>
}

export function Pin({ value }) {
  return <div className="pin" aria-label={'PIN ' + value.split('').join(' ')}>{[...value].map((digit, index) =>
    <span key={index} aria-hidden="true">{digit}</span>)}</div>
}
