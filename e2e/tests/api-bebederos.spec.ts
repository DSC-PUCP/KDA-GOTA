import { test, expect } from '@playwright/test';
import { primerBebedero } from './helpers';

test.describe('RF-01 Lectura de bebederos', () => {
  test('TC-RF01-01 health responde ok', async ({ request }) => {
    const res = await request.get('/api/v1/health');
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, status: 'ok' });
  });

  test('TC-RF01-02 lista con coordenadas numéricas y estado del catálogo', async ({ request }) => {
    const res = await request.get('/api/v1/bebederos');
    expect(res.status()).toBe(200);
    const { data } = await res.json();
    for (const b of data) {
      expect(typeof b.latitud).toBe('number');
      expect(typeof b.longitud).toBe('number');
      expect(['ACTIVO', 'MANTENIMIENTO', 'FUERA DE SERVICIO']).toContain(b.estado);
      expect(b._count.reportes).toBe(b.reportes.length);
    }
  });

  test('TC-RF01-03 la lista no expone correos ni foto_key', async ({ request }) => {
    const txt = await (await request.get('/api/v1/bebederos')).text();
    expect(txt).not.toContain('correo_reporte');
    expect(txt).not.toContain('foto_key');
  });

  test('TC-RF01-04 ficha pública solo con campos permitidos', async ({ request }) => {
    const b = await primerBebedero(request);
    const res = await request.get(`/api/v1/bebederos/${b.id}`);
    expect(res.status()).toBe(200);
    const txt = await res.text();
    for (const prohibido of ['correo_reporte', 'foto_key', 'observacion', 'codigos_qr']) {
      expect(txt).not.toContain(prohibido);
    }
  });

  for (const [id, status] of [['abc', 400], ['0', 400], ['-1', 400], ['12abc', 400], ['999999', 404]] as const) {
    test(`TC-RF01-05 ficha con id "${id}" → ${status}`, async ({ request }) => {
      expect((await request.get(`/api/v1/bebederos/${id}`)).status()).toBe(status);
    });
  }

  test('TC-RF01-06 bebederos por pabellón', async ({ request }) => {
    const b = await primerBebedero(request);
    const res = await request.get(`/api/v1/bebederos/pabellon/${b.pabellon_id}`);
    expect(res.status()).toBe(200);
    const { data } = await res.json();
    expect(data.every((x: any) => x.pabellon_id === b.pabellon_id)).toBe(true);
    expect((await request.get('/api/v1/bebederos/pabellon/xyz')).status()).toBe(400);
  });
});
