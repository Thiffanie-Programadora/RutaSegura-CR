import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { HttpError } from '../middlewares/errors.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit } from './accounts.js'
import { deleteAssignment, deleteResource, deleteStop, saveAssignment, saveResource } from './administration.js'
import { nowInSeconds } from './auth.js'
import { queueNotification } from './governance.js'

const missing = () => new HttpError(404, 'recurso_no_encontrado', 'El recurso no está disponible.')
const conflict = message => new HttpError(409, 'estado_invalido', message)
const forbidden = message => new HttpError(403, 'acceso_denegado', message)
const now = () => new Date().toISOString()
const dateCR = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
const isAdmin = user => Number(user.roles.includes('admin'))

function metersBetween(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

async function queueArrivalNotification(guardian, trip, studentId, motivo, tx) {
  const tipo = motivo === 'recoger' ? 'llegada_recoger' : 'llegada_entregar'
  const key = `llegada:${trip}:${studentId}:${motivo}`
  const stamp = now()
  await write(`INSERT IGNORE INTO notificaciones(destinatario_id,abordaje_id,solicitud_id,clave_idempotencia,tipo,estado,intentos,creado_en,enviado_en)
    VALUES ($destinatario,NULL,NULL,$key,$tipo,'enviada',1,$stamp,$stamp)`,
  { destinatario: guardian, key, tipo, stamp }, tx)
  return tipo
}

export function driverRoutes(user) {
  return select(`SELECT r.id,r.codigo,r.nombre,r.jornada,m.placa,m.capacidad_max FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
    JOIN usuarios u ON u.id=m.chofer_id JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='chofer'
    WHERE u.estado='activo' AND (m.chofer_id=$id OR $admin=1)
    ORDER BY r.nombre,r.id LIMIT 100`, { id: user.id, admin: isAdmin(user) })
}

export function tripLocations(user, trip, family = false) {
  return authTransaction(async tx => {
    if (family) {
      const [access] = await select(`SELECT c.id FROM recorridos c JOIN pasajeros_recorrido p ON p.recorrido_id=c.id
        JOIN estudiantes e ON e.id=p.estudiante_id
        WHERE c.id=$trip AND c.inicio_en IS NOT NULL AND c.cierre_en IS NULL
          AND e.encargado_id=$owner AND e.anonimizado_en IS NULL LIMIT 1`,
      { trip, owner: user.id }, tx)
      if (!access) throw missing()
    } else {
      await authorizedTrip(user, trip, tx)
    }
    const positions = await select(`SELECT latitud,longitud,capturado_en FROM ubicaciones_recorrido
      WHERE recorrido_id=$trip ORDER BY capturado_en DESC LIMIT 150`, { trip }, tx)
    return positions.reverse()
  })
}

export function driverTrips(user) {
  return select(`SELECT c.id,c.ruta_id,c.fecha,c.inicio_en,c.cierre_en,r.nombre,m.placa FROM recorridos c
    JOIN rutas r ON r.id=c.ruta_id JOIN microbuses m ON m.id=c.microbus_id
    WHERE (c.operador_id=$id OR $admin=1) ORDER BY c.fecha DESC,c.id DESC LIMIT 100`, { id: user.id, admin: isAdmin(user) })
}

async function authorizedTrip(user, trip, tx, open = false) {
  const [row] = await select(`SELECT id,ruta_id,inicio_en,cierre_en FROM recorridos
    WHERE id=$trip AND (operador_id=$operator OR $admin=1)`,
  { trip, operator: user.id, admin: isAdmin(user) }, tx)
  if (!row) throw missing()
  if (open && (!row.inicio_en || row.cierre_en)) throw conflict('El recorrido debe estar en curso.')
  return row
}

export async function manifest(user, trip) {
  return authTransaction(async tx => {
    const ride = await authorizedTrip(user, trip, tx)
    return select(`SELECT p.estudiante_id,p.orden_programado,e.nombre,
      (SELECT pa.nombre FROM paradas pa WHERE pa.ruta_id=$ruta AND pa.orden=p.orden_programado LIMIT 1) AS parada,
      (SELECT GROUP_CONCAT(etapa) FROM abordajes a WHERE a.recorrido_id=p.recorrido_id
        AND a.estudiante_id=p.estudiante_id AND a.resultado='confirmado') AS etapas,
      (SELECT GROUP_CONCAT(CONCAT(etapa, ':', metodo_verificacion)) FROM abordajes a WHERE a.recorrido_id=p.recorrido_id
        AND a.estudiante_id=p.estudiante_id AND a.resultado='confirmado') AS etapas_metodo,
      (SELECT GROUP_CONCAT(etapa) FROM abordajes a WHERE a.recorrido_id=p.recorrido_id
        AND a.estudiante_id=p.estudiante_id AND a.resultado='no_abordo') AS etapas_no_abordo,
      (SELECT GROUP_CONCAT(b.metodo) FROM biometria_estudiantes b WHERE b.estudiante_id=p.estudiante_id) AS biometria_metodos,
      (SELECT MAX(n.tipo) FROM notificaciones n WHERE n.clave_idempotencia LIKE CONCAT('llegada:', p.recorrido_id, ':', p.estudiante_id, ':%')) AS aviso_llegada
      FROM pasajeros_recorrido p JOIN estudiantes e ON e.id=p.estudiante_id
      WHERE p.recorrido_id=$trip AND e.anonimizado_en IS NULL ORDER BY p.orden_programado,p.estudiante_id`,
    { trip, ruta: ride.ruta_id }, tx)
  })
}

export function startTrip(user, { rutaId }) {
  return authTransaction(async tx => {
    const [route] = await select(`SELECT r.microbus_id,m.chofer_id FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
      JOIN usuarios u ON u.id=m.chofer_id JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='chofer'
      WHERE r.id=$rutaId AND (m.chofer_id=$id OR $admin=1) AND u.estado='activo'`,
    { rutaId, id: user.id, admin: isAdmin(user) }, tx)
    if (!route) throw missing()
    const fecha = dateCR()
    const [busy] = await select(`SELECT id FROM recorridos WHERE cierre_en IS NULL
      AND (ruta_id=$rutaId OR microbus_id=$microbus_id OR operador_id=$chofer_id)`,
    { rutaId, ...route }, tx)
    if (busy) throw conflict('La ruta, la unidad o el chofer ya tiene un recorrido activo. Finalízalo antes de iniciar otro.')
    await write(`INSERT INTO recorridos(ruta_id,microbus_id,operador_id,fecha,inicio_en)
      VALUES ($rutaId,$microbus_id,$chofer_id,$fecha,$started)`, { rutaId, fecha, started: now(), ...route }, tx)
    const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
    await write(`INSERT INTO pasajeros_recorrido(recorrido_id,estudiante_id,orden_programado)
      SELECT $id,a.estudiante_id,a.orden_parada FROM asignaciones a JOIN estudiantes e ON e.id=a.estudiante_id
      WHERE a.ruta_id=$rutaId AND e.anonimizado_en IS NULL
        AND NOT EXISTS (SELECT 1 FROM ausencias au WHERE au.fecha=$fecha AND au.ruta_id=a.ruta_id
          AND au.estudiante_id=a.estudiante_id AND au.cancelado_en IS NULL)`, { id, rutaId, fecha }, tx)
    return { id, fecha }
  })
}

export function closeTrip(user, trip) {
  return authTransaction(async tx => {
    await authorizedTrip(user, trip, tx, true)
    await write('UPDATE recorridos SET cierre_en=$now WHERE id=$trip', { trip, now: now() }, tx)
    await write(`UPDATE custodia_pines SET revocado_en=GREATEST(emitido_en,$seconds)
      WHERE recorrido_id=$trip AND usado_en IS NULL AND revocado_en IS NULL`, { trip, seconds: nowInSeconds() }, tx)
  })
}

export function saveLocation(user, trip, { latitud, longitud }) {
  return authTransaction(async tx => {
    const ride = await authorizedTrip(user, trip, tx, true)
    await write('REPLACE INTO ubicaciones_recorrido (recorrido_id,capturado_en,latitud,longitud) VALUES ($trip,$now,$latitud,$longitud)',
      { trip, now: now(), latitud, longitud }, tx)
    const stops = await select(`SELECT p.estudiante_id, e.encargado_id, r.jornada, pa.latitud, pa.longitud
      FROM pasajeros_recorrido p
      JOIN estudiantes e ON e.id=p.estudiante_id
      JOIN rutas r ON r.id=$ruta
      JOIN paradas pa ON pa.ruta_id=r.id AND pa.orden=p.orden_programado
      WHERE p.recorrido_id=$trip AND e.anonimizado_en IS NULL AND e.encargado_id IS NOT NULL
        AND pa.latitud IS NOT NULL AND pa.longitud IS NOT NULL`, { trip, ruta: ride.ruta_id }, tx)
    for (const row of stops) {
      if (metersBetween(latitud, longitud, row.latitud, row.longitud) <= 250) {
        const motivo = row.jornada === 'tarde' ? 'entregar' : 'recoger'
        await queueArrivalNotification(row.encargado_id, trip, row.estudiante_id, motivo, tx)
      }
    }
  })
}

export function sendArrivalAlert(user, trip, { estudianteId, motivo }) {
  return authTransaction(async tx => {
    await authorizedTrip(user, trip, tx, true)
    const { encargado_id: guardian } = await passenger(trip, estudianteId, tx)
    if (!guardian) throw conflict('El estudiante no tiene un encargado activo vinculado.')
    const tipo = await queueArrivalNotification(guardian, trip, estudianteId, motivo, tx)
    await audit(user.id, 'aviso_llegada', 'notificaciones', `${trip}:${estudianteId}:${motivo}`, tx)
    return { notificado: true, tipo }
  })
}

export function familyTrips(user) {
  return select(`SELECT p.recorrido_id,p.estudiante_id,p.orden_programado AS orden_parada,c.ruta_id,e.nombre AS estudiante,r.nombre AS ruta,r.jornada,c.fecha,
    l.latitud,l.longitud,l.capturado_en FROM pasajeros_recorrido p
    JOIN estudiantes e ON e.id=p.estudiante_id JOIN recorridos c ON c.id=p.recorrido_id
    JOIN rutas r ON r.id=c.ruta_id LEFT JOIN ubicaciones_recorrido l
      ON l.recorrido_id=c.id AND l.capturado_en=(SELECT max(capturado_en) FROM ubicaciones_recorrido WHERE recorrido_id=c.id)
    WHERE e.encargado_id=$id AND e.anonimizado_en IS NULL AND c.inicio_en IS NOT NULL AND c.cierre_en IS NULL
    ORDER BY p.recorrido_id LIMIT 100`, { id: user.id })
}

export async function familyStudentStatus(user, studentId) {
  const [student] = await select(`SELECT id FROM estudiantes
    WHERE id=$studentId AND encargado_id=$owner AND anonimizado_en IS NULL`, { studentId, owner: user.id })
  if (!student) throw missing()
  const fecha = dateCR()
  const eventos = await select(`SELECT a.etapa,a.resultado,a.ocurrido_en
    FROM abordajes a JOIN recorridos c ON c.id=a.recorrido_id
    JOIN estudiantes e ON e.id=a.estudiante_id
    WHERE a.estudiante_id=$studentId AND e.encargado_id=$owner AND e.anonimizado_en IS NULL AND c.fecha=$fecha
    ORDER BY a.ocurrido_en DESC,a.id DESC LIMIT 100`, { studentId, owner: user.id, fecha })
  return { fecha, eventos }
}

export function saveAbsence(user, { rutaId, estudianteId, fecha }, cancel = false) {
  return authTransaction(async tx => {
    const key = { rutaId, estudianteId, fecha }
    const stamp = now()
    const [assignment] = await select(`SELECT a.estudiante_id FROM asignaciones a
      JOIN estudiantes e ON e.id=a.estudiante_id
      WHERE a.ruta_id=$rutaId AND a.estudiante_id=$estudianteId AND e.encargado_id=$user`, { rutaId, estudianteId, user: user.id }, tx)
    if (!assignment) throw missing()
    const [started] = await select('SELECT id FROM recorridos WHERE ruta_id=$rutaId AND fecha=$fecha', { rutaId, fecha }, tx)
    if (started || fecha < dateCR()) throw conflict('Solo se pueden cambiar ausencias antes del recorrido.')
    if (cancel) {
      await write(`UPDATE ausencias SET cancelado_en=$now
        WHERE ruta_id=$rutaId AND estudiante_id=$estudianteId AND fecha=$fecha AND cancelado_en IS NULL`, { ...key, now: stamp }, tx)
    } else {
      await write(`INSERT INTO ausencias(ruta_id,estudiante_id,fecha,avisado_por,avisado_en)
        VALUES ($rutaId,$estudianteId,$fecha,$user,$now)
        ON DUPLICATE KEY UPDATE avisado_en=IF(cancelado_en IS NOT NULL, VALUES(avisado_en), avisado_en), cancelado_en=NULL`,
      { ...key, user: user.id, now: stamp }, tx)
    }
  })
}

async function passenger(trip, student, tx) {
  const [row] = await select(`SELECT e.encargado_id FROM pasajeros_recorrido p
    JOIN estudiantes e ON e.id=p.estudiante_id
    WHERE p.recorrido_id=$trip AND p.estudiante_id=$student AND e.anonimizado_en IS NULL`, { trip, student }, tx)
  if (!row) throw missing()
  return row
}

async function record(user, trip, student, etapa, resultado, tx, metodo = 'manual') {
  const { encargado_id: guardian } = await passenger(trip, student, tx)
  const stages = await select('SELECT etapa,resultado FROM abordajes WHERE recorrido_id=$trip AND estudiante_id=$student', { trip, student }, tx)
  const existing = stages.find(row => row.etapa === etapa)
  if (existing?.resultado === resultado) return
  const previous = { centro_educativo: 'casa', entrega_regreso: 'regreso' }[etapa]
  if (existing || (previous && !stages.some(row => row.etapa === previous && row.resultado === 'confirmado'))) {
    throw conflict('Revisa el orden de las etapas registradas.')
  }
  await write(`INSERT INTO abordajes(recorrido_id,estudiante_id,etapa,resultado,registrado_por,metodo_verificacion)
    VALUES ($trip,$student,$etapa,$resultado,$actor,$metodo)`, { trip, student, etapa, resultado, actor: user.id, metodo }, tx)
  const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
  if (guardian) await queueNotification(guardian, id, 'abordaje', tx)
}

export function board(user, trip, { estudianteId, etapa, resultado, metodo = 'manual' }) {
  return authTransaction(async tx => {
    await authorizedTrip(user, trip, tx, true)
    if (resultado === 'no_abordo' && etapa === 'centro_educativo') throw conflict('Selecciona un resultado válido para esta etapa.')
    await record(user, trip, estudianteId, etapa, resultado, tx, metodo)
  })
}

function pinHash(trip, student, pin) {
  const secret = process.env.CUSTODY_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) throw new HttpError(503, 'custodia_no_disponible', 'El servicio de custodia no está configurado.')
  return createHmac('sha256', secret).update([trip, student, pin].join(':')).digest('hex')
}

