import { ChevronDown, Coins, Cpu, Sparkles } from 'lucide-react'
import { Panel, Status, Table } from './ui'

const intFormat = new Intl.NumberFormat('es-CR')
const crcFormat = new Intl.NumberFormat('es-CR', {
  style: 'currency',
  currency: 'CRC',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const formatDateTime = new Intl.DateTimeFormat('es-CR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Costa_Rica',
})

export function AiTokenUsagePanel({ usage }) {
  if (!usage) return null

  return (
    <Panel className="ai-token-panel">
      <div className="ai-token-head">
        <div>
          <span className="ai-token-eyebrow">
            <Sparkles size={13} aria-hidden="true" /> CONSUMO GLOBAL DE API DE IA
          </span>
          <h2>Tokens y costos acumulados del sistema</h2>
        </div>
        <div className="ai-token-badges">
          <Status tone="navy">
            <Cpu size={13} aria-hidden="true" /> {usage.modelo || 'gpt-4o'}
          </Status>
          <Status tone="teal">
            <Coins size={13} aria-hidden="true" /> TC ₡{Math.round(usage.tipo_cambio_crc || 515)}/USD
          </Status>
        </div>
      </div>

      <div className="ai-token-kpis">
        <div className="ai-token-kpi">
          <span>Tokens de entrada</span>
          <strong>{intFormat.format(usage.tokens_entrada)}</strong>
          <small>Prompts y contexto enviado</small>
        </div>
        <div className="ai-token-kpi">
          <span>Tokens de salida</span>
          <strong>{intFormat.format(usage.tokens_salida)}</strong>
          <small>Respuestas generadas</small>
        </div>
        <div className="ai-token-kpi">
          <span>Total de tokens</span>
          <strong>{intFormat.format(usage.tokens_total)}</strong>
          <small>{usage.respuestas_ia} respuestas chat · {usage.ejecuciones_autonomas} ejecuciones auto</small>
        </div>
        <div className="ai-token-kpi ai-token-kpi-cost">
          <span>Costo total acumulado</span>
          <strong>{crcFormat.format(usage.costo_crc)}</strong>
          <small>USD ${Number(usage.costo_usd || 0).toFixed(6)}</small>
        </div>
      </div>

      {usage.porUsuario?.length > 0 ? (
        <div className="top-gap">
          <h3>Consumo por usuario</h3>
          <Table
            headers={['Usuario', 'Sesiones', 'Entrada', 'Salida', 'Total tokens', 'USD', 'Costo (CRC)']}
            rows={usage.porUsuario.map(u => [
              u.usuario_id,
              `${u.nombre} · ${u.correo}`,
              u.sesiones,
              intFormat.format(u.tokens_entrada),
              intFormat.format(u.tokens_salida),
              <strong>{intFormat.format(u.tokens_total)}</strong>,
              `$${Number(u.costo_usd || 0).toFixed(5)}`,
              <strong>{crcFormat.format(u.costo_crc)}</strong>,
            ])}
          />
        </div>
      ) : (
        <p className="subtle top-gap">
          Todavía no se registra consumo de tokens en el chat de IA. Cuando uses el chat de paradas verás el desglose por usuario aquí.
        </p>
      )}

      {usage.recientes?.length > 0 && (
        <details className="auto-history-collapse top-gap">
          <summary>
            <span>Detalle reciente por consulta ({usage.recientes.length})</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <div className="auto-history-body">
            <Table
              headers={['Usuario', 'Ruta', 'Modelo', 'Entrada / Salida', 'Total', 'Costo (CRC)', 'Fecha']}
              rows={usage.recientes.map(m => [
                m.id,
                m.usuario,
                m.ruta,
                <span className="gov-mono">{m.modelo}</span>,
                `${intFormat.format(m.tokens_entrada)} / ${intFormat.format(m.tokens_salida)}`,
                <strong>{intFormat.format(m.tokens_total)}</strong>,
                <strong>{crcFormat.format(m.costo_crc)}</strong>,
                formatDateTime.format(new Date(m.creado_en)),
              ])}
            />
          </div>
        </details>
      )}
    </Panel>
  )
}
