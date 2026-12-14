import { HttpError } from '../middlewares/errors.js'
import { select } from '../models/auth.js'

const topics = {
  pagos: /\b(pagos?|paga|pagar|pague|pagado|mensualidad(?:es)?|cuotas?|saldo|debo|deuda|vence|vencid[ao]s?|cobro|recibo|pendientes?)\b/,
  contactos: /\b(telefonos?|contactos?|celular|llamar|correos?|autorizad[oa]s?)\b/,
  estado: /\b(estado|custodia|abordo|abordaje|entregado|ausencias?|en la escuela|llego|llegada)\b/,
  rutas: /\b(rutas?|paradas?|salida|salen?|salio|horario|hora|recorridos?|jornada|programada)\b/,
  transporte: /\b(chofer|choferes|conductor|conductores|transportista|transporte|placas?|unidad|unidades|microbus|microbuses|flota|vehiculos?)\b/,
  estudiantes: /\b(estudiantes?|alumn[oa]s?|hij[oa]s?|institucion|colegio|escuela|familias?|encargad[oa]s?)\b/,
}
const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const scope = `e.anonimizado_en IS NULL AND (
  $perfil='admin' OR ($perfil='encargado' AND e.encargado_id=$actor) OR
  ($perfil='chofer' AND EXISTS (
    SELECT 1 FROM asignaciones ac JOIN rutas rc ON rc.id=ac.ruta_id
    JOIN microbuses mc ON mc.id=rc.microbus_id WHERE ac.estudiante_id=e.id AND mc.chofer_id=$actor
  ))
)`
const currency = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC' })
const localTime = new Intl.DateTimeFormat('es-CR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Costa_Rica' })
const shift = { manana: 'Mañana', tarde: 'Tarde' }
const stage = { casa: 'Abordó', centro_educativo: 'En la escuela', regreso: 'En regreso', entrega_regreso: 'Entregado en casa' }
const billingState = { moroso: 'vencido', pendiente: 'pendiente', pagado: 'pagado' }
const months = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ')
const maxResults = 8

function summarize(title, rows, line, empty) {
  if (!rows.length) return empty
  const items = rows.slice(0, maxResults).map(row => '• ' + line(row))
  if (rows.length > maxResults) items.push('Puedes indicar un estudiante o un dato más específico para acotar la consulta.')
  return [title, ...items].join('\n')
}

function studentSubject(question) {
  const subject = question.match(/\b(?:de|del|para|sobre|estudiante|alumno|alumna)\s+(?:la estudiante |el estudiante |el alumno |la alumna )?(.+)$/)?.[1]
  if (!subject || months.includes(subject.split(' ')[0]) ||
    /^(?:20\d{2}|mi|mis|la|las|los|el|hoy|este|esta|ruta|regreso|transporte|salida|escuela|chofer|mensualidad|pago|estudiante|alumno)\b/.test(subject)) return ''
  return subject.replace(/\s+(?:este mes|hoy|de manana|de tarde)$/, '')
}

function matchStudent(students, question, subject) {
  const padded = ` ${question} `
  const matches = students.filter(student => {
    const name = normalize(student.nombre)
    return name && padded.includes(` ${name} `)
  })
  if (matches.length) {
    const longest = Math.max(...matches.map(student => normalize(student.nombre).length))
    return matches.filter(student => normalize(student.nombre).length === longest)
  }
  const words = subject.split(' ').filter(word => word.length >= 3)
  return students.filter(student => words.length && words.every(word => normalize(student.nombre).split(' ').includes(word)))
}

