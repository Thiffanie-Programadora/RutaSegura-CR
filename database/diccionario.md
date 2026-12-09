# Diccionario de datos

Los instantes de texto (`VARCHAR(30)`) se escriben en ISO 8601 UTC con milisegundos y sufijo Z. Los instantes numéricos (`BIGINT`) de sesiones, recuperaciones y PIN se guardan en segundos Unix (y milisegundos en `correos_baja`). Las fechas sin hora (`CHAR(10)`) usan AAAA-MM-DD en Costa Rica. Los intervalos de integración se miden en milisegundos.

PK indica clave primaria. FK indica clave foránea y UQ indica unicidad. La numeración de PK y FK distingue componentes de una clave compuesta. El esquema oficial en **MySQL 8.0** (`InnoDB`, `utf8mb4_unicode_ci`), restricciones `CHECK`, columnas virtuales y disparadores se especifican en [001-schema.sql](migrations/001-schema.sql), [002-triggers.sql](migrations/002-triggers.sql) y [003-datos-iniciales.sql](migrations/003-datos-iniciales.sql).

## usuarios

Identidad y credenciales del operador o familiar. La cédula nacional permite nueve dígitos. Los campos personales admiten NULL tras la baja.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| nombre | TEXT | Sí | — |
| correo | TEXT | Sí | UQ (correo) |
| cedula | TEXT | Sí | UQ (cedula) |
| clave_hash | TEXT | Sí | — |
| estado | TEXT | No | Inicial: 'pendiente' |
| creado_en | TEXT | No | Inicial: strftime('%Y-%m-%dT%H:%M:%fZ','now') |

## roles

Catálogo RBAC de cuatro roles.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| codigo | TEXT | No | PK 1 |
| nombre | TEXT | No | UQ (nombre) |

## usuario_rol

Roles concedidos a una cuenta.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| usuario_id | INTEGER | No | PK 1 — FK 2 → usuarios.id |
| rol | TEXT | No | PK 2 — FK 1 → roles.codigo |

## sesiones

JTI de JWT y revocación. La vigencia calculada es de 1 800 segundos.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| jti | TEXT | No | PK 1 |
| usuario_id | INTEGER | No | FK 1 → usuarios.id |
| emitido_en | INTEGER | No | — |
| vence_en | INTEGER | No | Calculado a partir de emitido_en |
| revocado_en | INTEGER | Sí | — |

## recuperaciones

Digest SHA-256 de un token aleatorio de un solo uso. Vigencia calculada de 900 segundos.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| token_hash | TEXT | No | PK 1 |
| usuario_id | INTEGER | No | FK 1 → usuarios.id |
| emitido_en | INTEGER | No | — |
| vence_en | INTEGER | No | Calculado a partir de emitido_en |
| usado_en | INTEGER | Sí | — |

## politicas

Versiones de privacidad y términos. Publicada la versión, el SQL impide modificarla.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| tipo | TEXT | No | UQ (tipo, version) |
| version | TEXT | No | UQ (tipo, version) |
| contenido | TEXT | No | — |
| publicada_en | TEXT | Sí | — |

## consentimientos

Evidencia de aceptación explícita por usuario y versión publicada.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| usuario_id | INTEGER | No | PK 1 — FK 2 → usuarios.id |
| politica_id | INTEGER | No | PK 2 — FK 1 → politicas.id |
| aceptado_en | TEXT | No | Inicial: strftime('%Y-%m-%dT%H:%M:%fZ','now') |

## instituciones

Catálogo de centros educativos.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| codigo | TEXT | No | UQ (codigo) |
| nombre | TEXT | No | — |

## microbuses

Vehículo, placa única y chofer titular. Cupo de 1 a 50.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| placa | TEXT | No | UQ (placa) |
| capacidad_max | INTEGER | No | — |
| chofer_id | INTEGER | No | FK 1 → usuarios.id |

## rutas

Ruta de mañana o tarde y unidad habitual.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| codigo | TEXT | No | UQ (codigo) |
| nombre | TEXT | No | — |
| jornada | TEXT | No | — |
| microbus_id | INTEGER | No | FK 1 → microbuses.id |

## paradas

Posición de una parada dentro de su ruta y coordenadas opcionales en grados decimales.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| ruta_id | INTEGER | No | PK 1 — FK 1 → rutas.id |
| orden | INTEGER | No | PK 2 |
| nombre | TEXT | No | — |
| latitud | REAL | Sí | — |
| longitud | REAL | Sí | — |

## estudiantes

