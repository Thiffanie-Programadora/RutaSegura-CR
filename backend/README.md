# Backend de RutaSegura CR

Requiere Node.js 24 y npm. Ejecuta estos comandos desde la raíz del repositorio.

```powershell
npm ci --prefix backend
npm --prefix backend start
```

El servidor escucha en 127.0.0.1:3001. Desde otra terminal, consulta la base a través del endpoint.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/health
```

La respuesta 200 indica que Sequelize pudo consultar la tabla de usuarios. Una consulta fallida devuelve 503. Para detener el servidor, pulsa Ctrl+C en la terminal donde lo iniciaste.

Al arrancar, el backend abre o crea `backend/data/rutasegura.sqlite` y aplica las migraciones pendientes en una transacción. También puedes aplicarlas sin iniciar el servidor.

```powershell
npm --prefix backend run db:migrate
```

SQLite registra la versión aplicada en `PRAGMA user_version`. Las bases que ya estaban en la versión 1 conservan sus datos. Para cambiar el esquema, agrega el siguiente archivo numerado en `database/migrations`, por ejemplo `003-cambio.sql`. El backend administra la transacción, así que omite `BEGIN` y `COMMIT` en los archivos de migración.

Los modelos Sequelize se exportan desde `backend/models/index.js`. Usa las migraciones para modificar tablas, índices y disparadores. La vista `EstadoMensualidad` es de solo lectura. Para consultar un registro con clave compuesta, usa `findOne` con todas las columnas de la clave en `where`.

Para cargar los datos sintéticos, ejecuta este comando antes del primer arranque en un archivo nuevo.

```powershell
npm --prefix backend run db:init -- --demo
```

Si ya existe una base inicializada, puedes elegir otro archivo con DATABASE_PATH. Copia backend/.env.example a backend/.env para ajustar PORT o DATABASE_PATH. Las rutas relativas se resuelven desde backend/.

## Autenticación y permisos

Configura JWT_SECRET en backend/.env con un valor aleatorio de al menos 32 bytes. Las instalaciones que utilicen bases nuevas requieren una versión publicada de privacidad y otra de términos antes de admitir registros. Los textos del seed son solo para demostración.

| Método y ruta | Acceso | Comportamiento |
| --- | --- | --- |
| GET /api/auth/politicas | Público | Devuelve el documento vigente de cada tipo y su ID. |
| POST /api/auth/registro | Público | Crea una cuenta de encargado y registra ambas aceptaciones en la misma transacción. |
| POST /api/auth/login | Público | Devuelve un JWT de 30 minutos. |
| GET /api/auth/yo | Sesión vigente | Devuelve el perfil y sus roles actuales. |
| POST /api/auth/logout | Sesión vigente | Revoca ese JWT y responde 204. |
| GET /api/operaciones/resumen | Administrador o Auditor | Devuelve conteos de rutas, microbuses y estudiantes activos. |

El registro recibe nombre, correo, cedula, clave y consentimiento. El campo consentimiento contiene aceptado con valor true, privacidadId y terminosId obtenidos en la consulta de políticas. Si cambia alguna versión, el registro responde 409 para que se revisen los documentos vigentes. El registro público concede el rol encargado. Las cuentas del seed figuran como pendientes y carecen de contraseña.

Para iniciar sesión, envía correo y clave como JSON. En las rutas protegidas, usa el encabezado Authorization con el valor Bearer seguido del token. La API responde 401 para una sesión inválida o vencida y 403 si el rol es insuficiente. La limitación de intentos funciona en memoria por proceso y aplica a registro e inicio de sesión. Ejecuta npm test desde la raíz para validar los flujos HTTP con una base temporal.

## Puesta en marcha de las funciones nuevas

1. Copia `.env.example` a `.env` si aún no tienes uno. Configura `JWT_SECRET`, `CUSTODY_SECRET` y `N8N_API_SECRET` como secretos independientes de al menos 32 bytes. El servidor local escucha en `127.0.0.1`.
2. Ejecuta `npm --prefix backend run db:migrate`. Configura temporalmente `ADMIN_NAME`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` y ejecuta `npm --prefix backend run admin:crear` para crear el primer administrador activo. Retira esas variables después.
3. Ejecuta `npm --prefix backend start`. En una base nueva, inicia sesión como administrador y publica la política y los términos desde la API antes de habilitar el registro público. Usa los [borradores del operador](POLITICAS.md) como punto de partida. Para conceder otro rol, registra la cuenta y actualiza sus roles desde la API de administración.
4. Configura las variables de IA y correo que vayas a utilizar. Importa y configura los [cuatro workflows de n8n](../n8n/README.md).

