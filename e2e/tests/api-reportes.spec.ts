import { test, expect } from '@playwright/test';
import { primerBebedero, PNG_1X1, MARCA_QA } from './helpers';

// OJO: estas pruebas CREAN reportes reales en la BD de desarrollo (marcados con [QA-AUTO]).
test.describe('RF-02 a RF-06 Creación de reportes', () => {
  let bebId: number;
  test.beforeAll(async ({ request }) => { bebId = (await primerBebedero(request)).id; });

  const crear = (request: any, extra: object = {}) =>
    request.post('/api/v1/reportes', { data: { bebedero_id: bebId, observacion: MARCA_QA, ...extra } });

  test('TC-RF02-01 fuga → 201 y flujo PENDIENTE', async ({ request }) => {
    const res = await crear(request, { estado: 'FUGA' });
    expect(res.status()).toBe(201);
    const { data } = await res.json();
    expect(data).toMatchObject({ tipo: 'PENDIENTE', estado: 'FUGA', bebedero_id: bebId });
  });

  for (const alias of ['FUGA_DE_AGUA', 'fuga o goteo', 'Fuga']) {
    test(`TC-RF02-02 alias "${alias}" → FUGA`, async ({ request }) => {
      const res = await crear(request, { estado: alias });
      expect(res.status()).toBe(201);
      expect((await res.json()).data.estado).toBe('FUGA');
    });
  }

  for (const cat of ['AGUA_TURBIA', 'MAL_OLOR', 'MAL_SABOR'] as const) {
    test(`TC-RF03-01 categoría ${cat}`, async ({ request }) => {
      const res = await crear(request, { estado: cat });
      expect(res.status()).toBe(201);
      expect((await res.json()).data.estado).toBe(cat);
    });
  }

  test('TC-RF04-01 FUERA_DE_SERVICIO', async ({ request }) => {
    const res = await crear(request, { estado: 'FUERA_DE_SERVICIO' });
    expect(res.status()).toBe(201);
    expect((await res.json()).data.estado).toBe('FUERA_DE_SERVICIO');
  });

  test('TC-RF03-02 categoría desconocida → 400', async ({ request }) => {
    expect((await crear(request, { estado: 'ME_CAIGO_DE_SUENO' })).status()).toBe(400);
  });

  test('TC-RF03-03 sin categoría → 400', async ({ request }) => {
    expect((await crear(request)).status()).toBe(400);
  });

  test('TC-RF02-03 no se puede forzar un flujo distinto de PENDIENTE', async ({ request }) => {
    expect((await crear(request, { estado: 'FUGA', tipo: 'RESUELTO' })).status()).toBe(400);
  });

  test('TC-RF06-01 bebedero_id inválido / inexistente', async ({ request }) => {
    const post = (id: unknown) => request.post('/api/v1/reportes', { data: { bebedero_id: id, estado: 'FUGA' } });
    expect((await post('12abc')).status()).toBe(400);
    expect((await post(-3)).status()).toBe(400);
    expect((await post(999999)).status()).toBe(404);
    expect((await request.post('/api/v1/reportes', { data: { estado: 'FUGA' } })).status()).toBe(400);
  });

  test('TC-RF06-02 la respuesta no filtra privacidad', async ({ request }) => {
    const res = await crear(request, { estado: 'FUGA', correo_reporte: 'qa.auto@example.com' });
    expect(res.status()).toBe(201);
    const txt = await res.text();
    for (const p of ['qa.auto@example.com', 'correo_reporte', 'foto_key', 'observacion']) expect(txt).not.toContain(p);
  });

  test('TC-RF06-03 observación > 200 caracteres y correo inválido → 400', async ({ request }) => {
    expect((await crear(request, { estado: 'FUGA', observacion: 'x'.repeat(201) })).status()).toBe(400);
    expect((await crear(request, { estado: 'FUGA', correo_reporte: 'no-es-correo' })).status()).toBe(400);
  });

  test('TC-RF05-01 foto PNG válida → 201 con foto_url y sin foto_key', async ({ request }) => {
    const res = await request.post('/api/v1/reportes', {
      multipart: {
        bebedero_id: String(bebId), estado: 'FUGA', observacion: MARCA_QA,
        foto: { name: 'foto.png', mimeType: 'image/png', buffer: PNG_1X1 },
      },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.data.foto_url).toBeTruthy();
    expect(JSON.stringify(body)).not.toContain('foto_key');
    const img = await request.get(body.data.foto_url);
    expect(img.status()).toBe(200);
  });

  test('TC-RF05-02 archivo de texto disfrazado de PNG → 400', async ({ request }) => {
    const res = await request.post('/api/v1/reportes', {
      multipart: {
        bebedero_id: String(bebId), estado: 'FUGA', observacion: MARCA_QA,
        foto: { name: 'falsa.png', mimeType: 'image/png', buffer: Buffer.from('esto no es una imagen') },
      },
    });
    expect(res.status()).toBe(400);
  });

  test('TC-RF05-03 formato no permitido (GIF/PDF) → 400', async ({ request }) => {
    const res = await request.post('/api/v1/reportes', {
      multipart: {
        bebedero_id: String(bebId), estado: 'FUGA', observacion: MARCA_QA,
        foto: { name: 'doc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
      },
    });
    expect(res.status()).toBe(400);
  });

  test('TC-RF05-04 foto mayor a 5 MiB → 400', async ({ request }) => {
    const grande = Buffer.concat([PNG_1X1, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const res = await request.post('/api/v1/reportes', {
      multipart: {
        bebedero_id: String(bebId), estado: 'FUGA', observacion: MARCA_QA,
        foto: { name: 'grande.png', mimeType: 'image/png', buffer: grande },
      },
    });
    expect([400, 413]).toContain(res.status());
  });
});