export function issuePin(user, trip, { estudianteId: student }) {
  return authTransaction(async tx => {
    const row = await passenger(trip, student, tx)
    const [ride] = await select('SELECT id FROM recorridos WHERE id=$trip AND inicio_en IS NOT NULL AND cierre_en IS NULL', { trip }, tx)
    if (!ride || row.encargado_id !== user.id) throw missing()
    const [previous] = await select(`SELECT emitido_en FROM custodia_pines WHERE recorrido_id=$trip AND estudiante_id=$student
      ORDER BY id DESC LIMIT 1`, { trip, student }, tx)
    const issued = nowInSeconds()
    if (previous && issued - previous.emitido_en < 60) throw conflict('Espera un minuto antes de emitir otro PIN.')
    const [returned] = await select(`SELECT id FROM abordajes WHERE recorrido_id=$trip AND estudiante_id=$student
      AND etapa='entrega_regreso'`, { trip, student }, tx)
    if (returned) throw conflict('La entrega ya está confirmada.')
    const pin = String(randomInt(1_000_000)).padStart(6, '0')
    const expires = issued + 600
    const bind = { trip, student, user: user.id, hash: pinHash(trip, student, pin), issued, expires }
    await write(`UPDATE custodia_pines SET revocado_en=$issued
      WHERE recorrido_id=$trip AND estudiante_id=$student AND revocado_en IS NULL AND usado_en IS NULL`, { trip, student, issued }, tx)
    await write(`INSERT INTO custodia_pines(recorrido_id,estudiante_id,encargado_id,pin_hmac,emitido_en,vence_en)
      VALUES ($trip,$student,$user,$hash,$issued,$expires)`, bind, tx)
    return { pin, expiraEn: 600 }
  })
}

