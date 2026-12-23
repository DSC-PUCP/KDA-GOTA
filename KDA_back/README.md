# KDA Gota — Backend (`KDA_back`)

API REST de KDA Gota para la gestión de bebederos de GEMRA PUCP.

> **Alcance de este corte:** bebederos (`RF-01` a `RF-07`) y un resumen agregado público para datos abiertos (`RF-11`) sobre SQLite. El resumen no incluye mediciones fisicoquímicas; el análisis completo de calidad de agua (`RF-08`), baños, grifos de uso libre, notificaciones (`RF-10`), la futura migración a PostgreSQL/PostGIS y el despliegue en servidores PUCP quedan fuera.

## Requisitos RF-01 a RF-07

| RF | Estado | Endpoint(s) y comportamiento |
|---|---|---|
| RF-01 | Implementado | `GET /api/v1/bebederos` lee SQLite; devuelve coordenadas `Float`, estado operativo normalizado y conteo de reportes activos. |
| RF-02 | Implementado | `POST /api/v1/reportes` admite `FUGA` y sus alias cerrados; crea el flujo como `PENDIENTE`. |
| RF-03 | Implementado | El reporte acepta por separado `AGUA_TURBIA`, `MAL_OLOR` y `MAL_SABOR`; rechaza categorías desconocidas con `400`. |
| RF-04 | Implementado | El reporte acepta `FUERA_DE_SERVICIO`; `PUT /api/v1/bebederos/:id` valida estado y coordenadas y requiere `ADMIN`. |
| RF-05 | Implementado | Un archivo opcional `foto` por reporte; JPEG/PNG/WebP, máximo 5 MiB, contenido validado y EXIF eliminado por `sharp`. La imagen va a storage, no a SQLite. |
| RF-06 | Implementado | El reporte se asocia a `bebedero_id` entero positivo existente; no persiste coordenadas del dispositivo, DNI ni IP. |
| RF-07 | Implementado | QR corto único; `/q/:codigo` redirige a la ficha pública, y el alta/reasignación/revocación de códigos requiere `ADMIN`. |
| RF-11 (resumen MVP) | Agregación básica | `GET /api/v1/datos-abiertos/resumen` ofrece conteos/series agregadas y filtros opcionales por fecha; no hay mediciones fisicoquímicas (`RF-08`). |

El contrato detallado, incluidos alias y ejemplos de payload/respuesta, está en [`API_CONTRACT.md`](./API_CONTRACT.md).

## Stack

- Node.js 22 (`>=22.6`), Express 4.
- Prisma 7 y SQLite.
- `sharp` para validar/re-encodear imágenes y eliminar EXIF/GPS.
- Multer para recibir la foto opcional como `multipart/form-data`.

## Endpoints para integrar el frontend

| Método y ruta | Acceso | Uso |
|---|---|---|
| `GET /api/v1/bebederos` | Público | Datos para el mapa y conteo de reportes activos. |
| `GET /api/v1/bebederos/:id` | Público | Ficha actualizada y segura del bebedero. |
| `GET /api/v1/bebederos/pabellon/:id` | Público | Bebederos activos de un pabellón. |
| `POST /api/v1/reportes` | Público | Crear reporte pendiente, con JSON o foto opcional. |
| `GET /q/:codigo` | Público | Redirigir al frontend: `/bebederos/:id?qr=1`. |
| `GET /api/v1/codigos`, `GET /api/v1/codigos/:codigo/imagen.svg` | Público | Consultar etiquetas e imagen SVG QR. |
| `GET /api/v1/datos-abiertos/resumen` | Público | Resumen agregado seguro con filtros `desde`/`hasta`. |
| `GET /api/v1/datos-abiertos/resumen.csv` | Público | Exportación CSV de las mismas agregaciones y filtros. |
| `POST /api/v1/auth/sign-in` | Público | Obtener JWT para iniciar sesión. |
| `PUT`/`POST`/`DELETE /api/v1/bebederos...` | `ADMIN` | Crear, actualizar o desactivar bebederos. |
| `POST`/`PUT`/`DELETE /api/v1/codigos...` | `ADMIN` | Crear, reasignar, actualizar o revocar códigos QR. |
| `POST`/`PUT`/`DELETE /api/v1/pabellones...` | `ADMIN` | Crear, actualizar o desactivar pabellones. |
| `GET`/`PUT`/`DELETE /api/v1/reportes...` | `ADMIN` | Consultar y gestionar reportes; correo enmascarado. |

