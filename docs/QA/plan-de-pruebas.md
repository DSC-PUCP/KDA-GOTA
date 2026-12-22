# KDA GOTA — Plan de pruebas (QA)

**Alcance:** bebederos (RF-01 a RF-07) y resumen de datos abiertos (RF-11 MVP). Fuera de alcance: baños, grifos, análisis fisicoquímicos (RF-08), notificaciones (RF-10).
**Entorno:** backend local (`KDA_back`, `npm start`, puerto 3000, SQLite `dev.db`); Express sirve API y frontend.
**Fuentes de requisitos:** `KDA_back/README.md`, `KDA_back/API_CONTRACT.md`, `DESPLIEGUE.md`, diseño en Figma.
**Fecha de ejecución:** 2026-12-20 (dos rondas: pública y, después, con cuenta de admin de prueba).

## Cómo ejecutar

```powershell
npm run test:e2e            # todo (API + UI escritorio + UI móvil)
npx playwright test -c e2e/playwright.config.ts --project=api   # solo API
npm run test:e2e:report     # abre el reporte HTML
```

Para activar las pruebas de admin (sin estas variables se omiten):

```powershell
$env:QA_ADMIN_EMAIL="..."; $env:QA_ADMIN_PASSWORD="..."; npm run test:e2e
```

> Las pruebas **crean reportes reales** en la BD de desarrollo, todos con la marca `[QA-AUTO]` en la observación. Un admin puede desactivarlos desde el panel. No ejecutar contra producción.

## Resultado de la ejecución automatizada

| Proyecto | Pasan | Fallan | Omitidas |
|---|---|---|---|
| API | 57 | 0 | 0 |
| UI escritorio (Chrome) | 18 | 0 | 0 |
| UI móvil (Pixel 7) | 18 | 0 | 0 |
| **Total** | **93** | **0** | **0** |

Las pruebas de admin se ejecutaron con una cuenta de prueba con rol ADMIN (credenciales por variables de entorno, no guardadas en el repositorio).

Además se corrió axe (WCAG 2.0/2.1 A y AA) sobre mapa (escritorio y móvil), diálogo de reporte, login de admin y `bebederos.html`: **0 violaciones**.

## Casos por requisito

| Requisito | Caso | Qué verifica | Tipo | Estado |
|---|---|---|---|---|
| RF-01 | TC-RF01-01 | `GET /health` responde ok | Auto | Pasa |
| RF-01 | TC-RF01-02 | Lista con lat/long numéricas y estado dentro del catálogo; `_count` coincide | Auto | Pasa |
| RF-01 | TC-RF01-03 | La lista no expone correos ni `foto_key` | Auto | Pasa |
| RF-01 | TC-RF01-04 | Ficha pública sin `observacion`, `correo_reporte`, `foto_key`, `codigos_qr` | Auto | Pasa |
| RF-01 | TC-RF01-05 | Ficha con id `abc`, `0`, `-1`, `12abc` → 400; `999999` → 404 | Auto | Pasa |
| RF-01 | TC-RF01-06 | Bebederos por pabellón; id inválido → 400 | Auto | Pasa |
| RF-02 | TC-RF02-01/02/03 | Fuga → 201 con flujo `PENDIENTE`; alias (`FUGA_DE_AGUA`, `fuga o goteo`, `Fuga`); no se puede forzar `RESUELTO` | Auto | Pasa |
| RF-03 | TC-RF03-01/02/03 | `AGUA_TURBIA`, `MAL_OLOR`, `MAL_SABOR` → 201; categoría desconocida o ausente → 400 | Auto | Pasa |
| RF-04 | TC-RF04-01 | `FUERA_DE_SERVICIO` → 201 | Auto | Pasa |
| RF-04 | TC-ADM-02 | Admin: estado/coordenadas inválidos → 400, bebedero inexistente → 404 | Auto (requiere admin) | Pasa |
| RF-05 | TC-RF05-01 | PNG válido → 201, `foto_url` accesible, sin `foto_key` | Auto | Pasa |
| RF-05 | TC-RF05-02/03/04 | Texto disfrazado de PNG, PDF y archivo > 5 MiB → rechazados | Auto | Pasa |
| RF-05 | M-05 | Foto JPEG con GPS en EXIF: la imagen guardada no conserva GPS | Manual | Pendiente |
| RF-06 | TC-RF06-01/02/03 | `bebedero_id` inválido/inexistente; la respuesta no filtra correo/observación; observación > 500 y correo inválido → 400 | Auto | Pasa |
| RF-07 | TC-RF07-01/02 | Códigos de 8 hex; `/q/:codigo` → 302 a `/bebederos/:id?qr=1` | Auto | Pasa |
| RF-07 | TC-RF07-03/04/05 | Código inexistente → 404; SVG correcto; sin open-redirect | Auto | Pasa |
| RF-07 | TC-UI-07/08 | Escaneo termina en el mapa con la ficha abierta; QR inexistente sin stack | Auto | Pasa |
| RF-11 | TC-RF11-01..04 | Estructura, filtros inválidos → 400, CSV con BOM, sin datos personales | Auto | Pasa |
| UI | TC-UI-01..06 | Carga sin errores de consola, validaciones del diálogo, flujo completo con foto, error 500 con reintento | Auto | Pasa |
| UI | TC-UI-09, TC-UI-ADM-01..03 | 404.html; login rechaza credenciales malas; sin sesión no se ve el panel | Auto | Pasa |
| Admin | TC-ADM-01, TC-ADM-03 | Admin lista reportes con correo enmascarado y sin `foto_key`; resumen de reportes con `total` | Auto (requiere admin) | Pasa |
| Admin | TC-UI-ADM-04 | Login correcto oculta la vista de login, muestra el panel y no genera errores de consola | Auto (requiere admin) | Pasa |
| Seguridad | TC-SEC-01..06 | 12 rutas protegidas sin token → 401; token basura; login erróneo sin detalles internos; SQLi; CORS; XSS | Auto | Pasa |
| Accesibilidad | TC-A11Y-01..04, TC-RESP-01 | axe en 4 vistas; teclado + Escape en el diálogo; sin scroll horizontal | Auto | Pasa |

