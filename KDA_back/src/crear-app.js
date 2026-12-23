// Aplicación Express común a las dos plataformas: Node (app.js) y Cloudflare
// Workers (worker.js). Aquí no puede haber nada que dependa del disco.
import express from 'express';
import cors from 'cors';

import { ALLOWED_CORS_ORIGINS, JWT_SECRET, NODE_ENV } from './config/env.js';

import bebederoRouter from "./routes/bebedero.rutas/bebedero.routes.js";
import codigoRouter from "./routes/bebedero.rutas/codigoqr.routes.js";
import { resolverCodigo } from "./controllers/bebedero/codigoqr.controller.js";

import pabellonRouter from "./routes/pabellon.rutas/pabellon.routes.js";

import controlcalidadRouter from "./routes/reporte.rutas/controlcalidad.routes.js";
import reporteRouter from "./routes/reporte.rutas/reporte.routes.js";

import authRouter from "./routes/usuario.rutas/auth.routes.js";
import userRouter from "./routes/usuario.rutas/user.routes.js";
import datosAbiertosRouter from "./routes/datos-abiertos.routes.js";
import errorMiddleware from "./middlewares/error.middleware.js";

// `montarEstaticos` registra las rutas de archivos propias de la plataforma; van
// después de la API y antes del manejador de errores.
export const crearApp = (montarEstaticos = () => {}) => {
    const app = express();

    if (NODE_ENV === 'production' && !JWT_SECRET) {
        throw new Error('JWT_SECRET must be configured in production');
    }

    app.use(cors({
        origin(origin, callback) {
            // Requests without Origin (same-origin, CLI and service-to-service) are not
            // browser CORS requests; browser origins must match the configured allowlist.
            callback(null, !origin || ALLOWED_CORS_ORIGINS.includes(origin));
        },
    }));
    app.use(express.json());
    app.use(express.urlencoded({ extended: false })); // process in simple format

    app.use('/api/v1/auth', authRouter); // direccionar las rutas
    app.use('/api/v1/users', userRouter); // direccionar las rutas
    app.use('/api/v1/reportes', reporteRouter); // direccionar las rutas
    app.use('/api/v1/controles', controlcalidadRouter); // direccionar las rutas
    app.use('/api/v1/pabellones', pabellonRouter); // direccionar las rutas
    app.use('/api/v1/codigos', codigoRouter); // direccionar las rutas
    app.use('/api/v1/bebederos', bebederoRouter); // direccionar las rutas
    app.use('/api/v1/datos-abiertos', datosAbiertosRouter);

    app.get('/api/v1/health', (req, res) => {
        res.json({ success: true, status: 'ok' });
    });

    // Ruta corta a la que apuntan los QR pegados en los bebederos. Fuera de /api/v1
    // a propósito: cada carácter de la URL densifica el código impreso.
    app.get('/q/:codigo', resolverCodigo);

    // El QR redirige a /bebederos/:id; esa pantalla vive en el mapa (index.html), que
    // abre la ficha del punto con ?punto=<id>.
    app.get('/bebederos/:id', (req, res) => {
        if (!/^\d+$/.test(req.params.id)) return res.status(404).end();
        res.redirect(302, `/?punto=${req.params.id}&qr=1`);
    });

    montarEstaticos(app);

    app.use(errorMiddleware);

    return app;
};
