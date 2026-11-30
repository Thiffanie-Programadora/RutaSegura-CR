import { HttpError } from './errors.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const cedulaPattern = /^[1-9][0-9]{8}$/
const formattedCedulaPattern = /^[1-9]-[0-9]{4}-[0-9]{4}$/

function invalid(message) {
  throw new HttpError(400, 'datos_invalidos', message)
}

export function validateLogin(request, _response, next) {
  const { correo, clave } = request.body ?? {}
  const email = typeof correo === 'string' ? correo.trim().toLowerCase() : ''
  if (email.length > 254 || !emailPattern.test(email)) invalid('Ingresa un correo válido.')
  if (typeof clave !== 'string' || clave.length === 0 || Buffer.byteLength(clave, 'utf8') > 72 || clave.includes('\0')) {
    invalid('Ingresa una contraseña válida de hasta 72 bytes.')
  }
  request.credentials = { correo: email, clave }
  next()
}

export function validateRegistration(request, _response, next) {
  const { nombre, cedula, consentimiento } = request.body ?? {}
  const name = typeof nombre === 'string' ? nombre.trim() : ''
  if (!name || name.length > 120) invalid('Ingresa un nombre de hasta 120 caracteres.')
  const rawId = typeof cedula === 'string' ? cedula.trim() : ''
  const nationalId = formattedCedulaPattern.test(rawId) ? rawId.replaceAll('-', '') : rawId
  if (!cedulaPattern.test(nationalId)) invalid('Ingresa una cédula nacional de nueve dígitos.')
  if ([...request.credentials.clave].length < 12) invalid('Usa al menos 12 caracteres en la contraseña.')
  if (consentimiento?.aceptado !== true ||
      ![consentimiento.privacidadId, consentimiento.terminosId].every(id => Number.isSafeInteger(id) && id > 0)) {
    invalid('Acepta explícitamente la política de privacidad y los términos vigentes.')
  }
  request.registration = { ...request.credentials, nombre: name, cedula: nationalId, consentimiento }
  next()
}