export async function verifyPin(user, trip, { estudianteId: student, pin }) {
  const accepted = await authTransaction(async tx => {
    await authorizedTrip(user, trip, tx, true)
    const seconds = nowInSeconds()
    const [row] = await select(`SELECT id,pin_hmac,intentos_fallidos FROM custodia_pines
      WHERE recorrido_id=$trip AND estudiante_id=$student AND usado_en IS NULL AND revocado_en IS NULL
        AND vence_en>$seconds`, { trip, student, seconds }, tx)
    if (!row) return false
    const matches = timingSafeEqual(Buffer.from(row.pin_hmac, 'hex'), Buffer.from(pinHash(trip, student, pin), 'hex'))
    if (!matches) {
      await write(`UPDATE custodia_pines SET intentos_fallidos=intentos_fallidos+1,
        revocado_en=CASE WHEN intentos_fallidos>=4 THEN $seconds END WHERE id=$id`, { id: row.id, seconds }, tx)
      return false
    }
    await record(user, trip, student, 'entrega_regreso', 'confirmado', tx, 'pin')
    await write('UPDATE custodia_pines SET usado_en=$seconds WHERE id=$id', { id: row.id, seconds }, tx)
    return true
  })
  if (!accepted) throw new HttpError(403, 'pin_invalido', 'El PIN no es válido o ya venció.')
}

