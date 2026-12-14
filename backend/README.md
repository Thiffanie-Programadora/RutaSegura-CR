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

Al arrancar, el backend se conecta a **MySQL 8.0** (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`), crea la base de datos si no existe (`rutasegura_cr`) y aplica automáticamente las migraciones pendientes de `database/migrations/`. También puedes aplicarlas sin iniciar el servidor:

```powershell
npm --prefix backend run db:migrate
```

El control de versiones aplicadas se registra en la tabla `schema_migrations`. Para cargar los datos sintéticos en una base MySQL nueva de pruebas:

```powershell
npm --prefix backend run db:init -- --demo
```

Los modelos Sequelize se exportan desde `backend/models/index.js`. La vista `EstadoMensualidad` (`estado_mensualidades`) es de solo lectura calculada por MySQL. Copia `backend/.env.example` a `backend/.env` para ajustar `PORT` y las credenciales de MySQL 8.0.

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

El alta de cuentas de padres de familia (encargados) y choferes es exclusiva de Administración mediante `POST /api/admin/usuarios` (y `POST /api/auth/registro` protegido con rol `admin`), registrando la aceptación de las políticas vigentes (`privacidadId`, `terminosId`). Las cuentas del seed figuran como pendientes y carecen de contraseña.

Para iniciar sesión, envía correo y clave como JSON. La API emite una cookie `HttpOnly; SameSite=Lax` (`rutasegura_session`) y también acepta `Authorization: Bearer <token>`. Responde `401` para una sesión inválida o vencida y `403` si el rol es insuficiente. La limitación de intentos funciona por ruta y aplica a autenticación, IA y operaciones sensibles. Ejecuta `npm test` desde la raíz para validar los flujos HTTP contra bases temporales en **MySQL 8.0**.

## Puesta en marcha de las funciones nuevas

1. Copia `.env.example` a `.env` si aún no tienes uno. Configura las variables de **MySQL 8.0** (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) y define `JWT_SECRET`, `CUSTODY_SECRET` y `N8N_API_SECRET` como secretos independientes de al menos 32 bytes. El servidor local escucha en `127.0.0.1`.
2. Ejecuta `npm --prefix backend run db:migrate`. Configura temporalmente `ADMIN_NAME`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` y ejecuta `npm --prefix backend run admin:crear` para crear el primer administrador activo. Retira esas variables después.
3. Ejecuta `npm --prefix backend start`. Las políticas oficiales v2.0 ya se cargan en la migración `003-datos-iniciales.sql` (referencia en [POLITICAS.md](../docs/POLITICAS.md)). Desde **Usuarios y roles** Administración crea cuentas de choferes y padres de familia.
4. Configura las variables de IA y correo que vayas a utilizar. Importa y configura los [cuatro workflows de n8n](../n8n/README.md).

Ejemplo de solicitud autenticada en PowerShell. Define `$token` con el token obtenido en `POST /api/auth/login`.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/ia -Headers @{ Authorization = "Bearer $token" }
```

El backend consulta los roles actuales en **MySQL 8.0** para cada solicitud autenticada. El JWT incluye únicamente identificadores, roles y los metadatos de la sesión.

## API funcional

Todas las rutas de la tabla llevan el prefijo `/api`. El cuerpo de solicitudes de escritura usa JSON. `/auth/recuperar`, `/auth/restablecer` y `/cuenta/comprobante` son públicos con límite de intentos. Las rutas de automatización usan la credencial independiente de n8n.

| Rutas | Operación y entradas |
| --- | --- |
| POST /auth/recuperar, /auth/restablecer | Solicitar con `correo`. Confirmar con `token` y la nueva `clave` de 12 a 72 bytes. El código vence en 15 minutos y su uso revoca las sesiones de la cuenta. |
| GET/POST /admin/usuarios, PUT/DELETE /admin/usuarios/:id, PUT /admin/usuarios/:id/roles | Gestión exclusiva de Administración para crear, editar y eliminar cuentas de choferes, padres de familia y demás roles. |
| GET /operaciones/admin/panorama | Supervisión 360° exclusiva de Administración con choferes, padres, asignaciones, recorridos, abordajes, ausencias y notificaciones. |
| POST/PUT/DELETE /admin/{instituciones,microbuses,rutas,estudiantes,mensualidades}, POST /admin/recibos | CRUD administrativo completo. Los listados operativos se consumen con GET en `/operaciones/admin/{flota,rutas,estudiantes,pagos,integraciones}`. |
| GET/PUT/DELETE /admin/rutas/:id/paradas, PUT/DELETE /admin/asignaciones | Gestionar paradas (con GPS opcional) y asignaciones respetando la regla de 1 microbús por estudiante. |
| GET/POST /operaciones/chofer/recorridos | Listar e iniciar recorrido mediante `rutaId`. Desde `/:id` están disponibles GET `/pasajeros`, `/ubicaciones` y POST `/ubicacion`, `/abordajes` (manual/facial/huella), `/llegada`, `/custodia` y `/cierre`. |
| GET/POST/DELETE /operaciones/chofer/estudiantes/:id/biometria | Registro y revocación de plantillas biométricas faciales 128-D o WebAuthn con consentimiento Ley N.º 8968 (sin almacenar fotografías). |
| GET /operaciones/familia/recorridos, PUT/DELETE /operaciones/familia/ausencias | Seguimiento autorizado y avisos de ausencia con `rutaId`, `estudianteId` y `fecha` ISO. |
| POST /operaciones/familia/recorridos/:id/custodia | Emitir PIN con `estudianteId`. El operador confirma con `estudianteId` y `pin` en su ruta de custodia. |
| GET/POST /integraciones/hacienda/tipo-cambio, GET /integraciones/hacienda/contribuyente/:cedula | Consulta en vivo del tipo de cambio oficial USD/CRC (BCCR) y situación tributaria de contribuyentes en Ministerio de Hacienda CR. |
| GET/POST /integraciones/tipo-cambio, GET /integraciones/historial | Referencia USD/CRC de Frankfurter y bitácora de integraciones externas. |
| GET /ia, GET /ia/historial, POST /ia/:codigo | Descubrir agentes autorizados, consultar historial de ejecuciones y ejecutar cualquiera de los 9 agentes de IA. |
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
| `cobro_amable` | Generar borradores cordiales de recordatorio de mensualidad en colones. | `admin`, `chofer` | `estado` (`pendiente`, `moroso`), `montoCentimos` (entero), `nota` (opcional) | Recordatorio cordial en colones para revisión administrativa u operativa. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | No envía nombre del responsable, correo, cédula ni folio; `sanitizeNote` enmascara cualquier correo o cédula en `nota`. |
| `normativa_rag` | Responder preguntas sobre funcionamiento y normativa del portal citando fuentes publicadas. | Todos (`admin`, `chofer`, `encargado`, `auditor`) | `pregunta` (texto de 3 a 300 caracteres) | Respuesta basada exclusivamente en fragmentos recuperados con citas (`fuentes`) a documentos aprobados. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Elimina correos electrónicos de la consulta antes de buscar términos; la pregunta del usuario solo se usa localmente para recuperar fragmentos públicos (`documentos_rag` / `fragmentos_rag`) y nunca se transfiere al contexto del modelo. |
| `analista_flota` | Resumir indicadores generales de flota y proponer una acción operativa. | `admin`, `auditor` | `{}` (objeto vacío) | Resumen de unidades, rutas, asignaciones y recorridos abiertos con una recomendación. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Consulta únicamente conteos globales agregados (`COUNT(*)`) en MySQL 8.0; cero registros individuales ni datos identificables. |
| `incidente_guard` | Entregar una lista de pasos de comunicación y registro ante incidentes en ruta. | `admin`, `chofer` | `tipo` (`retraso`, `ausencia`, `averia`, `entrega_no_confirmada`), `nota` (opcional) | Lista breve de acciones de comunicación y registro recordando seguir el protocolo humano del operador. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Entrada limitada a categorías predefinidas y nota sanitizada con `sanitizeNote`; no expone identidades. |
| `asistente_padre` | Orientar a la familia sobre cómo interpretar sus secciones de estudiantes, ausencias o pagos. | `encargado` | `tema` (`estudiantes`, `ausencias`, `pagos`), `nota` (opcional) | Explicación general de la sección más el conteo propio del hogar (`datosPropios`). | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Al modelo solo se le envía `tema` y nota sanitizada; el conteo personal del hogar se consulta directamente en MySQL 8.0 filtrando por `usuario_id` y se adjunta localmente después de la respuesta del modelo. |
| `auditor_privacidad` | Sugerir puntos de verificación interna para procesos de protección de datos. | `admin`, `auditor` | `proceso` (`consentimiento`, `supresion`, `retencion`), `nota` (opcional) | Lista de verificaciones internas de cumplimiento sin emitir dictámenes legales vinculantes. | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Entrada limitada a tres procesos generales y nota sanitizada; no expone bitácoras, solicitudes ni datos de titulares al modelo. |
| `consultor_admin` | Asistente interno exclusivo de Administración para responder consultas sobre choferes, padres de familia, estudiantes, recorridos, ausencias y pagos en vivo. | `admin` (exclusivo) | `ambito` (`todo`, `choferes`, `familias`, `operacion`, `pagos`), `consulta` (texto de 3 a 300 caracteres) | Respuesta ejecutiva del modelo respaldada por tablas internas en vivo (`datosPropios.interno`: resumen, coincidencias, choferes, padres y pagos pendientes). | `qwen2.5-1.5b-instruct` vía `llama.cpp` local (`AI_MODEL`) | Enmascara correos y cédulas con `sanitizeNote`; envía al modelo únicamente referencias anonimizadas (`Chofer #1`, `Familia #1`, placas, estados y conteos) y adjunta los registros internos completos directamente desde MySQL 8.0 solo para la sesión autenticada de `admin`. |

### Integraciones y APIs externas (`backend/services/integrations.js`)

1. **Ministerio de Hacienda de Costa Rica (`https://api.hacienda.go.cr`):**
   - **Tipo de cambio oficial del dólar (BCCR)** (`/indicadores/tc/dolar`): persiste compra y venta diarias en `tipos_cambio` con respaldo en caché ante fallos externos.
   - **Consulta de contribuyente** (`/fe/ae?identificacion=...`): valida en vivo nombre, régimen, estado tributario, morosidad, omisión y actividades económicas de transportistas y proveedores en Costa Rica (cédula física o jurídica de 9 a 12 dígitos).
2. **Tipo de cambio referencial USD/CRC — Frankfurter v2 (`https://api.frankfurter.dev/v2/rate/USD/CRC`):**
   - Consumida desde `backend/services/integrations.js` (`refreshExchangeRate`) con `AbortSignal.timeout(5000)`, validación estricta de formato y persistencia diaria en `tasas_referencia`.
   - No requiere credenciales ni envía datos personales. Cada consulta registra éxito, error o timeout en `ejecuciones_integracion` y conserva la última tasa válida ante fallos externos.
3. **Correo transaccional — Webhook n8n + SMTP Gmail (`MAIL_WEBHOOK_URL`):**
   - El backend envía solicitudes `POST` JSON con `Authorization: Bearer <MAIL_WEBHOOK_SECRET>` y timeout de 5 segundos al workflow `WF-04` de n8n (`n8n/correo.json`), que entrega el correo mediante SMTP (`smtp.gmail.com:465` con SSL/TLS).
   - Soporta `{ tipo: "recuperar_clave", para, token, expiraEn }` y `{ tipo: "supresion_resuelta", para, idempotencia }` con deduplicación por `idempotencia`. Un estado HTTP 2xx confirma la aceptación y se registra en `ejecuciones_integracion`.
   - `MAIL_OUTBOX_KEY` (64 hexadecimales) cifra con `AES-256-GCM` el destinatario temporal en `correos_baja`, que se elimina al entregar el aviso o a las 24 horas. El comprobante permite consultar el estado aun sin correo.
4. **Cartografía — OpenStreetMap (frontend):**
   - El mapa en vivo (`src/components/LiveMap.jsx`) consume teselas públicas de OpenStreetMap (configurable vía `VITE_MAP_TILE_URL` y `VITE_MAP_ATTRIBUTION`) sin credenciales en el cliente.

`npm test` ejecuta las pruebas Jest contra bases temporales aisladas en **MySQL 8.0** (`rutasegura_test_*`, creadas y eliminadas automáticamente) con simulaciones del proveedor de IA y del envío de correo.


### Proveedor local de IA en Windows

RutaSegura admite [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) con el modelo [Qwen2.5-1.5B-Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF). Coloca el contenido del archivo Windows CPU x64 de llama.cpp en `backend/data/ia.local/runtime` y los pesos `qwen2.5-1.5b-instruct-q4_k_m.gguf` en `backend/data/ia.local/model.gguf`. La carpeta `ia.local` se excluye de Git.

Para el modo local, configura `AI_API_URL=http://127.0.0.1:8089/v1/chat/completions`, `AI_MODEL=qwen2.5-1.5b-instruct`, `AI_TIMEOUT_MS=90000` y `AI_JSON_SCHEMA=true`. Usa un valor aleatorio para `AI_API_KEY` en `backend/.env`. El motor solo escucha en el equipo local y el backend usa esa misma clave para las llamadas.

```powershell
npm.cmd --prefix backend run ia:local
```

Con el motor en marcha, ejecuta el siguiente comando desde otra terminal. Recorre los nueve agentes con sesiones autorizadas y una base temporal en MySQL 8.0 de datos sintéticos. Verifica el estado de cada agente, el modelo guardado en el historial, la cita del RAG, el conteo local del asistente familiar y la respuesta interna del consultor administrativo.

```powershell
npm.cmd --prefix backend run test:ia:real
```
## Cargar documentos de la Base RAG en Google Drive

Habilita la API de Google Drive en tu proyecto de Google Cloud y configura `GOOGLE_DRIVE_FOLDER_ID` con el ID de la carpeta. El backend usa esa carpeta para subir e indexar documentos. Configura una de estas opciones en `backend/.env`.

- **Unidad compartida de Google Workspace.** Crea una carpeta dentro de la unidad compartida, concede a la cuenta de servicio el rol **Colaborador** o superior y establece `GOOGLE_SERVICE_ACCOUNT_JSON` con el JSON o la ruta a la clave (relativa al directorio de ejecución del backend si corresponde). Usa el ID de la carpeta de la unidad compartida. Google limita la creación mediante cuentas de servicio a unidades compartidas porque esas cuentas carecen de cuota de almacenamiento propia. [Documentación de unidades compartidas](https://developers.google.com/workspace/drive/api/guides/about-shareddrives)
- **Mi unidad.** Crea un cliente OAuth web y configura su pantalla de consentimiento en Google Cloud. Autoriza con una cuenta de Google que pueda editar la carpeta. Solicita acceso sin conexión (`access_type=offline`) y el alcance `https://www.googleapis.com/auth/drive` para listar, leer y reemplazar documentos que ya están en la carpeta. Guarda el ID del cliente, su secreto y el token de actualización en `GOOGLE_DRIVE_OAUTH_CLIENT_ID`, `GOOGLE_DRIVE_OAUTH_CLIENT_SECRET` y `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN`. Puedes obtener el token en [OAuth Playground](https://developers.google.com/oauthplayground/) usando tus propias credenciales de cliente y registrando `https://developers.google.com/oauthplayground` como URI de redirección autorizada. [Guía de OAuth para servidores web](https://developers.google.com/identity/protocols/oauth2/web-server)

Una vez que las tres variables OAuth estén configuradas, el backend las usa para la carga y la sincronización. Guarda las credenciales únicamente en el backend. La clave de API sigue disponible para sincronizar archivos públicos.

Para **Mis documentos** en el Portal familiar, crea otra carpeta de Drive con acceso general **Restringido** y guarda su ID en `GOOGLE_DRIVE_FAMILY_FOLDER_ID`. Da acceso solamente a la credencial del backend según el tipo de unidad descrito arriba y reinicia el backend. Las familias pueden subir hasta 10 archivos por estudiante y de hasta 1 MiB cada uno. Se aceptan PDF y archivos `.md` o `.txt` en UTF-8. La carga rechaza duplicados por nombre o contenido. El chofer descarga desde **Documentos de familias**, según las asignaciones vigentes. Los archivos familiares quedan fuera del índice RAG general.

El agente de documentos comprueba el formato, tamaño y estructura básica antes de la carga. La revisión aprobada se vincula al contenido del archivo guardado en Drive. Las familias pueden pulsar **Revisar archivo** en sus documentos pendientes. La autenticidad y la vigencia requieren revisión humana.
