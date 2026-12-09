# RutaSegura CR

Portal de transporte estudiantil para Costa Rica. La interfaz usa React y Vite. La API usa Express, Sequelize y MySQL 8.0.

## Ejecutar en local

Con Node.js 24 y MySQL 8.0, instala las dependencias desde la raíz del repositorio.

```powershell
npm.cmd ci
npm.cmd ci --prefix backend
```

Copia `backend/.env.example` a `backend/.env` si aún no lo tienes y configura las variables necesarias. Abre dos terminales y ejecuta un comando en cada una.

```powershell
npm.cmd --prefix backend start
npm.cmd run dev
```

Abre la dirección que muestra Vite, normalmente [http://localhost:5173](http://localhost:5173). Vite reenvía las solicitudes de `/api` al backend en el puerto `3001`. Consulta la [guía del backend](backend/README.md) para crear el primer administrador e iniciar el motor local de IA (`npm.cmd --prefix backend run ia:local`).

## Variables de entorno (`backend/.env`)

Usa [backend/.env.example](backend/.env.example) como plantilla (el archivo `.env` real está excluido de Git):

| Variable | Propósito |
| --- | --- |
| `PORT` | Puerto HTTP del backend Express (por defecto `3001`). |
| `NODE_ENV` | Entorno de ejecución (`development` o `production`). |
| `ALLOWED_ORIGIN` | Orígenes CORS autorizados separados por coma (ej. `http://localhost:5173`). |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Parámetros de conexión a la base de datos relacional **MySQL 8.0** (por defecto `127.0.0.1:3306`, base `rutasegura_cr`). |
| `JWT_SECRET` | Secreto aleatorio (mínimo 32 bytes) para firmar los tokens JWT de sesión (expiración 30 min). |
| `CUSTODY_SECRET` | Secreto aleatorio (mínimo 32 bytes) para proteger los PIN de custodia con `HMAC-SHA256`. |
| `N8N_API_SECRET` | Secreto aleatorio (mínimo 32 bytes) para autenticar los workflows de n8n (`WF-01` a `WF-03`). |
| `AI_API_URL`, `AI_API_KEY`, `AI_MODEL` | Endpoint, clave y modelo compatible con Chat Completions para los 9 agentes de IA (en local: `qwen2.5-1.5b-instruct` en `127.0.0.1:8089`). |
| `AI_TIMEOUT_MS`, `AI_JSON_SCHEMA` | Tiempo máximo de espera y modo de respuesta JSON estricta para los agentes de IA. |
| `MAIL_WEBHOOK_URL`, `MAIL_WEBHOOK_SECRET` | URL del webhook de correo en n8n (`WF-04`) y token Bearer de autorización. |
| `MAIL_OUTBOX_KEY` | Clave de 64 caracteres hexadecimales para cifrar temporalmente el correo de confirmación de baja (`AES-256-GCM`). |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Variables temporales solo para ejecutar `npm.cmd --prefix backend run admin:crear` (retirarlas después). |

## Configurar el transporte y compartir ubicación

1. En **Usuarios y roles**, Administración crea las cuentas del chofer y del padre/madre o encargado (los estudiantes no tienen cuenta propia).
2. En **Configurar transporte**, agrega la institución, el microbús, la ruta, la parada y el estudiante. Vincula al estudiante con su encargado y asigna la parada de la ruta (cada estudiante solo puede estar inscrito en un microbús).
3. Desde un dispositivo con GPS en la unidad, inicia sesión como chofer. En **En ruta**, selecciona la ruta, elige **Iniciar recorrido** y pulsa **Compartir ubicación**. Autoriza el GPS y mantén la página abierta en primer plano.
4. Desde una cuenta familiar vinculada al recorrido, abre **Mi familia**. La ubicación y los puntos trazados por el GPS se consultan cada cinco segundos. La familia pierde acceso al mapa del recorrido cuando el chofer lo finaliza.

En un teléfono, el navegador requiere HTTPS para acceder al GPS. `localhost` permite probarlo en el mismo dispositivo. El mapa muestra los puntos observados y utiliza [teselas de OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) por defecto. Para configurar otro proveedor de teselas, define `VITE_MAP_TILE_URL` con su plantilla y `VITE_MAP_ATTRIBUTION` con la atribución requerida.

## Comprobar cambios y pruebas

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd test
```

- `npm.cmd test` ejecuta las 4 suites de pruebas unitarias y de integración en Jest (`backend/tests/`) directamente contra **MySQL 8.0** usando bases temporales aisladas (`rutasegura_test_*`) que se crean y eliminan automáticamente sin tocar `rutasegura_cr`.
- `npm.cmd --prefix backend run test:ia:real` valida los **9 agentes** contra el motor local de IA (`qwen2.5-1.5b-instruct`).

## Estructura del repositorio

```text
RutaSegura-CR/
├── src/                      # Frontend React 19 + Vite 8
│   ├── components/           # Componentes reutilizables (Biometría, Mapa GPS, Políticas, UI)
│   ├── hooks/                # Hooks personalizados (usePolicies)
│   ├── layouts/              # Plantilla del portal autenticado por rol
│   ├── pages/
│   │   ├── public/           # Portada (Home), acceso (AuthPage) y páginas legales
│   │   ├── admin/            # Administración de usuarios, supervisión 360°, CRUD y auditoría
│   │   ├── operations/       # Rutas/chofer, GPS/abordaje, custodia, ausencias, pagos y APIs CR
│   │   └── shared/           # Enrutador de vistas (LiveScreen), 9 agentes IA y Mi cuenta
│   ├── routes/               # Configuración de módulos y permisos por rol
│   ├── services/             # Cliente HTTP autenticado (cookie HttpOnly + Bearer)
│   └── styles/               # Hojas de estilo globales y de portada
├── public/                   # Activos estáticos y modelos neuronales faciales (128-D)
├── backend/                  # API REST Node.js 24 + Express 5 + Sequelize + MySQL 8.0
│   ├── config/               # Conexión MySQL, bootstrap de migraciones, IA local y admin inicial
│   ├── controllers/          # Controladores HTTP por dominio
│   ├── middlewares/          # Autenticación JWT/cookie, RBAC, validación, seguridad y rate limit
│   ├── models/               # Modelos Sequelize y consultas operativas MySQL 8.0
│   ├── routes/               # Rutas REST (auth, health, operations, features)
│   ├── services/             # Lógica de negocio, 9 agentes de IA, integraciones CR y Ley 8968
│   └── tests/                # Suites Jest (unitarias e integración) y prueba real de IA
├── database/                 # Esquema y migraciones oficiales MySQL 8.0
│   ├── migrations/           # 001-schema.sql, 002-triggers.sql, 003-datos-iniciales.sql
│   ├── seed.sql              # Datos sintéticos para pruebas y desarrollo
│   ├── modelo-er.md          # Diagrama entidad–relación
│   └── diccionario.md        # Diccionario completo de datos
├── n8n/                      # 4 workflows multi-paso exportados (WF-01 a WF-04) y guía
└── docs/                     # Anteproyecto, Catálogo de Mockups, Libro de Marca y Políticas
```

## Documentación del proyecto

- [Anteproyecto oficial de RutaSegura CR (PDF)](docs/Anteproyecto_RutaSegura_CR.pdf)
- [Catálogo de Mockups — Anexo A (PDF)](docs/Catalogo_de_Mockups_RutaSegura_CR.pdf)
- [Libro de Marca — Anexo B (PDF)](docs/Libro_de_Marca_RutaSegura_CR.pdf)
- [Política de privacidad y términos de uso (v2.0)](docs/POLITICAS.md)
- [Guía del backend, 9 agentes de IA y APIs externas](backend/README.md)
- [Modelo entidad–relación](database/modelo-er.md) y [diccionario de datos](database/diccionario.md)
- [Workflows de automatización en n8n](n8n/README.md)
