import { LanguageSelector } from '../components/LanguageSelector'
import { useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LogOut, Menu, X } from 'lucide-react'
import { LiveScreen } from '../pages/shared/LiveScreen'
import { RouteGuideChat } from '../pages/shared/RouteGuideChat'
import { pages, roles } from '../routes/portal-config'
import { Brand, Status } from '../components/ui'
import { ThemeToggle } from '../components/ThemeToggle'
import { CursorReadButton } from '../components/ReadAloud'

export function Portal({ page, assignedRoles, role, user, token, onLogout }) {
  const [menu, setMenu] = useState(false)
  const location = useLocation()
  const visible = pages.filter(item => item.allowed.some(value => assignedRoles.includes(value)))
  const portalHome = roles[role].home
  const hasMobileNavigation = visible.length > 0 && (role === 'chofer' || role === 'encargado')

  return <div className="portal">
    <aside className={'sidebar' + (menu ? ' sidebar-open' : '')} id="portal-menu">
      <Brand to={portalHome} />
      <div className="sidebar-body">
        <div className="nav-heading">{roles[role].label}</div>
        <nav aria-label="Módulos del portal">{visible.map(({ path, title, Icon }) =>
          <NavLink end key={path} to={path} onClick={() => setMenu(false)}>
            <Icon size={19} aria-hidden="true" /><span>{title}</span>
          </NavLink>)}</nav>
      </div>
      <div className="sidebar-footer"><span>RutaSegura CR · 2026</span></div>
    </aside>
    {menu && <button className="menu-overlay" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
    <div className="workspace">
      <header className="workspace-header">
        <button type="button" className="icon-button mobile-menu" aria-expanded={menu} aria-controls="portal-menu"
          aria-label={menu ? 'Cerrar menú' : 'Abrir menú'} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
        <div className="workspace-name"><Brand to={portalHome} compact /></div>
        <ThemeToggle /><LanguageSelector />
        <span className="account-name">{user.nombre}</span><button className="exit-link" onClick={onLogout}><LogOut size={17} /> Salir</button>
      </header>
      <main className="workspace-main">
        <div className="page-heading"><div><div className="breadcrumb">{roles[role].label}</div><h1>{page.title}</h1></div>
          {role === 'auditor' && <Status tone="navy">Solo lectura</Status>}
          <CursorReadButton />
        </div>
        <LiveScreen key={location.pathname} path={page.path} token={token} user={user} />
      </main>
      {hasMobileNavigation && <nav className="bottom-nav" aria-label="Navegación rápida">
        {(role === 'chofer' ? ['/chofer/en-ruta', '/chofer/abordaje', '/chofer/custodia', '/chofer/mi-unidad'] :
          ['/familia', '/familia/ausencias', '/familia/pagos', '/ia/asistentes']).map(path => {
          const item = visible.find(page => page.path === path)
          if (!item) return null
          const { Icon, title } = item
          return <NavLink end key={path} to={path}><Icon size={19} /><span>{title}</span></NavLink>
        })}</nav>}
    </div>
    <RouteGuideChat key={user.id ?? user.correo} user={user} token={token} portalRole={role}
      initialOpen={new URLSearchParams(location.search).get('chat') === 'ruti'} aboveNavigation={hasMobileNavigation} />
  </div>
}
