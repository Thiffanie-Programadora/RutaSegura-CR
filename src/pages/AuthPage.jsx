import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { PolicyList } from '../components/PolicyList'
import { api } from '../services/api'
import { LiveMap } from '../components/LiveMap'
import { Brand, Notice } from '../components/ui'
import { usePolicies } from '../hooks/usePolicies'

function Password({ newPassword = false, label = 'Contraseña' }) {
  const [visible, setVisible] = useState(false)
  return (
    <label>
      {label}
      <span className="password-field">
        <input
          required
          name="clave"
          type={visible ? 'text' : 'password'}
          autoComplete={newPassword ? 'new-password' : 'current-password'}
          minLength={newPassword ? 12 : undefined}
          placeholder={newPassword ? 'Al menos 12 caracteres' : 'Ingresa tu contraseña'}
        />
        <button
          type="button"
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </span>
    </label>
  )
}

function RecoveryFlow({ onSuccess }) {
  const [step, setStep] = useState('request')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sentNotice, setSentNotice] = useState('')

  async function requestCode(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const { correo } = Object.fromEntries(new FormData(event.currentTarget))
    try {
      await api('/auth/recuperar', { method: 'POST', body: { correo: String(correo).trim() } })
      setSentNotice('Si el correo está registrado, enviamos un código de un solo uso válido por 15 minutos. Revisa tu bandeja de entrada o spam.')
      setStep('reset')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function confirmReset(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const { token, clave } = Object.fromEntries(new FormData(event.currentTarget))
    try {
      await api('/auth/restablecer', {
        method: 'POST',
        body: { token: String(token).trim(), clave },
      })
      onSuccess()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flow">
      {error && <Notice error>{error}</Notice>}
      {sentNotice && <Notice>{sentNotice}</Notice>}

      {step === 'request' ? (
        <form className="flow auth-form" onSubmit={requestCode}>
          <label>
            Correo electrónico registrado
            <input
              name="correo"
              type="email"
              required
              autoComplete="email"
              placeholder="nombre@correo.cr"
              maxLength={254}
              disabled={busy}
            />
          </label>
          <button className="button button-primary full" disabled={busy}>
            {busy ? 'Enviando código…' : 'Enviar código de recuperación'}
          </button>
          <button
            type="button"
            className="button button-light full"
            disabled={busy}
            onClick={() => { setError(''); setStep('reset') }}
          >
            Ya tengo un código de recuperación
          </button>
        </form>
      ) : (
        <form className="flow auth-form" onSubmit={confirmReset}>
          <label>
            Código de recuperación recibido por correo
            <input
              name="token"
              required
              minLength={64}
              maxLength={64}
              autoComplete="one-time-code"
              placeholder="Pega aquí el código de 64 caracteres"
              disabled={busy}
            />
          </label>
          <Password newPassword label="Nueva contraseña" />
          <button className="button button-primary full" disabled={busy}>
            {busy ? 'Actualizando…' : 'Guardar nueva contraseña'}
          </button>
          <button
            type="button"
            className="button button-light full"
            disabled={busy}
            onClick={() => { setError(''); setSentNotice(''); setStep('request') }}
          >
            Solicitar otro código
          </button>
        </form>
      )}
    </div>
  )
}

const loginProfilesMeta = {
  familia: {
    label: 'Familiares',
    title: 'Inicio de sesión · Familiares',
    description: 'Ingresa con tu cuenta de encargado para recibir avisos de llegada, ver el GPS en vivo y consultar mensualidades.',
  },
  chofer: {
    label: 'Choferes',
    title: 'Inicio de sesión · Choferes',
    description: 'Ingresa a tu panel de transportista para controlar tus rutas, estudiantes, mensualidades, recorridos y avisos de llegada.',
  },
  admin: {
    label: 'Administración',
    title: 'Inicio de sesión · Administración',
    description: 'Acceso administrativo del sistema para supervisión general, cuentas, políticas, mantenimiento y soporte.',
  },
}

export function AuthPage({ mode, onLogin }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const registration = mode === 'register'
  const recovery = mode === 'recover'
  const requestedProfile = new URLSearchParams(location.search).get('perfil') || ''
  const activeProfile = !registration && !recovery ? loginProfilesMeta[requestedProfile] : null
  const title = registration
    ? 'Registro familiar'
    : recovery
      ? 'Recuperar acceso'
      : activeProfile?.title || 'Iniciar sesión'
  const { policies, loading, error: policyError } = usePolicies()

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const { correo, clave, nombre, cedula, aceptado } = Object.fromEntries(new FormData(event.currentTarget))
    try {
      if (registration) {
        await api('/auth/registro', {
          method: 'POST',
          body: {
            nombre,
            cedula,
            correo,
            clave,
            consentimiento: {
              aceptado: aceptado === 'on',
              privacidadId: policies.find(p => p.tipo === 'privacidad')?.id,
              terminosId: policies.find(p => p.tipo === 'terminos')?.id,
            },
          },
        })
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

  return (
    <div className="auth-page">
      <header className="public-header"><Brand /></header>
      <main className="auth-main">
        <section className="auth-story" aria-label="Transporte estudiantil">
          <div className="story-content">
            <h2>Transporte estudiantil en Costa Rica</h2>
            <p>Coordina recorridos, consulta abordajes y revisa la información de tu viaje desde tu portal.</p>
          </div>
          <LiveMap overview />
        </section>
        <section className="auth-card">
          <div className="auth-icon"><LockKeyhole size={22} /></div>
          <h1>{title}</h1>
          <p className="subtle auth-description">
            {registration
              ? 'Crea tu cuenta de padre, madre o encargado.'
              : recovery
                ? 'Te enviaremos un código temporal de un solo uso válido por 15 minutos.'
                : activeProfile?.description || 'Ingresa tus credenciales para acceder a tu portal.'}
          </p>
          {!registration && !recovery && (
            <div className="auth-role-tabs" role="navigation" aria-label="Tipo de acceso">
              {Object.entries(loginProfilesMeta).map(([key, item]) => (
                <Link
                  key={key}
                  to={'/login?perfil=' + key}
                  className={'auth-role-tab' + (requestedProfile === key ? ' active' : '')}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          )}
          {location.state?.registered && !registration && !recovery && (
            <Notice>Tu cuenta está lista. Inicia sesión para continuar.</Notice>
          )}
          {location.state?.reset && !registration && !recovery && (
            <Notice>Tu contraseña se actualizó correctamente. Inicia sesión con tu nueva clave.</Notice>
          )}
          {error && <Notice error>{error}</Notice>}

          {recovery ? (
            <RecoveryFlow onSuccess={() => navigate('/login', { state: { reset: true } })} />
          ) : (
            <form className="flow auth-form" onSubmit={submit}>
              {registration && (
                <div className="form-row">
                  <label>Nombre completo<input name="nombre" autoComplete="name" required maxLength={120} /></label>
                  <label>Cédula<input name="cedula" inputMode="numeric" required placeholder="1-2345-6789" maxLength={11} /></label>
                </div>
              )}
              <label>
                Correo electrónico
                <input name="correo" type="email" required autoComplete="username" placeholder="nombre@correo.cr" maxLength={254} />
              </label>
              <Password newPassword={registration} />
              {registration && (
                <>
                  {loading ? (
                    <p className="subtle">Cargando documentos…</p>
                  ) : policies.length !== 2 ? (
                    <Notice error>{policyError || 'Los documentos vigentes todavía no están disponibles.'}</Notice>
                  ) : (
                    <>
                      <PolicyList policies={policies} />
                      <label className="check-row">
                        <input name="aceptado" type="checkbox" required /> Acepto expresamente la política de privacidad y los términos de uso.
                      </label>
                    </>
                  )}
                </>
              )}
              <button className="button button-primary full" disabled={busy || (registration && policies.length !== 2)}>
                {busy ? 'Un momento…' : registration ? 'Crear cuenta' : 'Ingresar al sistema'}
              </button>
            </form>
          )}

          <div className="auth-links">
            {!registration && !recovery ? (
              <>
                <Link to="/recuperar">Recuperar acceso</Link>
                <Link to="/registro">Registrar encargado</Link>
              </>
            ) : (
              <Link to="/login">Volver al inicio de sesión</Link>
            )}
          </div>
        </section>
      </main>
      <footer className="public-footer">
        <span>RutaSegura CR</span>
        <span className="inline-actions">
          <Link to="/privacidad">Política de privacidad</Link>
          <Link to="/terminos">Términos y condiciones</Link>
        </span>
      </footer>
    </div>
  )
}
