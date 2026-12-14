import crypto from 'node:crypto'
import fs from 'node:fs'
import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit } from './accounts.js'
import { modelAnswer, sanitizeNote } from './agents.js'
import { studentDocumentMaxBytes, studentDocumentReview, validateStudentDocument } from './student-document-agent.js'

const STOPWORDS = new Set([
  'para', 'como', 'donde', 'cuando', 'quien', 'quienes', 'cual', 'cuales', 'sobre', 'entre',
  'desde', 'hasta', 'hacia', 'este', 'esta', 'estos', 'estas', 'unos', 'unas', 'todo', 'toda',
  'todos', 'todas', 'pero', 'porque', 'pues', 'solo', 'puede', 'puedo', 'pueden', 'tiene', 'tienen',
  'hacer', 'hace', 'esta', 'estan', 'esto', 'aqui', 'alla', 'algo', 'algun', 'alguna', 'cada',
  'tambien', 'mas', 'menos', 'muy', 'bien', 'sin', 'con', 'los', 'las', 'del', 'una', 'uno', 'que',
  'hay', 'son', 'fue', 'ser', 'ver', 'dime', 'quiero', 'saber', 'necesito', 'enviar',
])

const normalize = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function tokenize(text) {
  const cleaned = normalize(text)
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, ' ')
    .replace(/\b\d{1}-?\d{4}-?\d{4}\b/g, ' ')
  const raw = cleaned.match(/[a-z0-9]{3,}/g) ?? []
  return [...new Set(raw.filter(term => !STOPWORDS.has(term)))].slice(0, 24)
}

function stemPrefix(term) {
  if (term.length >= 6) return term.slice(0, term.length - 1)
  return term
}