async function assertOwnedMicrobus(user, microbusId) {
  if (isAdmin(user)) return
  const [row] = await select('SELECT id FROM microbuses WHERE id=$id AND chofer_id=$chofer', { id: microbusId, chofer: user.id })
  if (!row) throw forbidden('Solo puedes administrar las rutas de tu propia unidad.')
}

async function assertOwnedRoute(user, routeId) {
  if (isAdmin(user)) return
  const [row] = await select(`SELECT r.id FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
    WHERE r.id=$id AND m.chofer_id=$chofer`, { id: routeId, chofer: user.id })
  if (!row) throw forbidden('Solo puedes modificar rutas y paradas asignadas a tu unidad.')
}

async function assertOwnedStudent(user, studentId) {
  if (isAdmin(user)) return
  const [row] = await select(`SELECT a.estudiante_id FROM asignaciones a
    JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
    WHERE a.estudiante_id=$student AND m.chofer_id=$chofer LIMIT 1`, { student: studentId, chofer: user.id })
  if (!row) throw forbidden('Primero asigna este estudiante a una de tus rutas para gestionar su mensualidad.')
}

export async function driverWorkspace(user) {
  const admin = isAdmin(user)
  const params = { id: user.id, admin }
  const [instituciones, microbuses, rutas, estudiantes, encargados, mensualidades, paradasDetalle, asignacionesDetalle] = await Promise.all([
    select('SELECT id, codigo, nombre FROM instituciones ORDER BY nombre LIMIT 100'),
    select(`SELECT m.id, m.placa, m.capacidad_max, u.nombre AS chofer FROM microbuses m
      JOIN usuarios u ON u.id=m.chofer_id
      WHERE (m.chofer_id=$id OR $admin=1) ORDER BY m.placa LIMIT 100`, params),
    select(`SELECT r.id, r.codigo, r.nombre, r.jornada, r.microbus_id, m.placa,
      (SELECT GROUP_CONCAT(p.nombre ORDER BY p.orden SEPARATOR ' · ') FROM paradas p WHERE p.ruta_id=r.id) AS paradas
      FROM rutas r JOIN microbuses m ON m.id=r.microbus_id
      WHERE (m.chofer_id=$id OR $admin=1) ORDER BY r.nombre LIMIT 100`, params),
    select(`SELECT DISTINCT e.id, e.nombre, e.encargado_id, i.nombre AS institucion, u.nombre AS encargado,
      1 AS en_mi_ruta
      FROM estudiantes e JOIN instituciones i ON i.id=e.institucion_id JOIN usuarios u ON u.id=e.encargado_id
      WHERE e.anonimizado_en IS NULL
        AND ($admin=1 OR EXISTS(SELECT 1 FROM asignaciones a JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
          WHERE a.estudiante_id=e.id AND m.chofer_id=$id))
      ORDER BY e.nombre LIMIT 100`, params),
    select(`SELECT DISTINCT u.id, u.nombre, u.correo FROM usuarios u
      JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='encargado'
      WHERE u.estado='activo'
        AND ($admin=1 OR EXISTS(SELECT 1 FROM estudiantes e JOIN asignaciones a ON a.estudiante_id=e.id
          JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
          WHERE e.encargado_id=u.id AND e.anonimizado_en IS NULL AND m.chofer_id=$id))
      ORDER BY u.nombre LIMIT 100`, params),
    select(`SELECT DISTINCT m.id, m.estudiante_id, m.responsable_id, e.nombre, m.periodo, m.vence_el, m.monto_centimos, m.estado, m.folio
      FROM estado_mensualidades m
      JOIN estudiantes e ON e.id=m.estudiante_id
      WHERE ($admin=1 OR EXISTS(SELECT 1 FROM asignaciones a JOIN rutas r ON r.id=a.ruta_id JOIN microbuses mb ON mb.id=r.microbus_id
        WHERE a.estudiante_id=m.estudiante_id AND mb.chofer_id=$id))
      ORDER BY m.periodo DESC, m.id DESC LIMIT 100`, params),
    select(`SELECT p.ruta_id, r.nombre AS ruta, p.orden, p.nombre, p.latitud, p.longitud
      FROM paradas p JOIN rutas r ON r.id=p.ruta_id JOIN microbuses m ON m.id=r.microbus_id
      WHERE (m.chofer_id=$id OR $admin=1) ORDER BY r.nombre, p.orden LIMIT 200`, params),
    select(`SELECT a.ruta_id, r.nombre AS ruta, a.estudiante_id, e.nombre AS estudiante, a.orden_parada
      FROM asignaciones a JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
      JOIN estudiantes e ON e.id=a.estudiante_id
      WHERE e.anonimizado_en IS NULL AND (m.chofer_id=$id OR $admin=1)
      ORDER BY r.nombre, a.orden_parada, e.nombre LIMIT 200`, params),
  ])
  return { instituciones, microbuses, rutas, estudiantes, encargados, mensualidades, paradasDetalle, asignacionesDetalle }
}

