import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Languages } from 'lucide-react'
import { translatePage } from '../services/page-translation'

const LanguageContext = createContext(null)
const key = 'rutasegura-language'
const options = { sourceLanguage: 'es', targetLanguage: 'en' }

function savedLanguage() {
  try { return localStorage.getItem(key) === 'en' ? 'en' : 'es' }
  catch { return 'es' }
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState('es')
  const [status, setStatus] = useState('')
  const translator = useRef(null)
  const request = useRef(null)
  const root = useRef(null)

  async function changeLanguage(next) {
    request.current?.abort()
    request.current = null
    setStatus('')
    if (next === 'es') {
      setLanguage('es')
      try { localStorage.setItem(key, 'es') } catch { /* Storage may be blocked. */ }
      return
    }
    const attempt = new AbortController()
    request.current = attempt
    try {
      if (!window.Translator) throw new Error('Translator unavailable')
      if (!translator.current) {
        setStatus('Preparando inglés…')
        const instance = await window.Translator.create({
          ...options,
          signal: attempt.signal,
          monitor(monitor) {
            monitor.addEventListener('downloadprogress', event => {
              if (!attempt.signal.aborted) {
                setStatus(`Descargando inglés… ${Math.round(event.loaded * 100)} %`)
              }
            })
          },
        })
        if (attempt.signal.aborted) {
          instance.destroy()
          return
        }
        translator.current = instance
      }
      if (attempt.signal.aborted) return
      setLanguage('en')
      setStatus('')
      try { localStorage.setItem(key, 'en') } catch { /* Storage may be blocked. */ }
    } catch {
      if (!attempt.signal.aborted) {
        setStatus('La traducción al inglés requiere un navegador compatible, como Chrome o Edge actualizado.')
      }
    }
  }

  useEffect(() => {
    if (savedLanguage() === 'en') {
      void window.Translator?.availability(options).then(availability => {
        if (availability === 'available' && !request.current) void changeLanguage('en')
      }).catch(() => {})
    }
    return () => {
      request.current?.abort()
      request.current = null
      translator.current?.destroy()
      translator.current = null
    }
  }, [])

  useEffect(() => {
    document.documentElement.lang = language
    if (language !== 'en' || !translator.current) return
    return translatePage(root.current, translator.current, () => {
      setStatus('Some text could not be translated. Switch to Spanish and try again.')
    })
  }, [language])

  return <LanguageContext.Provider value={{ language, status, changeLanguage }}>
    <div ref={root} className="language-content">{children}</div>
  </LanguageContext.Provider>
}

export function LanguageSelector() {
  const { language, status, changeLanguage } = useContext(LanguageContext)
  return <div className="language-picker" translate="no">
    <Languages size={16} aria-hidden="true" />
    <select value={language} aria-label={language === 'en' ? 'Language' : 'Idioma'}
      onChange={event => void changeLanguage(event.target.value)}>
      <option value="es" lang="es">Español</option>
      <option value="en" lang="en">English</option>
    </select>
    {status && <span className="language-feedback" role="status">{status}</span>}
  </div>
}