Identidad, encargado e institución. La baja puede desvincular los datos identificadores.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| nombre | TEXT | Sí | — |
| encargado_id | INTEGER | Sí | FK 2 → usuarios.id |
| institucion_id | INTEGER | Sí | FK 1 → instituciones.id |
| anonimizado_en | TEXT | Sí | — |

## asignaciones

Inscripción de un estudiante en una ruta y parada de esa ruta.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| ruta_id | INTEGER | No | PK 1 — FK 1 → paradas.ruta_id |
| estudiante_id | INTEGER | No | PK 2 — FK 2 → estudiantes.id |
| orden_parada | INTEGER | No | FK 1 → paradas.orden |

## recorridos

Viaje de una ruta en una fecha local con unidad y operador efectivos.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| ruta_id | INTEGER | No | FK 3 → rutas.id — UQ (ruta_id, fecha) |
| microbus_id | INTEGER | No | FK 2 → microbuses.id |
| operador_id | INTEGER | No | FK 1 → usuarios.id |
| fecha | TEXT | No | UQ (ruta_id, fecha) |
| inicio_en | TEXT | Sí | — |
| cierre_en | TEXT | Sí | — |

## pasajeros_recorrido

Manifiesto previsto para cada viaje, incluido el orden programado.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| recorrido_id | INTEGER | No | PK 1 — FK 2 → recorridos.id |
| estudiante_id | INTEGER | No | PK 2 — FK 1 → estudiantes.id |
| orden_programado | INTEGER | No | — |

## ausencias

Aviso por estudiante, ruta y fecha local, con cancelación opcional.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| ruta_id | INTEGER | No | PK 1 — FK 3 → rutas.id |
| estudiante_id | INTEGER | No | PK 2 — FK 2 → estudiantes.id |
| fecha | TEXT | No | PK 3 |
| avisado_por | INTEGER | Sí | FK 1 → usuarios.id |
| avisado_en | TEXT | No | Inicial: strftime('%Y-%m-%dT%H:%M:%fZ','now') |
| cancelado_en | TEXT | Sí | — |

## abordajes

Evento único por pasajero y etapa, con resultado, método de verificación, autor y hora efectiva.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| recorrido_id | INTEGER | No | FK 1 → pasajeros_recorrido.recorrido_id — UQ (recorrido_id, estudiante_id, etapa) |
| estudiante_id | INTEGER | No | FK 1 → pasajeros_recorrido.estudiante_id — UQ (recorrido_id, estudiante_id, etapa) |
| etapa | TEXT | No | UQ (recorrido_id, estudiante_id, etapa) |
| resultado | TEXT | No | — |
| ocurrido_en | TEXT | No | Inicial: strftime('%Y-%m-%dT%H:%M:%fZ','now') |
| registrado_por | INTEGER | No | FK 2 → usuarios.id |
| metodo_verificacion | TEXT | No | Inicial: 'manual' — CHECK ('manual', 'facial', 'huella', 'pin') |

## ubicaciones_recorrido

Posiciones del vehículo por viaje e instante de captura en grados decimales.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| recorrido_id | INTEGER | No | PK 1 — FK 1 → recorridos.id |
| capturado_en | TEXT | No | PK 2 |
| latitud | REAL | No | — |
| longitud | REAL | No | — |

## custodia_pines

Emisión y consumo de PIN. Almacena HMAC hexadecimal y contador de intentos.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| recorrido_id | INTEGER | No | FK 1 → pasajeros_recorrido.recorrido_id |
| estudiante_id | INTEGER | No | FK 1 → pasajeros_recorrido.estudiante_id |
| encargado_id | INTEGER | No | FK 2 → usuarios.id |
| pin_hmac | TEXT | No | — |
| emitido_en | INTEGER | No | — |
| vence_en | INTEGER | No | — |
| usado_en | INTEGER | Sí | — |
| revocado_en | INTEGER | Sí | — |
| intentos_fallidos | INTEGER | No | Inicial: 0 |

## mensualidades

Importes en céntimos de colón y responsable al emitir. El periodo comienza el día 01.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| estudiante_id | INTEGER | No | FK 2 → estudiantes.id — UQ (estudiante_id, periodo) |
| responsable_id | INTEGER | No | FK 1 → usuarios.id |
| periodo | TEXT | No | UQ (estudiante_id, periodo) |
| vence_el | TEXT | No | — |
| monto_centimos | INTEGER | No | — |

## recibos

