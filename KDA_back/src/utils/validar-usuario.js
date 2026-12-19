// Validación compartida de datos de usuario (sign-up y CRUD de usuarios).
export const ROLES = ["USER", "ADMIN"];
export const PASSWORD_MIN = 8;

const CORREO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const invalido = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
};

export const validarCorreo = (correo) => {
    if (typeof correo !== "string" || !CORREO_RE.test(correo.trim())) {
        throw invalido("Correo inválido");
    }
    return correo.trim().toLowerCase();
};

export const validarPassword = (password) => {
    if (typeof password !== "string" || password.length < PASSWORD_MIN) {
        throw invalido(`La contraseña debe tener al menos ${PASSWORD_MIN} caracteres`);
    }
    return password;
};

export const validarRol = (role) => {
    if (role === undefined) return "USER";
    if (!ROLES.includes(role)) throw invalido(`Rol inválido (${ROLES.join(" o ")})`);
    return role;
};
