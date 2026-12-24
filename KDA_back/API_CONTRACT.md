# Contrato HTTP — API de bebederos

Base local habitual: `http://localhost:3000`. Las respuestas JSON tienen forma `{ "success": true, "data": ... }` salvo que se indique otra cosa. Los errores JSON usan `{ "success": false, "error": "..." }`. Este contrato describe el backend implementado en `KDA_back`; rutas del futuro frontend son responsabilidad de `KDA_front`.

## Estados de reportes y alias admitidos

En `Reporte`, `tipo` es el **estado del flujo** y `estado` es la **categoría del problema**. No intercambies ambos campos.

| Campo | Valores almacenados | Entrada aceptada |
|---|---|---|
| `tipo` (flujo) | `PENDIENTE`, `REVISION`, `RESUELTO` | Esos tres valores y el alias `EN_REVISION` → `REVISION`. La normalización también acepta diferencias de mayúsculas, acentos, espacios, `/` y `-`. |
| `estado` (categoría) | Los valores canónicos de la columna izquierda | Alias cerrados: `FUGA`, `FUGA_DE_AGUA`, `FUGA_O_GOTEO` → `FUGA`; `AGUA_TURBIA` → `AGUA_TURBIA`; `MAL_OLOR` → `MAL_OLOR`; `MAL_SABOR` → `MAL_SABOR`; `FUERA_DE_SERVICIO`, `NO_SALE_AGUA_FUERA_DE_SERVICIO` → `FUERA_DE_SERVICIO`; `CALIDAD_AGUA`, `FILTRO_EN_MAL_ESTADO_AGUA_CON_MAL_SABOR_U_OLOR` → `CALIDAD_AGUA`; `BAJA_PRESION_CHORRO_DEBIL` → `BAJA_PRESION`; `DANO_FISICO_VANDALISMO` → `DANO_FISICO`; `FALTA_DE_HIGIENE` → `FALTA_DE_HIGIENE`; `OTRO` → `OTRO`. |

El POST público asigna `tipo: "PENDIENTE"` si se omite y rechaza cualquier otro estado del flujo con `400`. No acepta texto libre para categorías. La normalización de categorías ignora mayúsculas/minúsculas, acentos, espacios, `/` y `-`, pero solo acepta las claves explícitas anteriores.

El estado operativo de un bebedero devuelve uno de `ACTIVO`, `MANTENIMIENTO` o `FUERA DE SERVICIO`. Se normalizan al leer los alias `FUNCIONANDO` → `ACTIVO` y `FUERA_DE_SERVICIO` → `FUERA DE SERVICIO`; un valor inválido persistido produce `500`, no se convierte silenciosamente en verde. Para crear/actualizar se aceptan `ACTIVO`/`FUNCIONANDO`, `MANTENIMIENTO`, `FUERA_DE_SERVICIO`/`FUERA DE SERVICIO`.

## Endpoints públicos y autenticación

Los endpoints protegidos usan `Authorization: Bearer <JWT>`. Un token válido de usuario inactivo se rechaza con `401`; una ruta que requiere `ADMIN` devuelve `403` si el usuario no tiene `User.role = "ADMIN"`.

