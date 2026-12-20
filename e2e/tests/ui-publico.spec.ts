import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { MARCA_QA, pngValido } from './helpers';

test.describe('UI pública (mapa, reporte, QR)', () => {
  test('TC-UI-01 el mapa carga sin errores de consola', async ({ page }) => {
    const errores: string[] = [];
    page.on('pageerror', (e) => errores.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    await page.goto('/');
    await expect(page.locator('#buscador')).toBeVisible();
    await expect(page.locator('.chip[data-tipo="Bebederos"]')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForLoadState('networkidle');
    // Los tiles de mapa externos pueden fallar sin red; ignoramos solo esos.
    expect(errores.filter((e) => !/tile|openstreetmap|ERR_(NAME|INTERNET|CONNECTION)|Failed to load resource/i.test(e))).toEqual([]);
  });

  test('TC-UI-02 buscar un bebedero inexistente no rompe la página', async ({ page }) => {
    await page.goto('/');
    await page.locator('#buscador').fill('zzzz-no-existe');
    await expect(page.locator('body')).toBeVisible();
  });

  test('TC-UI-03 reportar sin elegir problema muestra validación', async ({ page }) => {
    await page.goto('/index.html?reportar=1');
    await expect(page.locator('#form-reporte')).toBeVisible();
    await page.locator('#btn-enviar').click();
    await expect(page.locator('#err-tipo')).toBeVisible();
  });

  test('TC-UI-04 flujo completo de reporte con foto', async ({ page }) => {
    await page.goto('/index.html?reportar=1');
    await page.locator('.opcion[data-valor="FUGA"]').click();
    await expect(page.locator('.opcion[data-valor="FUGA"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('#foto').setInputFiles({ name: 'qa.png', mimeType: 'image/png', buffer: pngValido(40, 40) });
    await page.locator('#comentario').fill(`${MARCA_QA} prueba automática`);
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/reportes') && r.request().method() === 'POST'),
      page.locator('#btn-enviar').click(),
    ]);
    expect(resp.status()).toBe(201);
    await expect(page.locator('#dlg-ok')).toBeVisible();
  });

  test('TC-UI-05 correo inválido bloquea el envío', async ({ page }) => {
    await page.goto('/index.html?reportar=1');
    await page.locator('.opcion[data-valor="MAL_OLOR"]').click();
    await page.locator('#link-correo').click();
    await page.locator('#correo').fill('esto-no-es-correo');
    await page.locator('#btn-enviar').click();
    await expect(page.locator('#err-correo')).toBeVisible();
    await expect(page.locator('#dlg-ok')).toBeHidden();
  });

  test('TC-UI-06 error del servidor muestra hoja de error con reintento', async ({ page }) => {
    await page.route('**/api/v1/reportes', (r) => r.request().method() === 'POST' ? r.fulfill({ status: 500, body: '{"success":false}' }) : r.continue());
    await page.goto('/index.html?reportar=1');
    await page.locator('.opcion[data-valor="FUGA"]').click();
    await page.locator('#btn-enviar').click();
    await expect(page.locator('#hoja-reintentar')).toBeVisible();
  });

  test('TC-UI-07 escaneo de QR: /q/:codigo termina en la ficha del bebedero', async ({ page, request }) => {
    const { data } = await (await request.get('/api/v1/codigos')).json();
    await page.goto(`/q/${data[0].codigo}`);
    // El servidor reenvía /bebederos/:id?qr=1 al mapa con ?punto=:id&qr=1 (ver app.js).
    await expect(page).toHaveURL(/\/\?punto=\d+&qr=1/);
    await expect(page.locator('#ficha')).toBeVisible();
    await expect(page.locator('#ficha-titulo')).not.toBeEmpty();
  });

  test('TC-UI-08 QR inexistente muestra página amable, no un stack', async ({ page }) => {
    const res = await page.goto('/q/ZZZZZZZZ');
    expect(res?.status()).toBe(404);
    await expect(page.locator('body')).not.toContainText(/at .*\.js:\d+/);
  });

  test('TC-UI-09 ruta inexistente muestra 404.html', async ({ page }) => {
    const res = await page.goto('/pagina-que-no-existe');
    expect(res?.status()).toBe(404);
  });

  test('TC-A11Y-01 axe: mapa sin violaciones graves', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const graves = r.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''));
    expect(graves.map((v) => `${v.id}: ${v.nodes.length} nodos`)).toEqual([]);
  });

  test('TC-A11Y-02 axe: diálogo de reporte sin violaciones graves', async ({ page }) => {
    await page.goto('/index.html?reportar=1');
    await expect(page.locator('#form-reporte')).toBeVisible();
    const r = await new AxeBuilder({ page }).include('#form-reporte').withTags(['wcag2a', 'wcag2aa']).analyze();
    const graves = r.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''));
    expect(graves.map((v) => `${v.id}: ${v.nodes.length} nodos`)).toEqual([]);
  });

  test('TC-A11Y-03 el diálogo de reporte se puede operar con teclado y cerrar con Escape', async ({ page }) => {
    await page.goto('/index.html?reportar=1');
    await expect(page.locator('#form-reporte')).toBeVisible();
    await page.keyboard.press('Tab');
    const foco = await page.evaluate(() => !!document.activeElement && document.activeElement !== document.body);
    expect(foco).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#velo')).toBeHidden();
  });

  test('TC-RESP-01 sin scroll horizontal', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow).toBe(false);
  });
});

test.describe('UI admin', () => {
  test('TC-UI-ADM-01 el login rechaza credenciales incorrectas', async ({ page }) => {
    await page.goto('/admin.html');
    await page.locator('#correo').fill('nadie@pucp.edu.pe');
    await page.locator('#password').fill('contraseña-incorrecta');
    await page.locator('#form-login button[type=submit]').click();
    await expect(page.locator('#aviso-login')).toBeVisible();
  });

  test('TC-UI-ADM-02 admin.html sin sesión no muestra el panel', async ({ page }) => {
    await page.goto('/admin.html');
    await expect(page.locator('#vista-login')).toBeVisible();
  });

  test('TC-UI-ADM-03 bebederos.html sin sesión no muestra acciones de admin', async ({ page }) => {
    await page.goto('/bebederos.html');
    await expect(page.locator('#bm-create-open')).toBeHidden();
  });

  test('TC-UI-ADM-04 login correcto muestra el panel y sin errores de consola', async ({ page }) => {
    test.skip(!process.env.QA_ADMIN_EMAIL || !process.env.QA_ADMIN_PASSWORD, 'Sin credenciales de admin en el entorno');
    const errores: string[] = [];
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto('/admin.html');
    await page.locator('#correo').fill(process.env.QA_ADMIN_EMAIL!);
    await page.locator('#password').fill(process.env.QA_ADMIN_PASSWORD!);
    await page.locator('#form-login button[type=submit]').click();
    await expect(page.locator('#vista-login')).toBeHidden();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#aviso-login')).toBeHidden();
    expect(errores).toEqual([]);
  });

  test('TC-A11Y-04 axe: login de admin', async ({ page }) => {
    await page.goto('/admin.html');
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const graves = r.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? ''));
    expect(graves.map((v) => `${v.id}: ${v.nodes.length} nodos`)).toEqual([]);
  });
});
