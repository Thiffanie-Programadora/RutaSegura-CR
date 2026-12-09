import { HttpError } from '../middlewares/errors.js'
import { AuditConfig, noMatch } from '../models/administration.js'
import { authTransaction, select, write } from '../models/auth.js'
import { audit } from './accounts.js'

export function saveResource(actor, resource, input, id) {
  const { Model, references } = AuditConfig[resource]
  return authTransaction(async transaction => {
    for (const [field, sql] of Object.entries(references ?? {})) {
      const [row] = await select(sql, { value: input[field] }, transaction)
      if (!row) throw noMatch('Referencia inválida: ' + field + '.')
    }
    if (resource === 'mensualidades') {
      const [student] = await select('SELECT id FROM estudiantes WHERE id=$id AND encargado_id=$guardian',
        { id: input.estudiante_id, guardian: input.responsable_id }, transaction)
      if (!student || !input.periodo.endsWith('-01')) throw noMatch('Revisa el responsable y el período de la mensualidad.')
    }
    const record = id ? await Model.findByPk(id, { transaction }) : null
    if (id && !record) throw new HttpError(404, 'recurso_no_encontrado', 'Registro no encontrado.')
    const saved = record ? await record.update(input, { transaction }) : await Model.create(input, { transaction })
    const key = id ?? saved.get(Model.primaryKeyAttribute)
    await audit(actor, id ? 'registro_actualizado' : 'registro_creado', resource, key, transaction)
    return saved.get({ plain: true })
  })
}

export function deleteResource(actor, resource, id) {
  const { Model } = AuditConfig[resource]
  return authTransaction(async transaction => {
    const record = await Model.findByPk(id, { transaction })
    if (!record) throw new HttpError(404, 'recurso_no_encontrado', 'Registro no encontrado.')
    if (resource === 'estudiantes') {
      const [hasTrips] = await select('SELECT recorrido_id FROM pasajeros_recorrido WHERE estudiante_id=$id LIMIT 1', { id }, transaction)
      const [hasBilling] = await select('SELECT id FROM mensualidades WHERE estudiante_id=$id LIMIT 1', { id }, transaction)
      if (hasTrips || hasBilling) {
        throw new HttpError(409, 'estudiante_con_historial', 'No se puede eliminar este estudiante porque tiene historial de recorridos o mensualidades registradas.')
      }
      await write('DELETE FROM biometria_estudiantes WHERE estudiante_id=$id', { id }, transaction)
      await write('DELETE FROM asignaciones WHERE estudiante_id=$id', { id }, transaction)
      await write('DELETE FROM ausencias WHERE estudiante_id=$id', { id }, transaction)
    }
    await record.destroy({ transaction })
    await audit(actor, 'registro_eliminado', resource, id, transaction)
  })
}

export const listInstitutions = () => select('SELECT * FROM instituciones ORDER BY nombre LIMIT 100')

export const listRouteStops = routeId =>
  select('SELECT * FROM paradas WHERE ruta_id=$id ORDER BY orden LIMIT 100', { id: routeId })

export function saveStop(actor, routeId, input) {
  return authTransaction(async tx => {
    await write(`INSERT INTO paradas (ruta_id,orden,nombre,latitud,longitud) VALUES ($id,$orden,$nombre,$latitud,$longitud)
      ON DUPLICATE KEY UPDATE nombre=VALUES(nombre),latitud=VALUES(latitud),longitud=VALUES(longitud)`,
    { latitud: null, longitud: null, ...input, id: routeId }, tx)
    await audit(actor, 'parada_guardada', 'paradas', `${routeId}:${input.orden}`, tx)
  })
}

export function deleteStop(actor, routeId, orden) {
  return authTransaction(async tx => {
    await write('DELETE FROM paradas WHERE ruta_id=$routeId AND orden=$orden', { routeId, orden }, tx)
    await audit(actor, 'parada_eliminada', 'paradas', `${routeId}:${orden}`, tx)
  })
}

export function deleteAssignment(actor, { ruta_id, estudiante_id }) {
  return authTransaction(async tx => {
    await write('DELETE FROM asignaciones WHERE ruta_id=$ruta_id AND estudiante_id=$estudiante_id', { ruta_id, estudiante_id }, tx)
    await audit(actor, 'asignacion_eliminada', 'asignaciones', `${ruta_id}:${estudiante_id}`, tx)
  })
}

export const listAudit = () => select(`SELECT id,actor_id,accion,recurso,recurso_id,resultado,ocurrido_en
  FROM bitacoras ORDER BY id DESC LIMIT 100`)