export function driverSaveInstitution(user, input) {
  return saveResource(user.id, 'instituciones', input)
}

export async function driverSaveRoute(user, input) {
  await assertOwnedMicrobus(user, input.microbus_id)
  return saveResource(user.id, 'rutas', input)
}

export async function driverSaveStop(user, routeId, input) {
  await assertOwnedRoute(user, routeId)
  await write(`INSERT INTO paradas (ruta_id,orden,nombre,latitud,longitud) VALUES ($id,$orden,$nombre,$latitud,$longitud)
    ON DUPLICATE KEY UPDATE nombre=VALUES(nombre),latitud=VALUES(latitud),longitud=VALUES(longitud)`,
  { latitud: null, longitud: null, ...input, id: routeId })
  await audit(user.id, 'parada_guardada', 'paradas', `${routeId}:${input.orden}`)
}

async function assertLinkedGuardian(user, guardianId) {
  if (isAdmin(user)) return
  const [row] = await select(`SELECT e.encargado_id FROM estudiantes e
    JOIN asignaciones a ON a.estudiante_id=e.id
    JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
    WHERE e.encargado_id=$guardian AND e.anonimizado_en IS NULL AND m.chofer_id=$chofer LIMIT 1`,
  { guardian: guardianId, chofer: user.id })
  if (!row) throw forbidden('Solo puedes vincular un encargado por su correo exacto o si ya pertenece a tus rutas.')
}

