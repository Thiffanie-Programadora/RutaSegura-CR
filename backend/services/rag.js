import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit } from './accounts.js'
import { modelAnswer, sanitizeNote } from './agents.js'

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
