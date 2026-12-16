import { LanguageSelector } from '../../components/LanguageSelector'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BellRing,
  BusFront,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  CreditCard,
  Fingerprint,
  House,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Brand } from '../../components/ui'
import { ThemeToggle } from '../../components/ThemeToggle'
import { CursorReadButton } from '../../components/ReadAloud'
import '../../styles/Home.css'

const pillars = [
  {
    title: 'Seguimiento GPS en vivo',
    tone: 'teal',
    Icon: MapPin,
    description: 'Consulta la ubicación de la unidad en tiempo real durante el recorrido activo. Al finalizar el viaje, el acceso al mapa se cierra automáticamente.',
  },
  {
    title: 'Biometría (huella o facial) y custodia',
    tone: 'gold',
    Icon: Fingerprint,
    description: 'Identificación rápida de cada estudiante mediante huella dactilar o biometría facial y respaldo con código PIN de custodia, registrando la hora exacta de cada subida y entrega.',
  },
  {
    title: 'Avisos de llegada y ausencias',
    tone: 'navy',
    Icon: BellRing,
    description: 'Notifica automáticamente al encargado cuando la unidad se acerca para que salga a entregar o recoger al estudiante, y permite avisar ausencias en un toque.',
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
    description: 'Tranquilidad diaria con avisos de llegada y seguimiento exclusivo de tus estudiantes.',
    items: ['Aviso al llegar para salir a entregar o recoger', 'Mapa GPS solo en recorridos activos y PIN de custodia', 'Historial de mensualidades y reporte de ausencias'],
  },
  {
    title: 'Choferes',
    tag: 'Control de su ruta',
    Icon: BusFront,
    description: 'Cada transportista lleva su propio control operativo y administrativo desde un solo panel.',
    items: ['Gestión de sus rutas, paradas, estudiantes y mensualidades', 'Inicio de recorrido GPS y aviso de llegada al encargado', 'Pase de lista por etapa y confirmación segura de PIN'],
  },
  {
    title: 'Administración',
    tag: 'Soporte del sistema',
    Icon: ClipboardCheck,
    description: 'Acceso exclusivo de la administración de la plataforma para supervisar, mantener y corregir fallas.',
    items: ['Supervisión general de cuentas, roles y registros', 'Corrección de fallas, integraciones y políticas vigentes', 'Resolución de solicitudes de eliminación y soporte técnico'],
  },
  {
    title: 'Auditoría',
    tag: 'Solo lectura',
    Icon: ShieldCheck,
    description: 'Trazabilidad completa para verificar el cumplimiento normativo.',
    items: ['Indicadores de consentimientos y bitácoras', 'Historial de ejecuciones de agentes de IA', 'Seguimiento de solicitudes de supresión'],
  },
]

const WHATSAPP_NUMBER = '50662074288'

