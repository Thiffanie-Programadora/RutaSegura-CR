# Modelo entidad–relación de RutaSegura CR

Proyecto Full Stack para FWD Costa Rica. El esquema utiliza **MySQL 8.0** (motor `InnoDB`, `utf8mb4_unicode_ci`) con claves foráneas, restricciones `CHECK`, columnas virtuales para índices únicos condicionales, vista `estado_mensualidades` y disparadores transaccionales definidos en [database/migrations/001-schema.sql](migrations/001-schema.sql) y [database/migrations/002-triggers.sql](migrations/002-triggers.sql). Cada transportista cuenta con su propia instancia lógica (`rutasegura_cr`).

## Flota, servicio diario y finanzas

```mermaid
erDiagram
    USUARIOS ||--o{ MICROBUSES : conduce
    USUARIOS o|--o{ ESTUDIANTES : representa
    INSTITUCIONES o|--o{ ESTUDIANTES : escolariza
    MICROBUSES ||--o{ RUTAS : unidad_base
    RUTAS ||--o{ PARADAS : ordena
    PARADAS ||--o{ ASIGNACIONES : recibe
    ESTUDIANTES ||--o{ ASIGNACIONES : inscrito
    RUTAS ||--o{ RECORRIDOS : programa
    MICROBUSES ||--o{ RECORRIDOS : unidad_utilizada
    USUARIOS ||--o{ RECORRIDOS : opera
    RECORRIDOS ||--o{ PASAJEROS_RECORRIDO : manifiesto
    ESTUDIANTES ||--o{ PASAJEROS_RECORRIDO : figura
    RUTAS ||--o{ AUSENCIAS : jornada
    ESTUDIANTES ||--o{ AUSENCIAS : avisa
    USUARIOS o|--o{ AUSENCIAS : registra
    PASAJEROS_RECORRIDO ||--o{ ABORDAJES : etapas
    USUARIOS ||--o{ ABORDAJES : registra
    ESTUDIANTES ||--o{ BIOMETRIA_ESTUDIANTES : plantilla_opcional
    USUARIOS o|--o{ BIOMETRIA_ESTUDIANTES : enrola
    PASAJEROS_RECORRIDO ||--o{ CUSTODIA_PINES : entrega
    USUARIOS ||--o{ CUSTODIA_PINES : recibe
    RECORRIDOS ||--o{ UBICACIONES_RECORRIDO : rastreo
    ESTUDIANTES ||--o{ MENSUALIDADES : genera
    USUARIOS ||--o{ MENSUALIDADES : responsable
    MENSUALIDADES ||--o| RECIBOS : acredita
```

## Identidad, privacidad e integraciones

```mermaid
erDiagram
    USUARIOS ||--o{ USUARIO_ROL : tiene
    ROLES ||--o{ USUARIO_ROL : concede
    USUARIOS ||--o{ SESIONES : inicia
    USUARIOS ||--o{ RECUPERACIONES : solicita
    USUARIOS ||--o{ CONSENTIMIENTOS : acepta
    POLITICAS ||--o{ CONSENTIMIENTOS : version
    USUARIOS ||--o{ SOLICITUDES_BAJA : ejerce
    SOLICITUDES_BAJA ||--o{ RETENCIONES : justifica
    SOLICITUDES_BAJA ||--o| COMPROBANTES_BAJA : acredita
    SOLICITUDES_BAJA ||--o| CORREOS_BAJA : confirma
    USUARIOS o|--o{ BITACORAS : actor
    USUARIOS ||--o{ NOTIFICACIONES : destinatario
    ABORDAJES o|--o{ NOTIFICACIONES : origina
    SOLICITUDES_BAJA o|--o{ NOTIFICACIONES : origina
    INTEGRACIONES_API ||--o{ EJECUCIONES_INTEGRACION : registra
    USUARIOS ||--o{ VALIDACIONES_TRIBUTARIAS : titular
    USUARIOS o|--o{ VALIDACIONES_TRIBUTARIAS : revisor
    AGENTES_IA ||--o{ AGENTE_ROL : permite
    ROLES ||--o{ AGENTE_ROL : concede
    AGENTES_IA ||--o{ EJECUCIONES_IA : realiza
    USUARIOS o|--o{ EJECUCIONES_IA : solicita
    DOCUMENTOS_RAG ||--o{ FRAGMENTOS_RAG : contiene
    FRAGMENTOS_RAG ||--o{ CITAS_IA : evidencia
    EJECUCIONES_IA ||--o{ CITAS_IA : cita
    TASAS_REFERENCIA {
        TEXT fecha PK
        INTEGER tasa_millonimos
        TEXT consultado_en
    }
    TIPOS_CAMBIO {
        TEXT fecha PK
    }
```

## Dependencias y reglas