async function payments(params, question, rawQuestion) {
  const localDate = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 7)
  const namedMonth = months.findIndex(month => question.split(' ').includes(month))
  const year = question.match(/\b20\d{2}\b/)?.[0] ?? localDate.slice(0, 4)
  const period = rawQuestion.match(/\b(20\d{2}-(?:0[1-9]|1[0-2]))(?:-\d{2})?\b/)?.[1] ??
    (namedMonth >= 0 ? `${year}-${String(namedMonth + 1).padStart(2, '0')}` : /\beste mes\b/.test(question) ? localDate : null)
  const status = /\bvencid[ao]s?\b/.test(question) ? 'moroso'
    : /\b(pagad[ao]s?|pague)\b/.test(question) ? 'pagado'
      : /\b(pendientes?|debo|deuda|saldo)\b/.test(question) ? 'sin_pagar' : null
  const billingScope = `${scope} AND ($studentId IS NULL OR e.id=$studentId)
    AND ($perfil<>'encargado' OR m.responsable_id=$actor)`
  const rows = await select(`SELECT e.nombre,m.periodo,m.vence_el,m.monto_centimos,m.estado,m.folio,
      SUM(m.monto_centimos) OVER() AS total, COUNT(*) OVER() AS cantidad
    FROM estado_mensualidades m JOIN estudiantes e ON e.id=m.estudiante_id
    WHERE ${billingScope}
      AND ($period IS NULL OR LEFT(m.periodo,7)=$period)
      AND ($status IS NULL OR m.estado=$status OR ($status='sin_pagar' AND m.estado<>'pagado'))
    ORDER BY m.periodo DESC,m.id DESC LIMIT 9`, { ...params, period, status })
  if (!rows.length) {
    const [summary] = await select(`SELECT COUNT(*) AS cantidad, MAX(LEFT(m.periodo,7)) AS periodo_reciente,
      COUNT(CASE WHEN $period IS NULL OR LEFT(m.periodo,7)=$period THEN 1 END) AS cantidad_periodo
      FROM estado_mensualidades m JOIN estudiantes e ON e.id=m.estudiante_id WHERE ${billingScope}`,
    { ...params, period })
    if (!Number(summary.cantidad)) {
      return params.studentId
        ? 'No hay mensualidades registradas para el estudiante seleccionado. Puedes consultar todos tus estudiantes o abrir el panel de mensualidades.'
        : 'Todavía no hay mensualidades registradas en los datos de tu perfil. Cuando se registre un cargo aparecerá en el panel de mensualidades.'
    }
    if (period && !Number(summary.cantidad_periodo)) {
      return `No hay mensualidades registradas para ${period}. El último período registrado es ${summary.periodo_reciente}.`
    }
    const label = { moroso: 'vencidas', pagado: 'pagadas', sin_pagar: 'pendientes de pago' }[status]
    return `Mensualidades ${label ?? 'que coinciden con la consulta'}: 0${period ? ` en ${period}` : ''}. Hay otros cargos registrados en ese alcance.`
  }
  const title = status === 'sin_pagar'
    ? `Saldo pendiente: ${currency.format(Number(rows[0].total) / 100)} · ${rows[0].cantidad} cargo(s)${period ? ` en ${period}` : ''}`
    : `Mensualidades ${({ moroso: 'vencidas', pagado: 'pagadas' })[status] ?? 'registradas'}${period ? ` en ${period}` : ''}`
  return summarize(title, rows, row =>
    `${row.nombre} · ${row.periodo} · ${currency.format(row.monto_centimos / 100)} · ${billingState[row.estado] ?? row.estado} · vence ${row.vence_el}${row.folio ? ` · recibo ${row.folio}` : ''}`,
  'No encontré mensualidades para esa consulta en los datos de tu cuenta.')
}

async function routes(params, question) {
  const jornada = /\b(tarde|regreso)\b/.test(question) ? 'tarde' : /\bmanana\b/.test(question) ? 'manana' : null
  const rows = await select(`SELECT e.nombre,r.nombre AS ruta,r.jornada,a.orden_parada,p.nombre AS parada,m.placa,u.nombre AS chofer,
      (SELECT c.inicio_en FROM recorridos c WHERE c.ruta_id=r.id AND c.inicio_en IS NOT NULL
        ORDER BY c.inicio_en DESC,c.id DESC LIMIT 1) AS ultima_salida,
      EXISTS(SELECT 1 FROM recorridos c JOIN pasajeros_recorrido pr ON pr.recorrido_id=c.id
        WHERE c.ruta_id=r.id AND pr.estudiante_id=e.id AND c.inicio_en IS NOT NULL AND c.cierre_en IS NULL) AS activo
    FROM asignaciones a JOIN estudiantes e ON e.id=a.estudiante_id JOIN rutas r ON r.id=a.ruta_id
    JOIN microbuses m ON m.id=r.microbus_id LEFT JOIN usuarios u ON u.id=m.chofer_id
    LEFT JOIN paradas p ON p.ruta_id=a.ruta_id AND p.orden=a.orden_parada
    WHERE ${scope} AND ($studentId IS NULL OR e.id=$studentId)
      AND ($perfil<>'chofer' OR m.chofer_id=$actor) AND ($jornada IS NULL OR r.jornada=$jornada)
    ORDER BY activo DESC,e.nombre,r.jornada,r.id LIMIT 9`, { ...params, jornada })
  return summarize('Rutas asignadas', rows, row =>
    `${row.nombre} · ${row.ruta} (${shift[row.jornada] ?? row.jornada}) · parada ${row.parada ?? `#${row.orden_parada}`}${row.chofer ? ` · chofer ${row.chofer}` : ''} · unidad ${row.placa} · ${row.activo ? 'en recorrido' : 'sin recorrido activo para el estudiante'} · ${row.ultima_salida ? `última salida registrada ${localTime.format(new Date(row.ultima_salida))}` : 'sin salida registrada'}`,
  'No encontré rutas asignadas para esa consulta.') + (/\b(horario|hora|salida|salen?|salio|programada)\b/.test(question) && rows.length
    ? '\nEl sistema registra la jornada y la hora real de inicio del recorrido. La hora programada de salida todavía no está registrada.'
    : '')
}

