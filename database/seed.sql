-- Datos sintéticos para una base de desarrollo recién creada.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

INSERT OR IGNORE INTO roles VALUES
 ('admin','Administrador'), ('chofer','Chofer / Asistente'),
 ('encargado','Padre / Encargado'), ('auditor','Auditor');

INSERT INTO usuarios (id,nombre,correo) VALUES
 (1,'Administración demo','admin@example.invalid'),
 (2,'Operación demo','chofer@example.invalid'),
 (3,'Familia demo','familia@example.invalid'),
 (4,'Auditoría demo','auditor@example.invalid');
INSERT INTO usuario_rol VALUES (1,'admin'),(2,'chofer'),(3,'encargado'),(4,'auditor');

INSERT INTO politicas VALUES
 (1,'privacidad','demo-1','Política ficticia para probar el consentimiento.','2026-11-01T00:00:00.000Z'),
 (2,'terminos','demo-1','Términos ficticios para probar el consentimiento.','2026-11-01T00:00:00.000Z');
INSERT INTO consentimientos VALUES
 (3,1,'2026-11-21T16:00:00.000Z'),(3,2,'2026-11-21T16:00:00.000Z');

INSERT INTO instituciones VALUES (1,'DEMO','Centro Educativo Demo');
INSERT INTO microbuses VALUES (1,'DEMO-01',2,2);
INSERT INTO rutas VALUES (1,'DEMO-AM','Ruta de la mañana','manana',1),(2,'DEMO-PM','Ruta de la tarde','tarde',1);
INSERT INTO paradas (ruta_id,orden,nombre) VALUES
 (1,1,'Parada Norte'),(1,2,'Parada Sur'),(2,1,'Parada Sur'),(2,2,'Parada Norte');
INSERT INTO estudiantes (id,nombre,encargado_id,institucion_id) VALUES
 (1,'Estudiante Demo A',3,1),(2,'Estudiante Demo B',3,1);
INSERT INTO asignaciones VALUES (1,1,1),(1,2,2),(2,1,2),(2,2,1);
INSERT INTO recorridos VALUES (1,1,1,2,'2026-11-23','2026-11-23T12:00:00.000Z','2026-11-23T13:00:00.000Z');
INSERT INTO ausencias VALUES (1,2,'2026-11-23',3,'2026-11-22T18:00:00.000Z',NULL);
INSERT INTO pasajeros_recorrido VALUES (1,1,1);
INSERT INTO abordajes (id,recorrido_id,estudiante_id,etapa,resultado,ocurrido_en,registrado_por) VALUES
 (1,1,1,'casa','confirmado','2026-11-23T12:15:00.000Z',2),
 (2,1,1,'centro_educativo','confirmado','2026-11-23T12:50:00.000Z',2);

INSERT INTO mensualidades VALUES
 (1,1,3,'2026-10-01','2026-10-10',3500000),
 (2,1,3,'2026-11-01','2026-11-10',3500000),
 (3,1,3,'2026-12-01','2026-12-10',3500000);
INSERT INTO recibos VALUES (1,'DEMO-001','2026-10-09T15:00:00.000Z',NULL);

INSERT OR IGNORE INTO integraciones_api VALUES
 ('bccr','Banco Central de Costa Rica',0,4000),('hacienda','Ministerio de Hacienda',0,4000),
 ('ia','Proveedor de IA',0,12000),('smtp','Correo transaccional',0,5000);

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

INSERT INTO documentos_rag(titulo,emisor,version,fuente_url,publicado_el) VALUES ('Reglamento de demostración','Operador ficticio','demo-1',NULL,'2026-11-01');
INSERT INTO fragmentos_rag VALUES (last_insert_rowid(),1,'§ 1','Las ausencias se pueden indicar antes de iniciar el recorrido.');
INSERT INTO ejecuciones_ia VALUES
 (1,'normativa_rag',4,'1',NULL,'2026-11-23T14:00:00.000Z',20,'degradado',
  '{"respuesta":"El reglamento de demostración permite avisar una ausencia antes del recorrido."}');
INSERT INTO citas_ia(ejecucion_id,documento_id,orden_fragmento)
SELECT 1,id,1 FROM documentos_rag WHERE emisor='Operador ficticio' AND version='demo-1';

INSERT INTO solicitudes_baja (id,titular_id,tipo,solicitada_en,reautenticado_en,estado) VALUES
 (1,3,'acceso','2026-11-24T17:00:00.000Z','2026-11-24T16:59:00.000Z','recibida');
INSERT INTO bitacoras (actor_id,accion,recurso,recurso_id,resultado,ocurrido_en) VALUES
 (3,'solicitud_recibida','solicitudes_baja','1','ok','2026-11-24T17:00:00.000Z');

COMMIT;
