import { BusFront, ClipboardCheck, House, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Brand } from './ui'
import './Home.css'

const profiles = [
  { title: 'Familias', Icon: House, description: 'Consulta los estudiantes vinculados a tu cuenta, los avisos de ausencia registrados y el historial de pagos.' },
  { title: 'Choferes y asistentes', Icon: BusFront, description: 'Explora cómo se organizan las paradas, el abordaje y la revisión de la unidad en la demostración.' },
  { title: 'Administración', Icon: ClipboardCheck, description: 'Revisa el resumen de operación y los listados de microbuses, rutas, estudiantes y mensualidades.' },
  { title: 'Auditoría', Icon: ShieldCheck, description: 'Consulta indicadores de consentimientos, bitácoras y solicitudes desde un perfil de solo lectura.' },
]

export function Home({ portalPath }) {
  const entry = portalPath || '/login'
  const entryLabel = portalPath ? 'Mi portal' : 'Iniciar sesión'

  return <div className="home">
    <header className="public-header home-header">
      <Brand />
      <nav aria-label="Navegación principal">
        <a className="home-nav-link" href="#portales">Portales</a>
        <Link className="button button-primary" to={entry}>{entryLabel}</Link>
      </nav>
    </header>
    <main id="contenido">
      <section className="home-hero">
        <div className="home-hero-copy">
          <p className="home-label">FWD Costa Rica</p>
          <h1>Transporte estudiantil en Costa Rica</h1>
          <p className="home-description">RutaSegura CR reúne la información de los recorridos escolares en un portal para familias, choferes y equipos de transporte.</p>
          <div className="home-actions">
            <Link className="button button-primary" to={portalPath || '/registro'}>{portalPath ? 'Abrir mi portal' : 'Registrar encargado'}</Link>
            <Link className="button button-light" to="/demo">Ver demostración</Link>
          </div>
        </div>
        <div className="home-logo-panel">
          <img src="/rutasegura-logo.png" alt="Logo de RutaSegura CR" width="478" height="346" fetchPriority="high" />
        </div>
      </section>

      <section className="home-portals" id="portales" aria-labelledby="portales-titulo">
        <div className="home-section-heading">
          <h2 id="portales-titulo">Un portal para cada perfil</h2>
          <p>La información disponible depende del rol de tu cuenta.</p>
        </div>
        <div className="home-profile-grid">
          {profiles.map(({ title, Icon, description }) => <article key={title} className="home-profile">
            <span className="home-profile-icon"><Icon size={22} aria-hidden="true" /></span>
            <h3>{title}</h3><p>{description}</p>
          </article>)}
        </div>
      </section>
    </main>
    <footer className="public-footer"><Brand compact /><span>FWD Costa Rica</span></footer>
  </div>
}
