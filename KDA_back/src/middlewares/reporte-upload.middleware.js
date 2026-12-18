import multer from 'multer';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const badRequest = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
};

const uploadFoto = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 10, parts: 11 },
    fileFilter(req, file, callback) {
        if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
            return callback(badRequest('foto must be JPEG, PNG or WebP'));
        }
        return callback(null, true);
    },
}).single('foto');

export const parseReporteUpload = (req, res, next) => {
    const contentType = req.headers['content-type'] || '';
    if (contentType.toLowerCase().startsWith('multipart/form-data')) {
        return uploadFoto(req, res, next);
    }
    if (contentType.toLowerCase().startsWith('application/json')) return next();
    return next(badRequest('Content-Type must be application/json or multipart/form-data'));
};
