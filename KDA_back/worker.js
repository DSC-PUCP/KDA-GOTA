// Entrada para Cloudflare Workers (la de Node es app.js). Los archivos de KDA_front
// los sirve Cloudflare directamente; aquí solo llegan las rutas de
// `run_worker_first` en wrangler.jsonc.
import { handleAsNodeRequest } from 'cloudflare:node';
import { DurableObject } from 'cloudflare:workers';

import { crearApp } from './src/crear-app.js';
import { responderFoto } from './src/storage/image-storage.workerd.js';

const PUERTO = 3000; // interno: solo enlaza Express con handleAsNodeRequest
crearApp().listen(PUERTO);

// Express corre en un Durable Object y no en el Worker por el límite de CPU del plan
// gratuito: 10 ms por petición en un Worker (bcrypt solo ya usa ~100 ms y el login
// fallaba con 503) frente a 30 s en un Durable Object. No guarda estado: los datos
// están en D1 y KV.
export class Api extends DurableObject {
    fetch(request) {
        return handleAsNodeRequest(PUERTO, request);
    }
}

export default {
    async fetch(request, env) {
        const { pathname } = new URL(request.url);
        if (pathname.startsWith('/uploads/') && ['GET', 'HEAD'].includes(request.method)) {
            return responderFoto(pathname);
        }
        if (request.method === 'POST' && pathname.replace(/\/+$/, '') === '/api/v1/reportes') {
            const { success } = await env.LIMITE_REPORTES.limit({
                key: request.headers.get('CF-Connecting-IP') ?? 'sin-ip',
            });
            if (!success) {
                return Response.json({ success: false, error: 'Too many reports, try again in a minute' }, { status: 429 });
            }
        }
        // Una sola instancia, cerca de la BD D1 (este de Norteamérica).
        return env.API.getByName('api', { locationHint: 'enam' }).fetch(request);
    },
};
