PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY,
  nombre TEXT,
  correo TEXT COLLATE NOCASE UNIQUE,
  cedula TEXT UNIQUE CHECK (cedula GLOB '[1-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  clave_hash TEXT CHECK (clave_hash GLOB '$2[aby]$[0-9][0-9]$*' AND length(clave_hash)=60
    AND CAST(substr(clave_hash,5,2) AS INTEGER) BETWEEN 12 AND 31),
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','activo','anonimizado')),
  creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (estado <> 'activo' OR (nombre IS NOT NULL AND correo IS NOT NULL AND clave_hash IS NOT NULL)),
  CHECK (estado <> 'anonimizado' OR coalesce(nombre,correo,cedula,clave_hash) IS NULL)
) STRICT;

CREATE TABLE roles (
  codigo TEXT PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE usuario_rol (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  rol TEXT NOT NULL REFERENCES roles(codigo),
  PRIMARY KEY (usuario_id, rol)
) STRICT;

CREATE TABLE sesiones (
  jti TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  emitido_en INTEGER NOT NULL,
  vence_en INTEGER GENERATED ALWAYS AS (emitido_en + 1800) VIRTUAL,
  revocado_en INTEGER CHECK (revocado_en >= emitido_en)
) STRICT;

CREATE TABLE recuperaciones (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  emitido_en INTEGER NOT NULL,
  vence_en INTEGER GENERATED ALWAYS AS (emitido_en + 900) VIRTUAL,
  usado_en INTEGER CHECK (usado_en >= emitido_en AND usado_en < vence_en)
) STRICT;

CREATE TABLE politicas (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('privacidad','terminos')),
  version TEXT NOT NULL,
  contenido TEXT NOT NULL,
  publicada_en TEXT,
  UNIQUE (tipo, version)
) STRICT;

CREATE TABLE consentimientos (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  politica_id INTEGER NOT NULL REFERENCES politicas(id),
  aceptado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (usuario_id, politica_id)
) STRICT;

CREATE TABLE instituciones (
  id INTEGER PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL
) STRICT;

CREATE TABLE microbuses (
  id INTEGER PRIMARY KEY,
  placa TEXT NOT NULL COLLATE NOCASE UNIQUE,
  capacidad_max INTEGER NOT NULL CHECK (capacidad_max BETWEEN 1 AND 50),
  chofer_id INTEGER NOT NULL REFERENCES usuarios(id)
) STRICT;

CREATE TABLE rutas (
  id INTEGER PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  nombre TEXT NOT NULL,
  jornada TEXT NOT NULL CHECK (jornada IN ('manana','tarde')),
  microbus_id INTEGER NOT NULL REFERENCES microbuses(id)
) STRICT;

CREATE TABLE paradas (
  ruta_id INTEGER NOT NULL REFERENCES rutas(id),
  orden INTEGER NOT NULL CHECK (orden > 0),
  nombre TEXT NOT NULL,
  latitud REAL CHECK (latitud BETWEEN -90 AND 90),
  longitud REAL CHECK (longitud BETWEEN -180 AND 180),
  CHECK ((latitud IS NULL) = (longitud IS NULL)),
  PRIMARY KEY (ruta_id, orden)
) STRICT;

CREATE TABLE estudiantes (
  id INTEGER PRIMARY KEY,
  nombre TEXT,
  encargado_id INTEGER REFERENCES usuarios(id),
  institucion_id INTEGER REFERENCES instituciones(id),
  anonimizado_en TEXT,
  CHECK ((anonimizado_en IS NULL AND nombre IS NOT NULL AND encargado_id IS NOT NULL AND institucion_id IS NOT NULL)
    OR (anonimizado_en IS NOT NULL AND coalesce(nombre,encargado_id,institucion_id) IS NULL))
) STRICT;

CREATE TABLE asignaciones (
  ruta_id INTEGER NOT NULL,
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id),
  orden_parada INTEGER NOT NULL,
  FOREIGN KEY (ruta_id, orden_parada) REFERENCES paradas(ruta_id, orden),
  PRIMARY KEY (ruta_id, estudiante_id)
) STRICT;

