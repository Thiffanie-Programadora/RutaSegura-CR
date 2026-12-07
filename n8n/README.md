# Automatizaciones de RutaSegura CR

Importa los cuatro archivos JSON en n8n. En cada nodo **Ejecutar proceso** de `WF-01` a `WF-03` selecciona una credencial genérica **Header Auth** con nombre `Authorization` y valor `Bearer VALOR_DE_N8N_API_SECRET`. El secreto debe coincidir con el del backend y tener al menos 32 bytes. Ajusta la URL del nodo a una dirección del backend accesible para n8n. El valor exportado supone que ambos procesos se ejecutan en el mismo equipo. Si n8n está en un contenedor, usa la dirección accesible desde el contenedor. Activa cada workflow después de probarlo manualmente.

En Windows, inicia el editor local con `n8n.cmd start` en una terminal aparte. Abre [el editor local](http://localhost:5678), selecciona el workflow y usa **Execute workflow** con el disparador **Prueba manual**. Mantén también el backend en ejecución.

Si aparece HTTP 503 con `automatizacion_no_disponible`, configura `N8N_API_SECRET` en `backend/.env` y reinicia el backend. HTTP 401 indica que falta la credencial **Header Auth** o que su valor no coincide. Si aparece `ECONNREFUSED`, verifica que la URL del nodo apunte al backend en ejecución.

| Exportación | Disparador | Proceso |
| --- | --- | --- |
| [WF-01](abordajes.json) | Cada 2 minutos | Publica avisos de abordaje pendientes, evalúa con un nodo condicional si hubo envíos y genera un resumen de auditoría sin duplicar notificaciones. |
| [WF-02](tipo-cambio.json) | Diariamente a las 08:00 de Costa Rica | Consulta en vivo el tipo de cambio oficial del Ministerio de Hacienda CR (compra/venta), sincroniza la referencia USD/CRC en RutaSegura y consolida un reporte diario. |
| [WF-03](supresion.json) | Cada 10 minutos | Procesa bajas programadas, purga retenciones vencidas, reintenta correos de cierre y genera un acta de cumplimiento de la Ley N.º 8968 cuando hubo actividad. |
| [WF-04](correo.json) | Webhook `POST /webhook/rutasegura-correo` | Recibe solicitudes del backend para recuperación de clave y avisos de supresión resuelta, deduplica por `idempotencia` y envía el correo por SMTP. |

Para [WF-04](correo.json), selecciona en **Recibir correo** una credencial **Header Auth** con nombre `Authorization` y valor `Bearer VALOR_DE_MAIL_WEBHOOK_SECRET`, y en **Enviar correo** selecciona tu credencial **SMTP** y coloca tu correo remitente en **From Email**. Activa el workflow para habilitar la URL de producción `http://127.0.0.1:5678/webhook/rutasegura-correo`.

Los endpoints ejecutan el mismo código que usa la aplicación. Los archivos JSON se exportan desactivados y sin credenciales.