export async function driverSaveStudent(user, input) {
  let guardianId = input.encargado_id
  if (input.encargado_correo) {
    const [found] = await select(`SELECT u.id FROM usuarios u
      JOIN usuario_rol ur ON ur.usuario_id=u.id AND ur.rol='encargado'
      WHERE lower(u.correo)=lower($correo) AND u.estado='activo' LIMIT 1`,
    { correo: input.encargado_correo.trim() })
    if (!found) throw new HttpError(400, 'referencia_invalida', 'No se encontró un encargado familiar activo con ese correo.')
    guardianId = found.id
  } else if (guardianId) {
    await assertLinkedGuardian(user, guardianId)
  } else {
    throw new HttpError(400, 'datos_invalidos', 'Indica el correo del encargado registrado.')
  }

  if (!isAdmin(user) && !input.ruta_id) {
    throw new HttpError(400, 'datos_invalidos', 'Selecciona la ruta de tu unidad para vincular al estudiante.')
  }
  if (input.ruta_id) await assertOwnedRoute(user, input.ruta_id)

  const created = await saveResource(user.id, 'estudiantes', {
    nombre: input.nombre,
    institucion_id: input.institucion_id,
    encargado_id: guardianId,
  })
  if (input.ruta_id) {
    await saveAssignment(user.id, {
      ruta_id: input.ruta_id,
      estudiante_id: created.id,
      orden_parada: input.orden_parada ?? 1,
    })
  }
  return created
}

export async function driverSaveAssignment(user, input) {
  await assertOwnedRoute(user, input.ruta_id)
  await assertOwnedStudent(user, input.estudiante_id)
  return saveAssignment(user.id, input)
}

export async function driverSaveBilling(user, input) {
  await assertOwnedStudent(user, input.estudiante_id)
  return saveResource(user.id, 'mensualidades', input)
}

export async function driverSaveReceipt(user, input) {
  const [bill] = await select('SELECT estudiante_id FROM mensualidades WHERE id=$id', { id: input.mensualidad_id })
  if (!bill) throw missing()
  await assertOwnedStudent(user, bill.estudiante_id)
  return saveResource(user.id, 'recibos', input)
}

export async function driverUpdateRoute(user, routeId, input) {
  await assertOwnedRoute(user, routeId)
  await assertOwnedMicrobus(user, input.microbus_id)
  return saveResource(user.id, 'rutas', input, routeId)
}

export async function driverDeleteRoute(user, routeId) {
  await assertOwnedRoute(user, routeId)
  return deleteResource(user.id, 'rutas', routeId)
}

export async function driverDeleteStop(user, routeId, orden) {
  await assertOwnedRoute(user, routeId)
  return deleteStop(user.id, routeId, orden)
}

export async function driverUpdateStudent(user, studentId, input) {
  if (!isAdmin(user)) throw forbidden('Solo Administración puede modificar estudiantes.')
  await assertOwnedStudent(user, studentId)
  await assertLinkedGuardian(user, input.encargado_id)
  return saveResource(user.id, 'estudiantes', input, studentId)
}

export async function driverDeleteStudent(user, studentId) {
  if (!isAdmin(user)) throw forbidden('Solo Administración puede eliminar estudiantes.')
  await assertOwnedStudent(user, studentId)
  return deleteResource(user.id, 'estudiantes', studentId)
}

