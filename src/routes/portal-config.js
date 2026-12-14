import { Activity, BarChart3, BookOpen, Building2, BusFront, CalendarDays, ClipboardCheck, CreditCard, Eye, FileCheck2, House, MapPin, Route, ScanLine, Settings, ShieldCheck, Sparkles, UserCheck, Users } from 'lucide-react'

export const roles = {
  admin: { label: 'Administración', home: '/admin', icon: Activity },
  chofer: { label: 'Chofer / Asistente', home: '/chofer/en-ruta', icon: BusFront },
  encargado: { label: 'Portal familiar', home: '/familia', icon: House },
  auditor: { label: 'Auditoría', home: '/auditor', icon: ShieldCheck },
}

export const pages = [
  ['/admin', 'Panel operativo', Activity, ['admin']],
  ['/admin/analitica-ia', 'Analítica IA', BarChart3, ['admin']],
  ['/admin/supervision', 'Choferes y familias', Eye, ['admin']],
  ['/admin/usuarios', 'Usuarios y roles', Users, ['admin']],
  ['/admin/politicas', 'Políticas y términos', FileCheck2, ['admin']],
  ['/admin/transporte', 'Configurar transporte', Route, ['admin']],
  ['/admin/instituciones', 'Instituciones', Building2, ['admin']],
  ['/admin/flota', 'Microbuses', BusFront, ['admin']],
  ['/admin/rutas', 'Rutas y paradas', Route, ['admin']],
  ['/admin/estudiantes', 'Estudiantes', Users, ['admin']],
  ['/admin/pagos', 'Mensualidades', CreditCard, ['admin']],
  ['/admin/integraciones', 'APIs oficiales CR', Settings, ['admin']],
  ['/chofer/en-ruta', 'En ruta', MapPin, ['chofer', 'admin']],
  ['/chofer/abordaje', 'Abordaje', ScanLine, ['chofer', 'admin']],
  ['/chofer/custodia', 'Custodia', ShieldCheck, ['chofer', 'encargado', 'admin']],
  ['/chofer/gestion', 'Mis rutas y alumnos', Route, ['chofer']],
  ['/chofer/mensualidades', 'Mis mensualidades', CreditCard, ['chofer']],
  ['/chofer/mi-unidad', 'Mi unidad', ClipboardCheck, ['chofer', 'admin']],
  ['/chofer/documentos', 'Documentos de familias', BookOpen, ['chofer']],
  ['/familia', 'Mi familia', House, ['encargado']],
  ['/familia/estudiantes', 'Estudiantes', MapPin, ['encargado']],
  ['/familia/autorizados', 'Personas autorizadas', UserCheck, ['encargado', 'admin']],
  ['/familia/ausencias', 'Ausencias', CalendarDays, ['encargado']],
  ['/familia/pagos', 'Mis pagos', CreditCard, ['encargado']],
  ['/familia/documentos', 'Mis documentos', BookOpen, ['encargado']],
  ['/auditor', 'Auditoría y gobernanza', FileCheck2, ['auditor']],
  ['/ia/asistentes', 'Agentes IA', Sparkles, Object.keys(roles)],
  ['/cuenta/gobernanza', 'Mi cuenta', ShieldCheck, Object.keys(roles)],
].map(([path, title, Icon, allowed]) => ({ path, title, Icon, allowed }))

export function homeFor(assignedRoles) {
  return Object.keys(roles).find(role => assignedRoles.includes(role)) || null
}
