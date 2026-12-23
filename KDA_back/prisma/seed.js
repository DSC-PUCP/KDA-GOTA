// Seed de la BD SQLite local. Se ejecuta en cada arranque de producción con Node
// (start:prod) para que la BD efímera de los planes gratuitos siempre tenga datos.
import '../src/config/env.js'; // carga .env.*.local en process.env ANTES de crear el cliente
import client from '../src/database/sqlite.js';
import { sembrar } from './sembrar.js';

sembrar(client)
    .catch((e) => {
        console.error('Error en el seed:', e);
        process.exitCode = 1;
    })
    .finally(async () => {
        await client.$disconnect();
    });
