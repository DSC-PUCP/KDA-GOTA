// Seed de Cloudflare D1. Idempotente, igual que seed.js.
//
//   npm run cf:seed             -> BD de producción
//   npm run cf:seed -- --local  -> BD local de `npm run cf:dev`
import { PrismaD1 } from '@prisma/adapter-d1';
import { getPlatformProxy } from 'wrangler';

import { PrismaClient } from '../generated/prisma/client.ts';
import { sembrar } from './sembrar.js';

const local = process.argv.includes('--local');
const plataforma = await getPlatformProxy({
    configPath: local ? 'wrangler.jsonc' : 'wrangler.seed.jsonc',
});
const client = new PrismaClient({ adapter: new PrismaD1(plataforma.env.DB) });

try {
    await sembrar(client);
} catch (e) {
    console.error('Error en el seed:', e);
    process.exitCode = 1;
} finally {
    await client.$disconnect();
    await plataforma.dispose();
}