CREATE TABLE recorridos (
  id INTEGER PRIMARY KEY,
  ruta_id INTEGER NOT NULL REFERENCES rutas(id),
  microbus_id INTEGER NOT NULL REFERENCES microbuses(id),
  operador_id INTEGER NOT NULL REFERENCES usuarios(id),
  fecha TEXT NOT NULL CHECK (date(fecha) IS fecha),
  inicio_en TEXT,
  cierre_en TEXT CHECK (cierre_en IS NULL OR (inicio_en IS NOT NULL AND cierre_en >= inicio_en)),
  UNIQUE (ruta_id, fecha)
) STRICT;

CREATE TABLE pasajeros_recorrido (
  recorrido_id INTEGER NOT NULL REFERENCES recorridos(id),
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id),
  orden_programado INTEGER NOT NULL CHECK (orden_programado > 0),
  PRIMARY KEY (recorrido_id, estudiante_id)
) STRICT;

CREATE TABLE ausencias (
  ruta_id INTEGER NOT NULL REFERENCES rutas(id),
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id),
  fecha TEXT NOT NULL CHECK (date(fecha) IS fecha),
  avisado_por INTEGER REFERENCES usuarios(id),
  avisado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  cancelado_en TEXT CHECK (cancelado_en >= avisado_en),
  PRIMARY KEY (ruta_id, estudiante_id, fecha)
) STRICT;

CREATE TABLE abordajes (
  id INTEGER PRIMARY KEY,
  recorrido_id INTEGER NOT NULL,
  estudiante_id INTEGER NOT NULL,
  etapa TEXT NOT NULL CHECK (etapa IN ('casa','centro_educativo','regreso','entrega_regreso')),
  resultado TEXT NOT NULL CHECK (resultado IN ('confirmado','no_abordo')),
  ocurrido_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  registrado_por INTEGER NOT NULL REFERENCES usuarios(id),
  CHECK (resultado='confirmado' OR etapa IN ('casa','regreso')),
  UNIQUE (recorrido_id, estudiante_id, etapa),
  FOREIGN KEY (recorrido_id, estudiante_id) REFERENCES pasajeros_recorrido(recorrido_id, estudiante_id)
) STRICT;

CREATE TABLE ubicaciones_recorrido (
  recorrido_id INTEGER NOT NULL REFERENCES recorridos(id),
  capturado_en TEXT NOT NULL,
  latitud REAL NOT NULL CHECK (latitud BETWEEN -90 AND 90),
  longitud REAL NOT NULL CHECK (longitud BETWEEN -180 AND 180),
  PRIMARY KEY (recorrido_id, capturado_en)
) STRICT;

CREATE TABLE custodia_pines (
  id INTEGER PRIMARY KEY,
  recorrido_id INTEGER NOT NULL,
  estudiante_id INTEGER NOT NULL,
  encargado_id INTEGER NOT NULL REFERENCES usuarios(id),
  pin_hmac TEXT NOT NULL CHECK (length(pin_hmac)=64 AND pin_hmac NOT GLOB '*[^0-9a-f]*'),
  emitido_en INTEGER NOT NULL,
  vence_en INTEGER NOT NULL CHECK (vence_en > emitido_en),
  usado_en INTEGER CHECK (usado_en >= emitido_en AND usado_en < vence_en),
  revocado_en INTEGER CHECK (revocado_en >= emitido_en),
  intentos_fallidos INTEGER NOT NULL DEFAULT 0 CHECK (intentos_fallidos >= 0),
  CHECK (usado_en IS NULL OR revocado_en IS NULL),
  FOREIGN KEY (recorrido_id, estudiante_id) REFERENCES pasajeros_recorrido(recorrido_id, estudiante_id)
) STRICT;

CREATE UNIQUE INDEX ux_pin_pendiente ON custodia_pines(recorrido_id, estudiante_id)
  WHERE usado_en IS NULL AND revocado_en IS NULL;

