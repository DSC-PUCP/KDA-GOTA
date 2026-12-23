// Fotos de reportes en Cloudflare Workers: se guardan en Workers KV (binding FOTOS).
import { env } from 'cloudflare:workers';

const PREFIJO = '/uploads/';

export const storeImage = async ({ key, buffer, contentType }) => {
    await env.FOTOS.put(key, buffer, { metadata: { contentType } });
    return { url: `${PREFIJO}${encodeURIComponent(key)}` };
};

export const deleteImage = async (key) => {
    if (key) await env.FOTOS.delete(key);
};

export const responderFoto = async (pathname) => {
    const noExiste = () => new Response('Not Found', { status: 404 });
    // Las claves son siempre "<uuid>.<ext>", generadas por el servidor.
    const key = pathname.slice(PREFIJO.length);
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(key)) return noExiste();

    const { value, metadata } = await env.FOTOS.getWithMetadata(key, { type: 'stream' });
    if (!value) return noExiste();
    return new Response(value, {
        headers: {
            'Content-Type': metadata?.contentType || 'application/octet-stream',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
        },
    });
};
