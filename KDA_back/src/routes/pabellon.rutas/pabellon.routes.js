import {Router} from 'express';
import {
    createPabellon,
    deletePabellon,
    getPabellonById,
    getPabellones,
    updatePabellon
} from "../../controllers/pabellon/pabellon.controller.js";
import authorize, { requireRole } from "../../middlewares/auth.middleware.js";

const pabellonRouter = new Router();

pabellonRouter.get('/', getPabellones);

pabellonRouter.get('/:id', getPabellonById);

pabellonRouter.post('/', authorize, requireRole('ADMIN'), createPabellon);

pabellonRouter.put('/:id', authorize, requireRole('ADMIN'), updatePabellon);

pabellonRouter.delete('/:id', authorize, requireRole('ADMIN'), deletePabellon);

export default pabellonRouter;
