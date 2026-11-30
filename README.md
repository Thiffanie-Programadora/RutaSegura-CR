# RutaSegura CR

Portal responsive de transporte estudiantil para FWD Costa Rica. La interfaz usa React, Vite, Tailwind CSS y React Router. La API local usa Express, Sequelize y SQLite.

## Vista local

Con Node.js 24, ejecuta en PowerShell desde la raíz:

```powershell
npm.cmd ci
npm.cmd ci --prefix backend
```

Para una primera instalación de desarrollo, copia backend/.env.example a backend/.env y configura un JWT_SECRET aleatorio de al menos 32 bytes. Para incluir los registros y documentos ficticios, ejecuta el seed una sola vez sobre un archivo nuevo:

```powershell
npm.cmd --prefix backend run db:init -- --demo
```

Abre dos terminales y ejecuta un comando en cada una:

```powershell
npm.cmd --prefix backend start
npm.cmd run dev
```

Vite informa la dirección local, normalmente http://localhost:5173. La API escucha en 127.0.0.1:3001 y Vite le reenvía las solicitudes a /api.

## Acceso y demostración

- / abre la portada pública de RutaSegura CR. /login permite iniciar sesión. En /registro se crea una cuenta familiar y se aceptan los documentos vigentes que devuelve la API.
- /demo permite recorrer los módulos del catálogo por perfil sin iniciar sesión. Sus nombres, métricas y operaciones son ficticios.
- Los portales autenticados consultan los listados administrativos, los indicadores de auditoría, los estudiantes, el historial familiar de pagos y los avisos de ausencia registrados.
- La recuperación de contraseña, el seguimiento GPS, la custodia operativa, el escaneo NFC/QR, la inspección operativa, el envío de ausencias, las integraciones externas, los agentes de IA y la baja de cuenta tienen vista de demostración o de disponibilidad. Sus servicios siguen pendientes.

## Comprobar cambios

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd test
```

Consulta [la API del backend](backend/README.md) y [el modelo de datos](database/modelo-er.md).
