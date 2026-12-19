import {Router} from 'express';
import {
    createUser,
    deleteUser,
    getUserById,
    getUsers,
    updateUser
} from "../../controllers/usuario/controller/user.controller.js";
import authorize, { requireRole } from "../../middlewares/auth.middleware.js";

const userRouter = new Router();

// Gestionar cuentas es cosa de administradores: el personal de mantenimiento
// (USER) usa el panel de reportes pero no ve ni toca otras cuentas.
userRouter.use(authorize, requireRole("ADMIN"));

userRouter.get('/', getUsers);

userRouter.get('/:id', getUserById);

userRouter.post('/', createUser);

userRouter.put('/:id', updateUser);

userRouter.delete('/:id', deleteUser);

export default userRouter;
