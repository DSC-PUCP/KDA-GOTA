import client from "../../database/sqlite.js";
import { randomUUID } from "node:crypto";

import { deleteImage, storeImage } from "#image-storage";
import { sanitizarImagen } from "#sanitizar-imagen";
import { avisarNuevo, avisarResuelto } from "../../utils/aviso-correo.js";
import { reporteParaLectura } from "../../utils/reporte-privacidad.js";

const EXTENSION_BY_MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const parsePositiveId = (value) => {
    if (typeof value !== "number" && typeof value !== "string") return null;
    const text = String(value).trim();
    if (!/^[1-9]\d*$/.test(text)) return null;
    const id = Number(text);
    return Number.isSafeInteger(id) ? id : null;
};

const badRequest = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
};

const notFound = (message = "Resource not found") => {
    const error = new Error(message);
    error.statusCode = 404;
    return error;
};

const FLOW_STATES = new Set(["PENDIENTE", "REVISION", "RESUELTO"]);
const normalizeKey = (value) => value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[\s/-]+/g, "_")
    .replace(/[^A-Z0-9_]/g, "");

export const normalizeFlowState = (value) => {
    if (typeof value !== "string") throw badRequest("tipo must be a valid report workflow state");
    const key = normalizeKey(value);
    const canonical = key === "EN_REVISION" ? "REVISION" : key;
    if (!FLOW_STATES.has(canonical)) throw badRequest("tipo must be PENDIENTE, REVISION or RESUELTO");
    return canonical;
};

// `tipo` is the workflow state; `estado` is the problem category. Older
// frontend labels are mapped explicitly rather than stored as arbitrary text.
const PROBLEM_ALIASES = new Map([
    ["FUGA", "FUGA"],
    ["FUGA_DE_AGUA", "FUGA"],
    ["FUGA_O_GOTEO", "FUGA"],
    ["AGUA_TURBIA", "AGUA_TURBIA"],
    ["MAL_OLOR", "MAL_OLOR"],
    ["MAL_SABOR", "MAL_SABOR"],
    ["FUERA_DE_SERVICIO", "FUERA_DE_SERVICIO"],
    ["NO_SALE_AGUA_FUERA_DE_SERVICIO", "FUERA_DE_SERVICIO"],
    ["CALIDAD_AGUA", "CALIDAD_AGUA"],
    ["FILTRO_EN_MAL_ESTADO_AGUA_CON_MAL_SABOR_U_OLOR", "CALIDAD_AGUA"],
    ["BAJA_PRESION_CHORRO_DEBIL", "BAJA_PRESION"],
    ["DANO_FISICO_VANDALISMO", "DANO_FISICO"],
    ["FALTA_DE_HIGIENE", "FALTA_DE_HIGIENE"],
    ["OTRO", "OTRO"],
]);

export const normalizeProblem = (value) => {
    if (typeof value !== "string") throw badRequest("estado must be a valid problem category");
    const canonical = PROBLEM_ALIASES.get(normalizeKey(value));
    if (!canonical) {
        throw badRequest("estado must be FUGA, AGUA_TURBIA, MAL_OLOR, MAL_SABOR or FUERA_DE_SERVICIO (or a supported legacy category)");
    }
    return canonical;
};

const parseDate = (value) => {
    if (value === undefined) return new Date();
    if (typeof value !== "string" && !(value instanceof Date)) {
        throw badRequest("fecha_revision must be a valid date");
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        throw badRequest("fecha_revision must be a valid date");
    }

    return date;
};

const normalizeEmail = (value) => {
    if (value === undefined || value === null || value === "") return null;
    if (typeof value !== "string") throw badRequest("correo_reporte must be a valid email address");
    const email = value.trim();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw badRequest("correo_reporte must be a valid email address");
    }
    return email;
};

const normalizeObservation = (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string" || value.length > 200) {
        throw badRequest("observacion must be a string of at most 200 characters");
    }
    return value.trim() || null;
};

const requireExistingBebedero = async (value) => {
    const bebederoId = parsePositiveId(value);
    if (bebederoId === null) throw badRequest("bebedero_id must be a positive integer");
    const bebedero = await client.bebedero.findFirst({
        where: { id: bebederoId, activo: true },
        select: { id: true },
    });
    if (!bebedero) throw notFound("Bebedero not found");
    return bebederoId;
};

