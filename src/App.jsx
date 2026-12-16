import { LanguageProvider } from './components/LanguageSelector'
import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { Notice } from './components/ui'
import { SpeechProvider } from './components/ReadAloud'
import { ThemeProvider } from './components/ThemeToggle'
import { Portal } from './layouts/Portal'
import { AuthPage } from './pages/public/AuthPage'
import { Home } from './pages/public/Home'
import { LegalPage } from './pages/public/LegalPage'
import { homeFor, pages, roles } from './routes/portal-config'
import { api } from './services/api'
import './styles/App.css'
import './styles/theme.css'

function Application() {
  const navigate = useNavigate()
  const [session, setSession] = useState({ status: 'checking', user: null, error: '' })
  const [logoutError, setLogoutError] = useState('')
  const { status, user } = session

  useEffect(() => {
    const controller = new AbortController()
    const verify = () => api('/auth/yo', { signal: controller.signal })
      .then(({ usuario }) => {
        if (!controller.signal.aborted) setSession({ status: 'authenticated', user: usuario, error: '' })
      })
      .catch(error => {
        if (controller.signal.aborted) return
        if (error.status === 401) {
          setSession({ status: 'anonymous', user: null, error: '' })
        } else {
          setSession(current => ({ ...current, error: error.message }))
        }
      })
    void verify()
    const timer = setInterval(verify, 30_000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [])

  function onLogin({ usuario }) {
    setSession({ status: 'authenticated', user: usuario, error: '' })
    const role = homeFor(usuario.roles)
    navigate(role ? roles[role].home : '/', { replace: true })
  }

  async function onLogout() {
    setLogoutError('')
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch (error) {
      if (error.status !== 401) {
        setLogoutError(error.message)
        return
      }
    }
    setSession({ status: 'anonymous', user: null, error: '' })
    navigate('/login', { replace: true })
  }

  function portal(page) {
    if (status === 'anonymous') return <Navigate to="/login" replace />
    if (status === 'checking' || !user) return <main className="centered"><Notice error={Boolean(session.error)}>{session.error || 'Verificando sesión…'}</Notice>
      {session.error && <button className="button button-light" onClick={() => window.location.reload()}>Reintentar</button>}</main>
    const role = homeFor(user.roles)
    if (!role || !page.allowed.some(value => user.roles.includes(value))) {
      return <main className="centered"><Notice error>Tu perfil no tiene acceso a esta sección.</Notice>
        <Link className="button button-light" to={role ? roles[role].home : '/login'}>Volver al inicio</Link></main>
    }
    const activeRole = page.allowed.includes(role) ? role : user.roles.find(value => page.allowed.includes(value))
    return <>{logoutError && <div className="floating-notice"><Notice error>{logoutError}</Notice></div>}
      <Portal page={page} role={activeRole} assignedRoles={user.roles} user={user} token={null} onLogout={onLogout} /></>
  }

  return <Routes>
    <Route path="/" element={<Home portalPath={user && roles[homeFor(user.roles)]?.home} />} />
    <Route path="/login" element={<AuthPage key="login" mode="login" onLogin={onLogin} />} />
    <Route path="/registro" element={<AuthPage key="register" mode="register" />} />
    <Route path="/recuperar" element={<AuthPage key="recover" mode="recover" />} />
    <Route path="/privacidad" element={<LegalPage key="privacidad" type="privacidad" />} />
    <Route path="/terminos" element={<LegalPage key="terminos" type="terminos" />} />
    <Route path="/ia/rag" element={<Navigate to="/familia/documentos" replace />} />
    <Route path="/ia/rutaguia" element={status === 'checking'
      ? <main className="centered"><Notice error={Boolean(session.error)}>{session.error || 'Verificando sesión…'}</Notice></main>
      : <Navigate to={user && homeFor(user.roles) ? `${roles[homeFor(user.roles)].home}?chat=ruti` : '/login'} replace />} />
    {pages.map(page => <Route key={page.path} path={page.path} element={portal(page)} />)}
    <Route path="*" element={<main className="centered"><h1>Página no encontrada</h1><Link to="/">Volver al inicio</Link></main>} />
  </Routes>
}

export default function App() {
  return <ThemeProvider><BrowserRouter><LanguageProvider><SpeechProvider><Application /></SpeechProvider></LanguageProvider></BrowserRouter></ThemeProvider>
}