export function saveAssignment(actor, input) {
  return authTransaction(async tx => {
    const [row] = await select('SELECT id FROM estudiantes WHERE id=$estudiante_id AND anonimizado_en IS NULL', { estudiante_id: input.estudiante_id }, tx)
    if (!row) throw noMatch('Estudiante activo no encontrado.')
    const [targetRoute] = await select('SELECT id, microbus_id FROM rutas WHERE id=$ruta_id', { ruta_id: input.ruta_id }, tx)
    if (!targetRoute) throw noMatch('Ruta no encontrada.')
    const [stop] = await select('SELECT orden FROM paradas WHERE ruta_id=$ruta_id AND orden=$orden_parada LIMIT 1',
      { ruta_id: input.ruta_id, orden_parada: input.orden_parada }, tx)
    if (!stop) {
      const stops = await select('SELECT orden FROM paradas WHERE ruta_id=$ruta_id ORDER BY orden LIMIT 10', { ruta_id: input.ruta_id }, tx)
      const available = stops.length ? `Paradas disponibles en esta ruta: ${stops.map(s => '#' + s.orden).join(', ')}.` : 'Primero registra al menos una parada para esta ruta.'
      throw new HttpError(400, 'parada_invalida', `La parada #${input.orden_parada} no existe en la ruta seleccionada. ${available}`)
    }
    const [otherBus] = await select(`SELECT m.placa FROM asignaciones a
      JOIN rutas r ON r.id=a.ruta_id JOIN microbuses m ON m.id=r.microbus_id
      WHERE a.estudiante_id=$estudiante_id AND r.microbus_id<>$microbus_id LIMIT 1`,
    { estudiante_id: input.estudiante_id, microbus_id: targetRoute.microbus_id }, tx)
    if (otherBus) {
      throw new HttpError(
        409,
        'estudiante_en_otro_microbus',
        `Este estudiante ya está inscrito en el microbús ${otherBus.placa}. Solo puede pertenecer a un transporte a la vez.`,
      )
    }
    const [existing] = await select('SELECT ruta_id FROM asignaciones WHERE ruta_id=$ruta_id AND estudiante_id=$estudiante_id',
      { ruta_id: input.ruta_id, estudiante_id: input.estudiante_id }, tx)
    if (existing) {
      await write(`UPDATE asignaciones SET orden_parada=$orden_parada
        WHERE ruta_id=$ruta_id AND estudiante_id=$estudiante_id`, input, tx)
    } else {
      await write('INSERT INTO asignaciones VALUES ($ruta_id,$estudiante_id,$orden_parada)', input, tx)
    }
    const [openTrip] = await select(`SELECT id, fecha FROM recorridos
      WHERE ruta_id=$ruta_id AND inicio_en IS NOT NULL AND cierre_en IS NULL
      ORDER BY id DESC LIMIT 1`, { ruta_id: input.ruta_id }, tx)
    if (openTrip) {
      const [absent] = await select(`SELECT 1 AS ok FROM ausencias
        WHERE fecha=$fecha AND ruta_id=$ruta_id AND estudiante_id=$estudiante_id AND cancelado_en IS NULL LIMIT 1`,
      { fecha: openTrip.fecha, ruta_id: input.ruta_id, estudiante_id: input.estudiante_id }, tx)
      if (!absent) {
        const [inTrip] = await select(`SELECT 1 AS ok FROM pasajeros_recorrido
          WHERE recorrido_id=$recorrido_id AND estudiante_id=$estudiante_id LIMIT 1`,
        { recorrido_id: openTrip.id, estudiante_id: input.estudiante_id }, tx)
        if (inTrip) {
          await write(`UPDATE pasajeros_recorrido SET orden_programado=$orden_parada
            WHERE recorrido_id=$recorrido_id AND estudiante_id=$estudiante_id`,
          { recorrido_id: openTrip.id, estudiante_id: input.estudiante_id, orden_parada: input.orden_parada }, tx)
        } else {
          await write(`INSERT INTO pasajeros_recorrido (recorrido_id, estudiante_id, orden_programado)
            VALUES ($recorrido_id, $estudiante_id, $orden_parada)`,
          { recorrido_id: openTrip.id, estudiante_id: input.estudiante_id, orden_parada: input.orden_parada }, tx)
        }
      }
    }
    await audit(actor, 'asignacion_guardada', 'asignaciones', input.estudiante_id, tx)
  })
}

export function listNotifications(id) {
  return select(`SELECT n.id,n.tipo,n.creado_en,n.enviado_en,a.etapa,a.resultado,s.estado AS estado_solicitud
    FROM notificaciones n LEFT JOIN abordajes a ON a.id=n.abordaje_id
    LEFT JOIN solicitudes_baja s ON s.id=n.solicitud_id
    WHERE n.destinatario_id=$id AND n.estado='enviada' ORDER BY n.id DESC LIMIT 100`, { id })
}

export function publishNotifications() {
  return authTransaction(async tx => {
    const rows = await select(`SELECT n.id FROM notificaciones n JOIN usuarios u ON u.id=n.destinatario_id
      WHERE n.estado='pendiente' AND u.estado='activo' ORDER BY n.id LIMIT 100`, {}, tx)
    const now = new Date().toISOString()
    for (const { id } of rows) {
      await write(`UPDATE notificaciones SET estado='enviada',intentos=intentos+1,
        enviado_en=GREATEST(creado_en,$now) WHERE id=$id`, { id, now }, tx)
      await audit(null, 'notificacion_publicada', 'notificaciones', id, tx)
    }
    return { publicadas: rows.length }
  })
}

export function publishPolicy(actor, { tipo, version, contenido }) {
  return authTransaction(async tx => {
    const now = new Date().toISOString()
    await write(`INSERT INTO politicas(tipo,version,contenido,publicada_en)
      VALUES ($tipo,$version,$contenido,$now)`,
    { tipo, version, contenido, now }, tx)
    const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
    await audit(actor, 'politica_publicada', 'politicas', id, tx)
    return { id }
  })
}

export function publishRag(actor, { titulo, emisor, version, fuente_url = null, fragmentos }) {
  return authTransaction(async tx => {
    const today = new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10)
    await write(`INSERT INTO documentos_rag(titulo,emisor,version,fuente_url,publicado_el)
      VALUES ($titulo,$emisor,$version,$fuente_url,$today)`, { titulo, emisor, version, fuente_url, today }, tx)
    const [{ id }] = await select('SELECT LAST_INSERT_ID() AS id', {}, tx)
    for (const [i, contenido] of fragmentos.entries()) {
      await write('INSERT INTO fragmentos_rag VALUES ($id,$orden,$localizador,$contenido)',
        { id, orden: i + 1, localizador: 'Sección ' + (i + 1), contenido }, tx)
    }
    await audit(actor, 'fuente_publicada', 'documentos_rag', id, tx)
    return { id }
  })
}
