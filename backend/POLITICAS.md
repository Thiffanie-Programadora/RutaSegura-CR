# Política de privacidad y términos de RutaSegura CR

Versión `1.0` vigente para el portal **RutaSegura CR**. La versión publicada se presenta de forma explícita durante el registro y su aceptación queda registrada con fecha y versión en la base de datos. Referencia normativa: [Ley N.º 8968 de Protección de la Persona frente al Tratamiento de sus Datos Personales de Costa Rica](https://inec.cr/wwwisis/documentos/Gaceta/Ley_8968_DatosP.pdf#page=2).

## Política de privacidad

### Quién administra la plataforma

**RutaSegura CR**, proyecto administrado por **Tiffany Bejarano**, con domicilio en **San José, Costa Rica**, es responsable de la administración técnica de esta plataforma. El correo oficial para consultas sobre tratamiento de datos personales y solicitudes de privacidad es **tifannyfwd@gmail.com**.

El transportista (operador) presta el servicio de transporte estudiantil y utiliza el portal exclusivamente para coordinar recorridos, paradas, asistencia y custodia de entrega. Cada operador accede únicamente a los datos estrictamente necesarios para los recorridos y estudiantes bajo su responsabilidad.

### Datos recopilados, medios y finalidades

- **Datos de cuenta e identidad:** nombre completo, correo electrónico, número de cédula nacional y contraseña, recopilados mediante el formulario web de registro o gestión administrativa. Se tratan con base en el consentimiento informado y para crear, autenticar y proteger la cuenta, verificar roles y registrar la aceptación de estas políticas.
- **Datos operativos de transporte estudiantil:** nombre del estudiante, institución educativa, encargado responsable, ruta, paradas asignadas, avisos de ausencia, eventos de abordaje y entrega, y códigos temporales (PIN) de custodia. Se recopilan a través del portal autenticado para coordinar el traslado seguro y notificar a la familia. Antes de incorporar a un estudiante menor de edad, el encargado legal confirma su vínculo y acepta estas políticas en la plataforma.
- **Verificación biométrica opcional (facial o huella WebAuthn):** con consentimiento informado del encargado legal, el transportista puede registrar únicamente una plantilla matemática facial o un identificador criptográfico WebAuthn (sin almacenar fotografías ni imágenes de huellas) para agilizar la confirmación de abordaje. Esta plantilla puede revocarse en cualquier momento y se elimina automáticamente al procesarse la baja de la cuenta, existiendo siempre respaldo manual y por PIN de custodia.
- **Ubicación GPS en recorrido activo:** coordenadas geográficas enviadas desde el dispositivo del chofer únicamente mientras un recorrido está abierto. Las cuentas familiares vinculadas a ese recorrido pueden visualizar la ubicación en tiempo real; al cerrar el recorrido, el acceso familiar al mapa se revoca automáticamente.
- **Datos administrativos y de cobro:** mensualidades emitidas, fechas de vencimiento y folios de recibos de pago, utilizados para el control administrativo y contable del servicio.
- **Bitácoras y gobernanza:** registros de sesiones, ejecuciones de agentes de IA, llamadas a integraciones externas, consentimientos y solicitudes de acceso, rectificación, oposición o supresión de datos.

### Servicios técnicos y terceros

- **Cartografía (OpenStreetMap):** el mapa del seguimiento en vivo carga teselas desde los servidores de OpenStreetMap. Al abrir el mapa, el navegador solicita imágenes de la zona visualizada y el proveedor recibe los datos técnicos propios de la conexión HTTP (como dirección IP y encabezado de navegador).
- **Tipo de cambio referencial (Frankfurter):** el backend consulta diariamente la tasa pública USD/CRC desde la API de Frankfurter (`api.frankfurter.dev`) sin enviar datos personales de usuarios ni estudiantes.
- **Correo transaccional (n8n y SMTP de Gmail):** cuando una persona solicita restablecer su contraseña o al concluir una solicitud de supresión de cuenta, el backend envía únicamente el correo destinatario y el mensaje transaccional correspondiente al webhook autenticado en n8n, que entrega el aviso a través del servidor SMTP de Google (`smtp.gmail.com`). Para confirmaciones de baja, el correo se cifra temporalmente en cola con `AES-256-GCM` y se elimina inmediatamente tras el envío o al vencer 24 horas.
- **Agentes de inteligencia artificial (modelo local Qwen2.5-1.5B-Instruct):** el motor de IA (`llama.cpp`) se ejecuta localmente en el equipo del servidor y no envía datos personales a proveedores externos de IA. Los agentes trabajan con opciones predefinidas, conteos agregados de flota o fragmentos públicos del repositorio RAG; en el asistente familiar, los conteos propios del hogar se consultan en SQLite y se adjuntan localmente después de generar la respuesta.

### Medidas de seguridad y plazos de conservación

- **Protección técnica:** las contraseñas se almacenan únicamente como hash con `bcrypt` (costo mínimo 12); las sesiones utilizan tokens `JWT` firmados con expiración de 30 minutos y revocación persistente en base de datos; los PIN de custodia se protegen con `HMAC-SHA256`; todas las rutas validan entradas y autorización por rol en el servidor; y las operaciones críticas quedan registradas en bitácoras de auditoría.
- **Conservación:** los datos de cuenta y operación se conservan mientras la relación de servicio permanezca activa. Los registros de ubicación GPS y sesiones vencidas se mantienen solo para control operativo y auditoría interna. Los registros contables (mensualidades y recibos) que deban conservarse por obligación legal o tributaria se retienen por el plazo legal aplicable (hasta 5 años conforme a la normativa tributaria de Costa Rica), debidamente documentado en la resolución de baja, y se eliminan automáticamente al vencer dicho plazo mediante el proceso programado de supresión.

### Derechos de acceso, rectificación, oposición y supresión (baja)

Toda persona usuaria puede ejercer sus derechos desde la sección de perfil del portal o escribiendo a **tifannyfwd@gmail.com**:

1. **Acceso y rectificación:** consultar sus datos personales registrados y corregir su nombre previa confirmación de contraseña.
2. **Eliminación de cuenta y datos (supresión):** solicitar la baja directamente desde el perfil confirmando su contraseña actual. El sistema registra la solicitud en la base de datos y entrega un comprobante de seguimiento. Al aprobarse y ejecutarse la solicitud, se eliminan o anonimizan los datos personales (nombre, correo, cédula, credenciales y vínculo de estudiantes), conservando únicamente la información contable sujeta a retención legal con su fundamento y fecha de vencimiento. Finalizado el proceso, se envía una notificación de confirmación al correo registrado antes de borrar definitivamente dicho contacto.

## Términos y condiciones

### Uso de RutaSegura CR

**RutaSegura CR** (administrado por **Tiffany Bejarano**) provee la plataforma digital de apoyo al transporte estudiantil. El transportista es responsable directo de la prestación física del servicio de transporte y de la comunicación de horarios y condiciones del recorrido. Para consultas administrativas o de privacidad escribe a **tifannyfwd@gmail.com**; para incidencias operativas en ruta, utiliza el canal directo del transportista asignado.

Cada usuario se compromete a utilizar su cuenta únicamente para las funciones autorizadas según su rol (`admin`, `chofer`, `encargado` o `auditor`), mantener la confidencialidad de su contraseña y de los PIN de custodia, y acceder o compartir información de estudiantes solo cuando cuente con autorización legítima.

### Seguimiento en vivo y avisos

La ubicación mostrada en el mapa depende de la señal GPS y conectividad compartida por el chofer durante un recorrido activo, por lo que pueden existir demoras o interrupciones temporales. Los registros de abordaje y entrega reflejan las confirmaciones ingresadas por el personal autorizado. Ante cualquier situación urgente en ruta, se deben seguir siempre las indicaciones directas del transportista y la institución educativa.

### Uso de agentes de inteligencia artificial y cambios en los documentos

Los agentes de IA integrados en la plataforma generan borradores, resúmenes y orientaciones de apoyo destinadas a revisión humana; no sustituyen criterios legales, médicos, contables ni protocolos de emergencia. Las personas usuarias deben evitar ingresar nombres propios, números de cédula u otros datos sensibles en campos abiertos de consulta. La plataforma no asume responsabilidad por decisiones tomadas sin verificación humana a partir de textos generados por IA.

Cuando se actualicen la Política de Privacidad o estos Términos y Condiciones, se publicará una nueva versión en el portal y se notificará a las personas usuarias activas mediante los avisos del sistema y el registro de nueva aceptación cuando corresponda.
