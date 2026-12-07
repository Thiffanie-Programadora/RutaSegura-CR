INSERT INTO integraciones_api (codigo, nombre, habilitada, timeout_ms) VALUES
 ('hacienda', 'Ministerio de Hacienda CR (Contribuyentes y TC)', 1, 5000),
 ('frankfurter', 'Frankfurter (Referencia USD/CRC)', 1, 5000),
 ('ia', 'Proveedor de IA local (Qwen2.5 / llama.cpp)', 1, 90000),
 ('smtp', 'Correo transaccional (n8n + SMTP)', 1, 5000)
ON CONFLICT(codigo) DO UPDATE SET
 nombre=excluded.nombre,
 habilitada=1,
 timeout_ms=excluded.timeout_ms;

INSERT OR IGNORE INTO agente_rol (agente, rol) VALUES ('cobro_amable', 'chofer');