Ejemplo de solicitud autenticada en PowerShell. Define `$token` con el token obtenido en `POST /api/auth/login`.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/ia -Headers @{ Authorization = "Bearer $token" }
```

El backend consulta los roles actuales en SQLite para cada solicitud autenticada. El JWT incluye únicamente identificadores, roles y los metadatos de la sesión. Los registros demo tienen cuentas pendientes. Para probar con credenciales que elijas, crea el administrador y registra la cuenta familiar de prueba.

## API funcional

Todas las rutas de la tabla llevan el prefijo `/api`. El cuerpo de solicitudes de escritura usa JSON. `/auth/recuperar`, `/auth/restablecer` y `/cuenta/comprobante` son públicos con límite de intentos. Las rutas de automatización usan la credencial independiente de n8n.

| Rutas | Operación y entradas |
| --- | --- |
| POST /auth/recuperar, /auth/restablecer | Solicitar con `correo`. Confirmar con `token` y la nueva `clave` de 12 a 72 bytes. El código vence en 15 minutos y su uso revoca las sesiones de la cuenta. |
| GET /admin/usuarios, PUT /admin/usuarios/:id/roles | Gestión de cuentas y roles. Enviar `roles` como lista. |
| POST /admin/instituciones, /admin/microbuses, /admin/rutas, /admin/estudiantes, /admin/mensualidades, /admin/recibos | Altas con columnas del diccionario. Las cinco primeras rutas aceptan PUT con `/:id`. Los listados operativos existentes se consumen con GET en `/operaciones/admin/{flota,rutas,estudiantes,pagos,integraciones}`. |
| GET/PUT /admin/rutas/:id/paradas, PUT /admin/asignaciones | Consultar y guardar paradas por `orden`, y asignar mediante `ruta_id`, `estudiante_id` y `orden_parada`. |
| GET/POST /operaciones/chofer/recorridos | Listar e iniciar recorrido mediante `rutaId`. Desde `/:id` están disponibles GET `/pasajeros` y POST `/ubicacion`, `/abordajes`, `/custodia` y `/cierre`. |
| GET /operaciones/familia/recorridos, PUT/DELETE /operaciones/familia/ausencias | Seguimiento autorizado y avisos de ausencia con `rutaId`, `estudianteId` y `fecha` ISO. |
| POST /operaciones/familia/recorridos/:id/custodia | Emitir PIN con `estudianteId`. El operador confirma con `estudianteId` y `pin` en su ruta de custodia. |
| GET /integraciones/tipo-cambio, POST /integraciones/tipo-cambio | Leer la referencia USD/CRC disponible. Si falta, consulta Frankfurter. POST fuerza la actualización y exige rol administrador. |
| GET /ia, POST /ia/:codigo | Descubrir agentes y sus campos, y ejecutar un agente autorizado. Enviar `{}` cuando el agente carezca de campos. |
| POST /admin/fuentes-ia, /admin/politicas | Publicar fuentes públicas con `titulo`, `emisor`, `version` y `fragmentos`, o políticas versionadas con `tipo`, `version` y `contenido`. |
| GET /cuenta/notificaciones, /cuenta/solicitudes | Consultar avisos publicados y solicitudes propias. |
| PUT /cuenta/perfil, POST /cuenta/datos | Corregir el nombre con `nombre` y `clave`, o consultar datos propios con `clave`. |
| POST /cuenta/solicitudes, /cuenta/comprobante | Solicitar acceso, rectificación, oposición o supresión con `tipo` y `clave`. Consultar la baja con el `comprobante` entregado al crearla. |
| GET /auditoria/bitacora, /auditoria/solicitudes | Lectura para auditor y administrador. |
| PUT /admin/solicitudes/:id, /admin/solicitudes/:id/retenciones | Revisar, programar o resolver. Para programar, enviar `estado: "programada"` y `ejecutarDesde` con fecha y hora UTC ISO. Para retener, enviar `categoria: "contabilidad"`, `fundamento` y `conservarHasta` ISO. |

## Agentes de IA e integraciones externas

### Agentes de inteligencia artificial (`backend/services/agents.js`)

Todos los agentes usan el modelo configurado en `AI_MODEL` (en la instalación local: **`qwen2.5-1.5b-instruct`** ejecutado mediante **`llama.cpp`** en `http://127.0.0.1:8089/v1/chat/completions`, compatible con salidas JSON estrictas). Cada ejecución valida rol y entradas en el servidor, registra agente, versión de esquema, modelo, duración y estado en `ejecuciones_ia` (y citas en `citas_ia`), y devuelve un objeto JSON con clave `respuesta`.

