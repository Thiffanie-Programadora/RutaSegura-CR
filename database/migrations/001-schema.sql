CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NULL,
  correo VARCHAR(254) NULL UNIQUE,
  cedula VARCHAR(9) NULL UNIQUE,
  clave_hash VARCHAR(60) NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
  creado_en VARCHAR(30) NOT NULL DEFAULT (CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
  CONSTRAINT chk_usuarios_cedula CHECK (cedula IS NULL OR cedula REGEXP '^[1-9][0-9]{8}$'),
  CONSTRAINT chk_usuarios_clave CHECK (clave_hash IS NULL OR (clave_hash REGEXP '^\\$2[aby]\\$(1[2-9]|[23][0-9])\\$' AND CHAR_LENGTH(clave_hash) = 60)),
  CONSTRAINT chk_usuarios_estado CHECK (estado IN ('pendiente', 'activo', 'anonimizado')),
  CONSTRAINT chk_usuarios_activo CHECK (estado <> 'activo' OR (nombre IS NOT NULL AND correo IS NOT NULL AND clave_hash IS NOT NULL)),
  CONSTRAINT chk_usuarios_anon CHECK (estado <> 'anonimizado' OR COALESCE(nombre, correo, cedula, clave_hash) IS NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  codigo VARCHAR(32) PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usuario_rol (
  usuario_id INT NOT NULL,
  rol VARCHAR(32) NOT NULL,
  PRIMARY KEY (usuario_id, rol),
  CONSTRAINT fk_ur_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  CONSTRAINT fk_ur_rol FOREIGN KEY (rol) REFERENCES roles(codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sesiones (
  jti VARCHAR(64) PRIMARY KEY,
  usuario_id INT NOT NULL,
  emitido_en BIGINT NOT NULL,
  vence_en BIGINT GENERATED ALWAYS AS (emitido_en + 1800) VIRTUAL,
  revocado_en BIGINT NULL,
  CONSTRAINT chk_sesiones_rev CHECK (revocado_en IS NULL OR revocado_en >= emitido_en),
  CONSTRAINT fk_sesiones_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  INDEX ix_sesiones_usuario (usuario_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recuperaciones (
  token_hash CHAR(64) PRIMARY KEY,
  usuario_id INT NOT NULL,
  emitido_en BIGINT NOT NULL,
  vence_en BIGINT GENERATED ALWAYS AS (emitido_en + 900) VIRTUAL,
  usado_en BIGINT NULL,
  CONSTRAINT chk_rec_hash CHECK (token_hash REGEXP '^[0-9a-f]{64}$'),
  CONSTRAINT chk_rec_usado CHECK (usado_en IS NULL OR (usado_en >= emitido_en AND usado_en < emitido_en + 900)),
  CONSTRAINT fk_rec_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  INDEX ix_recuperaciones_usuario (usuario_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS politicas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tipo VARCHAR(20) NOT NULL,
  version VARCHAR(120) NOT NULL,
  contenido MEDIUMTEXT NOT NULL,
  publicada_en VARCHAR(30) NULL,
  CONSTRAINT chk_pol_tipo CHECK (tipo IN ('privacidad', 'terminos')),
  UNIQUE KEY ux_politicas_tipo_version (tipo, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS consentimientos (
  usuario_id INT NOT NULL,
  politica_id INT NOT NULL,
  aceptado_en VARCHAR(30) NOT NULL DEFAULT (CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
  PRIMARY KEY (usuario_id, politica_id),
  CONSTRAINT fk_cons_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  CONSTRAINT fk_cons_politica FOREIGN KEY (politica_id) REFERENCES politicas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS instituciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(120) NOT NULL UNIQUE,
  nombre VARCHAR(120) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS microbuses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  placa VARCHAR(120) NOT NULL UNIQUE,
  capacidad_max INT NOT NULL,
  chofer_id INT NOT NULL,
  CONSTRAINT chk_microbus_cap CHECK (capacidad_max BETWEEN 1 AND 50),
  CONSTRAINT fk_microbus_chofer FOREIGN KEY (chofer_id) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rutas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(120) NOT NULL UNIQUE,
  nombre VARCHAR(120) NOT NULL,
  jornada VARCHAR(16) NOT NULL,
  microbus_id INT NOT NULL,
  CONSTRAINT chk_rutas_jornada CHECK (jornada IN ('manana', 'tarde')),
  CONSTRAINT fk_rutas_microbus FOREIGN KEY (microbus_id) REFERENCES microbuses(id),
  INDEX ix_rutas_microbus (microbus_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS paradas (
  ruta_id INT NOT NULL,
  orden INT NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  latitud DOUBLE NULL,
  longitud DOUBLE NULL,
  PRIMARY KEY (ruta_id, orden),
  CONSTRAINT chk_paradas_orden CHECK (orden > 0),
  CONSTRAINT chk_paradas_lat CHECK (latitud IS NULL OR latitud BETWEEN -90 AND 90),
  CONSTRAINT chk_paradas_lon CHECK (longitud IS NULL OR longitud BETWEEN -180 AND 180),
  CONSTRAINT chk_paradas_geo CHECK ((latitud IS NULL) = (longitud IS NULL)),
  CONSTRAINT fk_paradas_ruta FOREIGN KEY (ruta_id) REFERENCES rutas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS estudiantes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(120) NULL,
  encargado_id INT NULL,
  institucion_id INT NULL,
  anonimizado_en VARCHAR(30) NULL,
  CONSTRAINT chk_est_anon CHECK (
    (anonimizado_en IS NULL AND nombre IS NOT NULL AND encargado_id IS NOT NULL AND institucion_id IS NOT NULL)
    OR (anonimizado_en IS NOT NULL AND COALESCE(nombre, encargado_id, institucion_id) IS NULL)
  ),
  CONSTRAINT fk_est_encargado FOREIGN KEY (encargado_id) REFERENCES usuarios(id),
  CONSTRAINT fk_est_institucion FOREIGN KEY (institucion_id) REFERENCES instituciones(id),
  INDEX ix_estudiantes_encargado (encargado_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS asignaciones (
  ruta_id INT NOT NULL,
  estudiante_id INT NOT NULL,
  orden_parada INT NOT NULL,
  PRIMARY KEY (ruta_id, estudiante_id),
  CONSTRAINT fk_asig_parada FOREIGN KEY (ruta_id, orden_parada) REFERENCES paradas(ruta_id, orden),
  CONSTRAINT fk_asig_estudiante FOREIGN KEY (estudiante_id) REFERENCES estudiantes(id),
  INDEX ix_asignaciones_estudiante (estudiante_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recorridos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ruta_id INT NOT NULL,
  microbus_id INT NOT NULL,
  operador_id INT NOT NULL,
  fecha CHAR(10) NOT NULL,
  inicio_en VARCHAR(30) NULL,
  cierre_en VARCHAR(30) NULL,
  CONSTRAINT chk_rec_fecha CHECK (fecha REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT chk_rec_cierre CHECK (cierre_en IS NULL OR (inicio_en IS NOT NULL AND cierre_en >= inicio_en)),
  CONSTRAINT fk_rec_ruta FOREIGN KEY (ruta_id) REFERENCES rutas(id),
  CONSTRAINT fk_rec_microbus FOREIGN KEY (microbus_id) REFERENCES microbuses(id),
  CONSTRAINT fk_rec_operador FOREIGN KEY (operador_id) REFERENCES usuarios(id),
  INDEX ix_recorridos_fecha (fecha, operador_id),
  INDEX ix_recorridos_ruta_fecha (ruta_id, fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pasajeros_recorrido (
  recorrido_id INT NOT NULL,
  estudiante_id INT NOT NULL,
  orden_programado INT NOT NULL,
  PRIMARY KEY (recorrido_id, estudiante_id),
  CONSTRAINT chk_pasajero_orden CHECK (orden_programado > 0),
  CONSTRAINT fk_pr_recorrido FOREIGN KEY (recorrido_id) REFERENCES recorridos(id),
  CONSTRAINT fk_pr_estudiante FOREIGN KEY (estudiante_id) REFERENCES estudiantes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ausencias (
  ruta_id INT NOT NULL,
  estudiante_id INT NOT NULL,
  fecha CHAR(10) NOT NULL,
  avisado_por INT NULL,
  avisado_en VARCHAR(30) NOT NULL DEFAULT (CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
  cancelado_en VARCHAR(30) NULL,
  PRIMARY KEY (ruta_id, estudiante_id, fecha),
  CONSTRAINT chk_aus_fecha CHECK (fecha REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT chk_aus_cancel CHECK (cancelado_en IS NULL OR cancelado_en >= avisado_en),
  CONSTRAINT fk_aus_ruta FOREIGN KEY (ruta_id) REFERENCES rutas(id),
  CONSTRAINT fk_aus_estudiante FOREIGN KEY (estudiante_id) REFERENCES estudiantes(id),
  CONSTRAINT fk_aus_usuario FOREIGN KEY (avisado_por) REFERENCES usuarios(id),
  INDEX ix_ausencias_fecha (fecha, ruta_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS abordajes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  recorrido_id INT NOT NULL,
  estudiante_id INT NOT NULL,
  etapa VARCHAR(32) NOT NULL,
  resultado VARCHAR(32) NOT NULL,
  ocurrido_en VARCHAR(30) NOT NULL DEFAULT (CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
  registrado_por INT NOT NULL,
  metodo_verificacion VARCHAR(20) NOT NULL DEFAULT 'manual',
  CONSTRAINT chk_ab_etapa CHECK (etapa IN ('casa', 'centro_educativo', 'regreso', 'entrega_regreso')),
  CONSTRAINT chk_ab_resultado CHECK (resultado IN ('confirmado', 'no_abordo')),
  CONSTRAINT chk_ab_combo CHECK (resultado = 'confirmado' OR etapa IN ('casa', 'regreso')),
  CONSTRAINT chk_ab_metodo CHECK (metodo_verificacion IN ('manual', 'facial', 'huella', 'pin')),
  UNIQUE KEY ux_abordajes_etapa (recorrido_id, estudiante_id, etapa),
  CONSTRAINT fk_ab_pasajero FOREIGN KEY (recorrido_id, estudiante_id) REFERENCES pasajeros_recorrido(recorrido_id, estudiante_id),
  CONSTRAINT fk_ab_usuario FOREIGN KEY (registrado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS biometria_estudiantes (
  estudiante_id INT NOT NULL,
  metodo VARCHAR(20) NOT NULL,
  plantilla_hash VARCHAR(2048) NOT NULL,
  consentimiento_verificado TINYINT NOT NULL DEFAULT 1,
  registrado_por INT NULL,
  registrado_en VARCHAR(30) NOT NULL DEFAULT (CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
  PRIMARY KEY (estudiante_id, metodo),
  CONSTRAINT chk_bio_metodo CHECK (metodo IN ('facial', 'huella')),
  CONSTRAINT chk_bio_plantilla CHECK (CHAR_LENGTH(plantilla_hash) BETWEEN 16 AND 2048),
  CONSTRAINT chk_bio_cons CHECK (consentimiento_verificado = 1),
  CONSTRAINT fk_bio_est FOREIGN KEY (estudiante_id) REFERENCES estudiantes(id) ON DELETE CASCADE,
  CONSTRAINT fk_bio_usr FOREIGN KEY (registrado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ubicaciones_recorrido (
  recorrido_id INT NOT NULL,
  capturado_en VARCHAR(30) NOT NULL,
  latitud DOUBLE NOT NULL,
  longitud DOUBLE NOT NULL,
  PRIMARY KEY (recorrido_id, capturado_en),
  CONSTRAINT chk_ubi_lat CHECK (latitud BETWEEN -90 AND 90),
  CONSTRAINT chk_ubi_lon CHECK (longitud BETWEEN -180 AND 180),
  CONSTRAINT fk_ubi_rec FOREIGN KEY (recorrido_id) REFERENCES recorridos(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS custodia_pines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  recorrido_id INT NOT NULL,
  estudiante_id INT NOT NULL,
  encargado_id INT NOT NULL,
  pin_hmac CHAR(64) NOT NULL,
  emitido_en BIGINT NOT NULL,
  vence_en BIGINT NOT NULL,
  usado_en BIGINT NULL,
  revocado_en BIGINT NULL,
  intentos_fallidos INT NOT NULL DEFAULT 0,
  pin_activo TINYINT GENERATED ALWAYS AS (IF(usado_en IS NULL AND revocado_en IS NULL, 1, NULL)) VIRTUAL,
  CONSTRAINT chk_pin_hmac CHECK (pin_hmac REGEXP '^[0-9a-f]{64}$'),
  CONSTRAINT chk_pin_vence CHECK (vence_en > emitido_en),
  CONSTRAINT chk_pin_usado CHECK (usado_en IS NULL OR (usado_en >= emitido_en AND usado_en < vence_en)),
  CONSTRAINT chk_pin_rev CHECK (revocado_en IS NULL OR revocado_en >= emitido_en),
  CONSTRAINT chk_pin_fail CHECK (intentos_fallidos >= 0),
  CONSTRAINT chk_pin_excl CHECK (usado_en IS NULL OR revocado_en IS NULL),
  UNIQUE KEY ux_pin_pendiente (recorrido_id, estudiante_id, pin_activo),
  CONSTRAINT fk_pin_pasajero FOREIGN KEY (recorrido_id, estudiante_id) REFERENCES pasajeros_recorrido(recorrido_id, estudiante_id),
  CONSTRAINT fk_pin_encargado FOREIGN KEY (encargado_id) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mensualidades (
  id INT AUTO_INCREMENT PRIMARY KEY,
  estudiante_id INT NOT NULL,
  responsable_id INT NOT NULL,
  periodo CHAR(10) NOT NULL,
  vence_el CHAR(10) NOT NULL,
  monto_centimos INT NOT NULL,
  CONSTRAINT chk_mens_periodo CHECK (periodo REGEXP '^[0-9]{4}-[0-9]{2}-01$'),
  CONSTRAINT chk_mens_vence CHECK (vence_el REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT chk_mens_monto CHECK (monto_centimos > 0),
  UNIQUE KEY ux_mensualidad_periodo (estudiante_id, periodo),
  CONSTRAINT fk_mens_est FOREIGN KEY (estudiante_id) REFERENCES estudiantes(id),
  CONSTRAINT fk_mens_resp FOREIGN KEY (responsable_id) REFERENCES usuarios(id),
  INDEX ix_mensualidades_responsable (responsable_id, periodo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS recibos (
  mensualidad_id INT PRIMARY KEY,
  folio VARCHAR(120) NOT NULL UNIQUE,
  pagado_en VARCHAR(30) NOT NULL,
  referencia VARCHAR(120) NULL,
  CONSTRAINT fk_recibo_mens FOREIGN KEY (mensualidad_id) REFERENCES mensualidades(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE OR REPLACE VIEW estado_mensualidades AS
SELECT m.id, m.estudiante_id, m.responsable_id, m.periodo, m.vence_el, m.monto_centimos,
  r.folio, r.pagado_en,
  CASE
    WHEN r.mensualidad_id IS NOT NULL THEN 'pagado'
    WHEN m.vence_el < DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 6 HOUR, '%Y-%m-%d') THEN 'moroso'
    ELSE 'pendiente'
  END AS estado
FROM mensualidades m
LEFT JOIN recibos r ON r.mensualidad_id = m.id;

CREATE TABLE IF NOT EXISTS integraciones_api (
  codigo VARCHAR(64) PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  habilitada TINYINT NOT NULL DEFAULT 0,
  timeout_ms INT NOT NULL,
  CONSTRAINT chk_int_hab CHECK (habilitada IN (0, 1)),
  CONSTRAINT chk_int_to CHECK (timeout_ms > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ejecuciones_integracion (
  id INT AUTO_INCREMENT PRIMARY KEY,
  integracion VARCHAR(64) NOT NULL,
  operacion VARCHAR(64) NOT NULL,
  iniciado_en VARCHAR(30) NOT NULL,
  duracion_ms INT NULL,
  estado VARCHAR(20) NOT NULL,
  codigo_error VARCHAR(64) NULL,
  CONSTRAINT chk_eji_dur CHECK (duracion_ms IS NULL OR duracion_ms >= 0),
  CONSTRAINT chk_eji_est CHECK (estado IN ('ok', 'error', 'timeout')),
  CONSTRAINT fk_eji_int FOREIGN KEY (integracion) REFERENCES integraciones_api(codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tipos_cambio (
  fecha CHAR(10) PRIMARY KEY,
  compra_millonimos INT NOT NULL,
  venta_millonimos INT NOT NULL,
  consultado_en VARCHAR(30) NOT NULL,
  CONSTRAINT chk_tc_fecha CHECK (fecha REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT chk_tc_compra CHECK (compra_millonimos > 0),
  CONSTRAINT chk_tc_venta CHECK (venta_millonimos >= compra_millonimos)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasas_referencia (
  fecha CHAR(10) PRIMARY KEY,
  tasa_millonimos INT NOT NULL,
  consultado_en VARCHAR(30) NOT NULL,
  CONSTRAINT chk_tr_fecha CHECK (fecha REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  CONSTRAINT chk_tr_tasa CHECK (tasa_millonimos > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS validaciones_tributarias (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  origen VARCHAR(20) NOT NULL,
  resultado VARCHAR(32) NOT NULL,
  nombre_verificado VARCHAR(255) NULL,
  situacion VARCHAR(255) NULL,
  revisado_por INT NULL,
  verificado_en VARCHAR(30) NOT NULL,
  CONSTRAINT chk_vt_origen CHECK (origen IN ('hacienda', 'manual')),
  CONSTRAINT chk_vt_res CHECK (resultado IN ('verificado', 'no_encontrado', 'no_disponible')),
  CONSTRAINT chk_vt_rev CHECK ((origen = 'manual') = (revisado_por IS NOT NULL)),
  CONSTRAINT fk_vt_usr FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  CONSTRAINT fk_vt_rev FOREIGN KEY (revisado_por) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agentes_ia (
  codigo VARCHAR(64) PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL UNIQUE,
  version_esquema VARCHAR(32) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS agente_rol (
  agente VARCHAR(64) NOT NULL,
  rol VARCHAR(32) NOT NULL,
  PRIMARY KEY (agente, rol),
  CONSTRAINT fk_ar_agente FOREIGN KEY (agente) REFERENCES agentes_ia(codigo),
  CONSTRAINT fk_ar_rol FOREIGN KEY (rol) REFERENCES roles(codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ejecuciones_ia (
  id INT AUTO_INCREMENT PRIMARY KEY,
  agente VARCHAR(64) NOT NULL,
  solicitante_id INT NULL,
  version_esquema VARCHAR(32) NOT NULL,
  modelo VARCHAR(120) NULL,
  iniciado_en VARCHAR(30) NOT NULL,
  duracion_ms INT NULL,
  estado VARCHAR(20) NOT NULL,
  salida_anonimizada TEXT NULL,
  CONSTRAINT chk_ejia_dur CHECK (duracion_ms IS NULL OR duracion_ms >= 0),
  CONSTRAINT chk_ejia_est CHECK (estado IN ('ok', 'degradado', 'error')),
  CONSTRAINT fk_ejia_ag FOREIGN KEY (agente) REFERENCES agentes_ia(codigo),
  CONSTRAINT fk_ejia_usr FOREIGN KEY (solicitante_id) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documentos_rag (
  id INT AUTO_INCREMENT PRIMARY KEY,
  titulo VARCHAR(120) NOT NULL,
  emisor VARCHAR(120) NOT NULL,
  version VARCHAR(120) NOT NULL,
  fuente_url VARCHAR(512) NULL,
  publicado_el CHAR(10) NULL,
  CONSTRAINT chk_rag_fecha CHECK (publicado_el IS NULL OR publicado_el REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  UNIQUE KEY ux_doc_rag (emisor, titulo, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fragmentos_rag (
  documento_id INT NOT NULL,
  orden INT NOT NULL,
  localizador VARCHAR(120) NULL,
  contenido TEXT NOT NULL,
  PRIMARY KEY (documento_id, orden),
  CONSTRAINT chk_frag_orden CHECK (orden > 0),
  CONSTRAINT fk_frag_doc FOREIGN KEY (documento_id) REFERENCES documentos_rag(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS citas_ia (
  ejecucion_id INT NOT NULL,
  documento_id INT NOT NULL,
  orden_fragmento INT NOT NULL,
  PRIMARY KEY (ejecucion_id, documento_id, orden_fragmento),
  CONSTRAINT fk_cita_ej FOREIGN KEY (ejecucion_id) REFERENCES ejecuciones_ia(id),
  CONSTRAINT fk_cita_frag FOREIGN KEY (documento_id, orden_fragmento) REFERENCES fragmentos_rag(documento_id, orden)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS solicitudes_baja (
  id INT AUTO_INCREMENT PRIMARY KEY,
  titular_id INT NOT NULL,
  tipo VARCHAR(20) NOT NULL,
  solicitada_en VARCHAR(30) NOT NULL,
  reautenticado_en VARCHAR(30) NOT NULL,
  estado VARCHAR(20) NOT NULL,
  resolver_antes_de VARCHAR(30) NULL,
  ejecutar_desde VARCHAR(30) NULL,
  resuelta_en VARCHAR(30) NULL,
  notificada_en VARCHAR(30) NULL,
  supresion_abierta TINYINT GENERATED ALWAYS AS (
    IF(tipo = 'supresion' AND estado IN ('recibida', 'en_revision', 'programada'), 1, NULL)
  ) VIRTUAL,
  CONSTRAINT chk_sol_tipo CHECK (tipo IN ('acceso', 'rectificacion', 'supresion', 'oposicion')),
  CONSTRAINT chk_sol_reauth CHECK (reautenticado_en <= solicitada_en),
  CONSTRAINT chk_sol_estado CHECK (estado IN ('recibida', 'en_revision', 'programada', 'resuelta', 'rechazada')),
  CONSTRAINT chk_sol_resuelta CHECK (resuelta_en IS NULL OR resuelta_en >= solicitada_en),
  CONSTRAINT chk_sol_notif CHECK (notificada_en IS NULL OR (resuelta_en IS NOT NULL AND notificada_en >= resuelta_en)),
  CONSTRAINT chk_sol_res_est CHECK ((resuelta_en IS NOT NULL) = (estado IN ('resuelta', 'rechazada'))),
  UNIQUE KEY ux_supresion_abierta (titular_id, supresion_abierta),
  CONSTRAINT fk_sol_usr FOREIGN KEY (titular_id) REFERENCES usuarios(id),
  INDEX ix_solicitudes_programadas (estado, ejecutar_desde)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comprobantes_baja (
  token_hash CHAR(64) PRIMARY KEY,
  solicitud_id INT NOT NULL UNIQUE,
  CONSTRAINT chk_comp_hash CHECK (CHAR_LENGTH(token_hash) = 64),
  CONSTRAINT fk_comp_sol FOREIGN KEY (solicitud_id) REFERENCES solicitudes_baja(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS correos_baja (
  solicitud_id INT PRIMARY KEY,
  contacto_cifrado TEXT NOT NULL,
  vence_en BIGINT NOT NULL,
  procesar_desde BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT fk_cb_sol FOREIGN KEY (solicitud_id) REFERENCES solicitudes_baja(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS retenciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  solicitud_id INT NOT NULL,
  categoria VARCHAR(64) NOT NULL,
  fundamento TEXT NOT NULL,
  conservar_hasta CHAR(10) NOT NULL,
  CONSTRAINT chk_ret_fecha CHECK (conservar_hasta REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  UNIQUE KEY ux_retencion_cat (solicitud_id, categoria),
  CONSTRAINT fk_ret_sol FOREIGN KEY (solicitud_id) REFERENCES solicitudes_baja(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bitacoras (
  id INT AUTO_INCREMENT PRIMARY KEY,
  actor_id INT NULL,
  accion VARCHAR(64) NOT NULL,
  recurso VARCHAR(64) NOT NULL,
  recurso_id VARCHAR(120) NULL,
  resultado VARCHAR(32) NOT NULL,
  ocurrido_en VARCHAR(30) NOT NULL DEFAULT (CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
  CONSTRAINT fk_bit_actor FOREIGN KEY (actor_id) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notificaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  destinatario_id INT NOT NULL,
  abordaje_id INT NULL,
  solicitud_id INT NULL,
  clave_idempotencia VARCHAR(191) NOT NULL UNIQUE,
  tipo VARCHAR(64) NOT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
  intentos INT NOT NULL DEFAULT 0,
  creado_en VARCHAR(30) NOT NULL DEFAULT (CONCAT(LEFT(DATE_FORMAT(UTC_TIMESTAMP(3), '%Y-%m-%dT%H:%i:%s.%f'), 23), 'Z')),
  enviado_en VARCHAR(30) NULL,
  CONSTRAINT chk_not_estado CHECK (estado IN ('pendiente', 'enviada', 'fallida')),
  CONSTRAINT chk_not_intentos CHECK (intentos >= 0),
  CONSTRAINT chk_not_env CHECK (enviado_en IS NULL OR enviado_en >= creado_en),
  CONSTRAINT chk_not_ref CHECK (abordaje_id IS NULL OR solicitud_id IS NULL),
  CONSTRAINT chk_not_est_env CHECK ((enviado_en IS NOT NULL) = (estado = 'enviada')),
  CONSTRAINT fk_not_dest FOREIGN KEY (destinatario_id) REFERENCES usuarios(id),
  CONSTRAINT fk_not_ab FOREIGN KEY (abordaje_id) REFERENCES abordajes(id),
  CONSTRAINT fk_not_sol FOREIGN KEY (solicitud_id) REFERENCES solicitudes_baja(id),
  INDEX ix_notificaciones_estado (estado, creado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