Las rutas de administración exigen Bearer JWT y `User.role = ADMIN`; un usuario autenticado sin ese rol recibe `403`. El endpoint de registro `/api/v1/auth/sign-up` y el módulo `/api/v1/users` exigen JWT y rol `ADMIN`; el login (`sign-in`) no depende del rol. Consulta [el contrato](./API_CONTRACT.md) para el inventario exacto.

## Privacidad y seguridad

- `correo_reporte` es opcional; no se devuelve completo. Las lecturas administrativas lo enmascaran y agregan `tiene_correo`.
- No se persisten DNI, IP ni coordenadas de dispositivo. La ubicación del reporte se resuelve por `bebedero_id`.
- Las fotos se almacenan fuera de SQLite. `sharp` re-encodea la imagen para eliminar EXIF/GPS; `foto_key` no se incluye en respuestas.
- La ficha individual pública solo expone campos definidos de bebedero, pabellón y reportes activos; no expone correo, observación ni clave de storage.
- Los códigos QR son identificadores públicos cortos, no tokens ni credenciales. Su unicidad está respaldada por un índice SQLite; los duplicados devuelven `409`.
- CORS usa allowlist: configura `CORS_ORIGINS` con orígenes completos separados por comas. En desarrollo también se admiten `http://localhost:5500` y `http://127.0.0.1:5500`.
- En `NODE_ENV=production`, el servidor no arranca sin `JWT_SECRET`. El registro público está cerrado.

## Datos abiertos — RF-11 (resumen MVP)

El endpoint público `GET /api/v1/datos-abiertos/resumen` recibe filtros opcionales `desde` y `hasta` (`YYYY-MM-DD` o ISO datetime) y devuelve conteos, agrupaciones mensuales UTC y un top de cinco bebederos. Las fechas filtran reportes; el conteo del inventario de bebederos siempre representa los bebederos activos actuales. Categorías y estados de flujo usan la misma normalización que los reportes, y las claves principales se devuelven incluso cuando su conteo es cero.

La respuesta contiene `bebederos_por_estado`, `reportes_por_categoria`, `reportes_por_flujo`, `serie_temporal`, `top_bebederos` y `meta` (`alcance: "bebederos_mvp"`, `calidad_fisicoquimica_disponible: false`, `generado_en`). Solo se exponen identificador/código visible y conteos agregados; no se devuelven observaciones, correos, fotos ni claves de storage. `GET /api/v1/datos-abiertos/resumen.csv` exporta los mismos datos, con celdas escapadas y mitigación de fórmulas CSV. Los formatos inválidos o rangos de fecha invertidos responden `400`.

El ejemplo completo de JSON y el contrato de filtros están en [`API_CONTRACT.md`](./API_CONTRACT.md).

## Arranque local

Desde la raíz del repositorio:

1. Revisa `KDA_back/.env.development.local` si ya existe; **no lo sobrescribas**. Si falta, crea ese archivo copiando `KDA_back/.env.example` y ajusta los valores.
2. Para frontend y API en el mismo origen, `STORAGE_PUBLIC_URL=/uploads` es válida. Si frontend corre en otro origen (por ejemplo Live Server en `http://localhost:5500` y API en `http://localhost:3000`), configura:
   ```dotenv
   FRONTEND_URL="http://localhost:5500"
   CORS_ORIGINS="http://localhost:5500"
   STORAGE_PUBLIC_URL="http://localhost:3000/uploads"
   ```
   El segundo origen local `http://127.0.0.1:5500` también se permite en desarrollo. Incluye la URL de la API en `STORAGE_PUBLIC_URL` para que el navegador solicite la foto al servidor correcto.
3. Antes de ejecutar migraciones sobre una base existente, lee la advertencia de migraciones abajo y [`API_CONTRACT.md`](./API_CONTRACT.md). La migración histórica `20261117000000_bebedero_codigo` puede borrar datos si aún está pendiente.
4. En `KDA_back`, instala dependencias, genera Prisma, migra y siembra:
   ```bash
   cd KDA_back
   npm run setup
   ```
