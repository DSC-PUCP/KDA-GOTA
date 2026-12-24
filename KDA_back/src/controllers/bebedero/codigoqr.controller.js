import QRCode from "qrcode";

import client from "../../database/sqlite.js";
import { FRONTEND_URL } from "../../config/env.js";
import { codigoDeBebedero, urlDeCodigo } from "../../utils/codigo-qr.js";

const parseId = (id) => {
    if (typeof id !== "number" && typeof id !== "string") return null;
    const text = String(id).trim();
    if (!/^[1-9]\d*$/.test(text)) return null;
    const parsed = Number(text);
    return Number.isSafeInteger(parsed) ? parsed : null;
};

const badRequest = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
};

const normalizeShortCode = (value) => {
    if (value === undefined) return undefined;
    if (typeof value !== "string" || !/^[A-Fa-f0-9]{8}$/.test(value)) {
        throw badRequest("codigo must be an 8-character hexadecimal identifier, not a URL");
    }
    return value.toUpperCase();
};

const notFound = () => {
    const error = new Error("Codigo QR not found");
    error.statusCode = 404;
    return error;
};

const conflict = (message) => {
    const error = new Error(message);
    error.statusCode = 409;
    return error;
};

const buscarPorCodigo = (codigo) =>
    client.codigoQR.findFirst({
        where: { codigo, activo: true },
        include: { bebedero: { include: { pabellon: true } } },
    });

export const getCodigos = async (req, res, next) => {
    try {
        const codigos = await client.codigoQR.findMany({
            where: { activo: true, bebedero: { activo: true } },
            include: { bebedero: { include: { pabellon: true } } },
            orderBy: { id: "asc" },
        });

        // `url` es lo que va dentro del QR; la hoja de etiquetas la muestra como
        // texto de respaldo por si alguien no puede escanear.
        const data = codigos.map((c) => ({ ...c, url: urlDeCodigo(c.codigo) }));

        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const getCodigoById = async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");
        const codigo = await client.codigoQR.findFirst({
            where: { id, activo: true },
            include: { bebedero: true },
        });

        if (!codigo) throw notFound();

        res.status(200).json({ success: true, data: codigo });
    } catch (error) {
        next(error);
    }
};

export const createCodigo = async (req, res, next) => {
    try {
        const bebederoId = parseId(req.body?.bebedero_id);
        if (bebederoId === null) throw badRequest("bebedero_id must be a positive integer");
        const bebedero = await client.bebedero.findFirst({
            where: { id: bebederoId, activo: true },
            select: { id: true },
        });
        if (!bebedero) throw notFound();

        const codigo = normalizeShortCode(req.body.codigo) || codigoDeBebedero(bebederoId);
        const duplicate = await client.codigoQR.findFirst({
            where: { codigo },
            select: { id: true },
        });
        if (duplicate) throw conflict("QR code already exists");

        const nuevoCodigo = await client.codigoQR.create({
            data: { codigo, bebedero_id: bebederoId },
        });

        res.status(201).json({ success: true, data: nuevoCodigo });
    } catch (error) {
        next(error);
    }
};

export const updateCodigo = async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");
        const { codigo, bebedero_id, activo } = req.body;

        const exists = await client.codigoQR.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();
        const bebederoId = bebedero_id === undefined ? undefined : parseId(bebedero_id);
        if (bebedero_id !== undefined && bebederoId === null) {
            throw badRequest("bebedero_id must be a positive integer");
        }
        if (bebederoId !== undefined) {
            const bebedero = await client.bebedero.findFirst({
                where: { id: bebederoId, activo: true },
                select: { id: true },
            });
            if (!bebedero) throw notFound();
        }

        const codigoActualizado = await client.codigoQR.update({
            where: { id },
            data: {
                codigo: normalizeShortCode(codigo),
                activo,
                bebedero_id: bebederoId,
            },
        });

        res.status(200).json({ success: true, data: codigoActualizado });
    } catch (error) {
        next(error);
    }
};

export const deleteCodigo = async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");

        const exists = await client.codigoQR.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();

        await client.codigoQR.update({
            where: { id },
            data: { activo: false, deleted_at: new Date(), deleted_by: req.user.id },
        });

        res.status(200).json({ success: true, message: "Codigo QR deleted successfully" });
    } catch (error) {
        next(error);
    }
};

// Resolve the current bebedero at scan time; the short code never stores a frontend URL.
export const resolverCodigo = async (req, res, next) => {
    try {
        const registro = await buscarPorCodigo(req.params.codigo);

        if (!registro || !registro.bebedero.activo) {
            return res.status(404).json({ success: false, error: "QR code not found or revoked" });
        }

        const destination = new URL(`/bebederos/${registro.bebedero.id}`, `${FRONTEND_URL}/`);
        destination.searchParams.set("qr", "1");
        return res.redirect(302, destination.toString());
    } catch (error) {
        next(error);
    }
};

// SVG del QR listo para imprimir. Vectorial para que escale a cualquier tamaño
// de calcomanía sin pixelarse.
export const getImagenCodigo = async (req, res, next) => {
    try {
        const registro = await buscarPorCodigo(req.params.codigo);
        if (!registro || !registro.bebedero.activo) throw notFound();

        const svg = await QRCode.toString(urlDeCodigo(registro.codigo), {
            type: "svg",
            // Nivel H: tolera ~30% del código dañado, que es lo que le espera a una
            // calcomanía pegada a un bebedero (agua, rayones, suciedad).
            errorCorrectionLevel: "H",
            margin: 1,
        });

        res.type("image/svg+xml");
        res.set("Cache-Control", "public, max-age=86400"); // el QR de un código nunca cambia
        res.send(svg);
    } catch (error) {
        next(error);
    }
};

export const getCodigoByBebedero = async (req, res, next) => {
    try {
        const bebederoId = parseId(req.params.id);
        if (bebederoId === null) throw badRequest("id must be a positive integer");
        const codigo = await client.codigoQR.findFirst({
            where: { bebedero_id: bebederoId, activo: true },
            include: { bebedero: true },
        });

        if (!codigo) throw notFound();

        res.status(200).json({ success: true, data: codigo });
    } catch (error) {
        next(error);
    }
};
