INSERT IGNORE INTO agentes_ia (codigo, nombre, version_esquema)
VALUES ('vigilante_vencimientos', 'Agente Automático de Vencimientos', '1.0');

INSERT IGNORE INTO agente_rol (agente, rol) VALUES
  ('vigilante_vencimientos', 'admin'),
  ('vigilante_vencimientos', 'auditor');

CREATE TABLE IF NOT EXISTS reportes_vencimientos (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  fecha_corte CHAR(10) NOT NULL,
  ventana_dias INT NOT NULL DEFAULT 7,
  generado_en VARCHAR(32) NOT NULL,
  ejecucion_ia_id INT NULL,
  resumen_ia TEXT NOT NULL,
  modelo VARCHAR(120) NULL,
  estado_ia VARCHAR(20) NOT NULL DEFAULT 'ok',
  total_por_vencer INT NOT NULL DEFAULT 0,
  total_vencidas INT NOT NULL DEFAULT 0,
  monto_riesgo_colones INT NOT NULL DEFAULT 0,
  detalle JSON NOT NULL,
  CONSTRAINT chk_repv_fecha CHECK (fecha_corte REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT chk_repv_ventana CHECK (ventana_dias BETWEEN 1 AND 30),
  CONSTRAINT chk_repv_estado CHECK (estado_ia IN ('ok', 'degradado', 'error')),
  CONSTRAINT fk_repv_ejia FOREIGN KEY (ejecucion_ia_id) REFERENCES ejecuciones_ia(id),
  UNIQUE KEY ux_repv_fecha (fecha_corte),
  INDEX ix_repv_generado (generado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
