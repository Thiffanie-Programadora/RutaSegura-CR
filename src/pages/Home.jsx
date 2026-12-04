import {
  ArrowRight,
  BellRing,
  BusFront,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Fingerprint,
  House,
  MapPin,
  ShieldCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Brand } from '../components/ui'
import '../styles/Home.css'

const pillars = [
  {
    title: 'Seguimiento GPS en vivo',
    tone: 'teal',
    Icon: MapPin,
    description: 'Consulta la ubicación de la unidad en tiempo real durante el recorrido activo. Al finalizar el viaje, el acceso al mapa se cierra automáticamente.',
  },
  {
    title: 'Reconocimiento por huella y custodia',
    tone: 'gold',
    Icon: Fingerprint,
    description: 'Identificación rápida de cada estudiante mediante huella dactilar y respaldo con código PIN de custodia, registrando la hora exacta de cada subida y entrega.',
  },
  {
    title: 'Avisos en tiempo real y ausencias',
    tone: 'navy',
    Icon: BellRing,
    description: 'Recibe confirmaciones claras al abordar o llegar al centro educativo, y reporta en un toque cuando tu estudiante no viajará para evitar desvíos innecesarios.',
  },
  {
    title: 'Control claro de mensualidades',
    tone: 'terracotta',
    Icon: CreditCard,
    description: 'Consulta el historial de pagos, estados al día o pendientes y comprobantes digitales desde el portal, con orden y transparencia para familias y transportistas.',
  },
]

const profiles = [
  {
    title: 'Familias',
    tag: 'Encargado',
    Icon: House,
    description: 'Tranquilidad diaria con información clara y exclusiva de tus estudiantes.',
    items: ['Mapa GPS solo en recorridos activos', 'Aviso rápido de ausencias y PIN de entrega', 'Historial de mensualidades y asistente familiar'],
  },
  {
    title: 'Choferes y asistentes',
    tag: 'En cabina',
    Icon: BusFront,
    description: 'Interfaz táctil de alto contraste para operar en ruta sin distracciones.',
    items: ['Inicio de recorrido y señal GPS en vivo', 'Pase de lista por etapa con un toque', 'Confirmación segura de PIN de custodia'],
  },
  {
    title: 'Administración',
    tag: 'Flota',
    Icon: ClipboardCheck,
    description: 'Control centralizado de unidades, rutas, cobros y cumplimiento.',
    items: ['Gestión de microbuses (hasta 50 plazas) y rutas', 'Control de mensualidades y tipo de cambio USD/CRC', 'Publicación de políticas, usuarios y roles'],
  },
  {
    title: 'Auditoría',
    tag: 'Solo lectura',
    Icon: ShieldCheck,
    description: 'Trazabilidad completa para verificar el cumplimiento normativo.',
    items: ['Indicadores de consentimientos y bitácoras', 'Historial de ejecuciones de agentes de IA', 'Seguimiento de solicitudes de supresión'],
  },
]

