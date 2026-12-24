# KDA Gota — configuración local y despliegue

Guía de ejecución para el backend actual. El corte documentado cubre solo bebederos (`RF-01` a `RF-07`) sobre SQLite. Baños, grifos de uso libre, análisis fisicoquímicos (`RF-08`), notificaciones (`RF-10`), datos abiertos (`RF-11`), PostgreSQL/PostGIS y servidores PUCP no forman parte de este despliegue.

Para endpoints, payloads, errores y el checklist de frontend, consulta [`KDA_back/API_CONTRACT.md`](./KDA_back/API_CONTRACT.md) y [`KDA_back/README.md`](./KDA_back/README.md).

## Arquitectura actual

Producción corre en Cloudflare (ver [Cloudflare](#cloudflare-producción)); lo que sigue describe la ejecución con Node. Express sirve API y frontend estático desde el mismo origen. La API consume bebederos desde SQLite; los archivos de fotos se guardan aparte en `STORAGE_DIR` (localmente `uploads`) y no en la base de datos. El stack requiere Node.js 22 (`>=22.6`), Express, Prisma 7 y SQLite.

El backend entrega datos reales para `GET /api/v1/bebederos`, crea reportes públicos en estado de flujo `PENDIENTE`, sirve una ficha pública por `GET /api/v1/bebederos/:id` y resuelve las etiquetas QR así:

```text
QR → ${APP_URL}/q/F10F54D0 → 302 → ${FRONTEND_URL}/bebederos/1?qr=1
```

`APP_URL` es el origen de la API incluido en la etiqueta; `FRONTEND_URL` es el destino de la redirección. Si `FRONTEND_URL` no se define, el backend usa `APP_URL` y, como último fallback, localhost. La ficha pública contiene estado actualizado, coordenadas, pabellón y campos permitidos de reportes activos; no incluye correo, observaciones privadas ni `foto_key`. Códigos inexistentes o revocados producen `404`.

## Acceso y privacidad

| Público, sin JWT | Protegido |
|---|---|
| `GET /api/v1/health`, `GET /api/v1/bebederos`, `/api/v1/bebederos/pabellon/:id`, `/api/v1/bebederos/:id` | Gestión de bebederos: `POST`, `PUT`, `DELETE` bajo `/api/v1/bebederos` — requiere rol `ADMIN`. |
| `POST /api/v1/reportes` | Lectura y gestión de reportes (`GET`, `PUT`, `DELETE`) — requiere rol `ADMIN`. |
| `GET /q/:codigo`; lecturas `/api/v1/codigos`, incluido SVG | Creación, modificación, reasignación y revocación de códigos QR — requiere rol `ADMIN`. |
| `POST /api/v1/auth/sign-in` | `POST /api/v1/auth/sign-up` requiere JWT, aunque no exige específicamente rol `ADMIN`. |

`correo_reporte` es opcional; nunca se devuelve en claro y en las lecturas administrativas se enmascara. No se almacenan DNI, IP ni coordenadas del dispositivo. Las fotos se re-encodean con `sharp` para eliminar metadatos EXIF/GPS; `foto_key` no se expone. Los códigos QR son identificadores cortos, no credenciales.

CORS aplica una allowlist: configura `CORS_ORIGINS` con orígenes completos separados por comas. En desarrollo se permiten además `http://localhost:5500` y `http://127.0.0.1:5500`. No se usa CORS abierto. Con `NODE_ENV=production`, `JWT_SECRET` es obligatorio.

## Variables de entorno

`KDA_back/src/config/env.js` carga `.env.${NODE_ENV || 'development'}.local`. En `npm run dev`, si no se exporta `NODE_ENV`, el archivo es `KDA_back/.env.development.local`. **Revísalo antes de editarlo y no lo sobrescribas.** Si todavía no existe, crea una copia de `KDA_back/.env.example` con ese nombre y ajusta valores locales.

`npm run start:prod` ejecuta, en orden, `prisma migrate deploy`, el seed y la aplicación; el script no asigna `NODE_ENV` por sí mismo. Render sí establece `NODE_ENV=production`; en ese servicio las variables de entorno se inyectan desde su panel/Blueprint. Prisma CLI carga `dotenv/config` (que puede leer `.env`) y `prisma.config.ts` carga además `.env.${NODE_ENV || 'development'}.local`. Mantén un solo `DATABASE_URL` coherente entre archivos/entorno, especialmente al ejecutar migraciones.

Variables principales definidas en `KDA_back/.env.example`:

| Variable | Propósito |
|---|---|
| `PORT`, `NODE_ENV` | Puerto y entorno de ejecución. |
| `DATABASE_URL` | Archivo SQLite; para persistencia debe ubicarse dentro del volumen montado. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Firma y duración de tokens. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Cuenta inicial `ADMIN` creada por seed. Sin contraseña el seed no crea la cuenta nueva. |
| `APP_URL` | URL absoluta pública de la API incluida en `/q/:codigo`. Debe ser accesible desde quien escanea. |
| `FRONTEND_URL` | Origen de la página a la que redirige el QR. |
| `CORS_ORIGINS` | Allowlist de orígenes frontend cross-origin. |
| `QR_SALT` | Sal estable para derivar códigos cortos; no cambiar si hay etiquetas impresas. |
| `STORAGE_PROVIDER`, `STORAGE_DIR` | Adaptador local y ruta física de archivos (defaults `local` y `uploads`). |
| `STORAGE_PUBLIC_URL` | Prefijo público de fotos: `/uploads` mismo origen; URL absoluta cross-origin. |
| `STORAGE_ADAPTER_MODULE` | Módulo implementador de storage externo si no se usa `local`. |

Si frontend/API comparten origen, `/uploads` resuelve las fotos. Con frontend en `http://localhost:5500` y API en `http://localhost:3000`, configura en el entorno local:

```dotenv
FRONTEND_URL="http://localhost:5500"
CORS_ORIGINS="http://localhost:5500"
STORAGE_PUBLIC_URL="http://localhost:3000/uploads"
```

El origen `localhost:5500` ya está permitido en desarrollo; incluirlo explícitamente deja clara la configuración deseada. También está permitido `127.0.0.1:5500`. El nuevo frontend debe implementar la ruta `/bebederos/:id?qr=1`, enviar fotos con `multipart/form-data` usando el campo `foto` y resolver el `foto_url` devuelto.

## Arranque local

Desde PowerShell o una terminal:

```bash
cd KDA_back
# Revisa .env.development.local; no lo sobrescribas si ya existe.
npm run setup
npm run dev
```

`npm run setup` instala dependencias, genera Prisma, ejecuta migraciones pendientes y el seed. Antes de ejecutarlo sobre una base existente, lee la advertencia de migraciones abajo: hay una migración histórica destructiva. Para una instalación nueva, usa `.env.development.local` con `DATABASE_URL="file:./dev.db"` y credenciales locales adecuadas.

La app queda en `http://localhost:3000`; Express también sirve `KDA_front` estático en el mismo origen. Para un frontend separado con Live Server, abre el origen frontend y usa los valores cross-origin indicados arriba.

## Migraciones y SQLite

Migraciones relevantes:

- `20261217230000_user_role`: añade `User.role`, con default `USER`.
- `20261218000000_reporte_foto`: agrega `Reporte.foto_url` y `Reporte.foto_key`.
- `20261218010000_codigo_qr_codigo_unique`: añade índice único sobre `CodigoQR.codigo`.
- `20261117000000_bebedero_codigo`: migración histórica que ejecuta `DELETE` sobre `ControlCalidad`, `Reporte`, `CodigoQR`, `Bebedero` y `Pabellon`.

La migración histórica **no se debe editar ni aplicar a ciegas** sobre una base que tenga datos que conservar. Antes de cualquier `migrate deploy`, comprueba `npx prisma migrate status`, localiza la BD exacta de `DATABASE_URL` y realiza/verifica un backup. Si `20261117000000_bebedero_codigo` está pendiente, detén el despliegue y resuelve el plan de datos antes de aplicar.

La migración de unicidad QR no elimina duplicados: si existen, SQLite rechaza el índice y conserva las filas. Ejecuta este preflight y resuelve resultados explícitamente antes de desplegar:

```sql
SELECT codigo, COUNT(*) AS cantidad
FROM "CodigoQR"
GROUP BY codigo
HAVING COUNT(*) > 1;
```

El seed omite crear bebederos si la tabla ya contiene alguno; para bebederos activos crea los códigos QR que falten y no borra reportes como parte de su ejecución normal.

## Cloudflare (producción)

Dirección: <https://kda-gota.dscpucp.workers.dev>, en la cuenta de Cloudflare de DSC PUCP (`account_id` en `wrangler.jsonc`). Todo cabe en el plan gratuito. La configuración está en [`KDA_back/wrangler.jsonc`](./KDA_back/wrangler.jsonc).

| Pieza | En Node (local, Render) | En Cloudflare |
|---|---|---|
| Frontend | `express.static` | Static Assets, desde `KDA_front` |
| API (Express) | `app.js` | `worker.js`, dentro de un Durable Object |
| Base de datos | SQLite en archivo | D1 `kda-gota`, con las mismas migraciones de Prisma |
| Fotos | `STORAGE_DIR` | Workers KV `kda-gota-fotos` |
| Limpieza de EXIF/GPS | `sharp` | binding Images (5000 fotos al mes gratis) |

El código común está en `src/crear-app.js`. Lo que cambia por plataforma se elige en `imports` de `KDA_back/package.json`: archivos `*.node.js` y `*.workerd.js`. Express corre en un Durable Object porque el plan gratuito da 10 ms de CPU por petición a un Worker y el login con bcrypt necesita unos 100 ms.

Cada push a `main` despliega solo con Workers Builds (directorio raíz `KDA_back`, compilación `npx prisma generate`, despliegue `npm run cf:deploy`). El token que usa (Settings > Builds > API token) pertenece al usuario de Cloudflare que lo creó y deja de servir si esa persona sale de la cuenta; el actual es del usuario de DSC, y conviene que siga así. Necesita permiso para editar D1, porque el despliegue aplica las migraciones.

A mano, desde `KDA_back` y con `npx wrangler login` hecho:

```bash
npm run cf:dev      # local, con el runtime de Workers
npm run cf:deploy   # aplica migraciones pendientes en D1 y despliega
npm run cf:seed     # bebederos, códigos QR y cuenta admin que falten (idempotente)
```

`cf:dev` necesita un `KDA_back/.dev.vars` con `JWT_SECRET` y, la primera vez, `npx wrangler d1 migrations apply DB --local` y `npm run cf:seed -- --local`.

Para crear la cuenta de administrador, define la contraseña solo en tu terminal (PowerShell). El correo por defecto es `admin@pucp.edu.pe`; se cambia con `$env:ADMIN_EMAIL`:

```powershell
$env:ADMIN_PASSWORD = Read-Host -MaskInput "Contraseña"; npm run cf:seed; Remove-Item Env:ADMIN_PASSWORD
```

Al marcar un reporte como resuelto se avisa por Gmail a quien dejó su correo. Usa dos secretos del Worker: `SMTP_USER` (la cuenta) y `SMTP_PASS` (una [contraseña de aplicación](https://myaccount.google.com/apppasswords)). Sin ellos el reporte se resuelve igual y el panel indica que el aviso no salió. Cada reporte nuevo se avisa a `AVISOS_CORREO` (secreto opcional, varios correos separados por comas) o, si no existe, a `SMTP_USER`.

`worker.js` acepta hasta 30 reportes por minuto desde una misma IP (`ratelimits` en `wrangler.jsonc`).

`JWT_SECRET` es un secreto del Worker (`npx wrangler secret put JWT_SECRET`); cambiarlo cierra todas las sesiones. Antes de imprimir etiquetas, decide el dominio definitivo y ponlo en `APP_URL`: es la dirección que queda dentro de cada QR.

Antes de una migración que borre datos, haz una copia con `npx wrangler d1 export DB --remote --output respaldo.sql`.

## Render: demo efímera frente a despliegue persistente

El [`render.yaml`](./render.yaml) actual configura una demo gratuita con SQLite en `file:./dev.db`, sin disco persistente. El plan free no garantiza que SQLite o `STORAGE_DIR` sobrevivan reinicios, redeploys o ciclos del servicio; los nuevos reportes y fotos pueden perderse. El `startCommand` ejecuta `npm run start:prod`, por lo tanto también aplica migraciones pendientes. Revisa las advertencias anteriores antes de activar auto-deploy.

El Blueprint configura `NODE_ENV=production`, `JWT_SECRET` generado, `APP_URL` y `QR_SALT`; no configura `FRONTEND_URL`, `CORS_ORIGINS` ni `STORAGE_*`. En ese despliegue de mismo origen, `FRONTEND_URL` cae a `APP_URL` y el storage local cae a `uploads` con `STORAGE_PUBLIC_URL=/uploads`. `ADMIN_PASSWORD` se solicita a través de `sync: false`.

Para persistencia/producción:

1. Monta un volumen persistente y configura `DATABASE_URL` hacia el archivo SQLite ubicado dentro del volumen.
2. Persiste también `STORAGE_DIR`, o utiliza un adaptador externo mediante `STORAGE_PROVIDER` y `STORAGE_ADAPTER_MODULE` con credenciales, retención y URL pública configuradas.
3. Configura explícitamente `FRONTEND_URL` si el frontend está separado y `CORS_ORIGINS` con sus orígenes exactos.
4. Mantén `JWT_SECRET` secreto y estable, `QR_SALT` estable y respalda/verifica SQLite antes de migrar.
5. Revisa los avisos/dependencias de `npm audit`; no se asume que una instalación pase una auditoría de seguridad por el hecho de desplegar.

No ejecutar `cors()` abierto ni aceptar orígenes indiscriminadamente. Para revisar el contrato exacto de integración, consulta [`KDA_back/API_CONTRACT.md`](./KDA_back/API_CONTRACT.md).
