import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, Menu, X } from 'lucide-react'
import { api } from './api'
import { AuthPage } from './auth'
import { DemoScreen } from './demo'
import { LiveScreen } from './live'
import { demoPath, homeFor, pages, roles } from './portal-config'
import { Brand, Notice, Status } from './ui'
import './App.css'

function Portal({ page, demo, assignedRoles, role, user, token, onLogout }) {
  const navigate = useNavigate()
  const [menu, setMenu] = useState(false)
  const location = useLocation()
  const sections = demo ? [role] : assignedRoles
  const visible = pages.filter(item => item.allowed.some(value => sections.includes(value)))
  const portalHome = demoPath(roles[role].home, demo, role)

  return <div className="portal">
    <aside className={'sidebar' + (menu ? ' sidebar-open' : '')} id="portal-menu">
      <Brand to={portalHome} />
      <div className="sidebar-body">
        <div className="nav-heading">{roles[role].label}</div>
        <nav aria-label="Módulos del portal">{visible.map(({ path, title, Icon }) =>
          <NavLink end key={path} to={demoPath(path, demo, role)} onClick={() => setMenu(false)}>
            <Icon size={19} aria-hidden="true" /><span>{title}</span>
          </NavLink>)}</nav>
      </div>
      <div className="sidebar-footer"><span>FWD Costa Rica</span></div>
    </aside>
    {menu && <button className="menu-overlay" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
    <div className="workspace">
      <header className="workspace-header">
        <button type="button" className="icon-button mobile-menu" aria-expanded={menu} aria-controls="portal-menu"
          aria-label={menu ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
        <Link className="workspace-name" to={portalHome}>RutaSegura <strong>CR</strong></Link>
        {demo ? <><label className="profile-picker"><span className="sr-only">Perfil de demostración</span>
          <select value={role} onChange={event => navigate(demoPath(roles[event.target.value].home, true, event.target.value))}>
            {Object.entries(roles).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select><ChevronDown size={15} /></label><Link className="exit-link" to="/login">Salir</Link></> :
          <><span className="account-name">{user.nombre}</span><button className="exit-link" onClick={onLogout}><LogOut size={17} /> Salir</button></>}
      </header>
      <main className="workspace-main">
        {demo && <div className="demo-banner"><strong>Modo demostración</strong><span>Datos ficticios. Las acciones de esta vista se simulan.</span></div>}
        <div className="page-heading"><div><div className="breadcrumb">{roles[role].label}</div><h1>{page.title}</h1></div>
          {role === 'auditor' && <Status tone="navy">Solo lectura</Status>}
        </div>
        {demo ? <DemoScreen key={location.pathname} path={page.path} role={role} /> :
          <LiveScreen key={location.pathname} path={page.path} token={token} user={user} />}
      </main>
      {visible.length && (role === 'chofer' || role === 'encargado') ? <nav className="bottom-nav" aria-label="Navegación rápida">
        {(role === 'chofer' ? ['/chofer/en-ruta', '/chofer/abordaje', '/chofer/custodia', '/chofer/mi-unidad'] :
          ['/familia', '/familia/ausencias', '/familia/pagos', '/ia/asistentes']).map(path => {
          const item = visible.find(page => page.path === path)
          if (!item) return null
          const { Icon, title } = item
          return <NavLink end key={path} to={demoPath(path, demo, role)}><Icon size={19} /><span>{title}</span></NavLink>
        })}</nav> : null}
    </div>
  </div>
}

function PreviewPicker() {
  return <div className="preview-picker">
    <header className="public-header"><Brand /><Link className="button button-light" to="/login">Iniciar sesión</Link></header>
    <main><Status tone="gold">Modo demostración</Status><h1>Explora RutaSegura CR</h1>
      <p className="subtle">Elige un perfil para recorrer las pantallas con datos ficticios.</p>
      <div className="profile-grid">{Object.values(roles).map(({ label, home, icon: Icon }) =>
        <Link className="profile-card" to={demoPath(home, true)} key={home}><Icon size={26} /><strong>{label}</strong><span>Ver portal</span></Link>)}</div>
    </main>
  </div>
}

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
    <Route path="/" element={<Navigate to={user && homeFor(user.roles) ? roles[homeFor(user.roles)].home : '/login'} replace />} />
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
