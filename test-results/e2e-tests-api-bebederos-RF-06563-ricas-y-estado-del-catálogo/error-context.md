# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\tests\api-bebederos.spec.ts >> RF-01 Lectura de bebederos >> TC-RF01-02 lista con coordenadas numéricas y estado del catálogo
- Location: e2e\tests\api-bebederos.spec.ts:11:3

# Error details

```
TypeError: apiRequestContext.get: Invalid URL
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import { primerBebedero } from './helpers';
  3  | 
  4  | test.describe('RF-01 Lectura de bebederos', () => {
  5  |   test('TC-RF01-01 health responde ok', async ({ request }) => {
  6  |     const res = await request.get('/api/v1/health');
  7  |     expect(res.status()).toBe(200);
  8  |     expect(await res.json()).toMatchObject({ success: true, status: 'ok' });
  9  |   });
  10 | 
  11 |   test('TC-RF01-02 lista con coordenadas numéricas y estado del catálogo', async ({ request }) => {
> 12 |     const res = await request.get('/api/v1/bebederos');
     |                               ^ TypeError: apiRequestContext.get: Invalid URL
  13 |     expect(res.status()).toBe(200);
  14 |     const { data } = await res.json();
  15 |     for (const b of data) {
  16 |       expect(typeof b.latitud).toBe('number');
  17 |       expect(typeof b.longitud).toBe('number');
  18 |       expect(['ACTIVO', 'MANTENIMIENTO', 'FUERA DE SERVICIO']).toContain(b.estado);
  19 |       expect(b._count.reportes).toBe(b.reportes.length);
  20 |     }
  21 |   });
  22 | 
  23 |   test('TC-RF01-03 la lista no expone correos ni foto_key', async ({ request }) => {
  24 |     const txt = await (await request.get('/api/v1/bebederos')).text();
  25 |     expect(txt).not.toContain('correo_reporte');
  26 |     expect(txt).not.toContain('foto_key');
  27 |   });
  28 | 
  29 |   test('TC-RF01-04 ficha pública solo con campos permitidos', async ({ request }) => {
  30 |     const b = await primerBebedero(request);
  31 |     const res = await request.get(`/api/v1/bebederos/${b.id}`);
  32 |     expect(res.status()).toBe(200);
  33 |     const txt = await res.text();
  34 |     for (const prohibido of ['correo_reporte', 'foto_key', 'observacion', 'codigos_qr']) {
  35 |       expect(txt).not.toContain(prohibido);
  36 |     }
  37 |   });
  38 | 
  39 |   for (const [id, status] of [['abc', 400], ['0', 400], ['-1', 400], ['12abc', 400], ['999999', 404]] as const) {
  40 |     test(`TC-RF01-05 ficha con id "${id}" → ${status}`, async ({ request }) => {
  41 |       expect((await request.get(`/api/v1/bebederos/${id}`)).status()).toBe(status);
  42 |     });
  43 |   }
  44 | 
  45 |   test('TC-RF01-06 bebederos por pabellón', async ({ request }) => {
  46 |     const b = await primerBebedero(request);
  47 |     const res = await request.get(`/api/v1/bebederos/pabellon/${b.pabellon_id}`);
  48 |     expect(res.status()).toBe(200);
  49 |     const { data } = await res.json();
  50 |     expect(data.every((x: any) => x.pabellon_id === b.pabellon_id)).toBe(true);
  51 |     expect((await request.get('/api/v1/bebederos/pabellon/xyz')).status()).toBe(400);
  52 |   });
  53 | });
  54 | 
```