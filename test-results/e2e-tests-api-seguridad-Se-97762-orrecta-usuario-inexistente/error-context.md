# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\tests\api-seguridad.spec.ts >> Seguridad y control de acceso >> TC-SEC-03 login con contraseña incorrecta / usuario inexistente
- Location: e2e\tests\api-seguridad.spec.ts:32:3

# Error details

```
TypeError: apiRequestContext.post: Invalid URL
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | import { loginAdmin, primerBebedero } from './helpers';
  3  | 
  4  | test.describe('Seguridad y control de acceso', () => {
  5  |   const protegidas: [string, string][] = [
  6  |     ['GET', '/api/v1/reportes'],
  7  |     ['GET', '/api/v1/reportes/resumen'],
  8  |     ['GET', '/api/v1/reportes/1'],
  9  |     ['PUT', '/api/v1/reportes/1'],
  10 |     ['DELETE', '/api/v1/reportes/1'],
  11 |     ['POST', '/api/v1/bebederos'],
  12 |     ['PUT', '/api/v1/bebederos/1'],
  13 |     ['DELETE', '/api/v1/bebederos/1'],
  14 |     ['POST', '/api/v1/codigos'],
  15 |     ['PUT', '/api/v1/codigos/1'],
  16 |     ['DELETE', '/api/v1/codigos/1'],
  17 |     ['POST', '/api/v1/auth/sign-up'],
  18 |   ];
  19 | 
  20 |   for (const [metodo, ruta] of protegidas) {
  21 |     test(`TC-SEC-01 ${metodo} ${ruta} sin token → 401`, async ({ request }) => {
  22 |       const res = await request.fetch(ruta, { method: metodo, data: {} });
  23 |       expect(res.status()).toBe(401);
  24 |     });
  25 |   }
  26 | 
  27 |   test('TC-SEC-02 token basura → 401', async ({ request }) => {
  28 |     const res = await request.get('/api/v1/reportes', { headers: { Authorization: 'Bearer abc.def.ghi' } });
  29 |     expect(res.status()).toBe(401);
  30 |   });
  31 | 
  32 |   test('TC-SEC-03 login con contraseña incorrecta / usuario inexistente', async ({ request }) => {
> 33 |     const mal = await request.post('/api/v1/auth/sign-in', { data: { correo: 'noexiste@pucp.edu.pe', password: 'x'.repeat(10) } });
     |                               ^ TypeError: apiRequestContext.post: Invalid URL
  34 |     expect([401, 404]).toContain(mal.status());
  35 |     expect(await mal.text()).not.toMatch(/stack|prisma|SQLITE/i);
  36 |   });
  37 | 
  38 |   test('TC-SEC-04 inyección SQL en login no autentica', async ({ request }) => {
  39 |     const res = await request.post('/api/v1/auth/sign-in', { data: { correo: "' OR 1=1 --", password: "' OR 1=1 --" } });
  40 |     expect(res.status()).not.toBe(200);
  41 |   });
  42 | 
  43 |   test('TC-SEC-05 CORS no es abierto para orígenes ajenos', async ({ request }) => {
  44 |     const res = await request.get('/api/v1/bebederos', { headers: { Origin: 'https://evil.example' } });
  45 |     expect(res.headers()['access-control-allow-origin']).not.toBe('*');
  46 |     expect(res.headers()['access-control-allow-origin']).not.toBe('https://evil.example');
  47 |   });
  48 | 
  49 |   test('TC-SEC-06 XSS almacenado: observación con <script> no se devuelve en público', async ({ request }) => {
  50 |     const b = await primerBebedero(request);
  51 |     await request.post('/api/v1/reportes', { data: { bebedero_id: b.id, estado: 'FUGA', observacion: '<script>alert(1)</script> [QA-AUTO]' } });
  52 |     const ficha = await (await request.get(`/api/v1/bebederos/${b.id}`)).text();
  53 |     expect(ficha).not.toContain('<script>');
  54 |   });
  55 | 
  56 |   test.describe('con sesión admin (requiere QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD)', () => {
  57 |     test('TC-ADM-01 admin lista reportes y el correo viene enmascarado', async ({ request }) => {
  58 |       const token = await loginAdmin(request);
  59 |       test.skip(!token, 'Sin credenciales de admin en el entorno');
  60 |       const b = await primerBebedero(request);
  61 |       await request.post('/api/v1/reportes', { data: { bebedero_id: b.id, estado: 'MAL_OLOR', correo_reporte: 'qa.mask@example.com', observacion: '[QA-AUTO]' } });
  62 |       const res = await request.get('/api/v1/reportes?limit=100', { headers: { Authorization: `Bearer ${token}` } });
  63 |       expect(res.status()).toBe(200);
  64 |       const txt = await res.text();
  65 |       expect(txt).not.toContain('qa.mask@example.com');
  66 |       expect(txt).not.toContain('foto_key');
  67 |     });
  68 | 
  69 |     test('TC-ADM-02 admin: validación al cambiar estado de bebedero', async ({ request }) => {
  70 |       const token = await loginAdmin(request);
  71 |       test.skip(!token, 'Sin credenciales de admin en el entorno');
  72 |       const b = await primerBebedero(request);
  73 |       const h = { Authorization: `Bearer ${token}` };
  74 |       expect((await request.put(`/api/v1/bebederos/${b.id}`, { headers: h, data: { estado: 'ROTO_INVENTADO' } })).status()).toBe(400);
  75 |       expect((await request.put(`/api/v1/bebederos/${b.id}`, { headers: h, data: { latitud: 999 } })).status()).toBe(400);
  76 |       expect((await request.put('/api/v1/bebederos/999999', { headers: h, data: { estado: 'ACTIVO' } })).status()).toBe(404);
  77 |     });
  78 | 
  79 |     test('TC-ADM-03 resumen de reportes', async ({ request }) => {
  80 |       const token = await loginAdmin(request);
  81 |       test.skip(!token, 'Sin credenciales de admin en el entorno');
  82 |       const res = await request.get('/api/v1/reportes/resumen', { headers: { Authorization: `Bearer ${token}` } });
  83 |       expect(res.status()).toBe(200);
  84 |       expect((await res.json()).data).toHaveProperty('total');
  85 |     });
  86 |   });
  87 | });
  88 | 
```