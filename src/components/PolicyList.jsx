import { Fragment } from 'react'

const formatDate = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'long',
  timeZone: 'America/Costa_Rica',
})

function renderInline(text) {
  const parts = []
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g
  let lastIndex = 0
  let match
  let key = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<Fragment key={key++}>{text.slice(lastIndex, match.index)}</Fragment>)
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={key++} className="policy-code">{token.slice(1, -1)}</code>)
    } else {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(token)
      if (linkMatch) {
        parts.push(
          <a key={key++} href={linkMatch[2]} target="_blank" rel="noopener noreferrer">
            {linkMatch[1]}
          </a>,
        )
      } else {
        parts.push(<Fragment key={key++}>{token}</Fragment>)
      }
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={key}>{text.slice(lastIndex)}</Fragment>)
  }
  return parts
}

export function PolicyDocument({ content }) {
  const lines = String(content ?? '').replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let listType = null
  let listItems = []

  function flushList() {
    if (!listItems.length) return
    const items = listItems.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)
    blocks.push(
      listType === 'ol'
        ? <ol key={'list-' + blocks.length} className="policy-list">{items}</ol>
        : <ul key={'list-' + blocks.length} className="policy-list">{items}</ul>,
    )
    listType = null
    listItems = []
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushList()
      continue
    }
    if (line.startsWith('### ')) {
      flushList()
      blocks.push(<h4 key={'h4-' + blocks.length}>{renderInline(line.slice(4))}</h4>)
      continue
    }
    if (line.startsWith('## ')) {
      flushList()
      blocks.push(<h3 key={'h3-' + blocks.length}>{renderInline(line.slice(3))}</h3>)
      continue
    }
    if (line.startsWith('# ')) {
      flushList()
      blocks.push(<h3 key={'h2-' + blocks.length}>{renderInline(line.slice(2))}</h3>)
      continue
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (listType && listType !== 'ul') flushList()
      listType = 'ul'
      listItems.push(line.slice(2).trim())
      continue
    }
    const orderedMatch = /^\d+\.\s+(.*)$/.exec(line)
    if (orderedMatch) {
      if (listType && listType !== 'ol') flushList()
      listType = 'ol'
      listItems.push(orderedMatch[1].trim())
      continue
    }
    flushList()
    blocks.push(<p key={'p-' + blocks.length}>{renderInline(line)}</p>)
  }
  flushList()

  return <div className="policy-doc">{blocks}</div>
}

export function PolicyList({ policies, defaultOpen = false }) {
  return (
    <div className="policies">
      {policies.map(policy => (
        <details key={policy.id} open={defaultOpen}>
          <summary>
            <span>{policy.tipo === 'privacidad' ? 'Política de privacidad' : 'Términos y condiciones'} · Versión {policy.version}</span>
            {policy.publicada_en && (
              <small className="policy-date">Vigente desde {formatDate.format(new Date(policy.publicada_en))}</small>
            )}
          </summary>
          <div className="policy-panel-body">
            <PolicyDocument content={policy.contenido} />
          </div>
        </details>
      ))}
    </div>
  )
}
