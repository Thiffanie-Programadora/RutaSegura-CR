import { Link } from 'react-router-dom'
import { demoPath, roles } from '../routes/portal-config'
import { Brand, Status } from '../components/ui'

export function PreviewPicker() {
  return <div className="preview-picker">
    <header className="public-header"><Brand /><Link className="button button-light" to="/login">Iniciar sesión</Link></header>
    <main><Status tone="gold">Modo demostración</Status><h1>Explora RutaSegura CR</h1>
      <p className="subtle">Elige un perfil para recorrer las pantallas con datos ficticios.</p>
      <div className="profile-grid">{Object.values(roles).map(({ label, home, icon: Icon }) =>
        <Link className="profile-card" to={demoPath(home, true)} key={home}><Icon size={26} /><strong>{label}</strong><span>Ver portal</span></Link>)}</div>
    </main>
  </div>
}