Comprobante de pago completo, con folio único y referencia opcional.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| mensualidad_id | INTEGER | No | PK 1 — FK 1 → mensualidades.id |
| folio | TEXT | No | UQ (folio) |
| pagado_en | TEXT | No | — |
| referencia | TEXT | Sí | — |

## integraciones_api

Habilitación y tiempo máximo de espera para BCCR, Hacienda, IA y SMTP.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| codigo | TEXT | No | PK 1 |
| nombre | TEXT | No | — |
| habilitada | INTEGER | No | Inicial: 0 |
| timeout_ms | INTEGER | No | — |

## ejecuciones_integracion

Resultado técnico, duración y código de error depurado por llamada.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| integracion | TEXT | No | FK 1 → integraciones_api.codigo |
| operacion | TEXT | No | — |
| iniciado_en | TEXT | No | — |
| duracion_ms | INTEGER | Sí | — |
| estado | TEXT | No | — |
| codigo_error | TEXT | Sí | — |

## tipos_cambio

Compra y venta en millonésimas de colón por USD según fecha de vigencia.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| fecha | TEXT | No | PK 1 |
| compra_millonimos | INTEGER | No | — |
| venta_millonimos | INTEGER | No | — |
| consultado_en | TEXT | No | — |

## validaciones_tributarias

Resultado de Hacienda o verificación manual por un operador.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| usuario_id | INTEGER | No | FK 2 → usuarios.id |
| origen | TEXT | No | — |
| resultado | TEXT | No | — |
| nombre_verificado | TEXT | Sí | — |
| situacion | TEXT | Sí | — |
| revisado_por | INTEGER | Sí | FK 1 → usuarios.id |
| verificado_en | TEXT | No | — |

## agentes_ia

Catálogo y versión vigente del esquema de salida de cada agente.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| codigo | TEXT | No | PK 1 |
| nombre | TEXT | No | UQ (nombre) |
| version_esquema | TEXT | No | — |

## agente_rol

Permisos de ejecución por agente y rol.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| agente | TEXT | No | PK 1 — FK 2 → agentes_ia.codigo |
| rol | TEXT | No | PK 2 — FK 1 → roles.codigo |

## ejecuciones_ia

Trazabilidad, versión del contrato utilizado y salida JSON anonimizada opcional.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| agente | TEXT | No | FK 2 → agentes_ia.codigo |
| solicitante_id | INTEGER | Sí | FK 1 → usuarios.id |
| version_esquema | TEXT | No | — |
| modelo | TEXT | Sí | — |
| iniciado_en | TEXT | No | — |
| duracion_ms | INTEGER | Sí | — |
| estado | TEXT | No | — |
| salida_anonimizada | TEXT | Sí | — |

## documentos_rag

Identidad, versión, emisor y procedencia de un documento de referencia.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| titulo | TEXT | No | UQ (emisor, titulo, version) |
| emisor | TEXT | No | UQ (emisor, titulo, version) |
| version | TEXT | No | UQ (emisor, titulo, version) |
| fuente_url | TEXT | Sí | — |
| publicado_el | TEXT | Sí | — |

## fragmentos_rag

Texto recuperable con ubicación dentro de una versión del documento.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| documento_id | INTEGER | No | PK 1 — FK 1 → documentos_rag.id |
| orden | INTEGER | No | PK 2 |
| localizador | TEXT | Sí | — |
| contenido | TEXT | No | — |

## citas_ia

Evidencia documental vinculada a una ejecución de IA.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| ejecucion_id | INTEGER | No | PK 1 — FK 2 → ejecuciones_ia.id |
| documento_id | INTEGER | No | PK 2 — FK 1 → fragmentos_rag.documento_id |
| orden_fragmento | INTEGER | No | PK 3 — FK 1 → fragmentos_rag.orden |

## solicitudes_baja

Expediente de derechos, reautenticación, fechas y resultado.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| titular_id | INTEGER | No | FK 1 → usuarios.id |
| tipo | TEXT | No | — |
| solicitada_en | TEXT | No | — |
| reautenticado_en | TEXT | No | — |
| estado | TEXT | No | — |
| resolver_antes_de | TEXT | Sí | — |
| ejecutar_desde | TEXT | Sí | — |
| resuelta_en | TEXT | Sí | — |
| notificada_en | TEXT | Sí | — |

## retenciones

Fundamento y fecha límite de conservación por expediente y categoría.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| solicitud_id | INTEGER | No | FK 1 → solicitudes_baja.id — UQ (solicitud_id, categoria) |
| categoria | TEXT | No | UQ (solicitud_id, categoria) |
| fundamento | TEXT | No | — |
| conservar_hasta | TEXT | No | — |

