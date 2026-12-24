import client from "../../database/sqlite.js";
import { codigoDeBebedero } from "../../utils/codigo-qr.js";

const parseId = (id) => {
    if (typeof id !== "number" && typeof id !== "string") return null;
    const text = String(id).trim();
    if (!/^[1-9]\d*$/.test(text)) return null;
    const parsed = Number(text);
    return Number.isSafeInteger(parsed) ? parsed : null;
};

const notFound = () => {
    const error = new Error("Bebedero not found");
    error.statusCode = 404;
    return error;
};

const badRequest = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
};

const BEBEDERO_STATES = new Map([
    ["ACTIVO", "ACTIVO"],
    ["FUNCIONANDO", "ACTIVO"],
    ["MANTENIMIENTO", "MANTENIMIENTO"],
    ["FUERA DE SERVICIO", "FUERA DE SERVICIO"],
    ["FUERA_DE_SERVICIO", "FUERA DE SERVICIO"],
]);

const normalizeState = (value) => {
    if (value === undefined) return undefined;
    if (typeof value !== "string") throw badRequest("estado must be ACTIVO, MANTENIMIENTO or FUERA_DE_SERVICIO");
    const canonical = BEBEDERO_STATES.get(value.trim().toUpperCase());
    if (!canonical) throw badRequest("estado must be ACTIVO, MANTENIMIENTO or FUERA_DE_SERVICIO");
    return canonical;
};

export const normalizeStoredState = (value) => {
    if (typeof value === "string") {
        const canonical = BEBEDERO_STATES.get(value.trim().toUpperCase());
        if (canonical) return canonical;
    }

    const error = new Error("Stored bebedero has an invalid estado");
    error.statusCode = 500;
    throw error;
};

const normalizeReadBebedero = (bebedero) => ({
    ...bebedero,
    estado: normalizeStoredState(bebedero.estado),
});

const coordinate = (value, field, min, max, required = false) => {
    if (value === undefined && !required) return undefined;
    const number = typeof value === "number" ? value : (typeof value === "string" && value.trim() ? Number(value) : NaN);
    if (!Number.isFinite(number) || number < min || number > max) {
        throw badRequest(`${field} must be a finite number between ${min} and ${max}`);
    }
    return number;
};

export const getBebederos = async (req, res, next) => {
    try {
        const bebederos = await client.bebedero.findMany({
            where: { activo: true },
            include: {
                pabellon: true,
                codigos_qr: true,
                // `reportes` preserves the existing frontend's length-based contract;
                // only IDs of active reports are returned, never emails or report data.
                reportes: { where: { activo: true }, select: { id: true } },
                _count: { select: { reportes: { where: { activo: true } } } },
            },
            orderBy: { id: "asc" },
        });

        res.status(200).json({ success: true, data: bebederos.map(normalizeReadBebedero) });
    } catch (error) {
        next(error);
    }
};

export const getBebederoById = async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");
        const bebedero = await client.bebedero.findFirst({
            where: { id, activo: true },
            select: {
                id: true,
                codigo: true,
                latitud: true,
                longitud: true,
                estado: true,
                pabellon: { select: { id: true, nombre: true, abreviation: true } },
                reportes: {
                    where: { activo: true },
                    select: {
                        id: true,
                        tipo: true,
                        estado: true,
                        fecha_revision: true,
                        foto_url: true,
                        createdAt: true,
                    },
                    orderBy: { createdAt: "desc" },
                },
            },
        });

        if (!bebedero) throw notFound();

        res.status(200).json({ success: true, data: normalizeReadBebedero(bebedero) });
    } catch (error) {
        next(error);
    }
};

export const createBebedero = async (req, res, next) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw badRequest("Request body must be a JSON object");
        }
        const { codigo, latitud, longitud, estado, pabellon_id } = req.body;
        const latitude = coordinate(latitud, "latitud", -90, 90, true);
        const longitude = coordinate(longitud, "longitud", -180, 180, true);
        const pabellonId = parseId(pabellon_id);
        if (pabellonId === null) throw badRequest("pabellon_id must be a positive integer");

        const data = {
            codigo,
            latitud: latitude,
            longitud: longitude,
            estado: normalizeState(estado),
            pabellon_id: pabellonId,
        };

        // Volver a crear un punto eliminado lo recupera, con su historial y el QR ya impreso.
        const eliminado = typeof codigo === "string"
            && await client.bebedero.findFirst({ where: { codigo, activo: false }, select: { id: true } });
        const bebedero = eliminado
            ? await client.bebedero.update({
                where: { id: eliminado.id },
                data: { ...data, activo: true, deleted_at: null, deleted_by: null },
            })
            : await client.bebedero.create({ data });

        const conQr = await client.codigoQR.findFirst({ where: { bebedero_id: bebedero.id, activo: true }, select: { id: true } });
        if (!conQr) {
            await client.codigoQR.create({ data: { codigo: codigoDeBebedero(bebedero.id), bebedero_id: bebedero.id } });
        }

        res.status(201).json({ success: true, data: bebedero });
    } catch (error) {
        next(error);
    }
};

export const updateBebedero = async (req, res, next) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw badRequest("Request body must be a JSON object");
        }
        const id = parseId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");
        const { codigo, latitud, longitud, estado, activo, pabellon_id } = req.body;

        const latitude = coordinate(latitud, "latitud", -90, 90);
        const longitude = coordinate(longitud, "longitud", -180, 180);
        const pabellonId = pabellon_id === undefined ? undefined : parseId(pabellon_id);
        if (pabellon_id !== undefined && pabellonId === null) {
            throw badRequest("pabellon_id must be a positive integer");
        }

        const exists = await client.bebedero.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();

        const bebedero = await client.bebedero.update({
            where: { id },
            data: {
                codigo,
                latitud: latitude,
                longitud: longitude,
                estado: normalizeState(estado),
                activo,
                pabellon_id: pabellonId,
            },
        });

        res.status(200).json({ success: true, data: bebedero });
    } catch (error) {
        next(error);
    }
};

export const deleteBebedero = async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");

        const exists = await client.bebedero.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();

        await client.bebedero.update({
            where: { id },
            data: { activo: false, deleted_at: new Date(), deleted_by: req.body.deleted_by },
        });

        res.status(200).json({ success: true, message: "Bebedero deleted successfully" });
    } catch (error) {
        next(error);
    }
};

export const getBebederosByPabellon = async (req, res, next) => {
    try {
        const pabellonId = parseId(req.params.id);
        if (pabellonId === null) throw badRequest("id must be a positive integer");
        const bebederos = await client.bebedero.findMany({
            where: { pabellon_id: pabellonId, activo: true },
            include: { pabellon: true, codigos_qr: true },
            orderBy: { id: "asc" },
        });

        res.status(200).json({ success: true, data: bebederos.map(normalizeReadBebedero) });
    } catch (error) {
        next(error);
    }
};