function whatsappUrl(message) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`
}

const pricingItems = [
  {
    id: 'instalacion',
    badge: 'Pago único · Implementación',
    title: 'Instalación y equipo inicial',
    price: '$100',
    unit: 'USD pago único',
    featured: false,
    Icon: Wrench,
    description:
      'Incluye la implementación de tu sistema individual y los dispositivos necesarios en cabina para arrancar con control biométrico desde el primer día.',
    features: [
      'Lector de huellas dactilares o equipo de biometría facial para abordaje',
      'Configuración inicial de tu microbús, rutas, paradas y horarios',
      'Alta de cuentas para administración, chofer y tus familias',
      'Capacitación práctica de uso y acompañamiento de arranque',
    ],
    ctaLabel: 'Solicitar instalación por WhatsApp',
    ctaHref: whatsappUrl(
      'Hola, me interesa contratar RutaSegura CR para mi servicio de transporte estudiantil ($100 de instalación y equipo + $20 mensuales). ¿Podemos coordinar?'
    ),
  },
  {
    id: 'mensualidad',
    badge: 'Suscripción activa · Recomendado',
    title: 'Mensualidad de plataforma',
    price: '$20',
    unit: 'USD / mes',
    featured: true,
    Icon: Sparkles,
    description:
      'Mantiene activo tu sistema individual con seguimiento GPS en vivo, notificaciones y respaldo para la operación diaria de tu transporte.',
    features: [
      'Seguimiento GPS en tiempo real durante cada recorrido activo',
      'Confirmaciones de abordaje, custodia por PIN y avisos de ausencia',
      'Accesos independientes para tus familias, chofer y administración',
      'Control de mensualidades, soporte técnico y actualizaciones continuas',
    ],
    ctaLabel: 'Contratar por WhatsApp',
    ctaHref: whatsappUrl(
      'Hola, deseo activar la mensualidad de RutaSegura CR ($20/mes) para mi transporte estudiantil. ¿Me brindan más información?'
    ),
  },
]

const loginProfiles = [
  {
    to: '/login?perfil=familia',
    label: 'Familiares',
    detail: 'Avisos de llegada, GPS en vivo y mensualidades',
    Icon: House,
  },
  {
    to: '/login?perfil=chofer',
    label: 'Choferes',
    detail: 'Control de tus rutas, alumnos, cobros y avisos',
    Icon: BusFront,
  },
  {
    to: '/login?perfil=admin',
    label: 'Administración',
    detail: 'Supervisión, soporte y mantenimiento del sistema',
    Icon: ClipboardCheck,
  },
]

export function Home({ portalPath }) {
  const entry = portalPath || '/login'
  const entryLabel = portalPath ? 'Ir a mi portal' : 'Iniciar sesión'
  const [loginMenuOpen, setLoginMenuOpen] = useState(false)
  const loginMenuRef = useRef(null)

  useEffect(() => {
    if (!loginMenuOpen) return
    function handleOutside(event) {
      if (loginMenuRef.current && !loginMenuRef.current.contains(event.target)) {
        setLoginMenuOpen(false)
      }
    }
    function handleKey(event) {
      if (event.key === 'Escape') setLoginMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [loginMenuOpen])

  return (
    <div className="home">
      <header className="home-topbar">
        <div className="home-topbar-inner">
          <Brand />
          <nav className="home-nav" aria-label="Navegación principal">
            <a className="home-nav-link" href="#funciones">Funciones</a>
            <a className="home-nav-link" href="#portales">Portales</a>
            <a className="home-nav-link" href="#precios">Precios</a>
            <a className="home-nav-link" href="#como-empezar">Cómo empezar</a>
            <a className="home-nav-link" href="#preguntas">Preguntas</a>
          </nav>
          <div className="home-header-actions">
            <CursorReadButton compact />
            <ThemeToggle /><LanguageSelector />
            {portalPath ? (
              <Link className="button button-primary" to={entry}>
                {entryLabel}
              </Link>
            ) : (
              <div className="home-login-menu" ref={loginMenuRef}>
                <button
                  type="button"
                  className="button button-primary home-login-trigger"
                  aria-expanded={loginMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setLoginMenuOpen(open => !open)}
                >
                  Iniciar sesión
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={loginMenuOpen ? 'home-chevron-open' : ''}
                  />
                </button>
                {loginMenuOpen && (
                  <div className="home-login-dropdown" role="menu" aria-label="Iniciar sesión por perfil">
                    <span className="home-login-dropdown-title">Selecciona tu perfil</span>
                    {loginProfiles.map(({ to, label, detail, Icon }) => (
                      <Link
                        key={to}
                        to={to}
                        role="menuitem"
                        className="home-login-option"
                        onClick={() => setLoginMenuOpen(false)}
                      >
                        <span className="home-login-option-icon">
                          <Icon size={18} aria-hidden="true" />
                        </span>
                        <span className="home-login-option-copy">
                          <strong>{label}</strong>
                          <small>{detail}</small>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="contenido">
        <section className="home-hero-band" aria-labelledby="portada-titulo">
          <div className="home-hero">
            <div className="home-hero-copy">
              <h1 id="portada-titulo">
                Transporte escolar <span>de casa a la escuela</span>
              </h1>
              <p className="home-description">
                Sigue el recorrido en tiempo real, recibe avisos de llegada y confirma la entrega
                con un PIN. Consulta ausencias y mensualidades desde tu portal.
              </p>
              <div className="home-hero-cta">
                <a
                  className="button home-cta-primary"
                  href={whatsappUrl(
                    'Hola, me gustaría solicitar información sobre RutaSegura CR para transporte estudiantil.'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={18} aria-hidden="true" />
                  Solicitar información
                  <ArrowRight size={18} aria-hidden="true" />
                </a>
                <a className="button button-light home-cta-secondary" href="#portales">
                  Explorar portales
                </a>
              </div>
            </div>

            <div className="home-hero-media">
              <div className="home-art-frame">
                <img
                  className="home-hero-logo"
                  src={`${import.meta.env.BASE_URL}rutasegura-logo.png`}
                  alt="Logotipo de RutaSegura CR"
                  width="478"
                  height="346"
                  fetchPriority="high"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="home-journey home-section" aria-labelledby="recorrido-titulo">
          <img
            className="home-journey-photo"
            src={`${import.meta.env.BASE_URL}portada-transporte.jpg`}
            alt="Escena ilustrativa de dos estudiantes acercándose a un microbús escolar"
            width="1122"
            height="1402"
            loading="lazy"
          />
          <div className="home-journey-copy">
            <h2 id="recorrido-titulo">Así acompañas cada viaje</h2>
            <ol>
              <li><House aria-hidden="true" /><div><strong>Recogida</strong><span>Aviso de llegada y registro de abordaje</span></div></li>
              <li><BusFront aria-hidden="true" /><div><strong>En ruta</strong><span>Consulta la ubicación de la unidad</span></div></li>
              <li><ShieldCheck aria-hidden="true" /><div><strong>Entrega</strong><span>Confirma la entrega en casa con un PIN</span></div></li>
            </ol>
          </div>
        </section>

        <section className="home-section" id="funciones" aria-labelledby="funciones-titulo">
          <div className="home-section-heading">
            <h2 id="funciones-titulo">Control de cada recorrido</h2>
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

        <section className="home-section" id="precios" aria-labelledby="precios-titulo">
          <div className="home-section-heading">
            <h2 id="precios-titulo">Precios claros para tu servicio de transporte</h2>
            <p>
              RutaSegura CR se entrega como un sistema individual para cada transportista en Costa
              Rica: inversión única de instalación con equipo biométrico (huella o facial) y una
              mensualidad accesible para operar tu servicio día a día.
            </p>
          </div>

          <div className="home-pricing-grid">
            {pricingItems.map(plan => (
              <article
                key={plan.id}
                className={'home-price-card' + (plan.featured ? ' home-price-card-featured' : '')}
              >
                <div className="home-price-head">
                  <span className="home-price-icon">
                    <plan.Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="home-price-badge">{plan.badge}</span>
                </div>

                <h3>{plan.title}</h3>
                <div className="home-price-figure">
                  <strong>{plan.price}</strong>
                  <span>{plan.unit}</span>
                </div>
                <p className="home-price-desc">{plan.description}</p>

                <ul className="home-price-list">
                  {plan.features.map(item => (
                    <li key={item}>
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="home-price-cta">
                  <a
                    className={
                      'button ' +
                      (plan.featured ? 'home-price-btn-featured' : 'home-cta-primary')
                    }
                    href={plan.ctaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle size={17} aria-hidden="true" />
                    {plan.ctaLabel}
                    <ArrowRight size={17} aria-hidden="true" />
                  </a>
                </div>
              </article>
            ))}
          </div>

          <div className="home-pricing-note">
            <div>
              <strong>¿Quieres conocer cómo se instala en tu microbús?</strong>
              <p>
                Cada transportista cuenta con su propio sistema independiente. Escríbenos y
                coordinamos una asesoría personalizada sin compromiso.
              </p>
            </div>
            <a
              className="button button-light home-pricing-contact"
              href={whatsappUrl(
                'Hola, soy transportista estudiantil y me gustaría recibir asesoría para instalar RutaSegura CR en mi microbús.'
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={16} aria-hidden="true" /> Solicitar asesoría por WhatsApp
            </a>
          </div>
        </section>

        <section className="home-section" id="como-empezar" aria-labelledby="guia-titulo">
          <div className="home-guide">
            <div className="home-section-heading">
              <h2 id="guia-titulo">Cómo empezar en RutaSegura CR</h2>
              <p>Elige tu opción para ingresar de inmediato a la plataforma.</p>
            </div>
            <div className="home-guide-grid">
              <article className="home-guide-card">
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
                <h3>Cuentas para familias y choferes</h3>
                <p>
                  Por seguridad, las cuentas de padres de familia y choferes las crea únicamente
                  Administración. Solicita tu alta y te entregaremos tus credenciales personales.
                </p>
                <div className="home-guide-actions">
                  <a
                    className="button button-light"
                    href={whatsappUrl(
                      'Hola, necesito solicitar la creación de mi cuenta en RutaSegura CR.'
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle size={16} aria-hidden="true" /> Solicitar alta por WhatsApp
                  </a>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section className="home-section home-faq-section" id="preguntas" aria-labelledby="preguntas-titulo">
          <div className="home-faq-layout">
            <div className="home-section-heading">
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
              <img src={`${import.meta.env.BASE_URL}rutasegura-logo.png`} alt="" width="48" height="48" />
            </div>
            <div>
              <strong>RutaSegura <span>CR</span></strong>
              <p>Transporte estudiantil en Costa Rica</p>
            </div>
          </div>
          <section className="home-footer-contact" aria-labelledby="footer-contact-title">
            <h2 id="footer-contact-title">Contacto</h2>
            <div className="home-footer-channels">
              <a href="mailto:rutaseguracr@gmail.com">
                <Mail size={20} aria-hidden="true" />
                <span><strong>Correo</strong><span>rutaseguracr@gmail.com</span></span>
              </a>
              <a href={`tel:+${WHATSAPP_NUMBER}`}>
                <Phone size={20} aria-hidden="true" />
                <span><strong>Llamar</strong><span>+506 6207 4288</span></span>
              </a>
              <a className="home-footer-whatsapp" target="_blank" rel="noopener noreferrer"
                href={whatsappUrl('Hola, me gustaría recibir información sobre RutaSegura CR.')}>
                <MessageCircle size={20} aria-hidden="true" />
                <span><strong>WhatsApp</strong><span>Enviar un mensaje</span></span>
              </a>
            </div>
          </section>
          <div className="home-footer-bottom">
            <small className="home-footer-copy">© 2026 RutaSegura CR</small>
            <nav className="home-footer-utility" aria-label="Enlaces del pie de página">
              <Link to="/login">Iniciar sesión</Link>
              <Link to="/recuperar">Recuperar acceso</Link>
              <Link to="/privacidad">Política de privacidad</Link>
              <Link to="/terminos">Términos y condiciones</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  )
}
