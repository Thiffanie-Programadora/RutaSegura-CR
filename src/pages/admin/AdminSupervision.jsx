import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, BusFront, CalendarOff, MapPin, RefreshCw, ShieldCheck, Users } from 'lucide-react'
import { Metrics, Notice, Panel, Status, Table } from '../../components/ui'
import { api } from '../../services/api'

const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})
const fmtDate = value => (value ? formatDateTime.format(new Date(value)) : '—')
const shiftLabel = value => (value === 'manana' ? 'Mañana' : 'Tarde')

const stageLabels = {
  casa: 'Subida en casa',
  centro_educativo: 'Llegada al centro',
  regreso: 'Subida de regreso',
  entrega_regreso: 'Entrega de regreso',
}

const methodLabels = {
  manual: 'Manual',
  facial: 'Facial',
  huella: 'Huella',
  pin: 'PIN',
}

const notificationLabels = {
  abordaje: 'Aviso de abordaje',
  llegada_recoger: 'Llegada · Salir a entregar',
  llegada_entregar: 'Llegada · Salir a recoger',
  solicitud_resuelta: 'Solicitud resuelta',
  solicitud_rechazada: 'Solicitud rechazada',
}

const accountStatus = {
  activo: ['Activo', 'teal'],
  pendiente: ['Pendiente', 'gold'],
  anonimizado: ['Anonimizado', 'navy'],
}

