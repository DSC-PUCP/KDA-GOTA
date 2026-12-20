# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: e2e\tests\api-seguridad.spec.ts >> Seguridad y control de acceso >> TC-SEC-06 XSS almacenado: observación con <script> no se devuelve en público
- Location: e2e\tests\api-seguridad.spec.ts:49:3

# Error details

```
TypeError: apiRequestContext.get: Invalid URL
```

# Test source

```ts
  1  | import { APIRequestContext, expect } from '@playwright/test';
  2  | 
  3  | import { deflateSync } from 'node:zlib';
  4  | 
  5  | function crc32(buf: Buffer): number {
  6  |   let c, crc = 0xffffffff;
  7  |   for (let i = 0; i < buf.length; i++) {
  8  |     c = (crc ^ buf[i]) & 0xff;
  9  |     for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  10 |     crc = (crc >>> 8) ^ c;
  11 |   }
  12 |   return (crc ^ 0xffffffff) >>> 0;
  13 | }
  14 | function chunk(tipo: string, datos: Buffer): Buffer {
  15 |   const len = Buffer.alloc(4); len.writeUInt32BE(datos.length);
  16 |   const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  17 |   const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(cuerpo));
  18 |   return Buffer.concat([len, cuerpo, crc]);
  19 | }
  20 | /** PNG RGB sólido, válido y decodificable (por defecto 16x16). */
  21 | export function pngValido(w = 16, h = 16): Buffer {
  22 |   const ihdr = Buffer.alloc(13);
  23 |   ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  24 |   const fila = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x66)]);
  25 |   const raw = Buffer.concat(Array.from({ length: h }, () => fila));
  26 |   return Buffer.concat([
  27 |     Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  28 |     chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  29 |   ]);
  30 | }
  31 | export const PNG_1X1 = pngValido();
  32 | 
  33 | export const MARCA_QA = '[QA-AUTO]';
  34 | 
  35 | export async function primerBebedero(request: APIRequestContext) {
> 36 |   const res = await request.get('/api/v1/bebederos');
     |                             ^ TypeError: apiRequestContext.get: Invalid URL
  37 |   expect(res.status()).toBe(200);
  38 |   const { data } = await res.json();
  39 |   expect(data.length).toBeGreaterThan(0);
  40 |   return data[0];
  41 | }
  42 | 
  43 | export async function loginAdmin(request: APIRequestContext) {
  44 |   const correo = process.env.QA_ADMIN_EMAIL;
  45 |   const password = process.env.QA_ADMIN_PASSWORD;
  46 |   if (!correo || !password) return null;
  47 |   const res = await request.post('/api/v1/auth/sign-in', { data: { correo, password } });
  48 |   expect(res.status()).toBe(200);
  49 |   return (await res.json()).data.token as string;
  50 | }
  51 | 
```