import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Brand, Notice, Panel, Status } from '../components/ui'
import { usePolicies } from '../hooks/usePolicies'

export function LegalPage({ type }) {
  const { policies, loading, error } = usePolicies()
  const isPrivacy = type === 'privacidad'
  const current = policies.find(item => item.tipo === type)

  return (
    <div className="auth-page">
      <header className="public-header">
        <Brand />
      </header>
      <main className="legal-main">
        <div className="legal-container">
          <div className="legal-topbar">
            <Link className="button button-light" to="/">
              <ArrowLeft size={16} aria-hidden="true" /> Volver al inicio
            </Link>
            <div className="inline-actions">
              <Link className={'button ' + (isPrivacy ? 'button-primary' : 'button-light')} to="/privacidad">
                <ShieldCheck size={16} aria-hidden="true" /> Política de privacidad
              </Link>
              <Link className={'button ' + (!isPrivacy ? 'button-primary' : 'button-light')} to="/terminos">
                <FileText size={16} aria-hidden="true" /> Términos y condiciones
              </Link>
            </div>
          </div>

          <Panel title={isPrivacy ? 'Política de Privacidad · Ley N.º 8968' : 'Términos y Condiciones de Uso'}>
            {loading && <Notice>Cargando documento oficial vigente…</Notice>}
            {error && <Notice error>{error}</Notice>}
            {!loading && !error && !current && (
              <Notice error>Este documento aún no ha sido publicado por la administración.</Notice>
            )}
            {current && (
              <div className="legal-doc">
                <div className="ai-result-meta">
                  <Status tone="teal">Versión vigente {current.version}</Status>
                  <span className="subtle">Referencia normativa: Ley N.º 8968 de Costa Rica</span>
                </div>
                <div className="legal-body">
                  {current.contenido.split('\n').map((line, index) => (
                    line.trim() ? <p key={index}>{line}</p> : <br key={index} />
                  ))}
                </div>
              </div>
            )}

            <div className="legal-rights-box top-gap">
              <strong>Ejercicio de derechos ARCO y eliminación de cuenta</strong>
              <p className="subtle">
                Toda persona usuaria puede consultar sus datos personales, rectificar su nombre o solicitar la eliminación (supresión) de su cuenta desde su perfil con confirmación de contraseña y comprobante de seguimiento.
              </p>
              <div className="inline-actions top-gap">
                <Link className="button button-primary" to="/cuenta/gobernanza">
                  Gestionar mi privacidad y baja
                </Link>
                <Link className="button button-light" to="/registro">
                  Ir al registro familiar
                </Link>
              </div>
            </div>
          </Panel>
        </div>
      </main>
      <footer className="public-footer">
        <span>RutaSegura CR · Protección de datos Ley N.º 8968</span>
        <span>FWD Costa Rica</span>
      </footer>
    </div>
  )
}
