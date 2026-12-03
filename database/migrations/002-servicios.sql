INSERT OR IGNORE INTO roles VALUES
 ('admin','Administrador'),('chofer','Chofer / Asistente'),('encargado','Padre / Encargado'),('auditor','Auditor');

INSERT OR IGNORE INTO integraciones_api VALUES
 ('frankfurter','Frankfurter','1',5000),('ia','Proveedor de IA',0,12000),('smtp','Correo transaccional',0,5000);

INSERT OR IGNORE INTO agentes_ia VALUES
 ('ruta_optima','RutaOptima AI','1'), ('aviso_familia','AvisoFamilia AI','1'),
 ('cobro_amable','CobroAmable AI','1'), ('normativa_rag','NormativaRAG AI','1'),
 ('analista_flota','AnalistaFlota AI','1'), ('incidente_guard','IncidenteGuard AI','1'),
 ('asistente_padre','AsistentePadre AI','1'), ('auditor_privacidad','AuditorPrivacidad AI','1');

INSERT OR IGNORE INTO agente_rol VALUES
 ('ruta_optima','admin'),('ruta_optima','chofer'),('aviso_familia','admin'),('aviso_familia','chofer'),
 ('cobro_amable','admin'),('normativa_rag','admin'),('normativa_rag','chofer'),
 ('normativa_rag','encargado'),('normativa_rag','auditor'),('analista_flota','admin'),
 ('analista_flota','auditor'),('incidente_guard','chofer'),('incidente_guard','admin'),
 ('asistente_padre','encargado'),('auditor_privacidad','admin'),('auditor_privacidad','auditor');

CREATE TABLE tasas_referencia (
  fecha TEXT PRIMARY KEY CHECK (date(fecha) IS fecha),
  tasa_millonimos INTEGER NOT NULL CHECK (tasa_millonimos > 0),
  consultado_en TEXT NOT NULL
) STRICT;

CREATE TABLE comprobantes_baja (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash)=64),
  solicitud_id INTEGER NOT NULL UNIQUE REFERENCES solicitudes_baja(id)
) STRICT;

CREATE UNIQUE INDEX ux_supresion_abierta ON solicitudes_baja(titular_id)
  WHERE tipo='supresion' AND estado IN ('recibida','en_revision','programada');

CREATE TABLE correos_baja (
  solicitud_id INTEGER PRIMARY KEY REFERENCES solicitudes_baja(id),
  contacto_cifrado TEXT NOT NULL,
  vence_en INTEGER NOT NULL,
  procesar_desde INTEGER NOT NULL DEFAULT 0
) STRICT;
