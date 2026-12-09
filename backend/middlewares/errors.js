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
  const dbCode = error.original?.code || error.parent?.code
  const dbErrno = error.original?.errno || error.parent?.errno
  if (
    ['SequelizeUniqueConstraintError', 'SequelizeForeignKeyConstraintError'].includes(error.name) ||
    ['ER_DUP_ENTRY', 'ER_NO_REFERENCED_ROW_2', 'ER_ROW_IS_REFERENCED_2', 'ER_CHECK_CONSTRAINT_VIOLATED', 'ER_SIGNAL_EXCEPTION'].includes(dbCode) ||
    [1062, 1451, 1452, 1644, 3819].includes(dbErrno)
  ) {
    return response.status(409).json({ codigo: 'restriccion_de_datos', mensaje: 'La operacion entra en conflicto con los datos registrados.' })
  }
  console.error('Error interno en la API:', error.name)
  return response.status(500).json({ codigo: 'error_interno', mensaje: 'No pudimos completar la solicitud.' })
}
