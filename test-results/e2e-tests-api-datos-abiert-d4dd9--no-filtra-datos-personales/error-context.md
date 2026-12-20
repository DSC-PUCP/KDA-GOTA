# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\tests\api-datos-abiertos.spec.ts >> RF-11 Datos abiertos (resumen MVP) >> TC-RF11-04 el resumen no filtra datos personales
- Location: e2e\tests\api-datos-abiertos.spec.ts:27:3

# Error details

```
TypeError: apiRequestContext.get: Invalid URL
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('RF-11 Datos abiertos (resumen MVP)', () => {
  4  |   test('TC-RF11-01 estructura del resumen', async ({ request }) => {
  5  |     const res = await request.get('/api/v1/datos-abiertos/resumen');
  6  |     expect(res.status()).toBe(200);
  7  |     const { data } = await res.json();
  8  |     expect(data.reportes_por_categoria).toHaveLength(5);
  9  |     expect(data.reportes_por_flujo.map((x: any) => x.flujo).sort()).toEqual(['PENDIENTE', 'RESUELTO', 'REVISION']);
  10 |     expect(data.meta.calidad_fisicoquimica_disponible).toBe(false);
  11 |     expect(data.top_bebederos.length).toBeLessThanOrEqual(5);
  12 |   });
  13 | 
  14 |   test('TC-RF11-02 filtros de fecha inválidos → 400', async ({ request }) => {
  15 |     for (const q of ['desde=2026-13-45', 'desde=hola', 'desde=2026-12-31&hasta=2026-01-01']) {
  16 |       expect((await request.get(`/api/v1/datos-abiertos/resumen?${q}`)).status(), q).toBe(400);
  17 |     }
  18 |   });
  19 | 
  20 |   test('TC-RF11-03 CSV con BOM y content-type correcto', async ({ request }) => {
  21 |     const res = await request.get('/api/v1/datos-abiertos/resumen.csv');
  22 |     expect(res.status()).toBe(200);
  23 |     expect(res.headers()['content-type']).toContain('text/csv');
  24 |     expect((await res.body()).subarray(0, 3).toString('hex')).toBe('efbbbf');
  25 |   });
  26 | 
  27 |   test('TC-RF11-04 el resumen no filtra datos personales', async ({ request }) => {
> 28 |     const txt = await (await request.get('/api/v1/datos-abiertos/resumen')).text();
     |                                      ^ TypeError: apiRequestContext.get: Invalid URL
  29 |     expect(txt).not.toContain('correo');
  30 |     expect(txt).not.toContain('observacion');
  31 |   });
  32 | });
  33 | 
```