| Método y ruta | Acceso | Entrada | Respuesta de éxito | Errores HTTP relevantes |
|---|---|---|---|---|
| `GET /api/v1/health` | Público | Sin cuerpo | `200` `{ "success": true, "status": "ok" }` | — |
| `GET /api/v1/datos-abiertos/resumen` | Público | Query opcional `desde`, `hasta` (`YYYY-MM-DD` o ISO datetime) | `200` `{ "success": true, "data": { ... } }`; detalle abajo. | `400` fecha inválida, repetida/no escalar o rango invertido. |
| `GET /api/v1/datos-abiertos/resumen.csv` | Público | Mismos filtros | `200`, `Content-Type: text/csv; charset=utf-8`; CSV agregado con BOM UTF-8. | `400` fecha inválida, repetida/no escalar o rango invertido. |
| `GET /api/v1/bebederos` | Público | Sin cuerpo | `200` `{ "success": true, "data": [ ... ] }` | `500` si la BD contiene estado operativo inválido. |
| `GET /api/v1/bebederos/pabellon/:id` | Público | `id` positivo | `200` `{ "success": true, "data": [ ... ] }` | `400` ID inválido; `500` estado persistido inválido. |
| `GET /api/v1/bebederos/:id` | Público | `id` positivo | `200` ficha pública `{ "success": true, "data": { ... } }` | `400` ID inválido; `404` bebedero inexistente/inactivo; `500` estado persistido inválido. |
| `POST /api/v1/reportes` | Público | JSON o multipart descrito abajo | `201` `{ "success": true, "data": { ... } }` | `400` validación/foto/formato; `404` bebedero inexistente/inactivo. |
| `GET /q/:codigo` | Público | Código corto | `302` `Location: ${FRONTEND_URL}/bebederos/:id?qr=1` | `404` código inexistente/revocado o bebedero inactivo. |
| `GET /api/v1/codigos` | Público | Sin cuerpo | `200` `{ "success": true, "data": [ ... ] }`; cada elemento incluye los datos actuales del código, bebedero y `url` escaneable. | — |
| `GET /api/v1/codigos/codigo/:id` | Público | ID positivo del bebedero | `200` `{ "success": true, "data": { ... } }` | `400` ID inválido; `404` sin QR activo. |
| `GET /api/v1/codigos/:codigo/imagen.svg` | Público | Código corto | `200`, `Content-Type: image/svg+xml` (contenido SVG, no JSON). | `404` QR inexistente/revocado o bebedero inactivo. |
| `GET /api/v1/codigos/:id` | Público | ID positivo del registro QR | `200` `{ "success": true, "data": { ... } }` | `400` ID inválido; `404` código inactivo/inexistente. |
| `POST /api/v1/auth/sign-in` | Público | `{ "correo": "...", "password": "..." }` | `200` `{ "success": true, "message": "...", "data": { "token": "...", "user": { ... } } }` | `401` contraseña incorrecta; `404` usuario inexistente. |
| `POST /api/v1/auth/sign-up` | JWT de `ADMIN` | `{ "correo": "...", "password": "..." }` | `201` crea usuario y devuelve token/usuario sin contraseña | `401` sin JWT; `403` si no es `ADMIN`; `409` correo existente. Acepta `role` opcional (`USER` por defecto o `ADMIN`); valida correo y contraseña de al menos 8 caracteres (`400`). |
| `POST /api/v1/auth/sign-out` | Ruta pública | Sin cuerpo requerido | `200` `{ "success": true, "message": "..." }` | El cierre efectivo consiste en eliminar el token en el cliente; el endpoint no revoca JWT. |
| `POST /api/v1/bebederos` | `ADMIN` | `{ "codigo": "...", "latitud": -12.06, "longitud": -77.08, "estado": "ACTIVO", "pabellon_id": 1 }`; `estado` puede omitirse y usa el default de SQLite (`ACTIVO`). Genera su código QR; si `codigo` es de un bebedero eliminado, lo recupera con su historial. | `201` `{ "success": true, "data": { ... } }` | `400` campos/estado/coordenadas inválidos; `401`/`403`; `409` código de bebedero duplicado. |
| `PUT /api/v1/bebederos/:id` | `ADMIN` | Campos opcionales entre `codigo`, `latitud`, `longitud`, `estado`, `activo`, `pabellon_id` | `200` `{ "success": true, "data": { ... } }` | `400` ID/campo/estado/coordenadas inválidos; `401`/`403`; `404` bebedero inexistente/inactivo; `409` código duplicado. |
| `DELETE /api/v1/bebederos/:id` | `ADMIN` | JSON con `{ "deleted_by": 1 }` | `200` `{ "success": true, "message": "Bebedero deleted successfully" }` (desactivación lógica) | `400` ID inválido; `401`/`403`; `404` inexistente/inactivo. |
| `POST /api/v1/codigos` | `ADMIN` | `{ "bebedero_id": 1, "codigo": "F10F54D0" }`; `codigo` opcional (se deriva si se omite) | `201` `{ "success": true, "data": { ... } }` | `400` ID/código inválidos; `401`/`403`; `404` bebedero inexistente/inactivo; `409` código QR duplicado. |
| `PUT /api/v1/codigos/:id` | `ADMIN` | Campos opcionales `codigo` (8 hex), `bebedero_id` positivo y `activo` booleano | `200` `{ "success": true, "data": { ... } }` | `400` ID/campo/código inválidos; `401`/`403`; `404` QR o bebedero inexistente/inactivo; `409` código duplicado. |
| `DELETE /api/v1/codigos/:id` | `ADMIN` | Sin campos requeridos | `200` `{ "success": true, "message": "Codigo QR deleted successfully" }` (revocación lógica) | `400` ID inválido; `401`/`403`; `404` QR inexistente/inactivo. |
| `GET /api/v1/reportes` | `ADMIN` | Query opcional `page`, `limit` (máximo 100), `tipo`, `problema`, `bebedero_id` | `200` `{ "success": true, "data": [ ... ], "meta": { "total": 0, "pagina": 1, "porPagina": 25, "paginas": 1 } }` | `400` `bebedero_id` inválido; `401`/`403`. |
| `GET /api/v1/reportes/resumen` | `ADMIN` | Sin cuerpo | `200` `{ "success": true, "data": { "total": 0, "porFlujo": {}, "porProblema": {}, "masReportados": [] } }` | `401`/`403`. |
| `GET /api/v1/reportes/bebedero/:id` | `ADMIN` | ID positivo del bebedero | `200` `{ "success": true, "data": [ ... ] }` | `400` ID inválido; `401`/`403`. |
| `GET /api/v1/reportes/:id` | `ADMIN` | ID positivo del reporte | `200` `{ "success": true, "data": { ... } }` | `400` ID inválido; `401`/`403`; `404` reporte inexistente/inactivo. |
| `PUT /api/v1/reportes/:id` | `ADMIN` | Campos opcionales `tipo`, `estado`, `fecha_revision`, `observacion`, `correo_reporte`, `activo`, `bebedero_id` | `200` `{ "success": true, "data": { ... } }`. Al pasar a `RESUELTO` un reporte con correo, se avisa a esa persona y `data.aviso_enviado` dice si salió | `400` validación; `401`/`403`; `404` reporte/bebedero inexistente. |
| `DELETE /api/v1/reportes/:id` | `ADMIN` | JSON con `{ "deleted_by": 1 }` | `200` `{ "success": true, "message": "Reporte deleted successfully" }` (desactivación lógica) | `400` ID inválido; `401`/`403`; `404` reporte inexistente/inactivo. |

