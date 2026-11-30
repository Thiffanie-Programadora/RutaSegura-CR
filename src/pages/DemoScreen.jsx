import { useState } from 'react'
import { BusFront, CalendarDays, CheckCircle2, CircleAlert, Clock, CreditCard, MapPin, Route, ScanLine, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { demoPath } from '../routes/portal-config'
import { Metrics, Notice, Panel, Pin, RouteMap, Status, Table } from '../components/ui'

const students = [
  { name: 'Estudiante Demo A', stop: 'Lomas de Santa Ana', level: '4.º grado', status: 'Pendiente' },
  { name: 'Estudiante Demo B', stop: 'Residencial Las Flores', level: '2.º grado', status: 'Abordó' },
  { name: 'Estudiante Demo C', stop: 'Parque Central', level: '3.er grado', status: 'No viaja' },
]

const adminTables = {
  '/admin/flota': {
    title: 'Unidades registradas', headers: ['Placa', 'Capacidad', 'Chofer', 'Permiso CTP'],
    rows: [['u1', 'DEMO-012', '18 plazas', 'Chofer Demo A', 'Vigente'], ['u2', 'DEMO-004', '48 plazas', 'Chofer Demo B', 'Vigente']],
  },
  '/admin/rutas': {
    title: 'Rutas programadas', headers: ['Ruta', 'Jornada', 'Secuencia de paradas'],
    rows: [['r1', 'Santa Ana', 'Mañana', 'Lomas de Santa Ana · Parque Central · Escuela'],
      ['r2', 'Escazú Norte', 'Tarde', 'Escuela · Residencial Las Flores · Parque Norte']],
  },
  '/admin/estudiantes': {
    title: 'Padrón estudiantil', headers: ['Estudiante', 'Grado', 'Parada', 'Asignación'],
    rows: students.map(student => [student.name, student.name, student.level, student.stop, 'Ruta Santa Ana']),
  },
  '/admin/pagos': {
    title: 'Mensualidades', headers: ['Estudiante', 'Periodo', 'Monto', 'Estado'],
    rows: [['p1', students[0].name, 'Noviembre 2026', '₡35 000', <Status>Pagado</Status>],
      ['p2', students[1].name, 'Noviembre 2026', '₡35 000', <Status tone="gold">Pendiente</Status>],
      ['p3', students[2].name, 'Octubre 2026', '₡35 000', <Status tone="red">Vencido</Status>]],
  },
  '/admin/integraciones': {
    title: 'Servicios oficiales', headers: ['Servicio', 'Consulta', 'Valor de ejemplo'],
    rows: [['bccr', 'BCCR', 'Compra / venta USD', '₡506,15 / ₡512,40'],
      ['hacienda', 'Ministerio de Hacienda', 'Situación tributaria', 'Consulta pendiente de integración']],
  },
}

function Dashboard() {
  return <><Metrics items={[[ 'Ocupación', '134 / 150', Users ], [ 'Recaudado', '₡4 130 000', CreditCard ], [ 'Puntualidad', '98,5 %', Clock ]]} />
    <Panel title="Estado de los recorridos"><Table headers={['Ruta', 'Unidad', 'Abordaje', 'Estado']} rows={[
      ['r12', 'Ruta #12 · Santa Ana', 'DEMO-012', '16 / 18', <Status>En ruta</Status>],
      ['r04', 'Ruta #04 · Escazú Norte', 'DEMO-004', '46 / 48', <Status tone="navy">Completada</Status>],
    ]} /></Panel></>
}

function EnRoute() {
  const [arrived, setArrived] = useState(false)
  const [sos, setSos] = useState(false)
  return <><div className="strip"><span><BusFront size={18} /> Unidad 12 · DEMO-012 · Santa Ana</span>
    <button className="button button-danger" onClick={() => setSos(true)}>SOS</button></div>
    {sos && <Notice>El control SOS se muestra en modo demostración. No se contactó a emergencias.</Notice>}
    <div className="direction"><Route size={28} /><div><small>EN 200 M</small><strong>Gire a la derecha hacia Calle Los Mangos</strong></div></div>
    <Panel><div className="strip"><Status>Próxima parada #4</Status><Status tone="gold">3 min · 850 m</Status></div>
      <h2>Lomas de Santa Ana</h2><p className="subtle">{students[0].name} · Punto de encuentro principal</p>
    </Panel>
    <RouteMap />
    <Metrics items={[[ 'Velocidad', '34 km/h', ActivityIcon ], [ 'A bordo', '14 / 18', Users ], [ 'Restantes', '4 paradas', MapPin ]]} />
    <Notice>Demora estimada de 4 minutos por trabajos en vía.</Notice>
    <button className="button button-primary full" disabled={arrived} onClick={() => setArrived(true)}>
      {arrived ? 'Llegada marcada en la demostración' : 'Llegué a la parada'}
    </button></>
}

const ActivityIcon = Clock

function Boarding({ role }) {
  const [boarded, setBoarded] = useState(false)
  const [scan, setScan] = useState(false)
  return <><Metrics items={[[ 'Abordados', boarded ? '15' : '14', Users ], [ 'Pendientes', boarded ? '1' : '2', Clock ], [ 'Justificados', '2', CalendarDays ]]} />
    <button className="button button-primary full" onClick={() => setScan(true)}><ScanLine size={18} /> Escanear carné NFC / QR</button>
    {scan && <Notice>El lector NFC / QR se presenta como una vista de demostración.</Notice>}
    {students.map((student, index) => <Panel key={student.name} className={index === 2 ? 'panel-gold' : ''}>
      <div className="strip"><h2>{student.name}</h2><Status tone={index === 2 ? 'gold' : 'teal'}>{index === 0 && boarded ? 'Abordó' : student.status}</Status></div>
      <p className="subtle">{student.level} · {student.stop}</p>
      {index === 0 && !boarded && <button className="button button-primary top-gap" onClick={() => setBoarded(true)}><CheckCircle2 size={18} /> Confirmar subida</button>}
    </Panel>)}
    {role === 'chofer' && <Link className="button button-light full" to={demoPath('/chofer/en-ruta', true, role)}>Continuar trayecto</Link>}</>
}

function Custody({ role }) {
  const [entered, setEntered] = useState('')
  const [message, setMessage] = useState('')
  return <><Panel><Status tone="gold">Parada #8</Status><h2>{students[0].name}</h2>
    <p className="subtle">Residencial Las Flores · Punto de entrega</p></Panel>
    <Panel title="PIN de custodia">
      {role === 'encargado' ? <Pin value="8420" /> : <form className="flow" onSubmit={event => {
        event.preventDefault()
        setMessage(entered === '8420' ? 'PIN de demostración verificado. No se registró una entrega real.' : 'El PIN de ejemplo es 8420.')
      }}>
        <label>PIN de ejemplo<input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
          value={entered} onChange={event => { setEntered(event.target.value); setMessage('') }} /></label>
        <button className="button button-primary"><ShieldCheck size={18} /> Verificar PIN de prueba</button>
      </form>}
      {message && <Notice>{message}</Notice>}
    </Panel></>
}

const checklist = ['Cinturones en todos los asientos', 'Botiquín y extintor', 'Espejos, luces y rótulo', 'Ventilación e higiene']

function Inspection() {
  const [checked, setChecked] = useState([])
  const [started, setStarted] = useState(false)
  return <><Panel title="Unidad 12 · Toyota Coaster"><p className="subtle">DEMO-012 · 18 plazas · Diésel 85 %</p></Panel>
    <Panel title="Estado legal y técnico"><div className="stack-badges"><Status>Permiso CTP · Dic 2026</Status>
      <Status>Inspección · Nov 2026</Status><Status>Póliza INS · Activa</Status></div></Panel>
    <Panel title={'Inspección de seguridad · ' + checked.length + ' / 4'}>
      {checklist.map(item => <label key={item} className="check-row"><input type="checkbox" checked={checked.includes(item)}
        onChange={event => { setStarted(false); setChecked(event.target.checked ? [...checked, item] : checked.filter(value => value !== item)) }} />{item}</label>)}
      <button className="button button-primary top-gap" disabled={checked.length !== checklist.length || started}
        onClick={() => setStarted(true)}>{started ? 'Turno de prueba iniciado' : 'Iniciar turno de la tarde'}</button>
    </Panel></>
}

function Family() {
  return <><Panel><div className="strip"><h2>{students[0].name}</h2><Status>Unidad en camino</Status></div>
    <p className="subtle">Salida de la escuela a las 14:30 · Llegada estimada en 3 min</p></Panel>
    <RouteMap />
    <Panel title="Tu PIN de custodia de ejemplo"><Pin value="8420" /></Panel>
    <div className="actions"><Link className="button button-primary" to="/demo/familia/ausencias">Avisar ausencia</Link>
      <Link className="button button-light" to="/demo/familia/pagos">Ver pagos</Link></div></>
}

function Absence() {
  const [submitted, setSubmitted] = useState(false)
  return <Panel title="Avisar una ausencia"><form className="flow" onSubmit={event => { event.preventDefault(); setSubmitted(true) }} onChange={() => setSubmitted(false)}>
    <label>Estudiante<select>{students.map(student => <option key={student.name}>{student.name}</option>)}</select></label>
    <div className="form-row"><label>Fecha<input required type="date" /></label>
      <label>Jornada<select><option>Mañana</option><option>Tarde</option></select></label></div>
    <label>Motivo (opcional)<input maxLength={100} /></label>
    <button className="button button-primary"><CalendarDays size={18} /> Simular aviso al chofer</button>
    {submitted && <Notice>El aviso se registró en la demostración. No se enviaron notificaciones.</Notice>}
  </form></Panel>
}

function FamilyPayments() {
  const receipt = 'data:text/plain;charset=utf-8,' + encodeURIComponent('COMPROBANTE DE DEMOSTRACIÓN\nPeriodo: noviembre 2026\nMonto: ₡35 000\nSin validez contable.')
  return <Panel title="Historial familiar"><Table headers={['Periodo', 'Monto', 'Estado']} rows={[
    ['nov', 'Noviembre 2026', '₡35 000', <Status>Pagado</Status>],
    ['oct', 'Octubre 2026', '₡35 000', <Status>Pagado</Status>],
  ]} /><a className="button button-light top-gap" href={receipt} download="comprobante-demo.txt">Descargar comprobante de ejemplo</a></Panel>
}

function Audit() {
  return <><Metrics items={[[ 'Consentimientos', '100 %', ShieldCheck ], [ 'Eventos', '1 428', CheckCircle2 ], [ 'Bajas pendientes', '0', CircleAlert ]]} />
    <Panel title="Bitácora depurada"><Table headers={['Fecha y hora', 'Módulo', 'Evento', 'Estado']} rows={[
      ['a1', '27/11 · 14:48', 'Custodia', 'Entrega verificada mediante PIN', <Status>Verificado</Status>],
      ['a2', '27/11 · 14:15', 'Inspección', 'Checklist completado (4/4)', <Status>Conforme</Status>],
    ]} /></Panel></>
}

const agents = [
  ['RutaOptima AI', 'Revisa el orden de las paradas.', ['admin', 'chofer'], true],
  ['IncidenteGuard AI', 'Ayuda a clasificar incidencias.', ['admin', 'chofer'], true],
  ['AvisoFamilia AI', 'Redacta borradores de aviso.', ['admin', 'chofer']],
  ['CobroAmable AI', 'Prepara recordatorios de pago.', ['admin']],
  ['NormativaRAG AI', 'Consulta documentos de referencia.', ['admin', 'chofer', 'encargado', 'auditor']],
  ['AnalistaFlota AI', 'Resume indicadores de la flota.', ['admin', 'auditor']],
  ['AsistentePadre AI', 'Orienta sobre viajes y pagos.', ['encargado']],
  ['AuditorPrivacidad AI', 'Apoya la revisión de trazabilidad.', ['admin', 'auditor']],
]

function Assistants({ role, operational }) {
  return <div className="agent-grid">{agents.filter(([, , roles, operation]) => roles.includes(role) && (!operational || operation)).map(([name, description]) =>
    <Panel key={name} title={name}><Sparkles size={20} /><p className="subtle">{description}</p><Status tone="navy">Vista de demostración</Status></Panel>)}</div>
}

function GovernanceDemo({ role }) {
  return <><Panel title="Privacidad y términos">
    <details><summary>Política de privacidad · Ejemplo</summary><p>Documento de muestra para presentar cómo se mostrarán las políticas.</p></details>
    <details><summary>Términos de uso · Ejemplo</summary><p>Documento de muestra sin validez para un registro real.</p></details>
  </Panel>{role !== 'auditor' && <Panel title="Solicitud de baja"><p className="subtle">La baja requiere confirmar la contraseña de la cuenta. El flujo n8n está pendiente de integración.</p></Panel>}</>
}

export function DemoScreen({ path, role }) {
  if (adminTables[path]) return <Panel title={adminTables[path].title}><Table {...adminTables[path]} /></Panel>
  switch (path) {
    case '/admin': return <Dashboard />
    case '/chofer/en-ruta': return <EnRoute />
    case '/chofer/abordaje': return <Boarding role={role} />
    case '/chofer/custodia': return <Custody role={role} />
    case '/chofer/mi-unidad': return <Inspection />
    case '/familia': return <Family />
    case '/familia/ausencias': return <Absence />
    case '/familia/pagos': return <FamilyPayments />
    case '/auditor': return <Audit />
    case '/ia/operacion': return <Assistants role={role} operational />
    case '/ia/asistentes': return <Assistants role={role} />
    case '/cuenta/gobernanza': return <GovernanceDemo role={role} />
    default: return null
  }
}
