INSERT IGNORE INTO agentes_ia (codigo, nombre, version_esquema)
VALUES ('reporte_24h', 'Agente Reportes 24 h', '1.0');

INSERT IGNORE INTO agente_rol (agente, rol) VALUES
  ('reporte_24h', 'admin'),
  ('reporte_24h', 'auditor');

ALTER TABLE reportes_operativos
  ADD COLUMN analisis_ia JSON NULL AFTER totales,
  ADD COLUMN ejecucion_ia_id INT NULL AFTER analisis_ia,
  ADD CONSTRAINT fk_rep_ejecucion_ia FOREIGN KEY (ejecucion_ia_id) REFERENCES ejecuciones_ia(id);
