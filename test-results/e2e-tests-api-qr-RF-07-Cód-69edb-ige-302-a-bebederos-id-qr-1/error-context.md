# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\tests\api-qr.spec.ts >> RF-07 Códigos QR >> TC-RF07-02 /q/:codigo redirige 302 a /bebederos/:id?qr=1
- Location: e2e\tests\api-qr.spec.ts:12:3

# Error details

```
TypeError: apiRequestContext.get: Invalid URL
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('RF-07 Códigos QR', () => {
  4  |   test('TC-RF07-01 lista de códigos con formato de 8 hex', async ({ request }) => {
  5  |     const res = await request.get('/api/v1/codigos');
  6  |     expect(res.status()).toBe(200);
  7  |     const { data } = await res.json();
  8  |     expect(data.length).toBeGreaterThan(0);
  9  |     for (const c of data) expect(c.codigo).toMatch(/^[0-9A-Fa-f]{8}$/);
  10 |   });
  11 | 
  12 |   test('TC-RF07-02 /q/:codigo redirige 302 a /bebederos/:id?qr=1', async ({ request }) => {
> 13 |     const { data } = await (await request.get('/api/v1/codigos')).json();
     |                                           ^ TypeError: apiRequestContext.get: Invalid URL
  14 |     const c = data.find((x: any) => x.activo !== false) ?? data[0];
  15 |     const res = await request.get(`/q/${c.codigo}`, { maxRedirects: 0 });
  16 |     expect(res.status()).toBe(302);
  17 |     expect(res.headers()['location']).toMatch(/\/bebederos\/\d+\?qr=1$/);
  18 |   });
  19 | 
  20 |   test('TC-RF07-03 código inexistente → 404', async ({ request }) => {
  21 |     expect((await request.get('/q/ZZZZZZZZ', { maxRedirects: 0 })).status()).toBe(404);
  22 |     expect((await request.get('/q/00000000', { maxRedirects: 0 })).status()).toBe(404);
  23 |   });
  24 | 
  25 |   test('TC-RF07-04 imagen SVG del QR', async ({ request }) => {
  26 |     const { data } = await (await request.get('/api/v1/codigos')).json();
  27 |     const res = await request.get(`/api/v1/codigos/${data[0].codigo}/imagen.svg`);
  28 |     expect(res.status()).toBe(200);
  29 |     expect(res.headers()['content-type']).toContain('image/svg+xml');
  30 |   });
  31 | 
  32 |   test('TC-RF07-05 el redirect no permite open-redirect con código malicioso', async ({ request }) => {
  33 |     const res = await request.get('/q/..%2f..%2fevil.com', { maxRedirects: 0 });
  34 |     expect([400, 404]).toContain(res.status());
  35 |   });
  36 | });
  37 | 
```