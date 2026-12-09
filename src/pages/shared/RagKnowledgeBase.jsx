import { useEffect, useState } from 'react'
import {
  BookOpen,
  FilePlus2,
  FileText,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { Notice, Panel, Status } from '../../components/ui'
import { api } from '../../services/api'

const suggestedQuestions = [
  '¿Cómo funciona la biometría facial y la prueba de vida?',
  '¿Cómo se usa el PIN de custodia de entrega?',
  '¿Puede un estudiante estar inscrito en dos microbuses?',
  '¿Cómo funciona el cobro mensual y el agente de vencimientos?',
  '¿Qué derechos protege la Ley N.º 8968?',
]

function splitIntoChunks(rawText) {
  const blocks = String(rawText ?? '')
    .split(/\n\s*\n/)
    .map(part => part.replace(/\s+/g, ' ').trim())
    .filter(part => part.length >= 5)

  const chunks = []
  for (const block of blocks) {
    if (block.length <= 1200) {
      chunks.push(block)
    } else {
      for (let i = 0; i < block.length; i += 1100) {
        const slice = block.slice(i, i + 1100).trim()
        if (slice.length >= 5) chunks.push(slice)
      }
    }
    if (chunks.length >= 20) break
  }
  return chunks.slice(0, 20)
}

export function RagKnowledgeBase({ token, user }) {
  const isAdmin = user?.roles?.includes('admin')
  const [docs, setDocs] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [refresh, reload] = useState(0)

  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState('')
  const [answer, setAnswer] = useState(null)

  const [filter, setFilter] = useState('')
  const [docBusy, setDocBusy] = useState(false)
  const [docFeedback, setDocFeedback] = useState(null)

  const [newTitle, setNewTitle] = useState('')
  const [newIssuer, setNewIssuer] = useState('RutaSegura CR')
  const [newVersion, setNewVersion] = useState('1.0')
  const [newContent, setNewContent] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api('/rag/documentos', { token, signal: controller.signal })
      .then(res => {
        if (controller.signal.aborted) return
        setDocs(res.documentos ?? [])
        setLoadError('')
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setLoadError(failure.message)
      })
    return () => controller.abort()
  }, [token, refresh])

  async function runQuery(textToAsk) {
    const trimmed = String(textToAsk ?? question).trim()
    if (trimmed.length < 3) {
      setAskError('Escribe una pregunta de al menos 3 caracteres.')
      return
    }
    setQuestion(trimmed)
    setAsking(true)
    setAskError('')
    try {
      const res = await api('/rag/consultar', {
        token,
        method: 'POST',
        body: { pregunta: trimmed },
      })
      setAnswer(res)
    } catch (failure) {
      setAskError(failure.message)
    } finally {
      setAsking(false)
    }
  }

  function handleSubmitQuery(event) {
    event.preventDefault()
    runQuery(question)
  }

  async function handleFileUpload(event) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      if (!newTitle.trim()) {
        setNewTitle(file.name.replace(/\.(txt|md)$/i, '').replace(/[_-]+/g, ' ').trim())
      }
      setNewContent(text)
      setDocFeedback({ message: `Archivo «${file.name}» cargado. Revisa los datos y pulsa «Indexar en Base RAG».` })
    } catch {
      setDocFeedback({ error: true, message: 'No se pudo leer el archivo seleccionado.' })
    }
    event.target.value = ''
  }

  async function publishDocument(event) {
    event.preventDefault()
    const fragmentos = splitIntoChunks(newContent)
    if (!fragmentos.length) {
      setDocFeedback({ error: true, message: 'Agrega al menos un párrafo con 5 o más caracteres.' })
      return
    }
    setDocBusy(true)
    setDocFeedback(null)
    try {
      await api('/admin/fuentes-ia', {
        token,
        method: 'POST',
        body: {
          titulo: newTitle.trim(),
          emisor: newIssuer.trim(),
          version: newVersion.trim(),
          fragmentos,
        },
      })
      setNewTitle('')
      setNewVersion('1.0')
      setNewContent('')
      setDocFeedback({ message: `Documento indexado en la Base RAG con ${fragmentos.length} fragmento(s). Ya puedes consultarlo arriba.` })
      reload(v => v + 1)
    } catch (failure) {
      setDocFeedback({ error: true, message: failure.message })
    } finally {
      setDocBusy(false)
    }
  }

  async function removeDocument(doc) {
    if (!window.confirm(`¿Eliminar el documento «${doc.titulo}» y todos sus fragmentos de la Base RAG?`)) return
    setDocBusy(true)
    setDocFeedback(null)
    try {
      await api(`/admin/fuentes-ia/${doc.id}`, { token, method: 'DELETE' })
      setDocFeedback({ message: `Documento «${doc.titulo}» eliminado de la Base RAG.` })
      reload(v => v + 1)
    } catch (failure) {
      setDocFeedback({ error: true, message: failure.message })
    } finally {
      setDocBusy(false)
    }
  }

  const totalChunks = (docs ?? []).reduce((sum, d) => sum + (d.total_fragmentos || 0), 0)
  const visibleDocs = (docs ?? []).filter(doc => {
    const q = filter.trim().toLowerCase()
    if (!q) return true
    return `${doc.titulo} ${doc.emisor} ${doc.version} ${(doc.fragmentos ?? []).map(f => f.contenido).join(' ')}`
      .toLowerCase()
      .includes(q)
  })

  return (
    <div className="gov-layout">
      <Panel title="Base de Conocimiento RAG · Consultas con citas verificables">
        <p className="subtle">
          Consulta información oficial de RutaSegura CR, protocolos operativos, biometría, cobros y Ley N.º 8968. Cada respuesta se construye únicamente con documentos indexados en MySQL y cita sus fuentes exactas (sin exponer datos personales).
        </p>

        <form className="rag-search-form top-gap" onSubmit={handleSubmitQuery}>
          <div className="rag-search-bar">
            <Search size={18} aria-hidden="true" className="rag-search-icon" />
            <input
              type="text"
              value={question}
              onChange={event => setQuestion(event.target.value)}
              placeholder="Ej. ¿Cómo funciona la biometría facial o el PIN de custodia?"
              maxLength={400}
              disabled={asking}
              aria-label="Consulta a la Base de Conocimiento RAG"
            />
            <button className="button button-primary" disabled={asking}>
              {asking ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
              {asking ? 'Consultando…' : 'Consultar RAG'}
            </button>
          </div>

          <div className="rag-suggestions" aria-label="Consultas rápidas">
            {suggestedQuestions.map(item => (
              <button
                key={item}
                type="button"
                className="rag-chip"
                disabled={asking}
                onClick={() => runQuery(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </form>

        {askError && <div className="top-gap"><Notice error>{askError}</Notice></div>}

        {answer && (
          <div className="rag-answer-card top-gap">
            <div className="rag-answer-head">
              <span className="rag-answer-title">
                <Sparkles size={16} aria-hidden="true" /> Respuesta basada en Base RAG
              </span>
              <div className="rag-answer-meta">
                <Status tone={answer.estado === 'ok' ? 'teal' : 'gold'}>
                  {answer.modelo}
                </Status>
                <span>{answer.duracion_ms} ms · Ejecución #{answer.id}</span>
              </div>
            </div>

            <p className="rag-answer-text">{answer.respuesta}</p>

            {answer.fuentes?.length > 0 && (
              <div className="rag-citations">
                <h4>Fuentes citadas ({answer.fuentes.length})</h4>
                <div className="rag-citation-grid">
                  {answer.fuentes.map(src => (
                    <div key={`${src.documento_id}-${src.localizador}`} className="rag-citation-item">
                      <div className="rag-citation-top">
                        <strong>
                          <BookOpen size={14} aria-hidden="true" /> {src.titulo} · v{src.version}
                        </strong>
                        <Status tone="teal">{src.relevancia}% relevancia</Status>
                      </div>
                      <span className="rag-citation-loc">{src.localizador} · {src.emisor}</span>
                      <p>{src.contenido}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Panel>

      {isAdmin && (
        <Panel title="Agregar documento a la Base RAG (Solo Administración)">
          <p className="subtle">
            Escribe o sube un archivo <code>.txt</code> o <code>.md</code> (sin datos personales). Separa cada sección con una línea en blanco para indexar automáticamente hasta 20 fragmentos en MySQL.
          </p>
          <form className="admin-form top-gap" onSubmit={publishDocument}>
            <div className="form-row">
              <label>
                Título del documento
                <input
                  value={newTitle}
                  onChange={event => setNewTitle(event.target.value)}
                  required
                  maxLength={120}
                  disabled={docBusy}
                  placeholder="Ej. Reglamento de puntualidad y entregas"
                />
              </label>
              <label>
                Emisor
                <input
                  value={newIssuer}
                  onChange={event => setNewIssuer(event.target.value)}
                  required
                  maxLength={120}
                  disabled={docBusy}
                  placeholder="Ej. RutaSegura CR"
                />
              </label>
              <label>
                Versión
                <input
                  value={newVersion}
                  onChange={event => setNewVersion(event.target.value)}
                  required
                  maxLength={40}
                  disabled={docBusy}
                  placeholder="Ej. 1.0"
                />
              </label>
            </div>

            <label>
              Contenido a indexar (separa fragmentos con una línea en blanco)
              <textarea
                rows={5}
                value={newContent}
                onChange={event => setNewContent(event.target.value)}
                required
                disabled={docBusy}
                placeholder="Pega aquí las secciones del manual, reglamento o guía oficial..."
              />
            </label>

            {docFeedback && <Notice error={docFeedback.error}>{docFeedback.message}</Notice>}

            <div className="admin-actions">
              <button className="button button-primary" disabled={docBusy}>
                <FilePlus2 size={16} aria-hidden="true" />
                {docBusy ? 'Indexando…' : 'Indexar en Base RAG'}
              </button>
              <label className="button button-light rag-upload-btn">
                <Upload size={16} aria-hidden="true" />
                Cargar archivo .txt / .md
                <input type="file" accept=".txt,.md,text/plain,text/markdown" hidden onChange={handleFileUpload} disabled={docBusy} />
              </label>
            </div>
          </form>
        </Panel>
      )}

      <Panel title="Documentos indexados en la Base RAG">
        <div className="rag-library-head">
          <div className="rag-library-stats">
            <Status tone="teal">{docs?.length ?? 0} documentos</Status>
            <Status tone="navy">{totalChunks} fragmentos indexados</Status>
          </div>
          <input
            type="search"
            className="rag-filter-input"
            value={filter}
            onChange={event => setFilter(event.target.value)}
            placeholder="Filtrar documentos o contenido…"
            aria-label="Filtrar documentos de la Base RAG"
          />
        </div>

        {loadError && <div className="top-gap"><Notice error>{loadError}</Notice></div>}
        {!docs && !loadError && <div className="top-gap"><Notice>Cargando base de conocimiento RAG…</Notice></div>}
        {docs && visibleDocs.length === 0 && (
          <p className="subtle top-gap">No hay documentos que coincidan con el filtro.</p>
        )}

        {visibleDocs.length > 0 && (
          <div className="rag-doc-list top-gap">
            {visibleDocs.map(doc => (
              <details key={doc.id} className="rag-doc-card">
                <summary className="rag-doc-summary">
                  <div className="rag-doc-title-wrap">
                    <FileText size={17} aria-hidden="true" />
                    <div>
                      <strong>{doc.titulo}</strong>
                      <span>{doc.emisor} · v{doc.version} · Publicado {doc.publicado_el || '—'}</span>
                    </div>
                  </div>
                  <div className="rag-doc-actions">
                    <Status tone="navy">{doc.total_fragmentos} fragmentos</Status>
                    {isAdmin && (
                      <button
                        type="button"
                        className="button button-light button-sm"
                        disabled={docBusy}
                        onClick={event => {
                          event.preventDefault()
                          removeDocument(doc)
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" /> Eliminar
                      </button>
                    )}
                  </div>
                </summary>
                <div className="rag-doc-chunks">
                  {(doc.fragmentos ?? []).map(f => (
                    <div key={f.orden} className="rag-chunk-row">
                      <strong>#{f.orden} · {f.localizador || `Sección ${f.orden}`}</strong>
                      <p>{f.contenido}</p>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}
