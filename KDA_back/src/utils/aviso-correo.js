import tls from "node:tls";
import nodemailer from "nodemailer";

import { AVISOS_CORREO, SMTP_PASS, SMTP_USER, URL_PUBLICA } from "../config/env.js";

const HOST = "smtp.gmail.com";

const PROBLEMAS = {
    FUGA: "fuga de agua",
    AGUA_TURBIA: "agua turbia",
    MAL_OLOR: "mal olor",
    MAL_SABOR: "mal sabor",
    FUERA_DE_SERVICIO: "fuera de servicio",
};

// Nodemailer resuelve el DNS por su cuenta y puede elegir una IPv6 sin salida; al
// conectar por nombre lo resuelve el runtime (Node o Workers).
const getSocket = (_opciones, callback) => {
    const connection = tls.connect({ host: HOST, port: 465, servername: HOST });
    connection.once("error", callback);
    connection.once("secureConnect", () => {
        connection.removeListener("error", callback);
        callback(null, { connection, secured: true });
    });
};

const lugarDe = (bebedero) => bebedero.pabellon?.nombre || `bebedero #${bebedero.id}`;

export const mensajeResuelto = ({ correo, bebedero, problema }) => {
    const lugar = lugarDe(bebedero);
    const detalle = PROBLEMAS[problema] ? ` (${PROBLEMAS[problema]})` : "";
    return {
        to: { name: "", address: correo },
        subject: `Tu reporte del bebedero de ${lugar} ya fue atendido`,
        // Sin el comentario del reporte: cualquiera puede escribir un correo ajeno en el
        // formulario, y así no sirve para enviar textos a terceros.
        text: [
            "Hola:",
            `El problema que reportaste en el bebedero de ${lugar}${detalle} ya fue marcado como resuelto.`,
            `Puedes ver su estado aquí: ${URL_PUBLICA}/?punto=${bebedero.id}`,
            "Si sigue fallando, vuelve a reportarlo desde esa página.",
            "Gracias por avisar.\nKDA GOTA, DSC PUCP",
        ].join("\n\n"),
    };
};

export const mensajeNuevo = ({ reporte, bebedero }) => {
    const problema = PROBLEMAS[reporte.estado] || "otro problema";
    const foto = reporte.foto_url && new URL(reporte.foto_url, URL_PUBLICA).href;
    return {
        to: (AVISOS_CORREO || SMTP_USER).split(",").map((correo) => correo.trim()).filter(Boolean),
        subject: `Nuevo reporte: ${problema} en ${lugarDe(bebedero)} (${bebedero.codigo})`,
        text: [
            `Bebedero: ${bebedero.codigo}, ${lugarDe(bebedero)}\nProblema: ${problema}`,
            `Comentario: ${reporte.observacion || "sin comentario"}`,
            foto && `Foto: ${foto}`,
            reporte.correo_reporte && "Dejó su correo: se le avisará cuando lo marquen como resuelto.",
            `Ver en el panel: ${URL_PUBLICA}/admin`,
        ].filter(Boolean).join("\n\n"),
    };
};

// Devuelve si se envió. No lanza: que falle el correo no debe impedir crear ni
// resolver el reporte.
const enviar = async (crearMensaje) => {
    if (!SMTP_USER || !SMTP_PASS) return false;
    try {
        // Google muestra la contraseña de aplicación con espacios.
        const auth = { user: SMTP_USER, pass: SMTP_PASS.replace(/\s/g, "") };
        await nodemailer
            .createTransport({ host: HOST, port: 465, secure: true, getSocket, auth })
            .sendMail({ from: { name: "KDA GOTA", address: SMTP_USER }, ...crearMensaje() });
        return true;
    } catch (error) {
        console.error("No se pudo enviar el aviso por correo:", error.code, error.responseCode);
        return false;
    }
};

export const avisarResuelto = (datos) => enviar(() => mensajeResuelto(datos));
export const avisarNuevo = (datos) => enviar(() => mensajeNuevo(datos));
