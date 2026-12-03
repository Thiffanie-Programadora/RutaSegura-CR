import { HttpError } from '../middlewares/errors.js'
import { Estudiante, Institucion, Mensualidad, Microbus, Recibo, Ruta } from './index.js'

export const noMatch = message => new HttpError(400, 'referencia_invalida', message)
const guardian = `SELECT u.id FROM usuarios u JOIN usuario_rol ur ON ur.usuario_id=u.id
  WHERE u.id=$value AND u.estado='activo' AND ur.rol='encargado'`
export const AuditConfig = {
  instituciones: { Model: Institucion },
  microbuses: {
    Model: Microbus,
    references: { chofer_id: guardian.replace("'encargado'", "'chofer'") },
  },
  rutas: { Model: Ruta },
  estudiantes: { Model: Estudiante, references: { encargado_id: guardian } },
  mensualidades: { Model: Mensualidad },
  recibos: { Model: Recibo },
}
