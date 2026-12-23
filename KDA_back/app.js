import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PORT } from './src/config/env.js';
import { crearApp } from './src/crear-app.js';
import { connectToDatabase } from "./src/database/sqlite.js";
import { isLocalImageStorage, localImageStorageDirectory } from "./src/storage/image-storage.node.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// El frontend estático vive en el proyecto hermano KDA_front
const FRONT_DIR = path.resolve(__dirname, '../KDA_front');

const app = crearApp((app) => {
    if (isLocalImageStorage) {
        app.use('/uploads', express.static(localImageStorageDirectory, {
            index: false,
            immutable: true,
            maxAge: '1y',
        }));
    }

    // Servir el frontend en el mismo origen que la API (index.html en "/", reporte.html, etc.)
    app.use(express.static(FRONT_DIR));

    // Cualquier otra URL de página (no API ni archivos subidos) muestra una página de error amable.
    app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
        res.status(404).sendFile(path.join(FRONT_DIR, '404.html'));
    });
});

app.listen(PORT || 3000, async() => {
    console.log('KDA GOTA App listening on http://localhost:'+ (PORT || 3000) );

    await connectToDatabase(); // conectar a la bd (asincrono)
});

export default app;