// Filtros + paginación: el panel no puede traerse la tabla entera para contar en
// el navegador. Con 12 bebederos con QR esto crece rápido.
// Ojo con los nombres del modelo: 'tipo' es el estado del flujo
// (PENDIENTE/REVISION/RESUELTO) y 'estado' es el tipo de problema reportado.
export const getReportes = async (req, res, next) => {
    try {
        const pagina = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const porPagina = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));

        const where = { activo: true };
        if (req.query.tipo) where.tipo = req.query.tipo;
        if (req.query.problema) where.estado = req.query.problema;

        if (req.query.bebedero_id !== undefined) {
            const bebederoId = parsePositiveId(req.query.bebedero_id);
            if (bebederoId === null) throw badRequest("bebedero_id must be a positive integer");
            where.bebedero_id = bebederoId;
        }

        const [total, reportes] = await Promise.all([
            client.reporte.count({ where }),
            client.reporte.findMany({
                where,
                include: { bebedero: { include: { pabellon: true } }, control_calidad: true },
                orderBy: { createdAt: "desc" }, // en monitoreo interesa lo último primero
                skip: (pagina - 1) * porPagina,
                take: porPagina,
            }),
        ]);

        res.status(200).json({
            success: true,
            data: reportes.map(reporteParaLectura),
            meta: { total, pagina, porPagina, paginas: Math.max(1, Math.ceil(total / porPagina)) },
        });
    } catch (error) {
        next(error);
    }
};

// Contadores para la cabecera del panel. Se resuelve con agregaciones en SQL en
// vez de descargar todos los reportes y contarlos en el cliente.
export const getResumenReportes = async (req, res, next) => {
    try {
        const where = { activo: true };

        const [total, porFlujo, porProblema, masReportados] = await Promise.all([
            client.reporte.count({ where }),
            client.reporte.groupBy({ by: ["tipo"], where, _count: { _all: true } }),
            client.reporte.groupBy({ by: ["estado"], where, _count: { _all: true } }),
            client.reporte.groupBy({
                by: ["bebedero_id"],
                where,
                _count: { _all: true },
                orderBy: { _count: { bebedero_id: "desc" } },
                take: 5,
            }),
        ]);

        // Los bebederos más reportados se muestran por pabellón, no por id.
        const bebederos = await client.bebedero.findMany({
            where: { id: { in: masReportados.map((b) => b.bebedero_id) } },
            include: { pabellon: true },
        });
        const nombrePorId = new Map(
            bebederos.map((b) => [b.id, b.pabellon?.nombre || `Bebedero #${b.id}`])
        );
        const codigoPorId = new Map(bebederos.map((b) => [b.id, b.codigo]));

        const aObjeto = (filas, clave) =>
            Object.fromEntries(filas.map((f) => [f[clave], f._count._all]));

        res.status(200).json({
            success: true,
            data: {
                total,
                porFlujo: aObjeto(porFlujo, "tipo"),
                porProblema: aObjeto(porProblema, "estado"),
                masReportados: masReportados.map((b) => ({
                    bebedero_id: b.bebedero_id,
                    codigo: codigoPorId.get(b.bebedero_id) || null,
                    pabellon: nombrePorId.get(b.bebedero_id) || `Bebedero #${b.bebedero_id}`,
                    reportes: b._count._all,
                })),
            },
        });
    } catch (error) {
        next(error);
    }
};

export const getReporteById = async (req, res, next) => {
    try {
        const id = parsePositiveId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");
        const reporte = await client.reporte.findFirst({
            where: { id, activo: true },
            include: { bebedero: true, control_calidad: true },
        });

        if (!reporte) throw notFound();

        res.status(200).json({ success: true, data: reporteParaLectura(reporte) });
    } catch (error) {
        next(error);
    }
};

