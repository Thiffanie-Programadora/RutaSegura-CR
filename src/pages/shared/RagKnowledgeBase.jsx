import { useEffect, useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  FilePlus2,
  FileText,
  FolderSync,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { Notice, Panel, Status } from '../../components/ui'
import { api } from '../../services/api'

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

  const [filter, setFilter] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [docBusy, setDocBusy] = useState(false)
  const [driveBusy, setDriveBusy] = useState(false)
  const [driveStatus, setDriveStatus] = useState(null)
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

  useEffect(() => {
    const timer = setInterval(() => reload(v => v + 1), 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!isAdmin) return undefined
    const controller = new AbortController()
    api('/admin/rag/drive-estado', { token, signal: controller.signal })
      .then(res => {
        if (!controller.signal.aborted) setDriveStatus(res)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [token, isAdmin])

  async function syncGoogleDrive() {
    setDriveBusy(true)
    setDocFeedback(null)
    try {
      const res = await api('/admin/rag/sincronizar-drive', { token, method: 'POST', body: {} })
      setDocFeedback({
        message: `Google Drive sincronizado: ${res.sincronizados} documento(s) indexados de ${res.total_archivos} archivo(s) encontrados.`,
      })
      reload(v => v + 1)
    } catch (failure) {
      setDocFeedback({ error: true, message: failure.message })
    } finally {
      setDriveBusy(false)
    }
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
      setDocFeedback({ message: `Archivo «${file.name}» cargado. Pulsa «Indexar en Base RAG» para guardar.` })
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
      setShowAdd(false)
      setDocFeedback({ message: `Documento indexado automáticamente con ${fragmentos.length} fragmento(s).` })
      reload(v => v + 1)
    } catch (failure) {
      setDocFeedback({ error: true, message: failure.message })
    } finally {
      setDocBusy(false)
    }
  }

  async function removeDocument(doc) {
    if (!window.confirm(`¿Eliminar el documento «${doc.titulo}» de la Base RAG?`)) return
    setDocBusy(true)
    setDocFeedback(null)
    try {
      await api(`/admin/fuentes-ia/${doc.id}`, { token, method: 'DELETE' })
      setDocFeedback({ message: `Documento «${doc.titulo}» eliminado.` })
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
      <section className="rag-status-strip" aria-label="Estado de la Base de Conocimiento RAG">
        <div className="rag-status-left">
          <span className="auto-agent-icon"><BookOpen size={18} aria-hidden="true" /></span>
          <div>
            <div className="rag-status-title">
              <h2>NormativaRAG AI</h2>
              <span className="auto-live-pill auto-live-teal"><i aria-hidden="true" /> Sincronizado</span>
            </div>
            <p className="subtle">
              {docs
                ? `${docs.length} documentos y ${totalChunks} fragmentos oficiales activos automáticamente en MySQL.`
                : 'Sincronizando documentos oficiales en MySQL…'}
            </p>
          </div>
        </div>
        {isAdmin && (
          <div className="admin-actions">
            <button
              type="button"
              className="button button-light button-sm"
              disabled={driveBusy}
              onClick={syncGoogleDrive}
              title={driveStatus?.configured ? 'Sincronizar carpeta de Google Drive' : 'Configura Google Drive en backend/.env'}
            >
              <FolderSync size={15} aria-hidden="true" />
              {driveBusy ? 'Sincronizando Drive…' : 'Sincronizar Drive'}
            </button>
            <button
              type="button"
              className={showAdd ? 'button button-light button-sm' : 'button button-primary button-sm'}
              onClick={() => { setShowAdd(v => !v); setDocFeedback(null) }}
            >
              {showAdd ? <><X size={15} aria-hidden="true" /> Cerrar</> : <><Plus size={15} aria-hidden="true" /> Agregar documento</>}
            </button>
          </div>
        )}
      </section>

      {docFeedback && <Notice error={docFeedback.error}>{docFeedback.message}</Notice>}

      {isAdmin && showAdd && (
        <Panel title="Agregar documento oficial a la Base RAG">
          <p className="subtle">
            Sube un archivo <code>.txt</code> o <code>.md</code> o pega el contenido (sin datos personales). Cada párrafo separado por una línea en blanco se indexa automáticamente.
          </p>
          <form className="admin-form top-gap" onSubmit={publishDocument}>
            <div className="form-row">
              <label>
                Título
                <input
                  value={newTitle}
                  onChange={event => setNewTitle(event.target.value)}
                  required
                  maxLength={120}
                  disabled={docBusy}
                  placeholder="Ej. Reglamento de puntualidad"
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
              Contenido (un fragmento por párrafo)
              <textarea
                rows={4}
                value={newContent}
                onChange={event => setNewContent(event.target.value)}
                required
                disabled={docBusy}
                placeholder="Pega aquí las secciones del reglamento o guía oficial..."
              />
            </label>

            <div className="admin-actions">
              <button className="button button-primary" disabled={docBusy}>
                <FilePlus2 size={16} aria-hidden="true" />
                {docBusy ? 'Indexando…' : 'Indexar en Base RAG'}
              </button>
              <label className="button button-light rag-upload-btn">
                <Upload size={16} aria-hidden="true" />
                Cargar .txt / .md
                <input type="file" accept=".txt,.md,text/plain,text/markdown" hidden onChange={handleFileUpload} disabled={docBusy} />
              </label>
            </div>
          </form>
        </Panel>
      )}

      <Panel title="Documentos oficiales indexados">
        <div className="rag-library-head">
          <div className="auto-agent-pills">
            <span className="auto-stat-pill"><small>Documentos</small><strong>{docs?.length ?? 0}</strong></span>
            <span className="auto-stat-pill"><small>Fragmentos</small><strong>{totalChunks}</strong></span>
          </div>
          <input
            type="search"
            className="rag-filter-input"
            value={filter}
            onChange={event => setFilter(event.target.value)}
            placeholder="Filtrar documentos…"
            aria-label="Filtrar documentos de la Base RAG"
          />
        </div>

        {loadError && <div className="top-gap"><Notice error>{loadError}</Notice></div>}
        {!docs && !loadError && <div className="top-gap"><Notice>Cargando documentos…</Notice></div>}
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
                      <span>{doc.emisor} · v{doc.version}</span>
                    </div>
                  </div>
                  <div className="rag-doc-actions">
                    <Status tone="navy">{doc.total_fragmentos} frag.</Status>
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
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                    <ChevronDown size={15} className="rag-doc-chevron" aria-hidden="true" />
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
