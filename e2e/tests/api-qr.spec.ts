import { test, expect } from '@playwright/test';

test.describe('RF-07 Códigos QR', () => {
  test('TC-RF07-01 lista de códigos con formato de 8 hex', async ({ request }) => {
    const res = await request.get('/api/v1/codigos');
    expect(res.status()).toBe(200);
    const { data } = await res.json();
    expect(data.length).toBeGreaterThan(0);
    for (const c of data) expect(c.codigo).toMatch(/^[0-9A-Fa-f]{8}$/);
  });

  test('TC-RF07-02 /q/:codigo redirige 302 a /bebederos/:id?qr=1', async ({ request }) => {
    const { data } = await (await request.get('/api/v1/codigos')).json();
    const c = data.find((x: any) => x.activo !== false) ?? data[0];
    const res = await request.get(`/q/${c.codigo}`, { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    expect(res.headers()['location']).toMatch(/\/bebederos\/\d+\?qr=1$/);
  });

  test('TC-RF07-03 código inexistente → 404', async ({ request }) => {
    expect((await request.get('/q/ZZZZZZZZ', { maxRedirects: 0 })).status()).toBe(404);
    expect((await request.get('/q/00000000', { maxRedirects: 0 })).status()).toBe(404);
  });

  test('TC-RF07-04 imagen SVG del QR', async ({ request }) => {
    const { data } = await (await request.get('/api/v1/codigos')).json();
    const res = await request.get(`/api/v1/codigos/${data[0].codigo}/imagen.svg`);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('image/svg+xml');
  });

  test('TC-RF07-05 el redirect no permite open-redirect con código malicioso', async ({ request }) => {
    const res = await request.get('/q/..%2f..%2fevil.com', { maxRedirects: 0 });
    expect([400, 404]).toContain(res.status());
  });
});
