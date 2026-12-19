import bcrypt from "bcryptjs";
import client from "../../../database/sqlite.js";
import { validarCorreo, validarPassword, validarRol } from "../../../utils/validar-usuario.js";

const parseId = (id) => Number.parseInt(id, 10);

const notFound = () => {
    const error = new Error("User not found");
    error.statusCode = 404;
    return error;
};

const removePassword = (user) => {
    const { password, ...safeUser } = user;
    return safeUser;
};

export const getUsers = async (req, res, next) => {
    try {
        const users = await client.user.findMany({
            where: { activo: true },
            orderBy: { id: "asc" },
        });

        res.status(200).json({ success: true, data: users.map(removePassword) });
    } catch (error) {
        next(error);
    }
};

export const getUserById = async (req, res, next) => {
    try {
        const user = await client.user.findFirst({
            where: { id: parseId(req.params.id), activo: true },
        });

        if (!user) throw notFound();

        res.status(200).json({ success: true, data: removePassword(user) });
    } catch (error) {
        next(error);
    }
};

export const createUser = async (req, res, next) => {
    try {
        const correo = validarCorreo(req.body.correo);
        const password = validarPassword(req.body.password);
        const role = validarRol(req.body.role);

        const existingUser = await client.user.findUnique({ where: { correo } });
        if (existingUser) {
            const error = new Error("User already exists");
            error.statusCode = 409;
            throw error;
        }

        const hash = await bcrypt.hash(password, 10);
        const user = await client.user.create({
            data: { correo, password: hash, role },
        });

        res.status(201).json({ success: true, data: removePassword(user) });
    } catch (error) {
        next(error);
    }
};

export const updateUser = async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const { activo } = req.body;
        const correo = req.body.correo === undefined ? undefined : validarCorreo(req.body.correo);
        const password = req.body.password === undefined ? undefined : validarPassword(req.body.password);
        const role = req.body.role === undefined ? undefined : validarRol(req.body.role);

        const exists = await client.user.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();

        // Evita quedarse sin acceso: nadie se quita su propio rol ni se desactiva.
        if (id === req.user.id && ((role && role !== exists.role) || activo === false)) {
            const error = new Error("No puedes quitarte el rol de administrador ni desactivar tu propia cuenta");
            error.statusCode = 400;
            throw error;
        }

        const user = await client.user.update({
            where: { id },
            data: {
                correo,
                activo,
                role,
                password: password === undefined ? undefined : await bcrypt.hash(password, 10),
            },
        });

        res.status(200).json({ success: true, data: removePassword(user) });
    } catch (error) {
        next(error);
    }
};

export const deleteUser = async (req, res, next) => {
    try {
        const id = parseId(req.params.id);

        if (id === req.user.id) {
            const error = new Error("No puedes eliminar tu propia cuenta");
            error.statusCode = 400;
            throw error;
        }

        const exists = await client.user.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();

        await client.user.update({
            where: { id },
            data: { activo: false, deleted_at: new Date(), deleted_by: req.user.id },
        });

        res.status(200).json({ success: true, message: "User deleted successfully" });
    } catch (error) {
        next(error);
    }
};
