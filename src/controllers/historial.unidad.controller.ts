import type { RequestHandler } from 'express';
import { consultarHistorialUnidad } from '../services/historial.unidad.service';
import { validarConsultaHistorialUnidad } from '../utils/historial.unidad.validacion';
import { responderErrorHistorialUnidad } from '../utils/historial.unidad.errores';

export const consultarHistorialUnidadController: RequestHandler = async (req, res) => {
  try {
    const filtros = validarConsultaHistorialUnidad(req.params.coduni, req.query);
    const data = await consultarHistorialUnidad(res.locals.db, filtros);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorHistorialUnidad(res, error); }
};
