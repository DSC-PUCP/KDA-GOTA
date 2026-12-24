import {config} from 'dotenv';

config({path: `.env.${process.env.NODE_ENV || 'development'}.local`});

export const {
    PORT,
    NODE_ENV,
    DB_URL,
    JWT_SECRET,
    JWT_EXPIRES_IN,
    APP_URL,
    FRONTEND_URL: FRONTEND_URL_ENV,
    QR_SALT,
    CORS_ORIGINS,
    STORAGE_PROVIDER,
    STORAGE_DIR,
    STORAGE_PUBLIC_URL,
    STORAGE_ADAPTER_MODULE,
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    SMTP_USER,
    SMTP_PASS,
    AVISOS_CORREO
} = process.env; // viene del env variable file

// URL pública que se codifica dentro de los QR impresos. DEBE ser absoluta y
// alcanzable desde un celular: "localhost" no existe para el teléfono que escanea.
// En local usa la IP LAN de tu PC (ej. http://192.168.1.10:3000) si quieres probar
// con el móvil; en producción, la URL de Render.
export const URL_PUBLICA = (APP_URL || `http://localhost:${PORT || 3000}`).replace(/\/+$/, '');
export const FRONTEND_URL = (FRONTEND_URL_ENV || APP_URL || `http://localhost:${PORT || 3000}`).replace(/\/+$/, '');
export const UPLOAD_STORAGE_PROVIDER = STORAGE_PROVIDER || 'local';
export const UPLOAD_STORAGE_DIR = STORAGE_DIR || 'uploads';
// Relative URLs preserve same-origin deployments; set an absolute API URL when
// the frontend is served from a different origin.
export const UPLOAD_STORAGE_PUBLIC_URL = STORAGE_PUBLIC_URL || '/uploads';
export const UPLOAD_STORAGE_ADAPTER_MODULE = STORAGE_ADAPTER_MODULE;

// Salt fijo con el que se derivan los códigos QR. Tiene que ser ESTABLE en el
// tiempo: si cambia, todos los QR ya impresos y pegados dejan de resolver.
// Por eso no se autogenera en cada despliegue (a diferencia de JWT_SECRET).
export const SALT_QR = QR_SALT || 'kda-gota-qr';

const localOrigins = NODE_ENV === 'production'
    ? []
    : ['http://localhost:5500', 'http://127.0.0.1:5500'];

export const ALLOWED_CORS_ORIGINS = [
    ...new Set([
        ...localOrigins,
        ...(CORS_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean),
    ]),
];