export function Home({ portalPath }) {
  const entry = portalPath || '/login'
  const entryLabel = portalPath ? 'Ir a mi portal' : 'Iniciar sesión'

  return (
    <div className="home">
      <header className="home-topbar">
        <div className="home-topbar-inner">
          <Brand />
          <nav className="home-nav" aria-label="Navegación principal">
            <a className="home-nav-link" href="#funciones">Funciones</a>
            <a className="home-nav-link" href="#portales">Portales</a>
            <a className="home-nav-link" href="#como-empezar">Cómo empezar</a>
            <a className="home-nav-link" href="#preguntas">Preguntas</a>
          </nav>
          <div className="home-header-actions">
            {!portalPath && (
              <Link className="button button-light home-register-btn" to="/registro">
                Registrar encargado
              </Link>
            )}
            <Link className="button button-primary" to={entry}>
              {entryLabel}
            </Link>
          </div>
        </div>
      </header>

      <main id="contenido">
        <section className="home-hero-band">
          <div className="home-hero">
            <div className="home-hero-copy">
              <span className="home-eyebrow">
                <span className="home-eyebrow-dot" aria-hidden="true" />
                Transporte estudiantil · Costa Rica
              </span>
              <h1>
                Transporte estudiantil <span>claro y seguro</span> en tiempo real.
              </h1>
              <p className="home-description">
                RutaSegura CR centraliza el seguimiento GPS en vivo, el control de abordajes con
                custodia por PIN, la gestión de mensualidades y la protección de datos bajo la Ley
                N.º 8968.
              </p>
              <div className="home-hero-cta">
                <Link className="button home-cta-primary" to={entry}>
                  {entryLabel} <ArrowRight size={18} aria-hidden="true" />
                </Link>
                {!portalPath && (
                  <Link className="button button-light home-cta-secondary" to="/registro">
                    Crear cuenta familiar
                  </Link>
                )}
              </div>
            </div>

            <div className="home-hero-media">
              <div className="home-art-glow" aria-hidden="true" />
              <div className="home-art-frame">
                <img
                  src="/hero-rutasegura.jpg?v=3"
                  alt="Maqueta 3D del mapa de Costa Rica con rutas doradas y escudo GPS en cristal turquesa de RutaSegura CR"
                  width="1200"
                  height="900"
                  fetchPriority="high"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="home-section" id="funciones" aria-labelledby="funciones-titulo">
          <div className="home-section-heading">
            <span className="home-kicker">Seguridad verificable</span>
            <h2 id="funciones-titulo">Todo el recorrido escolar respaldado en tiempo real</h2>
            <p>
              Reemplaza libretas físicas y mensajes dispersos por confirmaciones claras, trazabilidad
              horaria y herramientas pensadas para el transporte estudiantil costarricense.
            </p>
          </div>
          <div className="home-pillars-grid">
            {pillars.map(({ title, tone, Icon, description }) => (
              <article key={title} className={'home-pillar home-pillar-' + tone}>
                <span className="home-pillar-icon">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="home-portals-band" id="portales" aria-labelledby="portales-titulo">
          <div className="home-section">
            <div className="home-section-heading">
              <span className="home-kicker">Acceso por roles</span>
              <h2 id="portales-titulo">Un portal diseñado para cada perfil</h2>
              <p>
                Cada usuario accede únicamente a los módulos y registros de su rol, con autorización
                validada en el servidor.
              </p>
            </div>
            <div className="home-profile-grid">
              {profiles.map(({ title, tag, Icon, description, items }) => (
                <article key={title} className="home-profile">
                  <div className="home-profile-top">
                    <span className="home-profile-icon">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="home-profile-tag">{tag}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                  <ul className="home-profile-list">
                    {items.map(item => (
                      <li key={item}>
                        <CheckCircle2 size={15} aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="home-section" id="como-empezar" aria-labelledby="guia-titulo">
          <div className="home-guide">
            <div className="home-section-heading">
              <span className="home-kicker">Primeros pasos</span>
              <h2 id="guia-titulo">Cómo empezar en RutaSegura CR</h2>
              <p>Elige tu opción para ingresar de inmediato a la plataforma.</p>
            </div>
            <div className="home-guide-grid">
              <article className="home-guide-card">
                <span className="home-step-badge">01 · Acceso directo</span>
                <h3>Ya tengo una cuenta</h3>
                <p>
                  Ingresa con tu correo y contraseña. El sistema detectará automáticamente tu rol
                  (administración, chofer, familia o auditoría) y abrirá tu panel correspondiente.
                </p>
                <div className="home-guide-actions">
                  <Link className="button home-cta-primary" to={entry}>
                    {entryLabel}
                  </Link>
                  {!portalPath && (
                    <Link className="home-inline-link" to="/recuperar">
                      ¿Olvidaste tu clave?
                    </Link>
                  )}
                </div>
              </article>

              <article className="home-guide-card">
                <span className="home-step-badge">02 · Registro familiar</span>
                <h3>Soy padre, madre o encargado</h3>
                <p>
                  Crea tu cuenta con tu nombre completo, cédula y correo electrónico. Durante el
                  registro podrás leer y aceptar la Política de Privacidad y los Términos vigentes.
                </p>
                <div className="home-guide-actions">
                  <Link className="button button-light" to="/registro">
                    Registrar encargado
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="home-section home-faq-section" id="preguntas" aria-labelledby="preguntas-titulo">
          <div className="home-faq-layout">
            <div className="home-section-heading">
              <span className="home-kicker">Dudas frecuentes</span>
              <h2 id="preguntas-titulo">Preguntas frecuentes</h2>
              <p>Respuestas claras sobre privacidad, vinculación de estudiantes y seguimiento.</p>
            </div>
            <div className="home-faq-list">
              <details>
                <summary>¿Por qué aún no veo a mi estudiante en el portal familiar?</summary>
                <p>
                  El portal familiar muestra únicamente los estudiantes vinculados a tu cuenta por el
                  administrador del transporte. Si tu lista aparece vacía, solicita al operador que
                  asocie a tu estudiante con tu correo registrado.
                </p>
              </details>
              <details>
                <summary>¿Cuándo puedo ver la ubicación GPS del microbús?</summary>
                <p>
                  El mapa en vivo se habilita únicamente mientras el chofer mantiene un recorrido
                  activo al que tu estudiante está asignado. Al finalizar el recorrido, el acceso se
                  cierra automáticamente.
                </p>
              </details>
              <details>
                <summary>¿Qué información de pagos puedo consultar?</summary>
                <p>
                  Puedes revisar el historial de mensualidades en colones con referencia en dólares,
                  estado de pago (pagado, pendiente o vencido) y el número de folio del recibo emitido.
                </p>
              </details>
              <details>
                <summary>¿Cómo protege RutaSegura CR los datos personales de mi familia?</summary>
                <p>
                  Aplicamos los principios de la Ley N.º 8968 de Costa Rica: contraseñas cifradas con
                  bcrypt, sesiones seguras con JWT, acceso restringido por rol y autogestión desde tu
                  perfil para consultar, rectificar o solicitar la supresión de tus datos.
                </p>
              </details>
            </div>
          </div>
        </section>
      </main>

      <footer className="home-footer">
        <div className="home-footer-inner">
          <div className="home-footer-brand">
            <div className="home-footer-mark">
              <img src="/rutasegura-logo.png" alt="" width="40" height="40" />
            </div>
            <div>
              <strong>RutaSegura <span>CR</span></strong>
              <p>Cada trayecto escolar, claro y seguro desde el primer toque.</p>
            </div>
          </div>
          <div className="home-footer-links">
            <Link to="/login">Iniciar sesión</Link>
            <Link to="/registro">Registro familiar</Link>
            <Link to="/recuperar">Recuperar acceso</Link>
          </div>
          <span className="home-footer-copy">FWD Costa Rica · 2026</span>
        </div>
      </footer>
    </div>
  )
}
