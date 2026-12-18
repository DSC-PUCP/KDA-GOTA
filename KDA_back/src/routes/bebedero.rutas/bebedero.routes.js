import {Router} from 'express';
import {
    createBebedero,
    deleteBebedero,
    getBebederoById,
    getBebederos,
    getBebederosByPabellon,
    updateBebedero
} from "../../controllers/bebedero/bebedero.controller.js";
import authorize, { requireRole } from "../../middlewares/auth.middleware.js";

const bebederoRouter = new Router();

// PÚBLICO: el mapa dibuja los bebederos con esto. No incluye reportes.
bebederoRouter.get('/', getBebederos);

bebederoRouter.get('/pabellon/:id', getBebederosByPabellon);

// La ficha de un bebedero es pública; su proyección omite correos y datos internos.
bebederoRouter.get('/:id', getBebederoById);

bebederoRouter.post('/', authorize, requireRole('ADMIN'), createBebedero);

bebederoRouter.put('/:id', authorize, requireRole('ADMIN'), updateBebedero);

bebederoRouter.delete('/:id', authorize, requireRole('ADMIN'), deleteBebedero);

export default bebederoRouter;