CREATE TABLE mensualidades (
  id INTEGER PRIMARY KEY,
  estudiante_id INTEGER NOT NULL REFERENCES estudiantes(id),
  responsable_id INTEGER NOT NULL REFERENCES usuarios(id),
  periodo TEXT NOT NULL CHECK (date(periodo) IS periodo AND substr(periodo,9,2)='01'),
  vence_el TEXT NOT NULL CHECK (date(vence_el) IS vence_el),
  monto_centimos INTEGER NOT NULL CHECK (monto_centimos > 0),
  UNIQUE (estudiante_id, periodo)
) STRICT;

CREATE TABLE recibos (
  mensualidad_id INTEGER PRIMARY KEY REFERENCES mensualidades(id),
  folio TEXT NOT NULL UNIQUE,
  pagado_en TEXT NOT NULL,
  referencia TEXT
) STRICT;

CREATE VIEW estado_mensualidades AS
SELECT m.*, r.folio, r.pagado_en,
  CASE WHEN r.mensualidad_id IS NOT NULL THEN 'pagado'
       WHEN m.vence_el < date('now','-6 hours') THEN 'moroso'
       ELSE 'pendiente' END AS estado
FROM mensualidades m LEFT JOIN recibos r ON r.mensualidad_id=m.id;

CREATE TABLE integraciones_api (
  codigo TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  habilitada INTEGER NOT NULL DEFAULT 0 CHECK (habilitada IN (0,1)),
  timeout_ms INTEGER NOT NULL CHECK (timeout_ms > 0)
) STRICT;

CREATE TABLE ejecuciones_integracion (
  id INTEGER PRIMARY KEY,
  integracion TEXT NOT NULL REFERENCES integraciones_api(codigo),
  operacion TEXT NOT NULL,
  iniciado_en TEXT NOT NULL,
  duracion_ms INTEGER CHECK (duracion_ms >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('ok','error','timeout')),
  codigo_error TEXT
) STRICT;

CREATE TABLE tipos_cambio (
  fecha TEXT PRIMARY KEY CHECK (date(fecha) IS fecha),
  compra_millonimos INTEGER NOT NULL CHECK (compra_millonimos > 0),
  venta_millonimos INTEGER NOT NULL CHECK (venta_millonimos >= compra_millonimos),
  consultado_en TEXT NOT NULL
) STRICT;

CREATE TABLE validaciones_tributarias (
  id INTEGER PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  origen TEXT NOT NULL CHECK (origen IN ('hacienda','manual')),
  resultado TEXT NOT NULL CHECK (resultado IN ('verificado','no_encontrado','no_disponible')),
  nombre_verificado TEXT,
  situacion TEXT,
  revisado_por INTEGER REFERENCES usuarios(id),
  verificado_en TEXT NOT NULL,
  CHECK ((origen='manual') = (revisado_por IS NOT NULL))
) STRICT;

CREATE TABLE agentes_ia (
  codigo TEXT PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  version_esquema TEXT NOT NULL
) STRICT;

CREATE TABLE agente_rol (
  agente TEXT NOT NULL REFERENCES agentes_ia(codigo),
  rol TEXT NOT NULL REFERENCES roles(codigo),
  PRIMARY KEY (agente, rol)
) STRICT;

CREATE TABLE ejecuciones_ia (
  id INTEGER PRIMARY KEY,
  agente TEXT NOT NULL REFERENCES agentes_ia(codigo),
  solicitante_id INTEGER REFERENCES usuarios(id),
  version_esquema TEXT NOT NULL,
  modelo TEXT,
  iniciado_en TEXT NOT NULL,
  duracion_ms INTEGER CHECK (duracion_ms >= 0),
  estado TEXT NOT NULL CHECK (estado IN ('ok','degradado','error')),
  salida_anonimizada TEXT CHECK (salida_anonimizada IS NULL OR json_type(salida_anonimizada)='object')
) STRICT;

CREATE TABLE documentos_rag (
  id INTEGER PRIMARY KEY,
  titulo TEXT NOT NULL,
  emisor TEXT NOT NULL,
  version TEXT NOT NULL,
  fuente_url TEXT,
  publicado_el TEXT CHECK (date(publicado_el) IS publicado_el),
  UNIQUE (emisor,titulo,version)
) STRICT;

