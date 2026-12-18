export const maskEmail = (email) => {
    if (typeof email !== 'string' || !email.includes('@')) return null;
    const [local, domain, extra] = email.split('@');
    if (!local || !domain || extra) return null;
    return `${local[0]}***@${domain}`;
};

export const reporteParaLectura = (reporte) => {
    const publicFields = { ...reporte };
    delete publicFields.foto_key;
    return {
        ...publicFields,
        correo_reporte: maskEmail(reporte.correo_reporte),
        tiene_correo: Boolean(reporte.correo_reporte),
    };
};
