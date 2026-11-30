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