CREATE TABLE fragmentos_rag (
  documento_id INTEGER NOT NULL REFERENCES documentos_rag(id),
  orden INTEGER NOT NULL CHECK (orden > 0),
  localizador TEXT,
  contenido TEXT NOT NULL,
  PRIMARY KEY (documento_id, orden)
) STRICT;

CREATE TABLE citas_ia (
  ejecucion_id INTEGER NOT NULL REFERENCES ejecuciones_ia(id),
  documento_id INTEGER NOT NULL,
  orden_fragmento INTEGER NOT NULL,
  PRIMARY KEY (ejecucion_id, documento_id, orden_fragmento),
  FOREIGN KEY (documento_id, orden_fragmento) REFERENCES fragmentos_rag(documento_id, orden)
) STRICT;

CREATE TABLE solicitudes_baja (
  id INTEGER PRIMARY KEY,
  titular_id INTEGER NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('acceso','rectificacion','supresion','oposicion')),
  solicitada_en TEXT NOT NULL,
  reautenticado_en TEXT NOT NULL CHECK (reautenticado_en <= solicitada_en),
  estado TEXT NOT NULL CHECK (estado IN ('recibida','en_revision','programada','resuelta','rechazada')),
  resolver_antes_de TEXT,
  ejecutar_desde TEXT,
  resuelta_en TEXT CHECK (resuelta_en >= solicitada_en),
  notificada_en TEXT CHECK (notificada_en IS NULL OR (resuelta_en IS NOT NULL AND notificada_en >= resuelta_en)),
  CHECK ((resuelta_en IS NOT NULL) = (estado IN ('resuelta','rechazada')))
) STRICT;

CREATE TABLE retenciones (
  id INTEGER PRIMARY KEY,
  solicitud_id INTEGER NOT NULL REFERENCES solicitudes_baja(id),
  categoria TEXT NOT NULL,
  fundamento TEXT NOT NULL,
  conservar_hasta TEXT NOT NULL CHECK (date(conservar_hasta) IS conservar_hasta),
  UNIQUE (solicitud_id,categoria)
) STRICT;

