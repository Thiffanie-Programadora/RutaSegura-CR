export async function api(path, { body, method = 'GET', token, signal } = {}) {
  let response
  try {
    response = await fetch('/api' + path, {
      method,
      signal,
      credentials: 'same-origin',
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: body && JSON.stringify(body),
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('No pudimos conectar con el servicio. Intenta nuevamente.', { cause: error })
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(data?.mensaje || 'El servicio no pudo completar la solicitud.')
    error.status = response.status
    throw error
  }
  if (data === null) throw new Error('El servicio devolvió una respuesta inesperada.')
  return data
}

export function uploadDriveFile(file, { token, replaceId, studentId, onProgress, path = '/admin/rag/subir-drive' }) {
  const query = new URLSearchParams({ nombre: file.name })
  if (replaceId) query.set('reemplazar', replaceId)
  if (studentId) query.set('estudiante', studentId)

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', '/api' + path + '?' + query)
    request.responseType = 'json'
    request.timeout = 90_000
    request.setRequestHeader('Content-Type', 'application/octet-stream')
    if (token) request.setRequestHeader('Authorization', 'Bearer ' + token)
    request.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100))
    }
    request.upload.onload = () => onProgress(100)
    request.onload = () => {
      const data = request.response
      if (request.status === 409 && data?.conflicto?.id) return resolve(data)
      if (request.status >= 200 && request.status < 300 && data?.archivo?.id) return resolve(data)
      reject(new Error(data?.mensaje || 'No se pudo guardar el archivo en Google Drive.'))
    }
    request.onerror = () => reject(new Error('No pudimos conectar con el servicio. Intenta nuevamente.'))
    request.ontimeout = () => reject(new Error('La carga tardó demasiado. Revisa la carpeta de Drive antes de reintentar.'))
    request.send(file)
  })
}