async function studentEvents(params, question) {
  const date = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
  if (/\bausencias?\b/.test(question)) {
    const absences = await select(`SELECT e.nombre,r.nombre AS ruta,a.fecha FROM ausencias a
      JOIN estudiantes e ON e.id=a.estudiante_id JOIN rutas r ON r.id=a.ruta_id
      JOIN microbuses m ON m.id=r.microbus_id WHERE ${scope} AND a.cancelado_en IS NULL
      AND ($studentId IS NULL OR e.id=$studentId) AND ($perfil<>'chofer' OR m.chofer_id=$actor)
      ORDER BY a.fecha DESC LIMIT 9`, params)
    return summarize('Ausencias registradas', absences, row => `${row.nombre} · ${row.fecha} · ${row.ruta}`,
      'No encontré ausencias registradas para esa consulta.')
  }
  const events = await select(`SELECT e.nombre,a.etapa,a.resultado,a.ocurrido_en FROM abordajes a
    JOIN estudiantes e ON e.id=a.estudiante_id JOIN recorridos c ON c.id=a.recorrido_id
    WHERE ${scope} AND c.fecha=$date AND ($studentId IS NULL OR e.id=$studentId)
      AND ($perfil<>'chofer' OR c.operador_id=$actor) ORDER BY a.ocurrido_en DESC,a.id DESC LIMIT 9`, { ...params, date })
  return summarize('Estado del estudiante hoy', events, row =>
    `${row.nombre} · ${row.resultado === 'no_abordo' ? 'No abordó' : stage[row.etapa]} · ${localTime.format(new Date(row.ocurrido_en))}`,
  'Todavía no hay eventos de abordaje, llegada o entrega registrados hoy para esa consulta.')
}

async function contacts(params, question) {
  if (params.perfil === 'chofer') return 'En el perfil de chofer puedes consultar rutas, recorridos y mensualidades de los estudiantes asignados. Los teléfonos de contactos autorizados se consultan desde el perfil familiar o administrativo.'
  const rows = await select(`SELECT e.nombre AS estudiante,c.nombre,c.parentesco,c.telefono
    FROM contactos_autorizados c JOIN estudiantes e ON e.id=c.estudiante_id AND e.encargado_id=c.encargado_id
    WHERE ${scope} AND ($studentId IS NULL OR e.id=$studentId) ORDER BY e.nombre,c.nombre LIMIT 30`, params)
  const matched = rows.filter(row => ` ${question} `.includes(` ${normalize(row.nombre)} `))
  return summarize('Contactos autorizados', matched.length ? matched : rows,
    row => `${row.estudiante} · ${row.nombre} (${row.parentesco}) · ${row.telefono}`,
    'No encontré teléfonos en los contactos autorizados de esa consulta.')
}