CREATE TABLE bitacoras (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER REFERENCES usuarios(id),
  accion TEXT NOT NULL,
  recurso TEXT NOT NULL,
  recurso_id TEXT,
  resultado TEXT NOT NULL,
  ocurrido_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE notificaciones (
  id INTEGER PRIMARY KEY,
  destinatario_id INTEGER NOT NULL REFERENCES usuarios(id),
  abordaje_id INTEGER REFERENCES abordajes(id),
  solicitud_id INTEGER REFERENCES solicitudes_baja(id),
  clave_idempotencia TEXT NOT NULL UNIQUE,
  tipo TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','enviada','fallida')),
  intentos INTEGER NOT NULL DEFAULT 0 CHECK (intentos >= 0),
  creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  enviado_en TEXT CHECK (enviado_en >= creado_en),
  CHECK (abordaje_id IS NULL OR solicitud_id IS NULL),
  CHECK ((enviado_en IS NOT NULL) = (estado='enviada'))
) STRICT;

CREATE INDEX ix_estudiantes_encargado ON estudiantes(encargado_id);
CREATE INDEX ix_asignaciones_estudiante ON asignaciones(estudiante_id);
CREATE INDEX ix_rutas_microbus ON rutas(microbus_id);
CREATE INDEX ix_recorridos_fecha ON recorridos(fecha,operador_id);
CREATE INDEX ix_ausencias_fecha ON ausencias(fecha,ruta_id);
CREATE INDEX ix_mensualidades_responsable ON mensualidades(responsable_id,periodo);
CREATE INDEX ix_sesiones_usuario ON sesiones(usuario_id);
CREATE INDEX ix_recuperaciones_usuario ON recuperaciones(usuario_id);
CREATE INDEX ix_notificaciones_estado ON notificaciones(estado,creado_en);
CREATE INDEX ix_solicitudes_programadas ON solicitudes_baja(estado,ejecutar_desde);

CREATE TRIGGER asignacion_capacidad_alta BEFORE INSERT ON asignaciones
WHEN (SELECT count(*) FROM asignaciones WHERE ruta_id=NEW.ruta_id) >=
     (SELECT m.capacidad_max FROM rutas r JOIN microbuses m ON m.id=r.microbus_id WHERE r.id=NEW.ruta_id)
BEGIN SELECT RAISE(ABORT,'La ruta alcanzó la capacidad del microbús'); END;

CREATE TRIGGER asignacion_capacidad_cambio BEFORE UPDATE OF ruta_id ON asignaciones
WHEN NEW.ruta_id<>OLD.ruta_id AND (SELECT count(*) FROM asignaciones WHERE ruta_id=NEW.ruta_id) >=
     (SELECT m.capacidad_max FROM rutas r JOIN microbuses m ON m.id=r.microbus_id WHERE r.id=NEW.ruta_id)
BEGIN SELECT RAISE(ABORT,'La ruta alcanzó la capacidad del microbús'); END;

CREATE TRIGGER ruta_capacidad_cambio BEFORE UPDATE OF microbus_id ON rutas
WHEN (SELECT count(*) FROM asignaciones WHERE ruta_id=OLD.id) >
     (SELECT capacidad_max FROM microbuses WHERE id=NEW.microbus_id)
BEGIN SELECT RAISE(ABORT,'El microbús no tiene cupo para la ruta'); END;

CREATE TRIGGER microbus_capacidad_cambio BEFORE UPDATE OF capacidad_max ON microbuses
WHEN EXISTS (SELECT 1 FROM rutas r JOIN asignaciones a ON a.ruta_id=r.id
             WHERE r.microbus_id=OLD.id GROUP BY r.id HAVING count(*)>NEW.capacidad_max)
  OR EXISTS (SELECT 1 FROM recorridos r JOIN pasajeros_recorrido p ON p.recorrido_id=r.id
             WHERE r.microbus_id=OLD.id AND r.cierre_en IS NULL
             GROUP BY r.id HAVING count(*)>NEW.capacidad_max)
BEGIN SELECT RAISE(ABORT,'La capacidad es inferior al cupo asignado'); END;

CREATE TRIGGER pasajero_capacidad_alta BEFORE INSERT ON pasajeros_recorrido
WHEN (SELECT count(*) FROM pasajeros_recorrido WHERE recorrido_id=NEW.recorrido_id) >=
     (SELECT m.capacidad_max FROM recorridos r JOIN microbuses m ON m.id=r.microbus_id WHERE r.id=NEW.recorrido_id)
BEGIN SELECT RAISE(ABORT,'El recorrido alcanzó la capacidad del microbús'); END;

CREATE TRIGGER pasajero_recorrido_fijo BEFORE UPDATE OF recorrido_id ON pasajeros_recorrido
WHEN NEW.recorrido_id<>OLD.recorrido_id
BEGIN SELECT RAISE(ABORT,'El pasajero pertenece al recorrido original'); END;

CREATE TRIGGER recorrido_capacidad_cambio BEFORE UPDATE OF microbus_id ON recorridos
WHEN (SELECT count(*) FROM pasajeros_recorrido WHERE recorrido_id=OLD.id) >
     (SELECT capacidad_max FROM microbuses WHERE id=NEW.microbus_id)
BEGIN SELECT RAISE(ABORT,'El microbús no tiene cupo para el recorrido'); END;

CREATE TRIGGER politica_publicada_inmutable BEFORE UPDATE ON politicas
WHEN OLD.publicada_en IS NOT NULL
BEGIN SELECT RAISE(ABORT,'Una política publicada requiere una nueva versión'); END;

CREATE TRIGGER consentimiento_publicado BEFORE INSERT ON consentimientos
WHEN NOT EXISTS (SELECT 1 FROM politicas WHERE id=NEW.politica_id AND publicada_en<=NEW.aceptado_en)
BEGIN SELECT RAISE(ABORT,'La política todavía no está publicada'); END;

COMMIT;
