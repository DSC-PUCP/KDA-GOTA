import { test, expect } from '@playwright/test';
import { loginAdmin, primerBebedero } from './helpers';

test.describe('Seguridad y control de acceso', () => {
  const protegidas: [string, string][] = [
    ['GET', '/api/v1/reportes'],
    ['GET', '/api/v1/reportes/resumen'],
    ['GET', '/api/v1/reportes/1'],
    ['PUT', '/api/v1/reportes/1'],
    ['DELETE', '/api/v1/reportes/1'],
    ['POST', '/api/v1/bebederos'],
    ['PUT', '/api/v1/bebederos/1'],
    ['DELETE', '/api/v1/bebederos/1'],
    ['POST', '/api/v1/codigos'],
    ['PUT', '/api/v1/codigos/1'],
    ['DELETE', '/api/v1/codigos/1'],
    ['POST', '/api/v1/pabellones'],
    ['PUT', '/api/v1/pabellones/1'],
    ['DELETE', '/api/v1/pabellones/1'],
    ['POST', '/api/v1/auth/sign-up'],
  ];

  for (const [metodo, ruta] of protegidas) {
    test(`TC-SEC-01 ${metodo} ${ruta} sin token → 401`, async ({ request }) => {
      const res = await request.fetch(ruta, { method: metodo, data: {} });
      expect(res.status()).toBe(401);
    });
  }

  test('TC-SEC-02 token basura → 401', async ({ request }) => {
    const res = await request.get('/api/v1/reportes', { headers: { Authorization: 'Bearer abc.def.ghi' } });
    expect(res.status()).toBe(401);
  });

  test('TC-SEC-03 login con contraseña incorrecta / usuario inexistente', async ({ request }) => {
    const mal = await request.post('/api/v1/auth/sign-in', { data: { correo: 'noexiste@pucp.edu.pe', password: 'x'.repeat(10) } });
    expect([401, 404]).toContain(mal.status());
    expect(await mal.text()).not.toMatch(/stack|prisma|SQLITE/i);
  });

  test('TC-SEC-04 inyección SQL en login no autentica', async ({ request }) => {
    const res = await request.post('/api/v1/auth/sign-in', { data: { correo: "' OR 1=1 --", password: "' OR 1=1 --" } });
    expect(res.status()).not.toBe(200);
  });

  test('TC-SEC-05 CORS no es abierto para orígenes ajenos', async ({ request }) => {
    const res = await request.get('/api/v1/bebederos', { headers: { Origin: 'https://evil.example' } });
    expect(res.headers()['access-control-allow-origin']).not.toBe('*');
    expect(res.headers()['access-control-allow-origin']).not.toBe('https://evil.example');
  });

  test('TC-SEC-06 XSS almacenado: observación con <script> no se devuelve en público', async ({ request }) => {
    const b = await primerBebedero(request);
    await request.post('/api/v1/reportes', { data: { bebedero_id: b.id, estado: 'FUGA', observacion: '<script>alert(1)</script> [QA-AUTO]' } });
    const ficha = await (await request.get(`/api/v1/bebederos/${b.id}`)).text();
    expect(ficha).not.toContain('<script>');
  });

  test.describe('con sesión admin (requiere QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD)', () => {
    test('TC-ADM-01 admin lista reportes y el correo viene enmascarado', async ({ request }) => {
      const token = await loginAdmin(request);
      test.skip(!token, 'Sin credenciales de admin en el entorno');
      const b = await primerBebedero(request);
      await request.post('/api/v1/reportes', { data: { bebedero_id: b.id, estado: 'MAL_OLOR', correo_reporte: 'qa.mask@example.com', observacion: '[QA-AUTO]' } });
      const res = await request.get('/api/v1/reportes?limit=100', { headers: { Authorization: `Bearer ${token}` } });
      expect(res.status()).toBe(200);
      const txt = await res.text();
      expect(txt).not.toContain('qa.mask@example.com');
      expect(txt).not.toContain('foto_key');
    });

    test('TC-ADM-04 resolver un reporte intenta el aviso una sola vez y no expone el correo', async ({ request }) => {
      const token = await loginAdmin(request);
      test.skip(!token, 'Sin credenciales de admin en el entorno');
      const h = { Authorization: `Bearer ${token}` };
      const b = await primerBebedero(request);
      const crear = async (extra: object) => (await (await request.post('/api/v1/reportes', { data: { bebedero_id: b.id, estado: 'FUGA', observacion: '[QA-AUTO]', ...extra } })).json()).data.id;
      const pasarA = async (id: number, tipo: string) => (await request.put(`/api/v1/reportes/${id}`, { headers: h, data: { tipo } })).text();

      const conCorreo = await crear({ correo_reporte: 'qa.mask@example.com' });
      expect(await pasarA(conCorreo, 'REVISION')).not.toContain('aviso_enviado');
      const resuelto = await pasarA(conCorreo, 'RESUELTO');
      expect(resuelto).toContain('aviso_enviado');
      expect(resuelto).not.toContain('qa.mask@example.com');
      expect(await pasarA(conCorreo, 'RESUELTO')).not.toContain('aviso_enviado');
      expect(await pasarA(await crear({}), 'RESUELTO')).not.toContain('aviso_enviado');
    });

    test('TC-ADM-02 admin: validación al cambiar estado de bebedero', async ({ request }) => {
      const token = await loginAdmin(request);
      test.skip(!token, 'Sin credenciales de admin en el entorno');
      const b = await primerBebedero(request);
      const h = { Authorization: `Bearer ${token}` };
      expect((await request.put(`/api/v1/bebederos/${b.id}`, { headers: h, data: { estado: 'ROTO_INVENTADO' } })).status()).toBe(400);
      expect((await request.put(`/api/v1/bebederos/${b.id}`, { headers: h, data: { latitud: 999 } })).status()).toBe(400);
      expect((await request.put('/api/v1/bebederos/999999', { headers: h, data: { estado: 'ACTIVO' } })).status()).toBe(404);
    });

    test('TC-ADM-05 crear, editar, eliminar y recuperar un bebedero', async ({ request }) => {
      const token = await loginAdmin(request);
      test.skip(!token, 'Sin credenciales de admin en el entorno');
      const headers = { Authorization: `Bearer ${token}` };
      const { pabellon_id } = await primerBebedero(request);
      const nuevo = { codigo: `BEB-QA-${Date.now()}`, latitud: -12.07, longitud: -77.08, pabellon_id };
      const qrs = async (id: number) => (await (await request.get('/api/v1/codigos')).json()).data.filter((q: any) => q.bebedero_id === id);

      const creado = await request.post('/api/v1/bebederos', { headers, data: nuevo });
      expect(creado.status()).toBe(201);
      const { id } = (await creado.json()).data;
      const [qr] = await qrs(id);
      expect(qr.codigo).toMatch(/^[0-9A-F]{8}$/);

      expect((await request.put(`/api/v1/bebederos/${id}`, { headers, data: { latitud: -12.071 } })).status()).toBe(200);
      expect((await (await request.get(`/api/v1/bebederos/${id}`)).json()).data.latitud).toBe(-12.071);
      expect((await request.post('/api/v1/bebederos', { headers, data: nuevo })).status()).toBe(409);

      expect((await request.delete(`/api/v1/bebederos/${id}`, { headers })).status()).toBe(200);
      expect((await request.get(`/api/v1/bebederos/${id}`)).status()).toBe(404);
      expect((await request.get(`/q/${qr.codigo}`, { maxRedirects: 0 })).status()).toBe(404);
      expect(await qrs(id)).toEqual([]);

      const recuperado = await request.post('/api/v1/bebederos', { headers, data: nuevo });
      expect((await recuperado.json()).data.id).toBe(id);
      expect((await qrs(id)).map((q: any) => q.codigo)).toEqual([qr.codigo]);
      await request.delete(`/api/v1/bebederos/${id}`, { headers });
    });

    test('TC-ADM-03 resumen de reportes', async ({ request }) => {
      const token = await loginAdmin(request);
      test.skip(!token, 'Sin credenciales de admin en el entorno');
      const res = await request.get('/api/v1/reportes/resumen', { headers: { Authorization: `Bearer ${token}` } });
      expect(res.status()).toBe(200);
      expect((await res.json()).data).toHaveProperty('total');
    });
  });
});
