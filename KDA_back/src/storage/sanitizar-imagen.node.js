import sharp from 'sharp';

const FORMATO_POR_MIME = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };

const badRequest = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
};

// Valida que el contenido sea la imagen que dice ser y la re-encodea: eso elimina
// los metadatos EXIF, incluidas las coordenadas GPS.
export const sanitizarImagen = async (buffer, mimetype) => {
    const formato = FORMATO_POR_MIME[mimetype];
    try {
        const image = sharp(buffer, { failOn: 'error' });
        const metadata = await image.metadata();
        if (!formato || metadata.format !== formato) {
            throw badRequest('foto contents do not match its image MIME type');
        }
        return await image.rotate().toFormat(formato).toBuffer();
    } catch (error) {
        if (error.statusCode === 400) throw error;
        throw badRequest('foto must contain a valid JPEG, PNG or WebP image');
    }
};