export const createReporte = async (req, res, next) => {
    let savedImage;
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw badRequest("Request body must be a JSON object");
        }
        const { tipo, estado, fecha_revision, observacion, correo_reporte, bebedero_id } = req.body;
        const workflowState = tipo === undefined ? "PENDIENTE" : normalizeFlowState(tipo);
        // The public report endpoint may create pending reports only; workflow
        // transitions belong to authenticated staff endpoints.
        if (workflowState !== "PENDIENTE") {
            throw badRequest("Public reports must use tipo PENDIENTE");
        }
        const problem = normalizeProblem(estado);
        const bebederoId = await requireExistingBebedero(bebedero_id);

        if (req.file) {
            const extension = EXTENSION_BY_MIME[req.file.mimetype];
            // Re-encoding strips EXIF metadata, including GPS coordinates.
            const sanitizedBuffer = await sanitizarImagen(req.file.buffer, req.file.mimetype);

            const key = `${randomUUID()}.${extension}`;
            savedImage = {
                key,
                ...(await storeImage({
                    key,
                    buffer: sanitizedBuffer,
                    contentType: req.file.mimetype,
                })),
            };
        }

        const reporte = await client.reporte.create({
            data: {
                tipo: workflowState,
                estado: problem,
                fecha_revision: parseDate(fecha_revision),
                observacion: normalizeObservation(observacion),
                correo_reporte: normalizeEmail(correo_reporte),
                foto_url: savedImage?.url,
                foto_key: savedImage?.key,
                bebedero_id: bebederoId,
            },
            include: { bebedero: { include: { pabellon: true } } },
        });

        // Sin await: quien reporta no tiene que esperar a que salga el correo.
        void avisarNuevo({ reporte, bebedero: reporte.bebedero });

        const { id, tipo: savedType, estado: savedState, fecha_revision: savedDate, bebedero_id: savedBebederoId, createdAt } = reporte;
        res.status(201).json({
            success: true,
            data: {
                id,
                tipo: savedType,
                estado: savedState,
                fecha_revision: savedDate,
                bebedero_id: savedBebederoId,
                createdAt,
                ...(reporte.foto_url ? { foto_url: reporte.foto_url } : {}),
            },
        });
    } catch (error) {
        if (savedImage) {
            try {
                await deleteImage(savedImage.key);
            } catch (cleanupError) {
                console.error("Could not remove an orphaned report image", cleanupError);
            }
        }
        next(error);
    }
};

export const updateReporte = async (req, res, next) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw badRequest("Request body must be a JSON object");
        }
        const id = parsePositiveId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");
        const { tipo, estado, fecha_revision, observacion, correo_reporte, activo, bebedero_id } = req.body;

        const exists = await client.reporte.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();

        let bebederoId;
        if (bebedero_id !== undefined) bebederoId = await requireExistingBebedero(bebedero_id);
        const reporte = await client.reporte.update({
            where: { id },
            data: {
                tipo: tipo === undefined ? undefined : normalizeFlowState(tipo),
                estado: estado === undefined ? undefined : normalizeProblem(estado),
                fecha_revision: fecha_revision === undefined ? undefined : parseDate(fecha_revision),
                observacion: observacion === undefined ? undefined : normalizeObservation(observacion),
                correo_reporte: correo_reporte === undefined ? undefined : normalizeEmail(correo_reporte),
                activo,
                bebedero_id: bebederoId,
            },
            include: { bebedero: { include: { pabellon: true } } },
        });

        const { bebedero, ...datos } = reporte;
        const data = reporteParaLectura(datos);
        if (exists.tipo !== "RESUELTO" && reporte.tipo === "RESUELTO" && reporte.correo_reporte) {
            data.aviso_enviado = await avisarResuelto({
                correo: reporte.correo_reporte,
                bebedero,
                problema: reporte.estado,
            });
        }

        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const deleteReporte = async (req, res, next) => {
    try {
        const id = parsePositiveId(req.params.id);
        if (id === null) throw badRequest("id must be a positive integer");

        const exists = await client.reporte.findFirst({ where: { id, activo: true } });
        if (!exists) throw notFound();

        await client.reporte.update({
            where: { id },
            data: { activo: false, deleted_at: new Date(), deleted_by: req.body.deleted_by },
        });

        res.status(200).json({ success: true, message: "Reporte deleted successfully" });
    } catch (error) {
        next(error);
    }
};

export const getReportesByBebedero = async (req, res, next) => {
    try {
        const bebederoId = parsePositiveId(req.params.id);
        if (bebederoId === null) throw badRequest("id must be a positive integer");
        const reportes = await client.reporte.findMany({
            where: { bebedero_id: bebederoId, activo: true },
            include: { bebedero: true, control_calidad: true },
            orderBy: { id: "asc" },
        });

        res.status(200).json({ success: true, data: reportes.map(reporteParaLectura) });
    } catch (error) {
        next(error);
    }
};
