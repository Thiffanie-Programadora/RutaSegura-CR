export class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function handleError(error, _request, response, next) {
  if (response.headersSent) return next(error)
  if (error instanceof HttpError) {
    return response.status(error.status).json({ codigo: error.code, mensaje: error.message })
  }
  if (error.type === 'entity.parse.failed') {
    return response.status(400).json({ codigo: 'json_invalido', mensaje: 'Revisa el formato de la solicitud.' })
  }
  if (error.type === 'entity.too.large') {
    return response.status(413).json({ codigo: 'solicitud_grande', mensaje: 'La solicitud supera el tamaño permitido.' })
  }
  if (['SequelizeUniqueConstraintError', 'SequelizeForeignKeyConstraintError'].includes(error.name) ||
      (error.original?.code === 'SQLITE_CONSTRAINT' && error.name === 'SequelizeDatabaseError')) {
    return response.status(409).json({ codigo: 'restriccion_de_datos', mensaje: 'La operacion entra en conflicto con los datos registrados.' })
  }
  console.error('Error interno en la API:', error.name)
  return response.status(500).json({ codigo: 'error_interno', mensaje: 'No pudimos completar la solicitud.' })
}
