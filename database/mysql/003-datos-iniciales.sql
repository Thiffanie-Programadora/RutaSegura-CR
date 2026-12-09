INSERT IGNORE INTO roles (codigo, nombre) VALUES
  ('admin', 'Administrador'),
  ('chofer', 'Chofer / Asistente'),
  ('encargado', 'Padre / Encargado'),
  ('auditor', 'Auditor');

INSERT INTO integraciones_api (codigo, nombre, habilitada, timeout_ms) VALUES
  ('hacienda', 'Ministerio de Hacienda CR (Contribuyentes y TC)', 1, 5000),
  ('frankfurter', 'Frankfurter (Referencia USD/CRC)', 1, 5000),
  ('ia', 'Proveedor de IA local (Qwen2.5 / llama.cpp)', 1, 90000),
  ('smtp', 'Correo transaccional (n8n + SMTP)', 1, 5000)
ON DUPLICATE KEY UPDATE
  nombre = VALUES(nombre),
  habilitada = 1,
  timeout_ms = VALUES(timeout_ms);

INSERT IGNORE INTO agentes_ia (codigo, nombre, version_esquema) VALUES
  ('ruta_optima', 'RutaOptima AI', '1'),
  ('aviso_familia', 'AvisoFamilia AI', '1'),
  ('cobro_amable', 'CobroAmable AI', '1'),
  ('normativa_rag', 'NormativaRAG AI', '1'),
  ('analista_flota', 'AnalistaFlota AI', '1'),
  ('incidente_guard', 'IncidenteGuard AI', '1'),
  ('asistente_padre', 'AsistentePadre AI', '1'),
  ('auditor_privacidad', 'AuditorPrivacidad AI', '1'),
  ('consultor_admin', 'Consultor Interno Admin AI', '1');

INSERT IGNORE INTO agente_rol (agente, rol) VALUES
  ('ruta_optima', 'admin'), ('ruta_optima', 'chofer'),
  ('aviso_familia', 'admin'), ('aviso_familia', 'chofer'),
  ('cobro_amable', 'admin'), ('cobro_amable', 'chofer'),
  ('normativa_rag', 'admin'), ('normativa_rag', 'chofer'),
  ('normativa_rag', 'encargado'), ('normativa_rag', 'auditor'),
  ('analista_flota', 'admin'), ('analista_flota', 'auditor'),
  ('incidente_guard', 'chofer'), ('incidente_guard', 'admin'),
  ('asistente_padre', 'encargado'),
  ('auditor_privacidad', 'admin'), ('auditor_privacidad', 'auditor'),
  ('consultor_admin', 'admin');

INSERT IGNORE INTO documentos_rag (titulo, emisor, version, publicado_el)
VALUES ('Guía de seguimiento escolar', 'RutaSegura CR', '1.0', DATE_FORMAT(UTC_TIMESTAMP() - INTERVAL 6 HOUR, '%Y-%m-%d'));

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 1, 'Seguimiento en vivo',
  'El chofer inicia el recorrido y autoriza el GPS del dispositivo desde En ruta. Las familias vinculadas pueden consultar la ubicación de la unidad desde Mi familia. El acceso familiar al mapa termina cuando el chofer finaliza el recorrido.'
FROM documentos_rag WHERE titulo = 'Guía de seguimiento escolar' AND emisor = 'RutaSegura CR' AND version = '1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 2, 'PIN de custodia',
  'El encargado vinculado puede emitir un PIN de entrega para un estudiante que figura en un recorrido activo. El PIN dura diez minutos y debe compartirse solo con la persona autorizada para la entrega. Un PIN consumido no puede volver a utilizarse.'
FROM documentos_rag WHERE titulo = 'Guía de seguimiento escolar' AND emisor = 'RutaSegura CR' AND version = '1.0';