## bitacoras

Registro técnico de acción, recurso y resultado. El recurso de texto admite referencias a diferentes entidades.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| actor_id | INTEGER | Sí | FK 1 → usuarios.id |
| accion | TEXT | No | — |
| recurso | TEXT | No | — |
| recurso_id | TEXT | Sí | — |
| resultado | TEXT | No | — |
| ocurrido_en | TEXT | No | Inicial: strftime('%Y-%m-%dT%H:%M:%fZ','now') |

## notificaciones

Cola de envío con reintentos, idempotencia y vínculo opcional a evento o solicitud.

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| id | INTEGER | No | PK 1 |
| destinatario_id | INTEGER | No | FK 3 → usuarios.id |
| abordaje_id | INTEGER | Sí | FK 2 → abordajes.id |
| solicitud_id | INTEGER | Sí | FK 1 → solicitudes_baja.id |
| clave_idempotencia | TEXT | No | UQ (clave_idempotencia) |
| tipo | TEXT | No | — |
| estado | TEXT | No | Inicial: 'pendiente' |
| intentos | INTEGER | No | Inicial: 0 |
| creado_en | TEXT | No | Inicial: strftime('%Y-%m-%dT%H:%M:%fZ','now') |
| enviado_en | TEXT | Sí | — |

## estado_mensualidades

Vista de solo lectura. Devuelve los campos de mensualidades, el folio y el instante de pago cuando existe recibo, y estado con los valores pagado, pendiente o moroso.

## Restricciones operativas

- La capacidad se valida al insertar inscripciones o pasajeros, mover una inscripción, cambiar la unidad de una ruta o recorrido y reducir la capacidad del vehículo.
- Un estudiante solo puede estar inscrito en **un único microbús** (puede compartir ruta de mañana y tarde de esa misma unidad, pero los disparadores de `007-un-microbus-por-estudiante.sql` y la validación del servicio impiden inscribirlo en un segundo transporte distinto).
- El Índice parcial de custodia admite un PIN sin consumir ni revocar por pasajero. Para emitir otro, se revoca primero el anterior, incluso si ya venció.
- La unicidad evita duplicar etapas de abordaje, ausencias por ruta y fecha, cobros por mes y claves de notificación.
- Las fechas de conservación y las aprobaciones dependen del expediente. Las integraciones se configuran sin credenciales en la base.

## tasas_referencia

| Campo | Tipo | Propósito |
| --- | --- | --- |
| fecha | TEXT | PK. Fecha de la tasa publicada en formato ISO. |
| tasa_millonimos | INTEGER | Colones por dólar en millonésimas, como referencia. |
| consultado_en | TEXT | Fecha y hora UTC de la última actualización. |

## comprobantes_baja

| Campo | Tipo | Propósito |
| --- | --- | --- |
| token_hash | TEXT | PK. Hash SHA-256 del comprobante que recibe el titular. |
| solicitud_id | INTEGER | FK única a la solicitud de supresión. |

## correos_baja

| Campo | Tipo | Propósito |
| --- | --- | --- |
| solicitud_id | INTEGER | PK y FK a la solicitud de supresión. |
| contacto_cifrado | TEXT | Destinatario cifrado con AES-256-GCM para la confirmación. |
| vence_en | INTEGER | Vencimiento del contacto temporal, en milisegundos Unix. |
| procesar_desde | INTEGER | Inicio del siguiente intento de entrega, en milisegundos Unix. |

## biometria_estudiantes

Plantillas biométricas opcionales (vector facial matemático o ID de credencial WebAuthn de huella) con consentimiento verificado; nunca almacena fotografías ni imágenes de huellas y se elimina automáticamente al suprimir la cuenta del encargado (`006-biometria-abordaje.sql`).

| Campo | Tipo | Admite NULL | Claves y valor inicial |
| --- | --- | --- | --- |
| estudiante_id | INTEGER | No | PK 1 — FK 1 → estudiantes.id (`ON DELETE CASCADE`) |
| metodo | TEXT | No | PK 2 — CHECK ('facial', 'huella') |
| plantilla_hash | TEXT | No | CHECK (length BETWEEN 16 AND 2048) |
| consentimiento_verificado | INTEGER | No | Inicial: 1 — CHECK (consentimiento_verificado = 1) |
| registrado_por | INTEGER | Sí | FK 2 → usuarios.id |
| registrado_en | TEXT | No | Inicial: strftime('%Y-%m-%dT%H:%M:%fZ','now') |