export async function searchRagChunks(query, limit = 4) {
  const terms = tokenize(query)
  if (!terms.length) return []
  const today = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
  const rows = await select(`SELECT f.documento_id, f.orden, f.localizador, f.contenido,
      d.titulo, d.emisor, d.version, d.fuente_url, d.publicado_el
    FROM fragmentos_rag f
    JOIN documentos_rag d ON d.id = f.documento_id
    WHERE d.publicado_el IS NULL OR d.publicado_el <= $today
    ORDER BY d.id, f.orden LIMIT 2000`, { today })

  const docCount = Math.max(1, rows.length)
  const df = new Map()
  const prepared = rows.map(row => {
    const titleNorm = normalize(`${row.titulo} ${row.localizador ?? ''} ${row.emisor}`)
    const bodyNorm = normalize(row.contenido)
    const fullNorm = `${titleNorm} ${bodyNorm}`
    for (const term of terms) {
      const stem = stemPrefix(term)
      if (fullNorm.includes(term) || (stem.length >= 5 && fullNorm.includes(stem))) {
        df.set(term, (df.get(term) ?? 0) + 1)
      }
    }
    return { row, titleNorm, bodyNorm }
  })

  const scored = []
  for (const item of prepared) {
    let score = 0
    const matchedTerms = []
    for (const term of terms) {
      const idf = Math.log(1 + docCount / (1 + (df.get(term) ?? 0)))
      const stem = stemPrefix(term)
      const inTitle = item.titleNorm.includes(term) || (stem.length >= 5 && item.titleNorm.includes(stem))
      const inBody = item.bodyNorm.includes(term) || (stem.length >= 5 && item.bodyNorm.includes(stem))
      if (inTitle || inBody) {
        matchedTerms.push(term)
        score += (inTitle ? 2.4 : 0) + (inBody ? 1.3 : 0)
        score += idf * 0.65
      }
    }
    if (matchedTerms.length > 0) {
      const coverage = matchedTerms.length / terms.length
      const finalScore = score * (0.6 + 0.4 * coverage)
      scored.push({
        ...item.row,
        score: finalScore,
        coincidencias: matchedTerms.length,
        relevancia: Math.min(99, Math.max(35, Math.round(coverage * 75 + Math.min(24, finalScore * 4)))),
      })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.coincidencias - a.coincidencias)
    .slice(0, Math.max(1, Math.min(8, limit)))
}

export async function listRagDocuments() {
  const docs = await select(`SELECT d.id, d.titulo, d.emisor, d.version, d.fuente_url, d.publicado_el,
      (SELECT COUNT(*) FROM fragmentos_rag f WHERE f.documento_id = d.id) AS total_fragmentos
    FROM documentos_rag d
    ORDER BY d.id DESC LIMIT 100`)
  const frags = await select(`SELECT documento_id, orden, localizador, contenido
    FROM fragmentos_rag ORDER BY documento_id, orden LIMIT 2000`)

  const byDoc = new Map()
  for (const f of frags) {
    const list = byDoc.get(f.documento_id) ?? []
    list.push({ orden: f.orden, localizador: f.localizador, contenido: f.contenido })
    byDoc.set(f.documento_id, list)
  }

  return docs.map(d => ({
    id: Number(d.id),
    titulo: d.titulo,
    emisor: d.emisor,
    version: d.version,
    fuente_url: d.fuente_url,
    publicado_el: d.publicado_el,
    total_fragmentos: Number(d.total_fragmentos || 0),
    fragmentos: byDoc.get(d.id) ?? [],
  }))
}

export async function deleteRagDocument(actor, id) {
  return authTransaction(async tx => {
    const [doc] = await select('SELECT id, titulo FROM documentos_rag WHERE id=$id LIMIT 1', { id }, tx)
    if (!doc) throw new HttpError(404, 'recurso_no_encontrado', 'Documento RAG no encontrado.')
    await write('DELETE FROM citas_ia WHERE documento_id=$id', { id }, tx)
    await write('DELETE FROM fragmentos_rag WHERE documento_id=$id', { id }, tx)
    await write('DELETE FROM documentos_rag WHERE id=$id', { id }, tx)
    await audit(actor, 'fuente_eliminada', 'documentos_rag', String(id), tx)
  })
}

function buildGroundedFallback(chunks) {
  const parts = chunks.slice(0, 3).map((c, idx) =>
    `${idx + 1}. ${c.titulo} (${c.localizador || `Fragmento ${c.orden}`}): ${c.contenido}`,
  )
  return `Según la documentación oficial publicada en la base RAG:\n\n${parts.join('\n\n')}`
}

export async function queryRagKnowledge(user, pregunta, answer = modelAnswer) {
  const cleanQuestion = sanitizeNote(pregunta)
  if (!cleanQuestion || cleanQuestion.length < 3) {
    throw new HttpError(400, 'datos_invalidos', 'Escribe una consulta de al menos 3 caracteres.')
  }

  const started = Date.now()
  const chunks = await searchRagChunks(cleanQuestion, 4)

  let respuesta = ''
  let estado = 'ok'
  let modelo = process.env.AI_MODEL ?? null

  if (!chunks.length) {
    estado = 'degradado'
    modelo = null
    respuesta = 'No encontré información publicada en la base RAG que responda exactamente a esa consulta. Puedes publicar un nuevo documento desde el panel de Administración o reformular tu pregunta.'
  } else {
    const ragTask = 'Eres el asistente de Base de Conocimiento RAG de RutaSegura CR. Responde en español de forma clara y directa usando EXCLUSIVAMENTE los fragmentos oficiales adjuntos. Cita el nombre del documento si ayuda y no inventes información que no esté en los fragmentos.'
    const context = {
      pregunta: cleanQuestion,
      fragmentos: chunks.map(c => ({
        documento: `${c.titulo} v${c.version}`,
        seccion: c.localizador || `Fragmento ${c.orden}`,
        contenido: c.contenido.slice(0, 1200),
      })),
    }
    try {
      const aiRes = await answer(ragTask, context)
      respuesta = aiRes.respuesta
    } catch {
      estado = 'degradado'
      modelo = 'recuperacion-rag-local'
      respuesta = buildGroundedFallback(chunks)
    }
  }

  const duracion = Date.now() - started
  const ejecucionId = await authTransaction(async tx => {
    const [agentMeta] = await select("SELECT version_esquema FROM agentes_ia WHERE codigo='normativa_rag' LIMIT 1", {}, tx)
    await write(`INSERT INTO ejecuciones_ia(agente,solicitante_id,version_esquema,modelo,iniciado_en,duracion_ms,estado,salida_anonimizada)
      VALUES ('normativa_rag',$user,$version,$modelo,$started,$duracion,$estado,$salida)`,
    {
      user: user.id,
      version: agentMeta?.version_esquema ?? '1.0',
      modelo,
      started: new Date(started).toISOString(),
      duracion,
      estado,
      salida: respuesta.slice(0, 1200),
    }, tx)
    const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
    for (const c of chunks) {
      await write('INSERT IGNORE INTO citas_ia(ejecucion_id, documento_id, orden) VALUES ($id, $docId, $orden)',
        { id, docId: c.documento_id, orden: c.orden }, tx)
    }
    return Number(id)
  })

  return {
    id: ejecucionId,
    estado,
    modelo: modelo || 'recuperacion-rag-local',
    duracion_ms: duracion,
    respuesta,
    fuentes: chunks.map(c => ({
      documento_id: c.documento_id,
      titulo: c.titulo,
      emisor: c.emisor,
      version: c.version,
      localizador: c.localizador || `Fragmento ${c.orden}`,
      contenido: c.contenido,
      relevancia: c.relevancia,
    })),
  }
}

function splitTextIntoRagChunks(rawText) {
  const blocks = String(rawText ?? '')
    .replace(/\r\n/g, '\n')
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

function loadServiceAccountConfig() {
  const rawJson = String(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '').trim()
  if (rawJson) {
    try {
      const content = rawJson.startsWith('{') ? rawJson : fs.readFileSync(rawJson, 'utf8')
      const parsed = JSON.parse(content)
      if (parsed?.client_email && parsed?.private_key) {
        return {
          clientEmail: String(parsed.client_email).trim(),
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
        }
      }
    } catch {
      return null
    }
  }
  const clientEmail = String(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? '').trim()
  const privateKey = String(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ?? '').replace(/\\n/g, '\n').trim()
  if (clientEmail && privateKey) {
    return { clientEmail, privateKey }
  }
  return null
}

function base64Url(input) {
  return Buffer.from(input).toString('base64url')
}

async function fetchGoogleServiceAccountToken({ clientEmail, privateKey }, writeAccess = false) {
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = base64Url(JSON.stringify({
    iss: clientEmail,
    scope: writeAccess ? 'https://www.googleapis.com/auth/drive' : 'https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))
  const unsigned = `${header}.${payload}`
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(unsigned)
  signer.end()
  const signature = signer.sign(privateKey).toString('base64url')
  const assertion = `${unsigned}.${signature}`

  return fetchGoogleToken({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  })
}

async function fetchGoogleToken(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new HttpError(502, 'drive_auth_error', 'No se pudo conectar con la autenticación de Google.')
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    throw new HttpError(502, 'drive_auth_error', 'Google rechazó la credencial de Drive. Revisa la configuración del backend.')
  }
  return data.access_token
}

function loadDriveOAuthConfig() {
  const client_id = process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim()
  const client_secret = process.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?.trim()
  const refresh_token = process.env.GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN?.trim()
  return client_id && client_secret && refresh_token ? { client_id, client_secret, refresh_token } : null
}

function fetchDriveOAuthToken(oauth) {
  return fetchGoogleToken({ ...oauth, grant_type: 'refresh_token' })
}

export function getGoogleDriveStatus() {
  const sa = loadServiceAccountConfig()
  const apiKey = String(process.env.GOOGLE_DRIVE_API_KEY ?? '').trim()
  const folderId = String(process.env.GOOGLE_DRIVE_FOLDER_ID ?? '').trim()
  const mode = loadDriveOAuthConfig() ? 'oauth' : sa ? 'service_account' : apiKey ? 'api_key' : null
  return {
    configured: Boolean(mode && folderId),
    has_credentials: Boolean(mode),
    has_folder_id: Boolean(folderId),
    mode,
    service_account_email: sa ? sa.clientEmail : null,
  }
}

const driveIdPattern = /^[a-zA-Z0-9_-]{8,120}$/
const uploadsInProgress = new Set()
export const maxDriveUploadBytes = studentDocumentMaxBytes
export const maxStudentDocuments = 10

async function driveRequest(path, params, token, options = {}, raw = false) {
  const url = new URL(`https://www.googleapis.com${path}`)
  url.search = new URLSearchParams({ supportsAllDrives: 'true', ...params })
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
    signal: AbortSignal.timeout(30_000),
  }).catch(() => {
    throw new HttpError(502, 'drive_error', 'No se pudo conectar con Google Drive.')
  })
  if (response.status === 404) {
    throw new HttpError(502, 'drive_no_encontrado', 'Drive no encontró el archivo o la carpeta. Revisa el ID y los permisos de la cuenta configurada.')
  }
  if (response.status === 403) {
    throw new HttpError(502, 'drive_acceso_denegado', 'Google Drive rechazó la operación. Revisa los permisos de escritura, el acceso OAuth y la cuota de almacenamiento.')
  }
  if (!response.ok) throw new HttpError(502, 'drive_error', 'Google Drive no pudo completar la operación.')
  return raw ? response : response.json()
}

function familyDriveFolder() {
  const folderId = process.env.GOOGLE_DRIVE_FAMILY_FOLDER_ID?.trim()
  if (!driveIdPattern.test(folderId ?? '') || folderId === process.env.GOOGLE_DRIVE_FOLDER_ID?.trim()) {
    throw new HttpError(400, 'drive_familias_sin_carpeta', 'Configura una carpeta privada de Drive para los documentos familiares.')
  }
  return folderId
}

async function familyDriveToken(writeAccess = false) {
  const oauth = loadDriveOAuthConfig()
  if (oauth) return fetchDriveOAuthToken(oauth)
  const account = loadServiceAccountConfig()
  if (account) return fetchGoogleServiceAccountToken(account, writeAccess)
  throw new HttpError(400, 'drive_no_configurado', 'Faltan credenciales para consultar documentos familiares en Drive.')
}

async function familyDocumentAccess(user, driverView) {
  if (!driverView) {
    const students = await select(`SELECT id, nombre FROM estudiantes
      WHERE encargado_id=$id AND anonimizado_en IS NULL ORDER BY nombre, id`, { id: user.id })
    return { owners: [String(user.id)], students }
  }
  const students = await select(`SELECT DISTINCT e.id, e.nombre, e.encargado_id
    FROM estudiantes e JOIN asignaciones a ON a.estudiante_id=e.id
    JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
    WHERE m.chofer_id=$id AND e.anonimizado_en IS NULL AND e.encargado_id IS NOT NULL`, { id: user.id })
  return { owners: [...new Set(students.map(student => String(student.encargado_id)))], students }
}

function documentStudent(file, access) {
  return access.students.find(student => String(student.id) === file.appProperties?.estudiante &&
    (student.encargado_id === undefined || String(student.encargado_id) === file.appProperties?.familia))
}

function canReadFamilyDocument(file, access) {
  return access.owners.includes(file.appProperties?.familia) &&
    (!file.appProperties?.estudiante || Boolean(documentStudent(file, access)))
}

function familyOwnerQuery(owner) {
  return `appProperties has { key='familia' and value='${owner}' }`
}

export async function listFamilyDriveDocuments(user, driverView) {
  const access = await familyDocumentAccess(user, driverView)
  const { owners, students } = access
  if (!owners.length) return { documentos: [], estudiantes: [], limite: maxStudentDocuments }
  const folderId = familyDriveFolder()
  const token = await familyDriveToken()
  const files = []
  for (let offset = 0; offset < owners.length; offset += 30) {
    const ownerQuery = owners.slice(offset, offset + 30).map(familyOwnerQuery).join(' or ')
    let pageToken
    do {
      const page = await driveRequest('/drive/v3/files', {
        q: `'${folderId}' in parents and trashed = false and (${ownerQuery})`,
        fields: 'nextPageToken,files(id,name,modifiedTime,md5Checksum,appProperties)',
        includeItemsFromAllDrives: 'true',
        ...(pageToken && { pageToken }),
      }, token)
      for (const file of page.files ?? []) {
        if (canReadFamilyDocument(file, access)) {
          const student = documentStudent(file, access)
          files.push({
            id: file.id, name: file.name, modifiedTime: file.modifiedTime,
            estudiante_id: student?.id, estudiante: student?.nombre,
            revision: studentDocumentReview(file),
          })
        }
      }
      pageToken = page.nextPageToken
    } while (pageToken)
  }
  files.sort((a, b) => (a.estudiante ?? '').localeCompare(b.estudiante ?? '', 'es') || a.name.localeCompare(b.name, 'es'))
  return { documentos: files, estudiantes: driverView ? [] : students, limite: maxStudentDocuments }
}

async function readFamilyDriveDocument(user, driverView, id, writeAccess = false) {
  const missing = () => new HttpError(404, 'documento_no_encontrado', 'No se encontró el documento.')
  if (!driveIdPattern.test(id)) throw missing()
  const access = await familyDocumentAccess(user, driverView)
  if (!access.owners.length) throw missing()
  const folderId = familyDriveFolder()
  const token = await familyDriveToken(writeAccess)
  const file = await driveRequest(`/drive/v3/files/${id}`, {
    fields: 'name,parents,trashed,appProperties,size',
  }, token).catch(error => {
    if (error.code === 'drive_no_encontrado') throw missing()
    throw error
  })
  if (file.trashed || !file.parents?.includes(folderId) || !canReadFamilyDocument(file, access)) throw missing()
  if (Number(file.size) > maxDriveUploadBytes) {
    throw new HttpError(413, 'drive_archivo_grande', 'El archivo supera el tamaño máximo de 1 MiB.')
  }
  const response = await driveRequest(`/drive/v3/files/${id}`, { alt: 'media' }, token, {}, true)
  return { nombre: file.name, contenido: Buffer.from(await response.arrayBuffer()), token }
}

export async function downloadFamilyDriveDocument(user, driverView, id) {
  const { nombre, contenido } = await readFamilyDriveDocument(user, driverView, id)
  return { nombre, contenido }
}

export async function reviewFamilyDriveDocument(user, id) {
  const { nombre, contenido, token } = await readFamilyDriveDocument(user, false, id, true)
  const checksum = validateStudentDocument({ nombre, contenido })
  const updated = await driveRequest(`/drive/v3/files/${id}`, { fields: 'md5Checksum,appProperties' }, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appProperties: { revisionTecnica: checksum } }),
  })
  return { revision: studentDocumentReview(updated) }
}