- Las tablas puente materializan vínculos N:M. Sus atributos dependen de la clave completa. Por ejemplo, la parada asignada depende del par ruta–estudiante y su clave foránea compuesta impide seleccionar una parada de otra ruta.
- Los nombres de roles, documentos, instituciones y unidades se consultan por clave. En el recorrido, unidad y operador representan lo ocurrido ese día. El manifiesto guarda el orden programado para ese recorrido y la mensualidad identifica al responsable al emitirse. Estos datos históricos pueden diferir de la configuración actual.
- La jornada se obtiene de la ruta para el recorrido y la ausencia. Para cambiar de jornada se crea otra ruta. Una ruta tiene un recorrido por fecha local y un estudiante puede tener asignaciones en ambas jornadas **siempre dentro de un único microbús** (un estudiante no puede estar inscrito en dos transportes distintos al mismo tiempo). El servicio agenda las horas y evita solapamientos de unidad y operador.
- El SQL limita los cupos por ruta y recorrido, incluso al reasignar una unidad o reducir su capacidad. El servicio crea el recorrido y su manifiesto en una transacción, valida vigencia y pertenencia de las asignaciones, y excluye ausencias activas. También valida el orden de etapas y registra cada evento junto con su aviso idempotente.
- Cada mensualidad se emite en colones y admite un recibo de pago completo. La vista calcula el estado desde el recibo y el vencimiento con fecha de Costa Rica. El tipo de cambio es una referencia para conversión y tiene vigencia diaria. Se asumen mensualidades sin pagos parciales.
- El backend debe verificar roles y pertenencia al recurso en cada operación. El encargado solo consulta sus estudiantes, sus recorridos vigentes y sus cobros. El auditor tiene lectura. Se valida el rol de chofer al asignar operadores y se exige cédula y consentimiento de los documentos vigentes al registrar encargados. El patrón SQL para cédula nacional valida solo su formato.
- Las sesiones se identifican por JTI. Validación, revocación y consumo de tokens o PIN se realizan con escrituras condicionales y transacciones. La clave HMAC para PIN reside fuera de la base y el servicio controla intentos y vigencia. Se activa la integridad referencial en **cada conexión**.
- Las salidas de IA y las bitácoras usan campos estructurados. El servicio valida el esquema JSON de cada agente y elimina datos identificables antes del envío al proveedor y del registro. El RAG vincula cada cita con su fragmento y versión de documento. El asistente familiar consulta datos por encargado autenticado y compone localmente cualquier detalle personal.
- Las solicitudes de derechos y los vencimientos de retención se registran por caso. Para resolver una supresión, el servicio revoca accesos, retira vínculos familiares, elimina plantillas de `biometria_estudiantes`, elimina rastros identificables según su finalidad y conserva bajo acceso restringido lo que tenga fundamento vigente. Antes de retirar el contacto, debe resolver el canal de notificación autorizado. Quitar el nombre por sí solo deja datos seudonimizados si horarios, ubicaciones o registros conservados permiten identificar a alguien. Los plazos se configuran con revisión jurídica y contable. [Ley costarricense N.º 8968](https://pgrweb.go.cr/DOCS/NORMAS/1/VIGENTE/L/2010-2019/2010-2014/2011/1153F/DCEF7.HTML)
- La verificación biométrica en `biometria_estudiantes` es opcional y exige consentimiento verificado del encargado; almacena únicamente plantillas matemáticas faciales o identificadores criptográficos WebAuthn (nunca fotografías ni imágenes de huellas) y cada abordaje registra su `metodo_verificacion` (`manual`, `facial`, `huella` o `pin`).

## Workflows previstos

| Workflow | Registros que consulta o modifica |
| --- | --- |
| WF-01 | Abordajes, ausencias por fecha y ruta, y cola de notificaciones con clave idempotente. |
| WF-02 | Tipos de cambio oficiales (Ministerio de Hacienda CR / Frankfurter), ejecuciones de integración y vista de estados de mensualidades. |
| WF-03 | Solicitudes programadas, retenciones, notificaciones y bitácora de resolución. |
| WF-04 | Webhook autenticado de correos transaccionales (recuperación de clave y avisos de supresión resuelta con deduplicación por idempotencia). |

## Cargar y consultar una base de prueba

Desde la raíz del proyecto con Node.js 24. La base vive en memoria durante la comprobación. El seed se carga una vez sobre un esquema vacío, contiene datos sintéticos y deja las cuentas demo pendientes y sin contraseña.

```powershell
@"
const { DatabaseSync } = require('node:sqlite')
const { readFileSync } = require('node:fs')
const db = new DatabaseSync(':memory:')
db.exec('PRAGMA foreign_keys = ON;')
for (const file of ['migrations/001-inicial.sql', 'seed.sql']) {
  db.exec(readFileSync('database/' + file, 'utf8'))
}
console.table(db.prepare('SELECT id, periodo, estado FROM estado_mensualidades').all())
console.log(db.prepare('PRAGMA foreign_key_check').all())
db.close()
"@ | node
```

Para crear un archivo nuevo, reemplaza `:memory:` por su ruta. El esquema y el seed abortan si se aplican sobre objetos o registros existentes. Los estados de cobro de prueba varían con la fecha local.
