import { APIRequestContext, expect } from '@playwright/test';

import { deflateSync } from 'node:zlib';

function crc32(buf: Buffer): number {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(tipo: string, datos: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([len, cuerpo, crc]);
}
/** PNG RGB sólido, válido y decodificable (por defecto 16x16). */
export function pngValido(w = 16, h = 16): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const fila = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x66)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => fila));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
export const PNG_1X1 = pngValido();

export const MARCA_QA = '[QA-AUTO]';

export async function primerBebedero(request: APIRequestContext) {
  const res = await request.get('/api/v1/bebederos');
  expect(res.status()).toBe(200);
  const { data } = await res.json();
  expect(data.length).toBeGreaterThan(0);
  return data[0];
}

export async function loginAdmin(request: APIRequestContext) {
  const correo = process.env.QA_ADMIN_EMAIL;
  const password = process.env.QA_ADMIN_PASSWORD;
  if (!correo || !password) return null;
  const res = await request.post('/api/v1/auth/sign-in', { data: { correo, password } });
  expect(res.status()).toBe(200);
  return (await res.json()).data.token as string;
}
