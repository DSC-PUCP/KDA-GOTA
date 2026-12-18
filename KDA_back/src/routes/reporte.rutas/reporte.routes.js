import {Router} from 'express';
import {
    createReporte,
    deleteReporte,
    getReporteById,
    getReportes,
    getReportesByBebedero,
    updateReporte
} from "../../controllers/reporte/reporte.controller.js";
import { getResumenReportes } from "../../controllers/reporte/reporte.controller.js";
import authorize, { requireRole } from "../../middlewares/auth.middleware.js";
import { parseReporteUpload } from "../../middlewares/reporte-upload.middleware.js";

const reporteRouter = new Router();

// PÚBLICO: es lo que envía el formulario que abre el QR del bebedero.
reporteRouter.post('/', parseReporteUpload, createReporte);

// PROTEGIDO: lectura y cambios requieren ADMIN; los correos se devuelven enmascarados.
reporteRouter.get('/resumen', authorize, requireRole('ADMIN'), getResumenReportes); // antes de '/:id'

reporteRouter.get('/', authorize, requireRole('ADMIN'), getReportes);

reporteRouter.get('/bebedero/:id', authorize, requireRole('ADMIN'), getReportesByBebedero);

reporteRouter.get('/:id', authorize, requireRole('ADMIN'), getReporteById);

reporteRouter.put('/:id', authorize, requireRole('ADMIN'), updateReporte);

reporteRouter.delete('/:id', authorize, requireRole('ADMIN'), deleteReporte);

export default reporteRouter;