export async function driverDeleteAssignment(user, input) {
  await assertOwnedRoute(user, input.ruta_id)
  return deleteAssignment(user.id, input)
}

export async function driverUpdateBilling(user, billingId, input) {
  const [bill] = await select('SELECT estudiante_id, responsable_id FROM mensualidades WHERE id=$id', { id: billingId })
  if (!bill) throw missing()
  await assertOwnedStudent(user, bill.estudiante_id)
  const [receipt] = await select('SELECT mensualidad_id FROM recibos WHERE mensualidad_id=$id', { id: billingId })
  if (receipt) throw conflict('No se puede modificar una mensualidad que ya tiene recibo pagado.')
  return saveResource(user.id, 'mensualidades', {
    ...input,
    estudiante_id: bill.estudiante_id,
    responsable_id: bill.responsable_id,
  }, billingId)
}

export async function driverDeleteBilling(user, billingId) {
  const [bill] = await select('SELECT estudiante_id FROM mensualidades WHERE id=$id', { id: billingId })
  if (!bill) throw missing()
  await assertOwnedStudent(user, bill.estudiante_id)
  return deleteResource(user.id, 'mensualidades', billingId)
}

export async function getStudentBiometrics(user, studentId) {
  await assertOwnedStudent(user, studentId)
  const metodos = await select(
    'SELECT metodo, plantilla_hash AS plantilla, registrado_en FROM biometria_estudiantes WHERE estudiante_id=$studentId ORDER BY metodo',
    { studentId },
  )
  return { estudianteId: studentId, metodos }
}

export function tripFacialTemplates(user, trip) {
  return authTransaction(async tx => {
    const ride = await authorizedTrip(user, trip, tx)
    const plantillas = await select(`SELECT p.estudiante_id, p.orden_programado, e.nombre, i.nombre AS institucion,
      (SELECT pa.nombre FROM paradas pa WHERE pa.ruta_id=$ruta AND pa.orden=p.orden_programado LIMIT 1) AS parada,
      b.plantilla_hash AS plantilla, b.registrado_en
      FROM pasajeros_recorrido p
      JOIN estudiantes e ON e.id=p.estudiante_id
      JOIN instituciones i ON i.id=e.institucion_id
      JOIN biometria_estudiantes b ON b.estudiante_id=p.estudiante_id AND b.metodo='facial'
      WHERE p.recorrido_id=$trip AND e.anonimizado_en IS NULL
      ORDER BY p.orden_programado, e.nombre`, { trip, ruta: ride.ruta_id }, tx)
    return { recorridoId: trip, plantillas }
  })
}

export async function saveStudentBiometric(user, studentId, { metodo, plantilla, consentimiento }) {
  if (consentimiento !== true) throw new HttpError(400, 'consentimiento_requerido', 'Confirma el consentimiento informado del encargado.')
  await assertOwnedStudent(user, studentId)
  return authTransaction(async tx => {
    const [student] = await select('SELECT id FROM estudiantes WHERE id=$studentId AND anonimizado_en IS NULL', { studentId }, tx)
    if (!student) throw missing()
    await write(`INSERT INTO biometria_estudiantes(estudiante_id,metodo,plantilla_hash,consentimiento_verificado,registrado_por,registrado_en)
      VALUES ($studentId,$metodo,$plantilla,1,$actor,$now)
      ON DUPLICATE KEY UPDATE plantilla_hash=VALUES(plantilla_hash),
        registrado_por=VALUES(registrado_por), registrado_en=VALUES(registrado_en)`,
    { studentId, metodo, plantilla, actor: user.id, now: now() }, tx)
    await audit(user.id, 'biometria_registrada', 'biometria_estudiantes', `${studentId}:${metodo}`, tx)
    return { estudianteId: studentId, metodo, registrado: true }
  })
}

export async function deleteStudentBiometric(user, studentId, metodo) {
  await assertOwnedStudent(user, studentId)
  return authTransaction(async tx => {
    await write('DELETE FROM biometria_estudiantes WHERE estudiante_id=$studentId AND metodo=$metodo', { studentId, metodo }, tx)
    await audit(user.id, 'biometria_revocada', 'biometria_estudiantes', `${studentId}:${metodo}`, tx)
  })
}

