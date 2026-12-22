# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\tests\ui-publico.spec.ts >> UI pública (mapa, reporte, QR) >> TC-A11Y-03 el diálogo de reporte se puede operar con teclado y cerrar con Escape
- Location: e2e\tests\ui-publico.spec.ts:99:3

# Error details

```
Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
Call log:
  - navigating to "/index.html?reportar=1", waiting until "load"

```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | import AxeBuilder from '@axe-core/playwright';
  3   | import { MARCA_QA, pngValido } from './helpers';
  4   | 
  5   | test.describe('UI pública (mapa, reporte, QR)', () => {
  6   |   test('TC-UI-01 el mapa carga sin errores de consola', async ({ page }) => {
  7   |     const errores: string[] = [];
  8   |     page.on('pageerror', (e) => errores.push(e.message));
  9   |     page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  10  |     await page.goto('/');
  11  |     await expect(page.locator('#buscador')).toBeVisible();
  12  |     await expect(page.locator('.chip[data-tipo="Bebederos"]')).toHaveAttribute('aria-pressed', 'true');
  13  |     await page.waitForLoadState('networkidle');
  14  |     // Los tiles de mapa externos pueden fallar sin red; ignoramos solo esos.
  15  |     expect(errores.filter((e) => !/tile|openstreetmap|ERR_(NAME|INTERNET|CONNECTION)|Failed to load resource/i.test(e))).toEqual([]);
  16  |   });
  17  | 
  18  |   test('TC-UI-02 buscar un bebedero inexistente no rompe la página', async ({ page }) => {
  19  |     await page.goto('/');
  20  |     await page.locator('#buscador').fill('zzzz-no-existe');
  21  |     await expect(page.locator('body')).toBeVisible();
  22  |   });
  23  | 
  24  |   test('TC-UI-03 reportar sin elegir problema muestra validación', async ({ page }) => {
  25  |     await page.goto('/index.html?reportar=1');
  26  |     await expect(page.locator('#form-reporte')).toBeVisible();
  27  |     await page.locator('#btn-enviar').click();
  28  |     await expect(page.locator('#err-tipo')).toBeVisible();
  29  |   });
  30  | 
  31  |   test('TC-UI-04 flujo completo de reporte con foto', async ({ page }) => {
  32  |     await page.goto('/index.html?reportar=1');
  33  |     await page.locator('.opcion[data-valor="FUGA"]').click();
  34  |     await expect(page.locator('.opcion[data-valor="FUGA"]')).toHaveAttribute('aria-checked', 'true');
  35  |     await page.locator('#foto').setInputFiles({ name: 'qa.png', mimeType: 'image/png', buffer: pngValido(40, 40) });
  36  |     await page.locator('#comentario').fill(`${MARCA_QA} prueba automática`);
  37  |     const [resp] = await Promise.all([
  38  |       page.waitForResponse((r) => r.url().includes('/api/v1/reportes') && r.request().method() === 'POST'),
  39  |       page.locator('#btn-enviar').click(),
  40  |     ]);
  41  |     expect(resp.status()).toBe(201);
  42  |     await expect(page.locator('#dlg-ok')).toBeVisible();
  43  |   });
  44  | 
  45  |   test('TC-UI-05 correo inválido bloquea el envío', async ({ page }) => {
  46  |     await page.goto('/index.html?reportar=1');
  47  |     await page.locator('.opcion[data-valor="MAL_OLOR"]').click();
  48  |     await page.locator('#link-correo').click();
  49  |     await page.locator('#correo').fill('esto-no-es-correo');
  50  |     await page.locator('#btn-enviar').click();
  51  |     await expect(page.locator('#err-correo')).toBeVisible();
  52  |     await expect(page.locator('#dlg-ok')).toBeHidden();
  53  |   });
  54  | 
  55  |   test('TC-UI-06 error del servidor muestra hoja de error con reintento', async ({ page }) => {
  56  |     await page.route('**/api/v1/reportes', (r) => r.request().method() === 'POST' ? r.fulfill({ status: 500, body: '{"success":false}' }) : r.continue());
  57  |     await page.goto('/index.html?reportar=1');
  58  |     await page.locator('.opcion[data-valor="FUGA"]').click();
  59  |     await page.locator('#btn-enviar').click();
  60  |     await expect(page.locator('#hoja-reintentar')).toBeVisible();
  61  |   });
  62  | 
  63  |   test('TC-UI-07 escaneo de QR: /q/:codigo termina en la ficha del bebedero', async ({ page, request }) => {
  64  |     const { data } = await (await request.get('/api/v1/codigos')).json();
  65  |     await page.goto(`/q/${data[0].codigo}`);
  66  |     // El servidor reenvía /bebederos/:id?qr=1 al mapa con ?punto=:id&qr=1 (ver app.js).
  67  |     await expect(page).toHaveURL(/\/\?punto=\d+&qr=1/);
  68  |     await expect(page.locator('#ficha')).toBeVisible();
  69  |     await expect(page.locator('#ficha-titulo')).not.toBeEmpty();
  70  |   });
  71  | 
  72  |   test('TC-UI-08 QR inexistente muestra página amable, no un stack', async ({ page }) => {
  73  |     const res = await page.goto('/q/ZZZZZZZZ');
  74  |     expect(res?.status()).toBe(404);
  75  |     await expect(page.locator('body')).not.toContainText(/at .*\.js:\d+/);
  76  |   });
  77  | 
  78  |   test('TC-UI-09 ruta inexistente muestra 404.html', async ({ page }) => {
  79  |     const res = await page.goto('/pagina-que-no-existe');
  80  |     expect(res?.status()).toBe(404);
  81  |   });
  82  | 
  83  |   test('TC-A11Y-01 axe: mapa sin violaciones graves', async ({ page }) => {
  84  |     await page.goto('/');
  85  |     await page.waitForLoadState('networkidle');
  86  |     const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  87  |     const graves = r.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''));
  88  |     expect(graves.map((v) => `${v.id}: ${v.nodes.length} nodos`)).toEqual([]);
  89  |   });
  90  | 
  91  |   test('TC-A11Y-02 axe: diálogo de reporte sin violaciones graves', async ({ page }) => {
  92  |     await page.goto('/index.html?reportar=1');
  93  |     await expect(page.locator('#form-reporte')).toBeVisible();
  94  |     const r = await new AxeBuilder({ page }).include('#form-reporte').withTags(['wcag2a', 'wcag2aa']).analyze();
  95  |     const graves = r.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''));
  96  |     expect(graves.map((v) => `${v.id}: ${v.nodes.length} nodos`)).toEqual([]);
  97  |   });
  98  | 
  99  |   test('TC-A11Y-03 el diálogo de reporte se puede operar con teclado y cerrar con Escape', async ({ page }) => {
> 100 |     await page.goto('/index.html?reportar=1');
      |                ^ Error: page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL
  101 |     await expect(page.locator('#form-reporte')).toBeVisible();
  102 |     await page.keyboard.press('Tab');
  103 |     const foco = await page.evaluate(() => !!document.activeElement && document.activeElement !== document.body);
  104 |     expect(foco).toBe(true);
  105 |     await page.keyboard.press('Escape');
  106 |     await expect(page.locator('#velo')).toBeHidden();
  107 |   });
  108 | 
  109 |   test('TC-RESP-01 sin scroll horizontal', async ({ page }) => {
  110 |     await page.goto('/');
  111 |     await page.waitForLoadState('networkidle');
  112 |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  113 |     expect(overflow).toBe(false);
  114 |   });
  115 | });
  116 | 
  117 | test.describe('UI admin', () => {
  118 |   test('TC-UI-ADM-01 el login rechaza credenciales incorrectas', async ({ page }) => {
  119 |     await page.goto('/admin.html');
  120 |     await page.locator('#correo').fill('nadie@pucp.edu.pe');
  121 |     await page.locator('#password').fill('contraseña-incorrecta');
  122 |     await page.locator('#form-login button[type=submit]').click();
  123 |     await expect(page.locator('#aviso-login')).toBeVisible();
  124 |   });
  125 | 
  126 |   test('TC-UI-ADM-02 admin.html sin sesión no muestra el panel', async ({ page }) => {
  127 |     await page.goto('/admin.html');
  128 |     await expect(page.locator('#vista-login')).toBeVisible();
  129 |   });
  130 | 
  131 |   test('TC-UI-ADM-03 bebederos.html sin sesión no muestra acciones de admin', async ({ page }) => {
  132 |     await page.goto('/bebederos.html');
  133 |     await expect(page.locator('#bm-create-open')).toBeHidden();
  134 |   });
  135 | 
  136 |   test('TC-A11Y-04 axe: login de admin', async ({ page }) => {
  137 |     await page.goto('/admin.html');
  138 |     const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  139 |     const graves = r.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''));
  140 |     expect(graves.map((v) => `${v.id}: ${v.nodes.length} nodos`)).toEqual([]);
  141 |   });
  142 | });
  143 | 
```