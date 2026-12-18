import client from "../database/sqlite.js";
import { normalizeStoredState } from "./bebedero/bebedero.controller.js";
import { normalizeFlowState, normalizeProblem } from "./reporte/reporte.controller.js";

const OPEN_CATEGORIES = ["FUGA", "AGUA_TURBIA", "MAL_OLOR", "MAL_SABOR", "FUERA_DE_SERVICIO"];
const FLOW_STATES = ["PENDIENTE", "REVISION", "RESUELTO"];
const TOP_LIMIT = 5;

const badRequest = (message) => {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
};

const isValidCalendarDate = (value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year
        && date.getUTCMonth() === month - 1
        && date.getUTCDate() === day;
};

const parseDateFilter = (value, field, endOfDate = false) => {
    if (value === undefined) return undefined;
    if (typeof value !== "string") throw badRequest(`${field} must be a single ISO date or datetime`);

    let date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        if (!isValidCalendarDate(value)) throw badRequest(`${field} must be a valid ISO date`);
        date = new Date(`${value}T${endOfDate ? "23:59:59.999" : "00:00:00.000"}Z`);
    } else if (/^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value))) {
        if (!isValidCalendarDate(value.slice(0, 10))) throw badRequest(`${field} must be a valid ISO datetime`);
        date = new Date(value);
    } else {
        throw badRequest(`${field} must be an ISO date (YYYY-MM-DD) or datetime`);
    }

    return date;
};

const getCreatedAtFilter = (query) => {
    const desde = parseDateFilter(query.desde, "desde");
    const hasta = parseDateFilter(query.hasta, "hasta", true);
    if (desde && hasta && desde > hasta) throw badRequest("desde must be earlier than or equal to hasta");
    if (!desde && !hasta) return undefined;

    return {
        ...(desde ? { gte: desde } : {}),
        ...(hasta ? { lte: hasta } : {}),
    };
};

const normalizeOrIgnore = (normalizer, value) => {
    try {
        return normalizer(value);
    } catch (error) {
        if (error.statusCode === 400) return null;
        throw error;
    }
};

const aggregate = async (query) => {
    const createdAt = getCreatedAtFilter(query);
    const reportWhere = {
        activo: true,
        ...(createdAt ? { createdAt } : {}),
        bebedero: { activo: true },
    };

    const [bebederosGrouped, categoriesGrouped, flowsGrouped, reportsByBebedero, reportsForSeries] = await Promise.all([
        client.bebedero.groupBy({
            by: ["estado"],
            where: { activo: true },
            _count: { _all: true },
        }),
        client.reporte.groupBy({
            by: ["estado"],
            where: reportWhere,
            _count: { _all: true },
        }),
        client.reporte.groupBy({
            by: ["tipo"],
            where: reportWhere,
            _count: { _all: true },
        }),
        client.reporte.groupBy({
            by: ["bebedero_id"],
            where: reportWhere,
            orderBy: [
                { _count: { bebedero_id: "desc" } },
                { bebedero_id: "asc" },
            ],
            take: TOP_LIMIT,
            _count: { _all: true },
        }),
        client.reporte.findMany({
            where: reportWhere,
            select: { createdAt: true },
            orderBy: { createdAt: "asc" },
        }),
    ]);

    const bebederoCounts = new Map();
    for (const row of bebederosGrouped) {
        const state = normalizeStoredState(row.estado);
        bebederoCounts.set(state, (bebederoCounts.get(state) || 0) + row._count._all);
    }

    const categoryCounts = new Map(OPEN_CATEGORIES.map((category) => [category, 0]));
    for (const row of categoriesGrouped) {
        const category = normalizeOrIgnore(normalizeProblem, row.estado);
        if (categoryCounts.has(category)) {
            categoryCounts.set(category, categoryCounts.get(category) + row._count._all);
        }
    }

    const flowCounts = new Map(FLOW_STATES.map((state) => [state, 0]));
    for (const row of flowsGrouped) {
        const state = normalizeOrIgnore(normalizeFlowState, row.tipo);
        if (flowCounts.has(state)) flowCounts.set(state, flowCounts.get(state) + row._count._all);
    }

    const topIds = reportsByBebedero.map((row) => row.bebedero_id);
    const topBebederos = topIds.length
        ? await client.bebedero.findMany({
            where: { id: { in: topIds }, activo: true },
            select: { id: true, codigo: true },
        })
        : [];
    const bebederoById = new Map(topBebederos.map((bebedero) => [bebedero.id, bebedero]));

    const temporalCounts = new Map();
    for (const report of reportsForSeries) {
        const month = report.createdAt.toISOString().slice(0, 7);
        temporalCounts.set(month, (temporalCounts.get(month) || 0) + 1);
    }

    return {
        bebederos_por_estado: [...bebederoCounts].map(([estado, total]) => ({ estado, total })),
        reportes_por_categoria: [...categoryCounts].map(([categoria, total]) => ({ categoria, total })),
        reportes_por_flujo: [...flowCounts].map(([flujo, total]) => ({ flujo, total })),
        serie_temporal: [...temporalCounts].map(([mes, total]) => ({ mes, total })),
        top_bebederos: reportsByBebedero.flatMap((row) => {
            const bebedero = bebederoById.get(row.bebedero_id);
            return bebedero
                ? [{
                    id: bebedero.id,
                    codigo: bebedero.codigo,
                    total_reportes: row._count._all,
                }]
                : [];
        }),
        meta: {
            alcance: "bebederos_mvp",
            calidad_fisicoquimica_disponible: false,
            generado_en: new Date().toISOString(),
        },
    };
};

export const getResumenDatosAbiertos = async (req, res, next) => {
    try {
        const data = await aggregate(req.query);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return next(error);
    }
};

const csvCell = (value) => {
    let text = String(value ?? "");
    if (typeof value !== "number" && /^[=+\-@]/.test(text.trimStart())) {
        text = `'${text}`;
    }
    return `"${text.replaceAll('"', '""')}"`;
};

const toCsv = (data) => {
    const rows = [["seccion", "clave", "total"]];
    for (const row of data.bebederos_por_estado) rows.push(["bebederos_por_estado", row.estado, row.total]);
    for (const row of data.reportes_por_categoria) rows.push(["reportes_por_categoria", row.categoria, row.total]);
    for (const row of data.reportes_por_flujo) rows.push(["reportes_por_flujo", row.flujo, row.total]);
    for (const row of data.serie_temporal) rows.push(["serie_temporal", row.mes, row.total]);
    for (const row of data.top_bebederos) rows.push(["top_bebederos", row.codigo, row.total_reportes]);
    return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
};

export const getResumenDatosAbiertosCsv = async (req, res, next) => {
    try {
        const data = await aggregate(req.query);
        res
            .status(200)
            .set("Content-Type", "text/csv; charset=utf-8")
            .send(toCsv(data));
    } catch (error) {
        next(error);
    }
};