export async function uploadStudentDocument(user, { estudiante, ...file }) {
  if (typeof estudiante !== 'string' || !/^[1-9]\d{0,9}$/.test(estudiante)) {
    throw new HttpError(400, 'estudiante_requerido', 'Selecciona el estudiante al que pertenece el documento.')
  }
  return authTransaction(async tx => {
    const [student] = await select(`SELECT id FROM estudiantes
      WHERE id=$estudiante AND encargado_id=$familia AND anonimizado_en IS NULL FOR UPDATE`,
    { estudiante, familia: user.id }, tx)
    if (!student) throw new HttpError(404, 'estudiante_no_encontrado', 'Este estudiante no está vinculado a tu cuenta.')
    return uploadRagDocumentToDrive(file, user.id, String(student.id))
  })
}

export async function uploadRagDocumentToDrive({ nombre, reemplazar, contenido }, familyId, studentId) {
  const technicalChecksum = studentId ? validateStudentDocument({ nombre, contenido }) : null
  if (!studentId && (typeof nombre !== 'string' || nombre !== nombre.trim() || nombre.length > 120 ||
      /[\\/\p{Cc}]/u.test(nombre) || !/^.+\.(md|txt)$/i.test(nombre))) {
    throw new HttpError(400, 'drive_nombre_invalido', 'Selecciona un archivo .md o .txt con un nombre válido de hasta 120 caracteres.')
  }
  if (reemplazar !== undefined && (typeof reemplazar !== 'string' || !driveIdPattern.test(reemplazar))) {
    throw new HttpError(400, 'drive_reemplazo_invalido', 'El archivo que se quiere reemplazar no es válido.')
  }
  if (!studentId && (!Buffer.isBuffer(contenido) || !contenido.length)) {
    throw new HttpError(400, 'drive_archivo_vacio', 'Selecciona un archivo de texto con contenido.')
  }
  if (!studentId && contenido.length > maxDriveUploadBytes) {
    throw new HttpError(413, 'drive_archivo_grande', 'El archivo debe pesar como máximo 1 MiB.')
  }
  const isPdf = /\.pdf$/i.test(nombre)
  if (!studentId) {
    let texto
    try {
      texto = new TextDecoder('utf-8', { fatal: true }).decode(contenido)
    } catch {
      throw new HttpError(400, 'drive_formato_invalido', 'El archivo debe estar codificado como texto UTF-8.')
    }
    if (/\p{Cc}/u.test(texto.replace(/[\t\r\n]/g, '')) || !splitTextIntoRagChunks(texto).length) {
      throw new HttpError(400, 'drive_formato_invalido', 'El archivo debe contener al menos cinco caracteres de texto.')
    }
  }

  const folderId = familyId ? familyDriveFolder() : process.env.GOOGLE_DRIVE_FOLDER_ID?.trim()
  if (!driveIdPattern.test(folderId ?? '')) {
    throw new HttpError(400, 'drive_sin_carpeta', 'Configura un ID válido en GOOGLE_DRIVE_FOLDER_ID.')
  }
  const oauth = loadDriveOAuthConfig()
  const account = loadServiceAccountConfig()
  if (!oauth && !account) {
    throw new HttpError(400, 'drive_escritura_no_configurada', 'Para subir archivos a Drive configura OAuth de usuario o una cuenta de servicio.')
  }

  const lockKey = `${folderId}/${familyId ?? ''}/${studentId ?? nombre}`
  if (uploadsInProgress.has(lockKey)) {
    throw new HttpError(409, 'drive_carga_en_curso', 'Ya se está subiendo un archivo con ese nombre. Intenta nuevamente.')
  }
  uploadsInProgress.add(lockKey)
  try {
    const token = oauth ? await fetchDriveOAuthToken(oauth) : await fetchGoogleServiceAccountToken(account, true)
    const folder = await driveRequest(`/drive/v3/files/${folderId}`, {
      fields: 'mimeType,trashed,driveId,capabilities(canAddChildren)',
    }, token)
    if (folder.trashed || folder.mimeType !== 'application/vnd.google-apps.folder') {
      throw new HttpError(400, 'drive_carpeta_invalida', 'El destino configurado debe ser una carpeta activa de Drive.')
    }
    if (!oauth && !folder.driveId) {
      throw new HttpError(400, 'drive_requiere_unidad_compartida', 'Para subir a Mi unidad configura OAuth de usuario. La cuenta de servicio requiere una unidad compartida.')
    }
    if (!folder.capabilities?.canAddChildren) {
      throw new HttpError(403, 'drive_sin_escritura', 'La cuenta configurada no puede agregar archivos a la carpeta de Drive.')
    }

    const escapedName = nombre.replace(/'/g, "\\'")
    const ownerFilter = familyId ? ` and ${familyOwnerQuery(String(familyId))}` : ''
    const matchFilter = studentId
      ? `appProperties has { key='estudiante' and value='${studentId}' }`
      : `name = '${escapedName}'`
    const checksum = studentId ? crypto.createHash('sha256').update(contenido).digest('hex') : null
    const query = {
      q: `'${folderId}' in parents and ${matchFilter} and trashed = false${ownerFilter}`,
      fields: 'nextPageToken,files(id,name,mimeType,appProperties,capabilities(canModifyContent))',
      includeItemsFromAllDrives: 'true',
      ...(folder.driveId && { corpora: 'drive', driveId: folder.driveId }),
    }
    const matches = []
    let pageToken
    do {
      const page = await driveRequest('/drive/v3/files', {
        ...query, ...(pageToken && { pageToken }),
      }, token)
      matches.push(...(page.files ?? []).filter(file => familyId
        ? file.appProperties?.familia === String(familyId) && (!studentId || file.appProperties?.estudiante === studentId)
        : !file.appProperties?.familia))
      pageToken = page.nextPageToken
    } while (pageToken && matches.length < (studentId ? maxStudentDocuments : 2))
    if (studentId) {
      const normalizedName = nombre.normalize('NFC').toLowerCase()
      if (matches.some(file => file.appProperties?.sha256 === checksum || file.name?.normalize('NFC').toLowerCase() === normalizedName)) {
        throw new HttpError(409, 'documento_duplicado', 'Este documento ya fue subido para el estudiante.')
      }
      if (matches.length >= maxStudentDocuments) {
        throw new HttpError(409, 'limite_documentos', `El estudiante ya tiene los ${maxStudentDocuments} documentos permitidos.`)
      }
      if (reemplazar) throw new HttpError(400, 'reemplazo_no_disponible', 'Los documentos del estudiante no se pueden reemplazar.')
    } else if (matches.length > 1) {
      throw new HttpError(409, 'drive_duplicados', 'Hay varios archivos con ese nombre. Resuelve los duplicados en Drive antes de continuar.')
    }
    const existing = studentId ? undefined : matches[0]
    if (existing && (!existing.capabilities?.canModifyContent || existing.mimeType?.startsWith('application/vnd.google-apps.'))) {
      throw new HttpError(409, 'drive_archivo_no_editable', 'Ya existe un elemento con ese nombre que no se puede reemplazar.')
    }
    if (reemplazar && existing?.id !== reemplazar) {
      throw new HttpError(409, 'drive_archivo_cambio', 'El archivo de Drive cambió. Vuelve a seleccionarlo para confirmar.')
    }
    if (existing && !reemplazar) return { conflicto: { id: existing.id } }

    const mimeType = isPdf ? 'application/pdf' : /\.md$/i.test(nombre) ? 'text/markdown' : 'text/plain'
    const metadata = existing ? { mimeType } : {
      name: nombre,
      mimeType,
      parents: [folderId],
      ...(familyId && { appProperties: {
        familia: String(familyId),
        ...(studentId && { estudiante: studentId, sha256: checksum, revisionTecnica: technicalChecksum }),
      } }),
    }
    const boundary = crypto.randomUUID()
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
      contenido,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ])
    const filePath = existing ? `/${encodeURIComponent(existing.id)}` : ''
    const archivo = await driveRequest(`/upload/drive/v3/files${filePath}`, {
      uploadType: 'multipart',
      fields: 'id,name,webViewLink,md5Checksum,appProperties',
    }, token, {
      method: existing ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    })
    return {
      archivo: familyId ? { id: archivo.id, name: archivo.name, revision: studentDocumentReview(archivo) } : archivo,
      reemplazado: Boolean(existing),
    }
  } finally {
    uploadsInProgress.delete(lockKey)
  }
}

