# Guion de exposición de RutaSegura CR

**Meta: 11 minutos y 40 segundos.** La guía de Barry fija un máximo de 12 minutos, seguido de 3 a 5 minutos de preguntas y 3 minutos para el cambio de equipo. Sofía es una estudiante ficticia. Usa el nombre y la ruta de tus registros de demostración.

| Cronómetro | Diapositiva | Acción |
|---|---|---|
| 0:00–0:15 | 1. RutaSegura CR | Preséntate y abre la historia. |
| 0:15–2:00 | 2. ¿Ya pasó la buseta? | Cuenta el caso y el costo del problema. |
| 2:00–3:00 | 3. Un registro compartido | Resume el producto y sus tres roles. |
| 3:00–7:55 | 4. El viaje de Sofía | Demuestra el recorrido en la aplicación. |
| 7:55–9:00 | 5. Asistentes del proyecto | Muestra dónde intervienen Ruti y la IA. |
| 9:00–10:50 | 6. Beneficio | Compara el antes y el después. |
| 10:50–11:40 | 7. Cierre | Resume el proyecto y menciona el piloto. |

## El problema

> Buenos días. Soy Tifanny Bejarano Mora y les presento RutaSegura CR. Quiero empezar con una pregunta que una familia puede hacerse cualquier mañana: ¿ya pasó la buseta?
>
> Imaginemos a Sofía. Su familia está lista para salir a la parada, pero no sabe si la unidad ya viene. Le escribe al chofer. Después necesita confirmar si Sofía abordó, y por la tarde quiere saber cuándo prepararse para recibirla. El chofer, mientras tanto, lleva una lista, coordina las paradas y atiende consultas.
>
> En este ejemplo, una familia puede necesitar tres confirmaciones en un solo día. Cuando se reparten entre mensajes, llamadas y anotaciones, cuesta encontrar el estado más reciente o saber qué quedó registrado. El problema que quise resolver fue cómo compartir el estado del viaje con cada persona en el momento en que lo necesita.

## La solución

> RutaSegura CR es una plataforma que conecta a familias, choferes y administración para seguir el transporte escolar y confirmar las etapas de cada viaje. Administración vincula a la estudiante con su familia, ruta y parada. El chofer registra lo que ocurre en el recorrido. La familia consulta el avance de su estudiante y genera el PIN cuando llega el momento de la entrega. Voy a mostrarlo con el caso de Sofía.

## Demostración

Abre las sesiones de **Administración**, **Chofer** y **Familia** en tres perfiles separados del navegador. Prepara una estudiante ficticia con encargada, ruta y parada asignadas.

| Hora | Acción en la aplicación | Qué puedes decir |
|---|---|---|
| 3:00–3:40 | Administración → **Estudiantes**. Muestra la ficha con el encargado, la ruta y la parada. | «Aquí queda definido quién puede consultar a Sofía y en qué recorrido aparece». |
| 3:40–4:35 | Chofer → **En ruta**. Inicia el recorrido. En **Abordaje**, elige a Sofía y confirma **Subida en casa**. | «Al iniciar el viaje se genera la lista de pasajeros. Acabo de registrar que Sofía subió». |
| 4:35–5:25 | Familia → **Estudiantes**. Muestra la ruta, la parada y el estado. Enseña la ubicación si ya hay un punto GPS. | «La familia consulta el estado de Sofía desde su cuenta». |
| 5:25–6:15 | Chofer → **Abordaje**. Confirma **Llegada al centro educativo**. Muestra **En la escuela** en Familia. | «El estado se actualiza cuando el chofer registra esta etapa». |
| 6:15–7:55 | Confirma **Subida de regreso**. En Familia → **Custodia**, emite el PIN. En Chofer → **Custodia**, selecciona a Sofía y confirma el PIN. Muestra **Entregado en casa** en Familia. | «La familia genera un código temporal. El chofer lo valida y queda registrada la entrega». |

Usa **Confirmar etapa (Manual)** para el recorrido principal. Si ya probaste la cámara y registraste el rostro del estudiante de demostración con autorización, puedes mostrar el reconocimiento facial durante la subida. La entrega se confirma con el PIN.

## Dónde entra la IA

> La familia también puede abrir a Ruti y preguntar «¿Qué estado tiene el estudiante hoy?». Ruti consulta los registros disponibles para esa cuenta. El agente de normativa usa la Base RAG, que recupera documentos del proyecto para responder y mostrar las fuentes.

- **7:55–8:25.** Abre Ruti en la cuenta familiar y elige la consulta sugerida sobre el estado del estudiante. Selecciona a Sofía si hay varias opciones.
- **8:25–9:00.** Si verificaste el agente en el ensayo, abre **Agentes IA**, pregunta «¿Cuándo se puede consultar la ubicación del transporte?» y muestra una fuente citada. Si el proveedor falla durante el directo, explica la función desde la diapositiva y pasa al beneficio.

## Beneficio para el cliente

> Antes, la familia necesitaba preguntar dónde iba la buseta y esperar una respuesta. Con el recorrido activo, puede consultar la ubicación disponible y revisar la etapa que registró el chofer. El chofer mantiene una lista para ese viaje y la entrega queda registrada después de validar el PIN.
>
> En un piloto mediría cuántas consultas de ubicación recibe el chofer y cuánto tarda la familia en confirmar la entrega. Eso nos permitiría comparar el antes y el después con datos de uso.

## Cierre

> RutaSegura CR hace visible cada etapa del viaje escolar para quien la necesita. Soy Tifanny Bejarano Mora y este es mi proyecto final. El siguiente paso sería hacer un piloto con una ruta, recoger comentarios de familias y choferes y medir los resultados. Muchas gracias. Quedo atenta a sus preguntas.

Si participó otra persona, agrega su nombre en la portada y acuerden sus intervenciones antes del ensayo.

## Preparación y respaldo

- Comprueba el acceso a la [portada local](http://localhost:5173/) y a los tres perfiles. Si asignaste a Sofía después de iniciar un viaje, crea un recorrido nuevo para que aparezca en **Abordaje**.
- Ensaya una vez con cronómetro. Comprueba GPS, PIN, Ruti y el agente de normativa antes de exponer. Revisa proyector, HDMI e Internet.
- Graba la demostración con datos ficticios y guarda el video en la computadora. Si falla el servidor, usa el video. Ten a mano el PDF para explicar el recorrido si falta la grabación.
- Si aún estás en la aplicación al minuto 9, pasa al beneficio. A los 12 minutos empiezan las preguntas.

## Preguntas que puedes preparar

- **¿Cuándo ve el mapa la familia?** Durante un recorrido activo de su estudiante, con la ubicación disponible que comparte el chofer.
- **¿Qué diferencia hay entre biometría y PIN?** La biometría puede ayudar a identificar al estudiante en Abordaje. El PIN temporal confirma la entrega en Custodia.
- **¿Qué hacen Ruti y el RAG?** Ruti consulta registros internos según el perfil. El agente normativo recupera fuentes documentales.
- **¿Con qué está hecho?** React y Vite para la interfaz, Express para la API y MySQL para los registros.
- **¿Qué falta validar?** El uso en una ruta piloto y la medición de consultas y tiempos de confirmación.
