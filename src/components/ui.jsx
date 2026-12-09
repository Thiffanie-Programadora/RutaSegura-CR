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
  return (
    <div className="metrics">
      {items.map(([label, value, Icon, extra]) => {
        const meta = typeof extra === 'string' ? { hint: extra } : (extra ?? {})
        const cls = 'metric' + (meta.tone ? ' metric-' + meta.tone : '') + (meta.to ? ' metric-link' : '')
        const content = (
          <>
            <div className="metric-top">
              <span className="metric-label">{label}</span>
              {Icon && <span className="metric-icon"><Icon size={19} aria-hidden="true" /></span>}
            </div>
            <strong className="metric-value">{value}</strong>
            {meta.hint && (
              <span className="metric-hint">
                {meta.live && <i className="metric-live-dot" aria-hidden="true" />}
                {meta.hint}
              </span>
            )}
          </>
        )
        return meta.to
          ? <Link key={label} to={meta.to} className={cls}>{content}</Link>
          : <div key={label} className={cls}>{content}</div>
      })}
    </div>
  )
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