export function AdminSupervision({ token }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('todos')
  const [refresh, reload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api('/operaciones/admin/panorama', { token, signal: controller.signal })
      .then(({ panorama }) => {
        if (!controller.signal.aborted) {
          setData(panorama)
          setError('')
        }
      })
      .catch(failure => {
        if (failure.name !== 'AbortError') setError(failure.message)
      })
    return () => controller.abort()
  }, [token, refresh])

  const activeTripsCount = (data?.recorridos ?? []).filter(r => r.inicio_en && !r.cierre_en).length
  const showDrivers = tab === 'todos' || tab === 'choferes'
  const showFamilies = tab === 'todos' || tab === 'familias'

  return (
    <div className="gov-layout">
      <Panel title="Supervisión integral de choferes y padres de familia">
        <p className="subtle">
          Vista centralizada exclusiva de Administración para consultar en tiempo real la operación de todos los choferes,
          unidades, recorridos, abordajes biométricos y toda la actividad de padres de familia, estudiantes, ausencias y avisos.
        </p>
        <div className="actions top-gap">
          <button type="button" className={tab === 'todos' ? 'button button-primary' : 'button button-light'} onClick={() => setTab('todos')}>
            Ver todo
          </button>
          <button type="button" className={tab === 'choferes' ? 'button button-primary' : 'button button-light'} onClick={() => setTab('choferes')}>
            Solo choferes
          </button>
          <button type="button" className={tab === 'familias' ? 'button button-primary' : 'button button-light'} onClick={() => setTab('familias')}>
            Solo padres y estudiantes
          </button>
          <button type="button" className="button button-light" onClick={() => reload(v => v + 1)}>
            <RefreshCw size={15} aria-hidden="true" /> Actualizar
          </button>
          <Link className="button button-light" to="/chofer/en-ruta">
            <MapPin size={15} aria-hidden="true" /> GPS en vivo
          </Link>
          <Link className="button button-light" to="/admin/usuarios">
            <Users size={15} aria-hidden="true" /> Editar / eliminar usuarios
          </Link>
          <Link className="button button-light" to="/admin/estudiantes">
            <ShieldCheck size={15} aria-hidden="true" /> Editar / eliminar estudiantes
          </Link>
        </div>
      </Panel>

      {error && <Notice error>{error}</Notice>}
      {!data && !error && <Notice>Cargando panorama completo…</Notice>}

      {data && (
        <>
          <Metrics items={[
            ['Choferes', data.choferes.length, BusFront],
            ['Padres / Encargados', data.padres.length, Users],
            ['Recorridos activos', activeTripsCount, MapPin],
            ['Ausencias reportadas', data.ausencias.length, CalendarOff],
          ]} />

          {showDrivers && (
            <>
              <Panel title="Choferes registrados y su operación">
                {data.choferes.length === 0 ? (
                  <p className="subtle">No hay choferes registrados.</p>
                ) : (
                  <Table
                    headers={['Chofer', 'Correo', 'Cédula', 'Estado', 'Microbuses', 'Rutas', 'Recorridos']}
                    rows={data.choferes.map(ch => {
                      const [label, tone] = accountStatus[ch.estado] ?? [ch.estado, 'navy']
                      return [
                        ch.id,
                        ch.nombre || '—',
                        ch.correo || '—',
                        ch.cedula || '—',
                        <Status tone={tone}>{label}</Status>,
                        ch.microbuses || 'Sin unidad',
                        ch.rutas_total,
                        ch.recorridos_activos > 0
                          ? <Status tone="teal">{ch.recorridos_activos} en curso · {ch.recorridos_total} total</Status>
                          : `${ch.recorridos_total} total`,
                      ]
                    })}
                  />
                )}
              </Panel>

              <Panel title="Recorridos de todos los choferes">
                {data.recorridos.length === 0 ? (
                  <p className="subtle">Todavía no hay recorridos registrados.</p>
                ) : (
                  <Table
                    headers={['Fecha', 'Chofer', 'Unidad', 'Ruta', 'Pasajeros', 'Abordajes', 'Estado']}
                    rows={data.recorridos.map(r => [
                      r.id,
                      r.fecha,
                      r.chofer || '—',
                      <span className="gov-mono">{r.placa}</span>,
                      `${r.ruta} (${shiftLabel(r.jornada)})`,
                      r.pasajeros_total,
                      r.abordajes_confirmados,
                      r.cierre_en
                        ? <Status tone="navy">Finalizado {fmtDate(r.cierre_en)}</Status>
                        : <Status tone="teal">En curso desde {fmtDate(r.inicio_en)}</Status>,
                    ])}
                  />
                )}
              </Panel>

              <Panel title="Registro de abordajes y entregas de custodia">
                {data.abordajes.length === 0 ? (
                  <p className="subtle">Aún no se han registrado abordajes.</p>
                ) : (
                  <Table
                    headers={['Fecha y hora', 'Estudiante', 'Encargado', 'Chofer / Unidad', 'Etapa', 'Método', 'Resultado']}
                    rows={data.abordajes.map(ab => [
                      ab.id,
                      fmtDate(ab.ocurrido_en),
                      ab.estudiante || 'Anonimizado',
                      ab.encargado || '—',
                      `${ab.chofer} · ${ab.placa}`,
                      stageLabels[ab.etapa] ?? ab.etapa,
                      methodLabels[ab.metodo_verificacion] ?? ab.metodo_verificacion ?? 'Manual',
                      <Status tone={ab.resultado === 'confirmado' ? 'teal' : 'gold'}>
                        {ab.resultado === 'confirmado' ? 'Confirmado' : 'No abordó'}
                      </Status>,
                    ])}
                  />
                )}
              </Panel>
            </>
          )}

          {showFamilies && (
            <>
              <Panel title="Padres de familia / Encargados registrados">
                {data.padres.length === 0 ? (
                  <p className="subtle">No hay padres de familia registrados.</p>
                ) : (
                  <Table
                    headers={['Encargado', 'Correo', 'Cédula', 'Estado', 'Estudiantes', 'Pagos pendientes', 'Ausencias']}
                    rows={data.padres.map(p => {
                      const [label, tone] = accountStatus[p.estado] ?? [p.estado, 'navy']
                      return [
                        p.id,
                        p.nombre || '—',
                        p.correo || '—',
                        p.cedula || '—',
                        <Status tone={tone}>{label}</Status>,
                        p.estudiantes || 'Sin estudiantes',
                        p.pagos_pendientes > 0
                          ? <Status tone="gold">{p.pagos_pendientes} pendiente(s)</Status>
                          : <Status tone="teal">Al día</Status>,
                        p.ausencias_activas,
                      ]
                    })}
                  />
                )}
              </Panel>

              <Panel title="Estudiantes asignados a rutas y choferes">
                {data.asignaciones.length === 0 ? (
                  <p className="subtle">Todavía no hay asignaciones de estudiantes a rutas.</p>
                ) : (
                  <Table
                    headers={['Estudiante', 'Encargado', 'Institución', 'Microbús y chofer', 'Ruta', 'Parada']}
                    rows={data.asignaciones.map(asig => [
                      `${asig.ruta_id}:${asig.estudiante_id}`,
                      asig.estudiante,
                      `${asig.encargado} (${asig.encargado_correo})`,
                      asig.institucion,
                      `${asig.placa} · ${asig.chofer}`,
                      `${asig.ruta} (${shiftLabel(asig.jornada)})`,
                      `#${asig.orden_parada}${asig.parada ? ' · ' + asig.parada : ''}`,
                    ])}
                  />
                )}
              </Panel>

              <Panel title="Avisos de ausencia reportados por familias">
                {data.ausencias.length === 0 ? (
                  <p className="subtle">No hay avisos de ausencia activos.</p>
                ) : (
                  <Table
                    headers={['Fecha ausencia', 'Estudiante', 'Encargado', 'Ruta / Unidad', 'Chofer', 'Reportado']}
                    rows={data.ausencias.map(au => [
                      `${au.ruta_id}:${au.estudiante_id}:${au.fecha}`,
                      au.fecha,
                      au.estudiante,
                      au.encargado || '—',
                      `${au.ruta} (${shiftLabel(au.jornada)}) · ${au.placa}`,
                      au.chofer,
                      fmtDate(au.avisado_en),
                    ])}
                  />
                )}
              </Panel>

              <Panel title="Notificaciones enviadas a padres de familia">
                {data.notificaciones.length === 0 ? (
                  <p className="subtle"><Bell size={15} style={{ display: 'inline', verticalAlign: '-2px' }} /> Sin notificaciones registradas todavía.</p>
                ) : (
                  <Table
                    headers={['Destinatario', 'Correo', 'Tipo de aviso', 'Estado', 'Enviado']}
                    rows={data.notificaciones.map(n => [
                      n.id,
                      n.destinatario || '—',
                      n.correo || '—',
                      notificationLabels[n.tipo] ?? n.tipo,
                      <Status tone={n.estado === 'enviada' ? 'teal' : n.estado === 'pendiente' ? 'gold' : 'red'}>{n.estado}</Status>,
                      fmtDate(n.enviado_en || n.creado_en),
                    ])}
                  />
                )}
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  )
}