5. Inicia el servidor:
   ```bash
   npm run dev
   ```
   La API queda disponible en `http://localhost:3000`.

El seed no carga bebederos cuando ya encuentra alguno; agrega códigos QR faltantes y crea la cuenta inicial si corresponde. No borra reportes como parte de su ejecución normal.

## Variables de entorno

La aplicación y Prisma CLI cargan `.env.${NODE_ENV || 'development'}.local`; si no se define `NODE_ENV`, es `.env.development.local`. `npm run start:prod` **no establece `NODE_ENV` por sí solo**. Render sí lo establece como `production`, por lo que la app buscará `.env.production.local` además de las variables del servicio. Prisma CLI también importa `dotenv/config`, que puede cargar `.env`; por eso evita mantener valores `DATABASE_URL` distintos entre `.env` y el archivo de entorno local.

| Variable | Uso y valor relevante |
|---|---|
| `NODE_ENV`, `PORT` | Entorno (Render usa `production`) y puerto (`3000` local; Render inyecta el suyo). |
| `DATABASE_URL` | Archivo SQLite, por ejemplo `file:./dev.db`; en hosting persistente debe apuntar dentro del volumen. |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Firma y duración JWT; el secreto es obligatorio en producción. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Datos para sembrar la cuenta inicial `ADMIN`; sin contraseña el seed no crea una cuenta nueva. |
| `APP_URL` | Origen público de la API; se usa en la URL escaneable `/q/:codigo` incluida en el QR. |
| `FRONTEND_URL` | Origen al que redirige `/q/:codigo`; si falta, cae a `APP_URL` y luego a localhost. |
| `CORS_ORIGINS` | Allowlist de orígenes frontend exactos separados por comas; no incluir rutas. |
| `QR_SALT` | Sal estable para derivar códigos; cambiarla invalida QR deterministas existentes. |
| `STORAGE_PROVIDER` | `local` por defecto; un proveedor distinto requiere adaptador. |
| `STORAGE_DIR` | Carpeta de archivos local (por defecto `uploads`); en hosting debe persistir. |
| `STORAGE_PUBLIC_URL` | Prefijo público de fotos: `/uploads` mismo origen o URL absoluta cross-origin. |
| `STORAGE_ADAPTER_MODULE` | Módulo externo que implementa `putObject` y `deleteObject`. |

La lista completa y los valores de ejemplo están en [`.env.example`](./.env.example).

## Migraciones y datos

- `20261217230000_user_role`: añade `User.role`, con valor predeterminado `USER`.
- `20261218000000_reporte_foto`: aditiva; agrega `Reporte.foto_url` y `Reporte.foto_key`.
- `20261218010000_codigo_qr_codigo_unique`: aditiva; crea índice único para `CodigoQR.codigo`. Antes de aplicarla a una base existente, ejecuta:
  ```sql
  SELECT codigo, COUNT(*) AS cantidad
  FROM "CodigoQR"
  GROUP BY codigo
  HAVING COUNT(*) > 1;
  ```
  Si devuelve filas, la migración falla sin borrar ni reescribir esos códigos; resuelve duplicados explícitamente antes de reintentar.
- `20261117000000_bebedero_codigo`: migración histórica que ejecuta `DELETE` sobre `ControlCalidad`, `Reporte`, `CodigoQR`, `Bebedero` y `Pabellon`. No la edites ni ejecutes `migrate deploy` a ciegas si está pendiente; respalda y verifica la base primero.

## Pendientes de integración y producción

- El frontend nuevo debe implementar `/bebederos/:id?qr=1`, enviar fotos mediante `multipart/form-data` (`foto`) y resolver `foto_url` desde el origen correcto.
- El hosting persistente necesita volumen para **ambos** el archivo SQLite indicado por `DATABASE_URL` y `STORAGE_DIR`, o un adaptador externo con URL pública y credenciales configuradas. `render.yaml` describe una demo efímera sin volumen.
- Revisar los avisos/dependencias reportados por `npm audit` antes de publicar; no se incluyen como garantía de auditoría de seguridad.

## Documentación relacionada

- [`API_CONTRACT.md`](./API_CONTRACT.md): endpoints, payloads, respuestas, privacidad y errores.
- [`DESPLIEGUE.md`](../DESPLIEGUE.md): configuración local y opciones de despliegue.
