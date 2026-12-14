import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

const storageKey = 'rutasegura-theme'
const systemPreference = '(prefers-color-scheme: dark)'
const ThemeContext = createContext(null)

function validTheme(value) {
  return value === 'light' || value === 'dark' ? value : null
}

function savedTheme() {
  try {
    return validTheme(localStorage.getItem(storageKey))
  } catch {
    return null
  }
}

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(savedTheme)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia(systemPreference).matches)
  const theme = preference ?? (systemDark ? 'dark' : 'light')

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    const media = window.matchMedia(systemPreference)
    const followSystem = event => setSystemDark(event.matches)
    const followStorage = event => {
      if (event.key === storageKey || event.key === null) setPreference(validTheme(event.newValue))
    }
    media.addEventListener('change', followSystem)
    window.addEventListener('storage', followStorage)
    return () => {
      media.removeEventListener('change', followSystem)
      window.removeEventListener('storage', followStorage)
    }
  }, [])

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setPreference(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {
      // The choice still applies in this tab when storage is unavailable.
    }
  }

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>
}

export function ThemeToggle() {
  const { theme, toggle } = useContext(ThemeContext)
  const dark = theme === 'dark'
  const Icon = dark ? Sun : Moon
  const action = dark ? 'Activar modo claro' : 'Activar modo oscuro'
  return (
    <button type="button" className="button button-light theme-toggle" onClick={toggle}
      aria-label="Modo oscuro" aria-pressed={dark} title={action}>
      <Icon size={18} aria-hidden="true" />
    </button>
  )
}
