# Contrato API — MVP de bebederos

## Estados y compatibilidad

`Reporte.tipo` es el **estado del flujo** (`PENDIENTE`, `REVISION`, `RESUELTO`); se acepta `EN_REVISION` como alias y se almacena como `REVISION` para mantener compatibilidad con el panel existente. El POST público solo admite `PENDIENTE` (o lo asigna si se omite). `Reporte.estado` es la **categoría del problema**, no el flujo: use `FUGA`, `AGUA_TURBIA`, `MAL_OLOR`, `MAL_SABOR` o `FUERA_DE_SERVICIO`. Se aceptan las antiguas etiquetas del formulario mediante un mapeo cerrado; el valor combinado antiguo de filtro/olor/sabor se almacena como `CALIDAD_AGUA`, no como una de las tres categorías específicas.

El estado operativo de `Bebedero` acepta `ACTIVO`/`FUNCIONANDO`, `MANTENIMIENTO` y `FUERA_DE_SERVICIO`/`FUERA DE SERVICIO`. Se normalizan a los valores que ya usa SQLite y el frontend actual (`ACTIVO`, `MANTENIMIENTO`, `FUERA DE SERVICIO`).

Los QR identifican y abren el formulario del bebedero; no otorgan permisos. Las escrituras administrativas siguen requiriendo Bearer JWT y rol `ADMIN`.

## Endpoints

- `GET /api/v1/bebederos` (público): `{ success, data }`; cada elemento incluye coordenadas numéricas, `estado`, pabellón, `reportes` (solo IDs de reportes activos para conservar el contrato length-based del cliente actual) y `_count.reportes` (conteo activo). Nunca incluye correos.
- `POST /api/v1/reportes` (público): recibe `bebedero_id` entero positivo existente, `estado` de categoría válida, `tipo` opcional pero solo `PENDIENTE`, `fecha_revision` opcional (ISO/fecha parseable; por defecto hora actual), `observacion` opcional (hasta 500 caracteres) y `correo_reporte` opcional con formato de correo. Devuelve `201` con ID, flujo, categoría, fecha, `bebedero_id` y fecha de creación; no devuelve correo ni observación.
- `PUT /api/v1/bebederos/:id` (requiere JWT válido de usuario `ADMIN`): actualiza campos permitidos; valida estado y rangos de coordenadas (`latitud` -90..90, `longitud` -180..180). Detalle y escrituras administrativas de bebederos/reportes/controles también requieren rol `ADMIN`.

Errores de validación son `400`; un bebedero inexistente/inactivo en un reporte produce `404`; un reporte creado produce `201`. El correo no se devuelve completo en ninguna respuesta de lectura: los endpoints protegidos de reportes lo sustituyen por `correo_reporte` enmascarado y `tiene_correo`. `GET /api/v1/reportes/:id` también devuelve el correo enmascarado; no existe endpoint que lo exponga en claro. La ubicación se resuelve por `bebedero_id`; no se almacenan coordenadas del dispositivo, DNI ni IP en el modelo del reporte.

## SQLite: migración y persistencia

La migración histórica `prisma/migrations/20261117000000_bebedero_codigo/migration.sql` contiene `DELETE FROM` sobre `ControlCalidad`, `Reporte`, `CodigoQR`, `Bebedero` y `Pabellon`. **No editarla ni ejecutarla a ciegas sobre una BD existente.** Antes de desplegar contra una base con esa migración pendiente:

1. Detén la aplicación y localiza exactamente el archivo SQLite indicado por `DATABASE_URL`.
2. Haz una copia en frío del archivo (incluidos `-wal` y `-shm` si existen), o usa la función de backup de SQLite; guarda la copia fuera del directorio de despliegue.
3. Verifica que la copia abre y contiene las tablas y reportes esperados. Revisa `npx prisma migrate status` y la tabla `_prisma_migrations`.
4. No apliques esa migración pendiente a datos que deban conservarse sin una migración de datos/plan de exportación aprobado. No reescribas el historial aplicado.

`render.yaml` usa almacenamiento SQLite efímero en el plan free y **no garantiza persistencia**. Los reportes sobreviven reinicios solo si `DATABASE_URL` apunta a un disco persistente montado por el hosting; antes de uso real, configurar y comprobar ese disco y hacer backups automatizados. El seed actual omite la carga de bebederos cuando ya hay alguno y no borra reportes.

En un despliegue cross-origin, configura `CORS_ORIGINS` con los orígenes frontend exactos separados por comas. En desarrollo se permiten además `http://localhost:5500` y `http://127.0.0.1:5500`; en producción, `JWT_SECRET` es obligatorio.