async function transport(params, question) {
  if (params.perfil === 'encargado' || params.studentId) return routes(params, question)
  const padded = ` ${question} `
  if (/\b(chofer|choferes|conductor|conductores)\b/.test(question)) {
    const drivers = await select(`SELECT u.nombre,u.estado,u.correo,
      (SELECT GROUP_CONCAT(m.placa ORDER BY m.placa SEPARATOR ', ') FROM microbuses m WHERE m.chofer_id=u.id) AS placas
      FROM usuarios u JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='chofer'
      WHERE ($perfil='admin' OR u.id=$actor) ORDER BY u.nombre LIMIT 200`, params)
    const matching = drivers.filter(row => padded.includes(` ${normalize(row.nombre)} `))
    return summarize('Choferes registrados', matching.length ? matching : drivers, row =>
      `${row.nombre} · ${row.estado} · ${row.placas ? `unidades ${row.placas}` : 'sin unidades asignadas'}${params.perfil === 'admin' ? ` · ${row.correo}` : ''}`,
    'No encontré choferes para esa consulta.')
  }
  const rows = await select(`SELECT m.placa,m.capacidad_max,u.nombre AS chofer,u.correo,
      (SELECT COUNT(*) FROM rutas r WHERE r.microbus_id=m.id) AS total_rutas,
      EXISTS(SELECT 1 FROM recorridos c WHERE c.microbus_id=m.id AND c.inicio_en IS NOT NULL AND c.cierre_en IS NULL) AS activo
    FROM microbuses m LEFT JOIN usuarios u ON u.id=m.chofer_id
    WHERE ($perfil='admin' OR m.chofer_id=$actor) ORDER BY m.placa LIMIT 200`, params)
  const matched = rows.filter(row => padded.includes(` ${normalize(row.placa)} `) ||
    (row.chofer && padded.includes(` ${normalize(row.chofer)} `)))
  return summarize('Choferes y unidades', matched.length ? matched : rows, row =>
    `Unidad ${row.placa} · ${row.capacidad_max} plazas · ${row.chofer ?? 'chofer sin asignar'}${params.perfil === 'admin' && row.correo ? ` · ${row.correo}` : ''} · ${row.total_rutas} rutas · ${row.activo ? 'en recorrido' : 'sin recorrido activo'}`,
  'No encontré unidades asignadas para esa consulta.')
}

export async function askInternalChat(user, input) {
  const { perfil, pregunta, estudiante_id: studentId, tema_previo: previousTopic } = input
  if (!user.roles.includes(perfil)) throw new HttpError(403, 'acceso_denegado', 'Tu cuenta no tiene acceso a ese perfil.')
  const params = { actor: user.id, perfil, studentId: null }
  const students = await select(`SELECT e.id,e.nombre,i.nombre AS institucion,u.nombre AS encargado,u.correo
    FROM estudiantes e JOIN instituciones i ON i.id=e.institucion_id LEFT JOIN usuarios u ON u.id=e.encargado_id
    WHERE ${scope} AND ($studentId IS NULL OR e.id=$studentId) ORDER BY e.nombre,e.id LIMIT 300`,
  { ...params, studentId: studentId ?? null })
  if (studentId && !students.length) throw new HttpError(404, 'estudiante_no_encontrado', 'No encontré ese estudiante en los registros de tu perfil.')
  const question = normalize(pregunta)
  const requestedTopic = Object.keys(topics).find(key => topics[key].test(question))
  const followUp = /^(?:y\b|de\b|para\b|este mes\b|20\d{2}\b)/.test(question)
  const topic = requestedTopic ?? (followUp && previousTopic)
  const choices = students.map(({ id, nombre }) => ({ id, nombre }))
  const subject = studentSubject(question)
  const matches = studentId ? students : matchStudent(students, question, subject)
  if (matches.length > 1) {
    return { respuesta: 'Hay más de un estudiante con ese nombre. Elige el estudiante para continuar.', estudiantes: matches.map(({ id, nombre }) => ({ id, nombre })), tema: topic || null }
  }
  if (subject && !matches.length && ['pagos', 'estado', 'estudiantes'].includes(topic)) {
    return { respuesta: 'No encontré a ese estudiante en los registros de tu perfil. Puedes elegir un estudiante disponible para continuar.', estudiantes: choices, tema: topic }
  }
  params.studentId = matches[0]?.id ?? null
  let response
  switch (topic) {
    case 'pagos': response = await payments(params, question, pregunta); break
    case 'rutas': response = await routes(params, question); break
    case 'estado': response = await studentEvents(params, question); break
    case 'contactos': response = await contacts(params, question); break
    case 'transporte': response = await transport(params, question); break
    case 'estudiantes':
      response = summarize('Estudiantes vinculados al perfil', matches.length ? matches : students, row =>
        `${row.nombre} · ${row.institucion}${perfil === 'admin' && row.encargado ? ` · encargado ${row.encargado}${row.correo ? ` (${row.correo})` : ''}` : ''}`,
      'No encontré estudiantes vinculados a este perfil.')
      break
    default:
      response = 'Puedo ayudarte a consultar estudiantes, mensualidades, rutas, salidas registradas y el estado del recorrido. Elige un estudiante o pregunta, por ejemplo, «¿Cuándo vence la mensualidad?»'
  }
  return { respuesta: response, estudiantes: studentId ? undefined : choices, tema: topic || null, estudiante_id: params.studentId }
}