## Pruebas manuales pendientes (no automatizables o sin credenciales)

| ID | Prueba | Cómo |
|---|---|---|
| M-01 | Escanear un QR impreso con un celular real | Generar con `npm --prefix KDA_back run qr:generar`; `APP_URL` debe ser la IP LAN de la PC |
| M-02 | Cámara en el mapa: permitir, denegar y "escribir el código a mano" | Celular y escritorio |
| M-03 | Fidelidad con Figma: colores, tipografía, espaciados, estados vacíos, pines por estado | Comparar con el nodo 14-42 del Figma |
| M-04 | Panel admin completo: dashboard, cambiar estado, filtros, paginación, gestionar reportes (el login ya está automatizado) | Con la cuenta de admin de prueba |
| M-05 | Foto con GPS en EXIF: confirmar que se elimina | Subir foto de celular; inspeccionar el archivo en `KDA_back/uploads` |
| M-06 | `bebederos.html`: crear, editar estado, subir/editar foto, imprimir QR seleccionados | Con admin |
| M-07 | `etiquetas.html`: la impresión de etiquetas sale a tamaño correcto | Vista previa de impresión |
| M-08 | Navegadores: Firefox, Safari/iOS, Edge | Solo se automatizó Chromium |
| M-09 | Usuario con rol no admin: debe recibir 403 (no solo 401). **Pendiente: aún no hay usuario `USER` de prueba** | Crear usuario `USER` con `sign-up` desde un admin |
| M-10 | Carga con muchos bebederos y reportes | Rendimiento del mapa y paginación |

## Observaciones (no son defectos bloqueantes)

| ID | Severidad | Observación |
|---|---|---|
| OBS-01 | Baja (resuelta) | El diálogo de reporte dice "JPG o PNG, hasta 5 MB", pero el `input` y el backend aceptan también WebP. Alinear el texto. |
| OBS-02 | Baja (resuelta: límite de 200 en formulario y backend) | El comentario del formulario se limita a 200 caracteres y el backend admite 500. No rompe nada; confirmar cuál es el requisito. |
| OBS-03 | Informativa (resuelta: contrato actualizado) | `API_CONTRACT.md` dice que `/q/:codigo` redirige a `/bebederos/:id?qr=1`, y `app.js` lo reenvía de nuevo a `/?punto=:id&qr=1`. Son dos redirecciones; funciona, pero el contrato no la menciona. |
| OBS-04 | Informativa | `sign-out` es público y no revoca el JWT (documentado). Un token robado sigue valiendo hasta que expire. **Riesgo aceptado por el equipo**: el cierre de sesión consiste en borrar el token en el cliente; no se implementa revocación. |

## Registro de defectos

Usar esta plantilla por cada defecto: **ID · título · severidad (crítica/alta/media/baja) · entorno (navegador, dispositivo) · pasos para reproducir · esperado · obtenido · evidencia (captura/trace) · estado**.

Defectos abiertos tras las dos rondas: **ninguno**.
