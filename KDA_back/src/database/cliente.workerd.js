// Cliente Prisma para Cloudflare Workers, sobre D1. Se puede compartir entre
// peticiones porque todas se atienden en el mismo Durable Object (ver worker.js).
import { env } from 'cloudflare:workers';

import { PrismaD1 } from '@prisma/adapter-d1';
import { PrismaClient } from '../../generated/prisma-worker/client.ts';

const client = new PrismaClient({ adapter: new PrismaD1(env.DB) });

export const connectToDatabase = async () => {}; // D1 no requiere conexión previa

export default client;
