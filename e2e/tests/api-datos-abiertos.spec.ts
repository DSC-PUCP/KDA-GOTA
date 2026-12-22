import { test, expect } from '@playwright/test';

test.describe('RF-11 Datos abiertos (resumen MVP)', () => {
  test('TC-RF11-01 estructura del resumen', async ({ request }) => {
    const res = await request.get('/api/v1/datos-abiertos/resumen');
    expect(res.status()).toBe(200);
    const { data } = await res.json();
    expect(data.reportes_por_categoria).toHaveLength(5);
    expect(data.reportes_por_flujo.map((x: any) => x.flujo).sort()).toEqual(['PENDIENTE', 'RESUELTO', 'REVISION']);
    expect(data.meta.calidad_fisicoquimica_disponible).toBe(false);
    expect(data.top_bebederos.length).toBeLessThanOrEqual(5);
  });

  test('TC-RF11-02 filtros de fecha inválidos → 400', async ({ request }) => {
    for (const q of ['desde=2026-13-45', 'desde=hola', 'desde=2026-12-31&hasta=2026-01-01']) {
      expect((await request.get(`/api/v1/datos-abiertos/resumen?${q}`)).status(), q).toBe(400);
    }
  });

  test('TC-RF11-03 CSV con BOM y content-type correcto', async ({ request }) => {
    const res = await request.get('/api/v1/datos-abiertos/resumen.csv');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/csv');
    expect((await res.body()).subarray(0, 3).toString('hex')).toBe('efbbbf');
  });

  test('TC-RF11-04 el resumen no filtra datos personales', async ({ request }) => {
    const txt = await (await request.get('/api/v1/datos-abiertos/resumen')).text();
    expect(txt).not.toContain('correo');
    expect(txt).not.toContain('observacion');
  });
});
