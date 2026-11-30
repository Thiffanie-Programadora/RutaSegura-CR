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
        <a className="home-nav-link" href="#como-empezar">Cómo empezar</a>
        <Link className="button button-primary" to={entry}>{entryLabel}</Link>
      </nav>
    </header>
    <main id="contenido">
      <section className="home-hero">
        <div className="home-hero-copy">
          <p className="home-label">FWD Costa Rica</p>
          <h1>Transporte estudiantil en Costa Rica</h1>
          <p className="home-description">RutaSegura CR reúne la información del transporte escolar. Las familias pueden consultar a sus estudiantes, sus pagos y los avisos de ausencia registrados. Los operadores pueden consultar las rutas, las paradas y las unidades de su flota.</p>
          <div className="home-actions">
            <Link className="button button-primary" to={entry}>{entryLabel}</Link>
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

      <section className="home-guide" id="como-empezar" aria-labelledby="guia-titulo">
        <div className="home-section-heading">
          <h2 id="guia-titulo">Cómo empezar</h2>
          <p>Elige la opción que corresponde a tu situación.</p>
        </div>
        <div className="home-guide-grid">
          <article>
            <h3>Ya tengo una cuenta</h3>
            <p>Ingresa con tu correo y contraseña. El sistema abrirá el portal asignado a tu perfil.</p>
            <Link className="button button-light" to={entry}>{entryLabel}</Link>
          </article>
          <article>
            <h3>Soy padre, madre o encargado</h3>
            <p>Crea tu cuenta con tu nombre, correo y cédula. Durante el registro podrás leer y aceptar la política de privacidad y los términos de uso.</p>
            <Link className="button button-light" to="/registro">Registrar encargado</Link>
          </article>
          <article>
            <h3>Quiero conocer el portal</h3>
            <p>Recorre las pantallas de cada perfil con datos ficticios. Puedes explorar el abordaje, la gestión de flota y el historial familiar sin crear una cuenta.</p>
            <Link className="button button-light" to="/demo">Explorar demostración</Link>
          </article>
        </div>
      </section>

      <section className="home-faq" aria-labelledby="preguntas-titulo">
        <div className="home-section-heading">
          <h2 id="preguntas-titulo">Preguntas frecuentes</h2>
        </div>
        <div className="home-faq-list">
          <details>
            <summary>¿Por qué aún no veo a mi estudiante?</summary>
            <p>El portal familiar muestra los estudiantes vinculados a tu cuenta. Si la lista está vacía, consulta con la persona que administra tu servicio de transporte para revisar la vinculación.</p>
          </details>
          <details>
            <summary>¿Qué información de pagos puedo consultar?</summary>
            <p>El historial reúne los periodos, montos, estados y folios disponibles para las mensualidades asociadas a tu cuenta.</p>
          </details>
          <details>
            <summary>¿Quién puede ver la información de mi familia?</summary>
            <p>Las consultas familiares se limitan a los registros asociados a tu cuenta. El acceso a los módulos administrativos y de auditoría depende del perfil asignado.</p>
          </details>
        </div>
      </section>
    </main>
    <footer className="public-footer"><Brand compact /><span>FWD Costa Rica</span></footer>
  </div>
}
