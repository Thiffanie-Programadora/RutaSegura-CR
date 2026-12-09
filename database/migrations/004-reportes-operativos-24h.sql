CREATE TABLE IF NOT EXISTS reportes_operativos (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  fecha_corte CHAR(10) NOT NULL,
  periodo_horas INT NOT NULL DEFAULT 24,
  origen VARCHAR(30) NOT NULL DEFAULT 'automatico_24h',
  generado_por INT NULL,
  generado_en VARCHAR(32) NOT NULL,
  resumen_actividad JSON NOT NULL,
  resumen_flota JSON NOT NULL,
  resumen_biometria JSON NOT NULL,
  resumen_finanzas JSON NOT NULL,
  totales JSON NOT NULL,
  CONSTRAINT chk_rep_fecha CHECK (fecha_corte REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT chk_rep_periodo CHECK (periodo_horas BETWEEN 1 AND 168),
  CONSTRAINT chk_rep_origen CHECK (origen IN ('automatico_24h', 'manual', 'workflow_n8n')),
  CONSTRAINT fk_rep_actor FOREIGN KEY (generado_por) REFERENCES usuarios(id),
  UNIQUE KEY ux_reporte_fecha_corte (fecha_corte),
  INDEX ix_reportes_generado (generado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