export async function syncRagFromGoogleDrive(actor, { folder_id } = {}) {
  const targetFolderId = String(folder_id || process.env.GOOGLE_DRIVE_FOLDER_ID || '').trim()
  if (targetFolderId && targetFolderId === process.env.GOOGLE_DRIVE_FAMILY_FOLDER_ID?.trim()) {
    throw new HttpError(400, 'drive_carpeta_privada', 'Los documentos familiares no se indexan en la base RAG general.')
  }
  if (!driveIdPattern.test(targetFolderId)) {
    throw new HttpError(400, 'drive_sin_carpeta', 'Indica un ID de carpeta de Google Drive válido (o configúralo en GOOGLE_DRIVE_FOLDER_ID en backend/.env).')
  }

  const oauth = loadDriveOAuthConfig()
  const sa = loadServiceAccountConfig()
  const apiKey = String(process.env.GOOGLE_DRIVE_API_KEY ?? '').trim()
  if (!oauth && !sa && !apiKey) {
    throw new HttpError(400, 'drive_no_configurado', 'Faltan credenciales de Google Drive en backend/.env (GOOGLE_SERVICE_ACCOUNT_JSON o GOOGLE_DRIVE_API_KEY).')
  }

  const token = oauth ? await fetchDriveOAuthToken(oauth) : sa ? await fetchGoogleServiceAccountToken(sa) : null
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {}
  const keyParam = !token && apiKey ? `&key=${encodeURIComponent(apiKey)}` : ''

  const query = encodeURIComponent(`'${targetFolderId}' in parents and trashed = false`)
  const fields = encodeURIComponent('nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,appProperties)')
  const listUrl = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&pageSize=50&supportsAllDrives=true&includeItemsFromAllDrives=true${keyParam}`

  const files = []
  let pageToken
  do {
    const pageUrl = pageToken ? `${listUrl}&pageToken=${encodeURIComponent(pageToken)}` : listUrl
    const listRes = await fetch(pageUrl, { headers: authHeaders })
    const listData = await listRes.json().catch(() => ({}))
    if (!listRes.ok) {
      throw new HttpError(502, 'drive_error', listData.error?.message || 'Google Drive rechazó la consulta de archivos. Verifica que la API esté habilitada y la carpeta compartida.')
    }
    files.push(...(listData.files ?? []))
    pageToken = listData.nextPageToken
  } while (pageToken)
  const syncedDocs = []
  let omitidos = 0

  for (const file of files) {
    if (file.appProperties?.familia) {
      omitidos++
      continue
    }
    const isGoogleDoc = file.mimeType === 'application/vnd.google-apps.document'
    const isTextLike = ['text/plain', 'text/markdown', 'text/csv', 'application/json'].includes(file.mimeType) || /\.(txt|md)$/i.test(file.name || '')
    if (!isGoogleDoc && !isTextLike) {
      omitidos++
      continue
    }

    const downloadUrl = isGoogleDoc
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain${keyParam}`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true${keyParam}`

    const fileRes = await fetch(downloadUrl, { headers: authHeaders })
    if (!fileRes.ok) {
      omitidos++
      continue
    }

    const rawText = await fileRes.text()
    const fragmentos = splitTextIntoRagChunks(rawText)
    if (!fragmentos.length) {
      omitidos++
      continue
    }

    const titulo = String(file.name || 'Documento Drive').replace(/\.(txt|md)$/i, '').trim().slice(0, 120)
    const fuenteUrl = file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`
    const version = file.modifiedTime ? String(file.modifiedTime).slice(0, 10) : '1.0'
    const today = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)

    const docId = await authTransaction(async tx => {
      const [existing] = await select(
        'SELECT id FROM documentos_rag WHERE fuente_url=$fuenteUrl OR (titulo=$titulo AND emisor=\'Google Drive\') LIMIT 1',
        { fuenteUrl, titulo },
        tx,
      )
      let id
      if (existing) {
        id = Number(existing.id)
        await write(
          'UPDATE documentos_rag SET titulo=$titulo, emisor=\'Google Drive\', version=$version, fuente_url=$fuenteUrl, publicado_el=$today WHERE id=$id',
          { id, titulo, version, fuenteUrl, today },
          tx,
        )
        await write('DELETE FROM fragmentos_rag WHERE documento_id=$id', { id }, tx)
      } else {
        await write(
          'INSERT INTO documentos_rag(titulo,emisor,version,fuente_url,publicado_el) VALUES ($titulo,\'Google Drive\',$version,$fuenteUrl,$today)',
          { titulo, version, fuenteUrl, today },
          tx,
        )
        const [{ lastId }] = await select('SELECT LAST_INSERT_ID() AS lastId', {}, tx)
        id = Number(lastId)
      }
      for (const [i, contenido] of fragmentos.entries()) {
        await write(
          'INSERT INTO fragmentos_rag(documento_id, orden, localizador, contenido) VALUES ($id, $orden, $localizador, $contenido)',
          { id, orden: i + 1, localizador: `Sección ${i + 1}`, contenido },
          tx,
        )
      }
      return id
    })

    syncedDocs.push({ id: docId, drive_id: file.id, titulo, fragmentos: fragmentos.length, version })
  }

  await authTransaction(async tx => {
    await audit(actor, 'rag_drive_sincronizado', 'documentos_rag', String(syncedDocs.length), tx)
  })

  return {
    total_archivos: files.length,
    sincronizados: syncedDocs.length,
    omitidos,
    documentos: syncedDocs,
  }
}
