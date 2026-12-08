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
