INSERT IGNORE INTO documentos_rag (titulo, emisor, version, fuente_url, publicado_el) VALUES
  ('Manual Operativo de Transporte Estudiantil', 'RutaSegura CR', '1.0', NULL, '2026-01-15'),
  ('Protocolo de Biometría Facial, Huella y Custodia', 'RutaSegura CR', '1.0', NULL, '2026-01-15'),
  ('Reglamento de Mensualidades, Cobro y Vencimientos', 'Administración RutaSegura CR', '1.0', NULL, '2026-01-15'),
  ('Guía de Privacidad y Derechos ARCO (Ley N.º 8968)', 'Cumplimiento RutaSegura CR', '2.0', NULL, '2026-01-15'),
  ('Protocolo de Seguridad Vial e Incidentes (CTP / MOPT)', 'Seguridad Vial CR', '1.0', NULL, '2026-01-15');

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 1, 'Regla de unidad única',
  'Cada estudiante puede estar inscrito únicamente en un microbús a la vez. La base de datos MySQL y sus triggers impiden asignar al mismo estudiante a dos unidades distintas simultáneamente para evitar conflictos de custodia y duplicidad de cobro.'
FROM documentos_rag WHERE titulo='Manual Operativo de Transporte Estudiantil' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 2, 'Inicio de recorrido y GPS en vivo',
  'El chofer inicia el recorrido desde En ruta y autoriza la transmisión GPS en tiempo real. Cuando la unidad se acerca a menos de 250 metros de la parada asignada de un estudiante, el sistema genera automáticamente un aviso de llegada para su encargado.'
FROM documentos_rag WHERE titulo='Manual Operativo de Transporte Estudiantil' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 3, 'Gestión de ausencias y cuentas',
  'Los estudiantes no tienen usuario ni contraseña propia; siempre se gestionan mediante la cuenta de su padre, madre o encargado. Solo Administración puede crear, modificar o eliminar cuentas de choferes, familiares y registros de estudiantes.'
FROM documentos_rag WHERE titulo='Manual Operativo de Transporte Estudiantil' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 1, 'Biometría facial 128-D y prueba de vida',
  'El módulo de abordaje utiliza una red neuronal facial de 128 dimensiones con malla de 68 puntos y prueba de vida anti-fotografía (parpadeo o movimiento facial). Nunca se guardan fotografías: únicamente se almacena el vector numérico 128-D en MySQL conforme a la Ley N.º 8968.'
FROM documentos_rag WHERE titulo='Protocolo de Biometría Facial, Huella y Custodia' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 2, 'Identificación automática 1:N',
  'La cámara reconoce automáticamente el nombre del estudiante sin seleccionarlo previamente en la lista, comparando su vector facial contra todos los estudiantes enrolados en la ruta activa. También admite confirmación automática manos libres y huella dactilar WebAuthn.'
FROM documentos_rag WHERE titulo='Protocolo de Biometría Facial, Huella y Custodia' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 3, 'PIN de custodia de entrega',
  'Para entregas seguras, el encargado puede emitir un PIN de custodia de 6 dígitos desde el portal familiar. Cada PIN tiene vigencia de 15 minutos, un solo uso y se revoca automáticamente al cerrar el recorrido o tras intentos fallidos.'
FROM documentos_rag WHERE titulo='Protocolo de Biometría Facial, Huella y Custodia' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 1, 'Mensualidades en colones y recibos',
  'El cobro del servicio de transporte estudiantil se registra de forma mensual en colones costarricenses (CRC). Cada pago confirmado emite un recibo con folio único y actualiza el estado de la mensualidad a pagado en la vista estado_mensualidades.'
FROM documentos_rag WHERE titulo='Reglamento de Mensualidades, Cobro y Vencimientos' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 2, 'Agente automático mensual de vencimientos',
  'El Agente Automático de Vencimientos revisa mensualmente todas las mensualidades pendientes o vencidas, muestra una notificación parpadeante en el Panel operativo y envía automáticamente recordatorios idempotentes a los padres o encargados sin intervención manual.'
FROM documentos_rag WHERE titulo='Reglamento de Mensualidades, Cobro y Vencimientos' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 3, 'Tipo de cambio oficial CR',
  'La plataforma consulta el tipo de cambio oficial USD a CRC mediante la API del Ministerio de Hacienda de Costa Rica y mantiene respaldo de caché local en MySQL para consultas financieras y auditoría.'
FROM documentos_rag WHERE titulo='Reglamento de Mensualidades, Cobro y Vencimientos' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 1, 'Derechos ARCO y consentimiento',
  'De acuerdo con la Ley N.º 8968 de Costa Rica (Protección de la Persona frente al Tratamiento de sus Datos Personales), toda persona titular puede ejercer sus derechos de acceso, rectificación, supresión y oposición desde Mi cuenta. Toda biometría requiere consentimiento informado verificable y puede revocarse en cualquier momento.'
FROM documentos_rag WHERE titulo='Guía de Privacidad y Derechos ARCO (Ley N.º 8968)' AND version='2.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 2, 'Retención contable y anonimización',
  'Cuando un usuario solicita la supresión de su cuenta, Administración puede registrar una retención legal contable si existen obligaciones tributarias vigentes. Al ejecutarse la baja, los datos identificativos se anonimizan y las sesiones y tokens se revocan inmediatamente.'
FROM documentos_rag WHERE titulo='Guía de Privacidad y Derechos ARCO (Ley N.º 8968)' AND version='2.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 3, 'Privacidad en agentes de IA',
  'Los agentes de inteligencia artificial de RutaSegura CR sanitizan correos electrónicos, cédulas y teléfonos antes de enviar contexto al modelo, operan con control de acceso por rol (RBAC) y registran cada ejecución en bitácoras auditables.'
FROM documentos_rag WHERE titulo='Guía de Privacidad y Derechos ARCO (Ley N.º 8968)' AND version='2.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 1, 'Capacidad de unidad y seguridad vial',
  'Cada microbús escolar tiene una capacidad máxima entre 1 y 50 plazas validada directamente por triggers en MySQL, impidiendo sobrepasar el cupo autorizado por el Consejo de Transporte Público (CTP) y el MOPT.'
FROM documentos_rag WHERE titulo='Protocolo de Seguridad Vial e Incidentes (CTP / MOPT)' AND version='1.0';

INSERT IGNORE INTO fragmentos_rag (documento_id, orden, localizador, contenido)
SELECT id, 2, 'Protocolo ante incidentes en ruta',
  'Ante retrasos, averías mecánicas o entregas no confirmadas, el chofer debe seguir el protocolo humano de seguridad vial, informar a Administración y utilizar los avisos a familias sin comprometer la conducción segura.'
FROM documentos_rag WHERE titulo='Protocolo de Seguridad Vial e Incidentes (CTP / MOPT)' AND version='1.0';