Los errores de validación suelen tener cuerpo `{ "success": false, "error": "..." }`. El middleware convierte Prisma `P2002` a `409`, `P2003` a `400` y `P2025` a `404`. Los estados HTTP indicados corresponden a errores explícitos de las rutas/controladores; otros errores internos pueden responder `500`.

## Resumen público de datos abiertos — RF-11 (bebederos MVP)

`GET /api/v1/datos-abiertos/resumen` agrega conteos exclusivamente de bebederos y reportes activos asociados a bebederos activos. No devuelve filas de reportes ni campos personales, y no incluye ni implica mediciones fisicoquímicas. Sus filtros afectan grupos de reportes, serie y ranking; `bebederos_por_estado` describe todo el inventario activo actual, independientemente de las fechas.

`desde` y `hasta` son opcionales, aceptan fecha `YYYY-MM-DD` (día UTC completo, inclusivo) o fecha/hora ISO parseable. Para fechas con hora se aplica el instante indicado, incluidos los offsets de zona que incluya el valor. Se rechazan valores repetidos/no escalares, fechas imposibles, formatos no aceptados y `desde > hasta` con `400`. Los filtros se aplican a `Reporte.createdAt`, no a `fecha_revision`.

Ejemplo de respuesta (los conteos dependen de la base):

