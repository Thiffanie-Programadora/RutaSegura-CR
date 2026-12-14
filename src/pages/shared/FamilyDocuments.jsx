import { useEffect, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { Notice, Panel } from '../../components/ui'
import { api, uploadDriveFile } from '../../services/api'

export function FamilyDocuments({ token, driverView = false }) {
  const path = driverView ? '/chofer/documentos' : '/familia/documentos'
  const input = useRef(null)
  const [documents, setDocuments] = useState(null)
  const [students, setStudents] = useState([])
  const [studentId, setStudentId] = useState('')
  const [limit, setLimit] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [progress, setProgress] = useState(null)
  const [reviewing, setReviewing] = useState(null)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api(path, { token, signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return
      setDocuments(data.documentos)
      setStudents(data.estudiantes)
      setLimit(data.limite)
      setLoadError('')
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error.message)
    })
    return () => controller.abort()
  }, [path, token, refresh])

  async function upload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!studentId) return
    if (!/\.(pdf|md|txt)$/i.test(file.name) || !file.size || file.size > 1024 * 1024) {
      setFeedback({ error: true, message: 'Selecciona un archivo PDF, .md o .txt con contenido y de hasta 1 MiB.' })
      return
    }
    setFeedback(null)
    setProgress(0)
    try {
      const result = await uploadDriveFile(file, { token, path, studentId, onProgress: setProgress })
      const status = result.archivo.revision === 'validado' ? 'Revisión técnica aprobada.' : 'Revisión técnica pendiente.'
      setFeedback({ message: `«${result.archivo.name}» guardado. ${status}` })
      setRefresh(value => value + 1)
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    } finally {
      setProgress(null)
    }
  }

  async function review(file) {
    setReviewing(file.id)
    setFeedback(null)
    try {
      const result = await api(`${path}/${encodeURIComponent(file.id)}/revisar`, { token, method: 'POST' })
      setFeedback({ message: result.revision === 'validado'
        ? `«${file.name}» pasó la revisión técnica.`
        : 'El archivo cambió durante la revisión. Vuelve a intentarlo.' })
      setRefresh(value => value + 1)
    } catch (error) {
      setFeedback({ error: true, message: error.message })
    } finally {
      setReviewing(null)
    }
  }

  const studentCount = documents?.filter(file => String(file.estudiante_id) === studentId).length
  const atLimit = Boolean(limit && studentCount >= limit)
  return (
    <Panel title={driverView ? 'Documentos de estudiantes asignados' : 'Documentos del estudiante'}>
      {!driverView && (
        <>
          <div className="actions">
            <label>
              Estudiante
              <select value={studentId} onChange={event => { setStudentId(event.target.value); setFeedback(null) }} disabled={progress !== null}>
                <option value="">Selecciona un estudiante</option>
                {students.map(student => <option key={student.id} value={student.id}>{student.nombre}</option>)}
              </select>
            </label>
            <button className="button button-primary" type="button" onClick={() => input.current?.click()} disabled={progress !== null || !studentId || atLimit}>
              <Upload size={16} aria-hidden="true" /> Subir documento
            </button>
            <input ref={input} type="file" accept=".pdf,.md,.txt" aria-label="Seleccionar documento del estudiante" hidden onChange={upload} />
          </div>
          {limit && <p className="subtle top-gap">
            {studentId ? `${studentCount} de ${limit} documentos del estudiante.` : `Hasta ${limit} documentos por estudiante.`} PDF, .md o .txt de hasta 1 MiB.
          </p>}
          <p className="subtle">El agente revisa el formato y la integridad del archivo. La autenticidad y la vigencia requieren revisión humana.</p>
          {!students.length && documents && <p className="subtle">No hay estudiantes vinculados a tu cuenta.</p>}
        </>
      )}
      {progress !== null && <p role="status">{progress === 100 ? 'Guardando en Drive…' : `Enviando archivo… ${progress} %`}</p>}
      {feedback && <Notice error={feedback.error}>{feedback.message}</Notice>}
      {loadError && <Notice error>{loadError}</Notice>}
      {!documents && !loadError && <Notice>Cargando documentos…</Notice>}
      {documents?.length === 0 && <p className="subtle top-gap">Todavía no hay documentos compartidos.</p>}
      {documents?.length > 0 && <ul className="top-gap">
        {documents.map(file => (
          <li key={file.id}>
            <a href={`/api${path}/${encodeURIComponent(file.id)}`}>{file.name}</a>
            {file.estudiante && <span className="subtle"> · {file.estudiante}</span>}
            <span className="subtle"> · {file.revision === 'validado' ? 'Revisión técnica aprobada' : 'Pendiente de revisión'}</span>
            {!driverView && file.revision !== 'validado' && (
              <button className="button button-light button-sm" type="button" onClick={() => review(file)} disabled={reviewing !== null || progress !== null}>
                {reviewing === file.id ? 'Revisando…' : 'Revisar archivo'}
              </button>
            )}
          </li>
        ))}
      </ul>}
    </Panel>
  )
}