export function listAuthorizedContacts(user) {
  const adminFlag = isAdmin(user)
  return select(`SELECT c.id, c.encargado_id, c.estudiante_id, c.nombre, c.parentesco, c.telefono, c.cedula,
      c.creado_en, c.actualizado_en, e.nombre AS estudiante, u.nombre AS encargado
    FROM contactos_autorizados c
    JOIN estudiantes e ON e.id = c.estudiante_id
    JOIN usuarios u ON u.id = c.encargado_id
    WHERE e.anonimizado_en IS NULL AND ($admin = 1 OR c.encargado_id = $userId)
    ORDER BY e.nombre, c.nombre LIMIT 200`, { admin: adminFlag, userId: user.id })
}

export function createAuthorizedContact(user, input) {
  const adminFlag = isAdmin(user)
  return authTransaction(async tx => {
    const [student] = await select(
      'SELECT id, encargado_id FROM estudiantes WHERE id=$estudiante_id AND anonimizado_en IS NULL LIMIT 1',
      { estudiante_id: input.estudiante_id }, tx,
    )
    if (!student) throw missing()
    if (!adminFlag && Number(student.encargado_id) !== Number(user.id)) {
      throw forbidden('Solo puedes registrar contactos autorizados para tus propios estudiantes.')
    }
    const stamp = now()
    await write(`INSERT INTO contactos_autorizados
      (encargado_id, estudiante_id, nombre, parentesco, telefono, cedula, creado_en, actualizado_en)
      VALUES ($encargado_id, $estudiante_id, $nombre, $parentesco, $telefono, $cedula, $stamp, $stamp)`,
    {
      encargado_id: student.encargado_id,
      estudiante_id: input.estudiante_id,
      nombre: input.nombre,
      parentesco: input.parentesco,
      telefono: input.telefono,
      cedula: input.cedula || null,
      stamp,
    }, tx)
    const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
    await audit(user.id, 'contacto_autorizado_creado', 'contactos_autorizados', String(id), tx)
    const [saved] = await select(`SELECT c.*, e.nombre AS estudiante, u.nombre AS encargado
      FROM contactos_autorizados c
      JOIN estudiantes e ON e.id=c.estudiante_id
      JOIN usuarios u ON u.id=c.encargado_id
      WHERE c.id=$id LIMIT 1`, { id }, tx)
    return saved
  })
}

export function updateAuthorizedContact(user, contactId, input) {
  const adminFlag = isAdmin(user)
  return authTransaction(async tx => {
    const [existing] = await select('SELECT * FROM contactos_autorizados WHERE id=$id LIMIT 1', { id: contactId }, tx)
    if (!existing) throw missing()
    if (!adminFlag && Number(existing.encargado_id) !== Number(user.id)) {
      throw forbidden('Solo puedes modificar tus propios contactos autorizados.')
    }
    const [student] = await select(
      'SELECT id, encargado_id FROM estudiantes WHERE id=$estudiante_id AND anonimizado_en IS NULL LIMIT 1',
      { estudiante_id: input.estudiante_id }, tx,
    )
    if (!student) throw missing()
    if (!adminFlag && Number(student.encargado_id) !== Number(user.id)) {
      throw forbidden('No puedes asignar este contacto a un estudiante que no te pertenece.')
    }
    await write(`UPDATE contactos_autorizados
      SET estudiante_id=$estudiante_id, encargado_id=$encargado_id, nombre=$nombre,
          parentesco=$parentesco, telefono=$telefono, cedula=$cedula, actualizado_en=$stamp
      WHERE id=$id`,
    {
      id: contactId,
      estudiante_id: input.estudiante_id,
      encargado_id: student.encargado_id,
      nombre: input.nombre,
      parentesco: input.parentesco,
      telefono: input.telefono,
      cedula: input.cedula || null,
      stamp: now(),
    }, tx)
    await audit(user.id, 'contacto_autorizado_actualizado', 'contactos_autorizados', String(contactId), tx)
    const [saved] = await select(`SELECT c.*, e.nombre AS estudiante, u.nombre AS encargado
      FROM contactos_autorizados c
      JOIN estudiantes e ON e.id=c.estudiante_id
      JOIN usuarios u ON u.id=c.encargado_id
      WHERE c.id=$id LIMIT 1`, { id: contactId }, tx)
    return saved
  })
}

export function deleteAuthorizedContact(user, contactId) {
  const adminFlag = isAdmin(user)
  return authTransaction(async tx => {
    const [existing] = await select('SELECT id, encargado_id FROM contactos_autorizados WHERE id=$id LIMIT 1', { id: contactId }, tx)
    if (!existing) throw missing()
    if (!adminFlag && Number(existing.encargado_id) !== Number(user.id)) {
      throw forbidden('Solo puedes eliminar tus propios contactos autorizados.')
    }
    await write('DELETE FROM contactos_autorizados WHERE id=$id', { id: contactId }, tx)
    await audit(user.id, 'contacto_autorizado_eliminado', 'contactos_autorizados', String(contactId), tx)
  })
}
