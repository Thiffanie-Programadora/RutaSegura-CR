import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { Notice } from './components/ui'
import { Portal } from './layouts/Portal'
import { AuthPage } from './pages/AuthPage'
import { Home } from './pages/Home'
import { PreviewPicker } from './pages/PreviewPicker'
import { demoPath, homeFor, pages, roles } from './routes/portal-config'
import { api } from './services/api'
import './styles/App.css'

function getToken() {
  return sessionStorage.getItem('rutasegura.jwt')
}

function Application() {
  const navigate = useNavigate()
  const [session, setSession] = useState(() => ({ token: getToken(), user: null }))
  const [logoutError, setLogoutError] = useState('')
  const { token, user } = session

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    const verify = () => api('/auth/yo', { token, signal: controller.signal })
      .then(({ usuario }) => setSession(current => current.token === token ? { token, user: usuario } : current))
      .catch(error => {
        if (error.name === 'AbortError') return
        if (error.status === 401) {
          sessionStorage.removeItem('rutasegura.jwt')
          setSession(current => current.token === token ? { token: null, user: null } : current)
        } else {
          setSession(current => current.token === token ? { ...current, error: error.message } : current)
        }
      })
    void verify()
    const timer = setInterval(verify, 30_000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [token])

  function onLogin({ token, usuario }) {
    sessionStorage.setItem('rutasegura.jwt', token)
    setSession({ token, user: usuario })
    const role = homeFor(usuario.roles)
    navigate(role ? roles[role].home : '/', { replace: true })
  }

  async function onLogout() {
    setLogoutError('')
    try {
      await api('/auth/logout', { method: 'POST', token })
    } catch (error) {
      if (error.status !== 401) {
        setLogoutError(error.message)
        return
      }
    }
    sessionStorage.removeItem('rutasegura.jwt')
    setSession({ token: null, user: null })
    navigate('/login', { replace: true })
  }

  function portal(page) {
    if (!token) return <Navigate to="/login" replace />
    if (!user) return <main className="centered"><Notice error={Boolean(session.error)}>{session.error || 'Verificando sesión…'}</Notice>
      {session.error && <button className="button button-light" onClick={() => window.location.reload()}>Reintentar</button>}</main>
    const role = homeFor(user.roles)
    if (!role || !page.allowed.some(value => user.roles.includes(value))) {
      return <main className="centered"><Notice error>Tu perfil no tiene acceso a esta sección.</Notice>
        <Link className="button button-light" to={role ? roles[role].home : '/login'}>Volver al inicio</Link></main>
    }
    const activeRole = page.allowed.includes(role) ? role : user.roles.find(value => page.allowed.includes(value))
    return <>{logoutError && <div className="floating-notice"><Notice error>{logoutError}</Notice></div>}
      <Portal page={page} role={activeRole} assignedRoles={user.roles} user={user} token={token} onLogout={onLogout} /></>
  }

  return <Routes>
    <Route path="/" element={<Home portalPath={user && roles[homeFor(user.roles)]?.home} />} />
    <Route path="/login" element={<AuthPage key="login" mode="login" onLogin={onLogin} />} />
    <Route path="/registro" element={<AuthPage key="register" mode="register" />} />
    <Route path="/recuperar" element={<AuthPage key="recover" mode="recover" />} />
    <Route path="/demo" element={<PreviewPicker />} />
    {pages.map(page => <Route key={page.path} path={page.path} element={portal(page)} />)}
    {pages.map(page => <Route key={page.path} path={demoPath(page.path, true)}
      element={<Navigate to={demoPath(page.path, true, page.allowed[0])} replace />} />)}
    {Object.keys(roles).flatMap(role => pages.filter(page => page.allowed.includes(role)).map(page =>
      <Route key={role + page.path} path={'/demo/' + role + page.path}
        element={<Portal page={page} demo role={role} />} />))}
    <Route path="*" element={<main className="centered"><h1>Página no encontrada</h1><Link to="/">Volver al inicio</Link></main>} />
  </Routes>
}

export default function App() {
  return <BrowserRouter><Application /></BrowserRouter>
}
