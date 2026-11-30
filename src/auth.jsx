import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from './api'
import { Brand, Notice, RouteMap } from './ui'
import { usePolicies } from './use-policies'

export function PolicyList({ policies }) {
  return <div className="policies">{policies.map(policy => <details key={policy.id}>
    <summary>{policy.tipo === 'privacidad' ? 'Política de privacidad' : 'Términos de uso'} · {policy.version}</summary>
    <p>{policy.contenido}</p>
  </details>)}</div>
}

function Password({ newPassword = false }) {
  const [visible, setVisible] = useState(false)
  return <label>Contraseña<span className="password-field">
    <input required name="clave" type={visible ? 'text' : 'password'} autoComplete={newPassword ? 'new-password' : 'current-password'}
      minLength={newPassword ? 12 : undefined} placeholder={newPassword ? 'Al menos 12 caracteres' : 'Ingresa tu contraseña'} />
    <button type="button" aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button>
  </span></label>
}

export function AuthPage({ mode, onLogin }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const registration = mode === 'register'
  const recovery = mode === 'recover'
  const title = registration ? 'Registro familiar' : recovery ? 'Recuperar acceso' : 'Iniciar sesión'
  const { policies, loading, error: policyError } = usePolicies()

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const { correo, clave, nombre, cedula, aceptado } = Object.fromEntries(new FormData(event.currentTarget))
    try {
      if (registration) {
        await api('/auth/registro', { method: 'POST', body: {
          nombre, cedula, correo, clave,
          consentimiento: { aceptado: aceptado === 'on', privacidadId: policies.find(p => p.tipo === 'privacidad')?.id,
            terminosId: policies.find(p => p.tipo === 'terminos')?.id },
        } })
        navigate('/login', { state: { registered: true } })
      } else {
        const session = await api('/auth/login', { method: 'POST', body: { correo, clave } })
        onLogin(session)
      }
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="auth-page">
    <header className="public-header"><Brand /><Link to="/demo" className="button button-light">Ver demostración</Link></header>
    <main className="auth-main">
      <section className="auth-story" aria-label="Transporte estudiantil">
        <div className="story-content">
          <h2>Transporte estudiantil en Costa Rica</h2>
          <p>Coordina recorridos, consulta abordajes y revisa la información de tu viaje desde tu portal.</p>
        </div>
        <RouteMap decorative />
      </section>
      <section className="auth-card">
        <div className="auth-icon"><LockKeyhole size={22} /></div>
        <h1>{title}</h1>
        <p className="subtle auth-description">{registration ? 'Crea tu cuenta de padre, madre o encargado.' : recovery ? 'Recuperación de contraseña por correo electrónico.' : 'Ingresa tus credenciales para acceder a tu portal.'}</p>
        {location.state?.registered && !registration && !recovery && <Notice>Tu cuenta está lista. Inicia sesión para continuar.</Notice>}
        {error && <Notice error>{error}</Notice>}
        {recovery ? <>
          <Notice>El envío de enlaces de recuperación estará disponible cuando se configure el servicio de correo.</Notice>
          <label>Correo registrado<input type="email" autoComplete="email" placeholder="nombre@correo.cr" /></label>
          <button type="button" className="button button-primary full" disabled>Enviar enlace temporal</button>
        </> : <form className="flow auth-form" onSubmit={submit}>
          {registration && <div className="form-row">
            <label>Nombre completo<input name="nombre" autoComplete="name" required maxLength={120} /></label>
            <label>Cédula<input name="cedula" inputMode="numeric" required placeholder="1-2345-6789" maxLength={11} /></label>
          </div>}
          <label>Correo electrónico<input name="correo" type="email" required autoComplete="username" placeholder="nombre@correo.cr" maxLength={254} /></label>
          <Password newPassword={registration} />
          {registration && <>
            {loading ? <p className="subtle">Cargando documentos…</p> : policies.length !== 2 ? <Notice error>{policyError || 'Los documentos vigentes todavía no están disponibles.'}</Notice> : <>
              <PolicyList policies={policies} />
              <label className="check-row"><input name="aceptado" type="checkbox" required /> Acepto expresamente la política de privacidad y los términos de uso.</label>
            </>}
          </>}
          <button className="button button-primary full" disabled={busy || (registration && policies.length !== 2)}>
            {busy ? 'Un momento…' : registration ? 'Crear cuenta' : 'Ingresar al sistema'}
          </button>
        </form>}
        <div className="auth-links">
          {!registration && !recovery ? <><Link to="/recuperar">Recuperar acceso</Link><Link to="/registro">Registrar encargado</Link></> : <Link to="/login">Volver al inicio de sesión</Link>}
        </div>
      </section>
    </main>
    <footer className="public-footer"><span>RutaSegura CR</span><span>FWD Costa Rica</span></footer>
  </div>
}