```json
{
  "success": true,
  "data": {
    "bebederos_por_estado": [
      { "estado": "ACTIVO", "total": 12 },
      { "estado": "MANTENIMIENTO", "total": 2 },
      { "estado": "FUERA DE SERVICIO", "total": 1 }
    ],
    "reportes_por_categoria": [
      { "categoria": "FUGA", "total": 3 },
      { "categoria": "AGUA_TURBIA", "total": 1 },
      { "categoria": "MAL_OLOR", "total": 0 },
      { "categoria": "MAL_SABOR", "total": 0 },
      { "categoria": "FUERA_DE_SERVICIO", "total": 2 }
    ],
    "reportes_por_flujo": [
      { "flujo": "PENDIENTE", "total": 4 },
      { "flujo": "REVISION", "total": 1 },
      { "flujo": "RESUELTO", "total": 1 }
    ],
    "serie_temporal": [
      { "mes": "2026-12", "total": 6 }
    ],
    "top_bebederos": [
      { "id": 1, "codigo": "BEB-GYM-01", "total_reportes": 3 }
    ],
    "meta": {
      "alcance": "bebederos_mvp",
      "calidad_fisicoquimica_disponible": false,
      "generado_en": "2026-12-18T12:00:00.000Z"
    }
  }
}
```

Los cinco grupos de categoría y los tres flujos se devuelven con total cero cuando no hay registros. Categorías/estados de flujo heredados se pasan por los mismos normalizadores del contrato de reportes y se acumulan en el valor canónico; categorías históricas válidas que no están en las cinco solicitadas y valores no reconocidos no se incluyen en esos grupos. El estado operativo se normaliza al leer; un valor de bebedero fuera del catálogo provoca `500`, no se convierte en `ACTIVO`. La serie agrupa reportes por mes UTC de `createdAt`. `top_bebederos` se limita a cinco y contiene solo `id`, `codigo` visible y `total_reportes`.

La exportación `GET /api/v1/datos-abiertos/resumen.csv` entrega esas mismas agregaciones en filas `seccion,clave,total`, incluyendo los filtros aplicados. El valor de `clave` es el estado/categoría/flujo/mes o código del bebedero según `seccion`; `total` es el conteo correspondiente. Las celdas se entrecomillan/escapan y valores textuales que pudieran interpretarse como fórmulas (prefijo `=`, `+`, `-` o `@`, incluso después de espacios) se prefijan con apóstrofo para mitigar CSV injection. Ambas rutas son públicas y no requieren JWT.

## Lectura de bebederos — RF-01

`Bebedero.latitud` y `longitud` son `Float` de SQLite/Prisma. El catálogo operativo canónico es `ACTIVO`, `MANTENIMIENTO`, `FUERA DE SERVICIO`; un estado inválido persistido produce error `500` durante la lectura, en lugar de devolver un estado que el frontend pueda pintar incorrectamente.

`GET /api/v1/bebederos` devuelve las columnas del bebedero, `pabellon`, `codigos_qr`, `reportes` y `_count`. Por compatibilidad, `reportes` contiene **solo** `{ "id": number }` por reporte activo; `_count.reportes` es el conteo de reportes activos. No se devuelven correos en esta lista. La relación `codigos_qr` se incluye tal como está almacenada (no se filtra allí por activo).

