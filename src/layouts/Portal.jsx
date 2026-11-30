import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, Menu, X } from 'lucide-react'
import { DemoScreen } from '../pages/DemoScreen'
import { LiveScreen } from '../pages/LiveScreen'
import { demoPath, pages, roles } from '../routes/portal-config'
import { Brand, Status } from '../components/ui'

export function Portal({ page, demo, assignedRoles, role, user, token, onLogout }) {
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
        <div className="workspace-name"><Brand to={portalHome} compact /></div>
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
