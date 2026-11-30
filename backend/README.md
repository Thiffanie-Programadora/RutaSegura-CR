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

Al arrancar, el backend crea backend/data/rutasegura.sqlite si hace falta y abre el mismo archivo en los arranques siguientes. La inicialización ejecuta el esquema SQL del proyecto en una transacción. El archivo local queda excluido de Git.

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
