// Misma función que sanitizar-imagen.node.js, con el binding Images de Cloudflare:
// sharp es un módulo nativo y no corre en Workers.
import { env } from 'cloudflare:workers';

const conEstado = (statusCode, message, cause) => {
    const error = new Error(message, { cause });
    error.statusCode = statusCode;
    return error;
};

const flujo = (buffer) => new Blob([buffer]).stream();

export const sanitizarImagen = async (buffer, mimetype) => {
    let info;
    try {
        info = await env.IMAGES.info(flujo(buffer));
    } catch {
        throw conEstado(400, 'foto must contain a valid JPEG, PNG or WebP image');
    }
    if (info.format !== mimetype) {
        throw conEstado(400, 'foto contents do not match its image MIME type');
    }

    try {
        const salida = await env.IMAGES.input(flujo(buffer)).output({ format: mimetype });
        return await salida.response().arrayBuffer();
    } catch (error) {
        // Imagen legible pero no procesada (p. ej. cuota mensual de Images agotada).
        // Nunca se guarda el original: podría llevar la ubicación GPS.
        throw conEstado(503, 'foto could not be processed, try again or send the report without it', error);
    }
};