INSERT IGNORE INTO politicas (id, tipo, version, contenido, publicada_en) VALUES
(
  10,
  'privacidad',
  '2.0',
  '## Política de Privacidad de RutaSegura CR (Ley N.º 8968)

### 1. Responsable del tratamiento de datos
**RutaSegura CR**, plataforma administrada por **Tifanny Bejarano Mora** con domicilio en **San José, Costa Rica**, es responsable de la administración técnica del portal. Para consultas de privacidad, derechos ARCO o solicitudes de baja puedes escribir a **tifannyfwd@gmail.com** o al WhatsApp oficial **+506 6207 4288**.

Cada transportista independiente (chofer) utiliza su acceso autorizado únicamente para operar los recorridos, paradas, asistencia y custodia de los estudiantes vinculados a su microbús, sin acceso a información de otras unidades ni de familias ajenas.

### 2. Alta de cuentas y protección de menores de edad
- **Creación exclusiva por Administración:** las cuentas de padres de familia (encargados) y choferes son creadas, modificadas y eliminadas únicamente por Administración, previa verificación de identidad y aceptación de esta política.
- **Los estudiantes no tienen cuenta de usuario:** ningún menor de edad posee correo, contraseña ni inicio de sesión en el sistema. Cada estudiante se registra únicamente como beneficiario vinculado a la cuenta de su padre, madre o encargado legal.
- **Un solo microbús por estudiante:** por control de seguridad y custodia, cada estudiante puede estar inscrito únicamente en un microbús a la vez.

### 3. Datos recopilados y finalidades
- **Identidad y acceso:** nombre completo, correo electrónico, cédula nacional (9 dígitos) y contraseña cifrada con `bcrypt` (costo 12) para autenticar sesiones, controlar roles y resguardar la cuenta.
- **Operación escolar y custodia:** nombre del estudiante, institución educativa, encargado responsable, ruta, parada asignada, avisos de ausencia, confirmaciones de abordaje y códigos temporales (PIN) de custodia protegidos con `HMAC-SHA256`.
- **Biometría opcional de abordaje (facial 128-D con prueba de vida y huella WebAuthn):** únicamente con consentimiento informado del encargado legal se almacena un vector matemático facial de 128 dimensiones o un identificador criptográfico WebAuthn. **Nunca se guardan fotografías ni imágenes de huellas.** La plantilla puede revocarse en cualquier momento y se elimina automáticamente al ejecutar una baja, manteniéndose siempre respaldo manual y por PIN de custodia.
- **Ubicación GPS en vivo:** coordenadas compartidas por el chofer exclusivamente mientras el recorrido está abierto. Al finalizar el viaje, el acceso familiar al mapa se revoca de forma inmediata.
- **Mensualidades y auditoría:** registros de mensualidades, recibos de pago, consentimientos aceptados, solicitudes de privacidad y bitácoras técnicas de seguridad.

### 4. Integraciones técnicas y modelo de inteligencia artificial local
- **Inteligencia artificial 100 % local:** los 9 agentes de apoyo operan mediante un motor local (`Qwen2.5-1.5B-Instruct` en `llama.cpp`). No se envían correos electrónicos, cédulas ni datos sensibles a proveedores externos de IA.
- **APIs públicas y mensajería:** se consultan tasas oficiales de cambio y validación tributaria en el **Ministerio de Hacienda de Costa Rica** (`api.hacienda.go.cr`) y **Frankfurter** (`api.frankfurter.dev`), cartografía de **OpenStreetMap**, y correos transaccionales de recuperación o confirmación de baja mediante automatización autenticada (`n8n` + SMTP).

### 5. Medidas de seguridad y conservación
- Sesiones protegidas con JWT de 30 minutos en cookie `HttpOnly` con revocación persistente en base de datos MySQL 8.0, cabeceras de seguridad HTTP, CORS restringido y validación estricta de entradas en el servidor.
- Los datos operativos se conservan mientras la relación de servicio esté vigente. Los comprobantes contables sujetos a obligación tributaria en Costa Rica se conservan hasta por **5 años** con fundamento legal documentado y se purgan automáticamente al vencer el plazo.

### 6. Derechos ARCO y eliminación de cuenta (Ley N.º 8968)
Desde la sección **Mi cuenta** (`/cuenta/gobernanza`) o escribiendo a **tifannyfwd@gmail.com** toda persona titular puede:
1. **Consultar sus datos personales (Acceso):** previa confirmación de su contraseña actual.
2. **Rectificar su nombre:** actualizando su perfil con verificación de identidad.
3. **Solicitar la supresión (baja) de su cuenta:** recibiendo un comprobante único de 64 caracteres para dar seguimiento. Al ejecutarse la baja se anonimizan nombre, correo, cédula, credenciales, biometría y vínculos de estudiantes, enviando confirmación final por correo antes de borrar el contacto.',
  '2026-12-08T18:00:00.000Z'
),
(
  11,
  'terminos',
  '2.0',
  '## Términos y Condiciones de Uso de RutaSegura CR

### 1. Alcance del servicio
**RutaSegura CR** (administrado por **Tifanny Bejarano Mora**, San José, Costa Rica) ofrece una plataforma tecnológica individual para la gestión y trazabilidad del transporte estudiantil. Cada transportista contratado es responsable directo de la prestación física del servicio de transporte, cumplimiento de normativa vial del MOPT/CTP, horarios y seguridad de la unidad.

Para consultas administrativas, soporte o privacidad escribe a **tifannyfwd@gmail.com** o al WhatsApp **+506 6207 4288**.

### 2. Cuentas, roles y obligaciones de las personas usuarias
- **Creación y gestión controlada:** únicamente **Administración** está facultada para crear, modificar o eliminar cuentas de padres de familia (encargados), choferes, auditores y registros de estudiantes.
- **Sin cuentas para menores:** los estudiantes no disponen de credenciales propias; toda interacción familiar se realiza exclusivamente desde la cuenta del padre, madre o encargado autorizado.
- **Confidencialidad:** cada persona usuaria debe resguardar su contraseña y sus códigos PIN temporales de custodia, y utilizar el sistema únicamente dentro de las funciones permitidas para su rol (`admin`, `chofer`, `encargado` o `auditor`).
- **Inscripción única:** un estudiante solo puede estar asignado a un único microbús activo a la vez; cualquier cambio de transportista debe gestionarse a través de Administración.

### 3. Seguimiento GPS, biometría y avisos en tiempo real
- La visibilidad del mapa GPS depende de la conectividad y señal del dispositivo del chofer durante un recorrido en curso y se desactiva automáticamente al cerrarse el viaje.
- El registro de abordaje por biometría facial (con prueba de vida anti-fotografía) o huella WebAuthn es un mecanismo de apoyo operativo sujeto al consentimiento del encargado legal y cuenta siempre con confirmación manual y PIN de custodia.
- Ante cualquier emergencia vial o escolar, las personas usuarias deben seguir siempre los protocolos directos del transportista, la institución educativa y los servicios de emergencia (9-1-1).

### 4. Mensualidades y comprobantes
- La plataforma permite registrar mensualidades en colones (con referencia informativa del tipo de cambio oficial del Ministerio de Hacienda CR / BCCR) y folios de recibos de pago. Los acuerdos tarifarios y cobros del servicio de transporte rigen directamente entre la familia y el transportista.

### 5. Uso responsable de los agentes de inteligencia artificial
- Los agentes de IA integrados generan borradores, orientaciones y resúmenes operativos internos para revisión humana. No sustituyen decisiones administrativas, legales, contables ni protocolos de emergencia.
- Las personas usuarias no deben introducir contraseñas, números de cédula ni datos sensibles innecesarios en campos abiertos de consulta.

### 6. Actualizaciones y vigencia
- Cuando se actualicen la Política de Privacidad o estos Términos y Condiciones, Administración publicará la nueva versión fechada en el portal, quedando visible en `/privacidad`, `/terminos` y en la sección **Mi cuenta** de todos los usuarios.',
  '2026-12-08T18:00:00.000Z'
);