| Agente | Objetivo | Roles autorizados | Datos de entrada | Resultado esperado | Modelo / proveedor | Medidas de protección de datos personales |
| --- | --- | --- | --- | --- | --- | --- |
| `ruta_optima` | Apoyar al operador en la priorización de paradas y control de cupos disponibles. | `admin`, `chofer` | `pasajeros` (entero 0–200), `capacidad` (entero 1–50), `paradas` (entero 0–200) | Sugerencia operativa breve de capacidad y priorización sin inventar calles ni horarios. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Solo recibe conteos numéricos agregados y cupos libres; nunca recibe nombres, direcciones ni cédulas. |
| `aviso_familia` | Redactar borradores claros de avisos operativos para familias. | `admin`, `chofer` | `evento` (`retraso`, `cambio_parada`, `confirmacion`), `minutos` (entero 0–180) | Borrador breve de aviso para revisión humana antes de publicarlo. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Entradas restringidas a opciones cerradas y minutos; no incluye nombres de estudiantes ni ubicaciones personales. |
| `cobro_amable` | Generar borradores cordiales de recordatorio de mensualidad en colones. | `admin` | `estado` (`pendiente`, `moroso`), `montoCentimos` (entero) | Recordatorio cordial en colones para revisión administrativa. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | No envía nombre del responsable, correo, cédula ni folio; solo estado y monto. |
| `normativa_rag` | Responder preguntas sobre funcionamiento y normativa del portal citando fuentes publicadas. | Todos (`admin`, `chofer`, `encargado`, `auditor`) | `pregunta` (texto de 3 a 300 caracteres) | Respuesta basada exclusivamente en fragmentos recuperados con citas (`fuentes`) a documentos aprobados. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Elimina correos electrónicos de la consulta antes de buscar términos; la pregunta del usuario solo se usa localmente para recuperar fragmentos públicos (`documentos_rag` / `fragmentos_rag`) y nunca se transfiere al contexto del modelo. |
| `analista_flota` | Resumir indicadores generales de flota y proponer una acción operativa. | `admin`, `auditor` | `{}` (objeto vacío) | Resumen de unidades, rutas, asignaciones y recorridos abiertos con una recomendación. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Consulta únicamente conteos globales agregados (`COUNT(*)`) en SQLite; cero registros individuales ni datos identificables. |
| `incidente_guard` | Entregar una lista de pasos de comunicación y registro ante incidentes en ruta. | `admin`, `chofer` | `tipo` (`retraso`, `ausencia`, `averia`, `entrega_no_confirmada`) | Lista breve de acciones de comunicación y registro recordando seguir el protocolo humano del operador. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Entrada limitada a cuatro categorías predefinidas; no recibe detalles ni identidades de personas involucradas. |
| `asistente_padre` | Orientar a la familia sobre cómo interpretar sus secciones de estudiantes, ausencias o pagos. | `encargado` | `tema` (`estudiantes`, `ausencias`, `pagos`) | Explicación general de la sección más el conteo propio del hogar (`datosPropios`). | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Al modelo solo se le envía la palabra clave `tema`; el conteo personal del hogar se consulta directamente en SQLite filtrando por `usuario_id` y se adjunta localmente después de la respuesta del modelo. |
| `auditor_privacidad` | Sugerir puntos de verificación interna para procesos de protección de datos. | `admin`, `auditor` | `proceso` (`consentimiento`, `supresion`, `retencion`) | Lista de verificaciones internas de cumplimiento sin emitir dictámenes legales vinculantes. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Entrada limitada a tres procesos generales; no expone bitácoras, solicitudes ni datos de titulares al modelo. |

