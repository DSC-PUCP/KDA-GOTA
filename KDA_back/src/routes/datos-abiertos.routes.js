import { Router } from "express";
import {
    getResumenDatosAbiertos,
    getResumenDatosAbiertosCsv,
} from "../controllers/datos-abiertos.controller.js";

const datosAbiertosRouter = Router();

datosAbiertosRouter.get("/resumen.csv", getResumenDatosAbiertosCsv);
datosAbiertosRouter.get("/resumen", getResumenDatosAbiertos);

export default datosAbiertosRouter;