`GET /api/v1/bebederos/:id` es la ficha pública actualizada sin JWT. Su forma seleccionada es:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "codigo": "BEB-GYM-01",
    "latitud": -12.066,
    "longitud": -77.079,
    "estado": "ACTIVO",
    "pabellon": { "id": 1, "nombre": "Gimnasio", "abreviation": "GIMN" },
    "reportes": [
      {
        "id": 12,
        "tipo": "PENDIENTE",
        "estado": "FUGA",
        "fecha_revision": "2026-12-18T05:00:00.000Z",
        "foto_url": "http://localhost:3000/uploads/uuid.jpg",
        "createdAt": "2026-12-18T05:00:00.000Z"
      }
    ]
  }
}
```

La ficha contiene solo los reportes activos y los campos indicados; no incluye observaciones, `correo_reporte`, `foto_key`, controles ni códigos QR.

## Creación de reportes y fotos — RF-02 a RF-06

`POST /api/v1/reportes` acepta:

- `Content-Type: application/json` sin archivo, o
- `Content-Type: multipart/form-data` con los mismos campos como campos de formulario y **un único archivo opcional** cuyo nombre de campo es `foto`.

| Campo | Tipo | Reglas |
|---|---|---|
| `bebedero_id` | entero positivo (JSON number o campo string de multipart) | Debe identificar un bebedero existente y activo. ID mal formado/parcial como `"12abc"` → `400`; inexistente/inactivo → `404`. |
| `estado` | string | Categoría del problema de la tabla de alias arriba. Obligatorio; valor libre/desconocido → `400`. |
| `tipo` | string | Estado de flujo opcional; se fuerza a `PENDIENTE`. Si se incluye, solo se admite `PENDIENTE` (o alias normalizado); otros estados → `400`. |
| `fecha_revision` | string de fecha | Opcional; cualquier fecha parseable por `Date`; por defecto fecha/hora actual. |
| `observacion` | string | Opcional, máximo 200 caracteres (mismo límite que el formulario). Se persiste, pero no se devuelve en creación ni en ficha pública. |
| `correo_reporte` | string | Opcional; dirección válida de máximo 254 caracteres. Nunca se devuelve en claro. |
| `foto` | archivo | Opcional solo en multipart; máximo 5 MiB, MIME JPEG/PNG/WebP y contenido real coincidente. Un segundo archivo/campo de archivo no permitido → `400`. |

La foto se re-encodea con `sharp` antes de persistir, eliminando metadatos EXIF, incluidos GPS; se genera un nombre UUID. En SQLite solo se guardan `foto_url` y `foto_key`, nunca bytes, Base64 ni arrays. El `201` devuelve `foto_url` si se adjuntó imagen; nunca devuelve `foto_key`, correo ni observación.

Ejemplo JSON sin foto:

```json
{
  "bebedero_id": 1,
  "estado": "AGUA_TURBIA",
  "tipo": "PENDIENTE",
  "fecha_revision": "2026-12-18T05:00:00.000Z",
  "observacion": "Agua turbia",
  "correo_reporte": "persona@example.com"
}
```

Ejemplo de respuesta:

```json
{
  "success": true,
  "data": {
    "id": 12,
    "tipo": "PENDIENTE",
    "estado": "AGUA_TURBIA",
    "fecha_revision": "2026-12-18T05:00:00.000Z",
    "bebedero_id": 1,
    "createdAt": "2026-12-18T05:00:00.000Z",
    "foto_url": "http://localhost:3000/uploads/uuid.jpg"
  }
}
```

Sin foto, la propiedad `foto_url` se omite. Al adjuntar foto, el frontend debe dejar que su cliente HTTP genere el `boundary` de `multipart/form-data`; no serializar el archivo como Base64 ni enviar JSON.

## Códigos QR — RF-07

- `CodigoQR.codigo` contiene un identificador corto de **8 caracteres hexadecimales**, no una URL del frontend. Si no se entrega en `POST /api/v1/codigos`, se deriva del `QR_SALT` y del ID del bebedero.
- El índice único SQLite evita colisiones, y el error Prisma `P2002` responde `409 Conflict`. La creación también comprueba duplicados antes de insertar, pero el índice cubre carreras concurrentes. El endpoint de actualización QR también puede devolver `409` si cambia el código a uno existente.
- `GET /q/:codigo` busca QR activo y bebedero activo, y redirige con `302` a `${FRONTEND_URL}/bebederos/:id?qr=1`; los inexistentes, revocados o asociados a bebederos inactivos responden `404`. Esa URL no es el destino final: el servidor la reenvía con una segunda redirección `302` a `/?punto=:id&qr=1` (mapa con la ficha del punto abierta; ver `app.js`).
- `FRONTEND_URL` es el destino de redirección. Si no está definida, cae a `APP_URL` y, después, a `http://localhost:${PORT || 3000}`.
- `APP_URL` es el origen público de la **API** usado para formar la URL escaneable `${APP_URL}/q/:codigo`, incluida en el SVG/listado de QR. No es el destino del frontend cuando `FRONTEND_URL` está configurado.
- Consultas de códigos/SVG son públicas; crear, actualizar, reasignar y revocar requieren JWT y rol `ADMIN`.

