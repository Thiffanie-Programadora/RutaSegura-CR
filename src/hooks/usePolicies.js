import { useEffect, useState } from 'react'
import { api } from '../services/api'

export function usePolicies() {
  const [state, setState] = useState({ loading: true, policies: [] })
  useEffect(() => {
    const controller = new AbortController()
    api('/auth/politicas', { signal: controller.signal })
      .then(data => setState({ policies: data.politicas }))
      .catch(error => { if (error.name !== 'AbortError') setState({ error: error.message, policies: [] }) })
    return () => controller.abort()
  }, [])
  return state
}