### Integraciones y APIs externas (`backend/services/integrations.js`)

1. **Tipo de cambio referencial USD/CRC — Frankfurter v2 (`https://api.frankfurter.dev/v2/rate/USD/CRC`):**
   - Consumida desde `backend/services/integrations.js` (`refreshExchangeRate`) con `AbortSignal.timeout(5000)`, validación estricta de formato y persistencia diaria en `tasas_referencia`.
   - No requiere credenciales ni envía datos personales. Cada consulta registra éxito, error o timeout en `ejecuciones_integracion` y conserva la última tasa válida ante fallos externos.
2. **Correo transaccional — Webhook n8n + SMTP Gmail (`MAIL_WEBHOOK_URL`):**
   - El backend envía solicitudes `POST` JSON con `Authorization: Bearer <MAIL_WEBHOOK_SECRET>` y timeout de 5 segundos al workflow `WF-04` de n8n (`n8n/correo.json`), que entrega el correo mediante SMTP (`smtp.gmail.com:465` con SSL/TLS).
   - Soporta `{ tipo: "recuperar_clave", para, token, expiraEn }` y `{ tipo: "supresion_resuelta", para, idempotencia }` con deduplicación por `idempotencia`. Un estado HTTP 2xx confirma la aceptación y se registra en `ejecuciones_integracion`.
   - `MAIL_OUTBOX_KEY` (64 hexadecimales) cifra con `AES-256-GCM` el destinatario temporal en `correos_baja`, que se elimina al entregar el aviso o a las 24 horas. El comprobante permite consultar el estado aun sin correo.
3. **Cartografía — OpenStreetMap (frontend):**
   - El mapa en vivo (`src/components/LiveMap.jsx`) consume teselas públicas de OpenStreetMap (configurable vía `VITE_MAP_TILE_URL` y `VITE_MAP_ATTRIBUTION`) sin credenciales en el cliente.

`npm test` ejecuta las pruebas Jest con SQLite temporal y simulaciones del proveedor de IA y del envío de correo.


### Proveedor local de IA en Windows

RutaSegura admite [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) con el modelo [Qwen2.5-1.5B-Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF). Coloca el contenido del archivo Windows CPU x64 de llama.cpp en `backend/data/ia.local/runtime` y los pesos `qwen2.5-1.5b-instruct-q4_k_m.gguf` en `backend/data/ia.local/model.gguf`. La carpeta `ia.local` se excluye de Git.

Para el modo local, configura `AI_API_URL=http://127.0.0.1:8089/v1/chat/completions`, `AI_MODEL=qwen2.5-1.5b-instruct`, `AI_TIMEOUT_MS=90000` y `AI_JSON_SCHEMA=true`. Usa un valor aleatorio para `AI_API_KEY` en `backend/.env`. El motor solo escucha en el equipo local y el backend usa esa misma clave para las llamadas.

```powershell
npm.cmd --prefix backend run ia:local
```

Con el motor en marcha, ejecuta el siguiente comando desde otra terminal. Recorre los ocho endpoints con sesiones autorizadas y una base temporal de datos sintéticos. Verifica el estado de cada agente, el modelo guardado en el historial, la cita del RAG y el conteo local del asistente familiar.

```powershell
npm.cmd --prefix backend run test:ia:real
```