La migración única nueva no borra duplicados: si se aplica a una base que ya tiene colisiones, el índice falla sin eliminar filas. Verifica antes:

```sql
SELECT codigo, COUNT(*) AS cantidad
FROM "CodigoQR"
GROUP BY codigo
HAVING COUNT(*) > 1;
```

Resuelve duplicados explícitamente antes de volver a aplicar la migración.

## Privacidad, fotos y variables de storage

En las respuestas de lectura administrativa de reportes, `correo_reporte` se enmascara como primera letra + `***@dominio` y se añade `tiene_correo`; la ficha pública y la respuesta `201` no incluyen correo. No se almacenan DNI, IP ni geolocalización del dispositivo. `foto_key` es interno y se omite de todas las respuestas mediante las proyecciones/sanitizadores existentes.

Para storage local:

- Mismo origen frontend/API: `STORAGE_PUBLIC_URL=/uploads` (valor predeterminado).
- Orígenes distintos, por ejemplo frontend `:5500` y API `:3000`: configura `STORAGE_PUBLIC_URL=http://localhost:3000/uploads` para que `foto_url` apunte al host de la API.
- `STORAGE_DIR` es la carpeta física; Express sirve `/uploads` desde esa carpeta cuando `STORAGE_PROVIDER=local`.
- Para proveedor externo, `STORAGE_ADAPTER_MODULE` debe exportar `putObject(key, buffer, contentType)` que devuelva `{ url }` y `deleteObject(key)`. Configura sus credenciales en el entorno. En hosting, usa storage persistente.

`CORS_ORIGINS` es una lista allowlist de orígenes completos separados por comas. Desarrollo permite también `http://localhost:5500` y `http://127.0.0.1:5500`; no hay CORS abierto. Si `NODE_ENV=production`, `JWT_SECRET` es obligatorio.

## Checklist de integración para `KDA_front`

- [ ] Implementar la ruta `/bebederos/:id?qr=1`, destino de la redirección QR, y cargar la ficha pública desde `GET /api/v1/bebederos/:id`.
- [ ] Enviar la foto como `multipart/form-data` en el campo único `foto`; mantener JSON cuando no se adjunte imagen.
- [ ] Resolver `foto_url` desde su origen: relativa `/uploads` si frontend/API comparten origen, o URL absoluta de la API con `STORAGE_PUBLIC_URL` si son cross-origin.
- [ ] Enviar categorías cerradas (`FUGA`, `AGUA_TURBIA`, `MAL_OLOR`, `MAL_SABOR`, `FUERA_DE_SERVICIO`) en vez de texto libre.
- [ ] Manejar `400`/`401`/`403`/`404`/`409` y no convertir estados desconocidos a verde por defecto; un estado almacenado inválido genera error del backend.

## SQLite y migraciones

La migración histórica `prisma/migrations/20261117000000_bebedero_codigo/migration.sql` elimina filas de `ControlCalidad`, `Reporte`, `CodigoQR`, `Bebedero` y `Pabellon`. No la edites ni apliques una migración pendiente a datos que deban conservarse sin backup/plan de datos. `render.yaml` usa SQLite local sin volumen persistente en la demo gratuita; configura volumen y backups antes del uso real. El seed omite sembrar bebederos si ya encuentra alguno y agrega los QR activos que falten.

La app carga `.env.${NODE_ENV || 'development'}.local`; con `npm run dev` sin `NODE_ENV`, revisa `KDA_back/.env.development.local`. `npm run start:prod` ejecuta `prisma migrate deploy`, seed y app, pero no establece `NODE_ENV`. Prisma CLI también importa `dotenv/config` (puede cargar `.env`) y luego intenta cargar `.env.${NODE_ENV || 'development'}.local`; evita valores de `DATABASE_URL` contradictorios.
