import type { RequestHandler } from 'express';
import * as servicio from '../services/entrega.service';
import type { FabricaClienteStorageGuia } from '../services/entrega.service';
import { obtenerClaveIdempotenciaEntrega, validarConsultaEntrega, validarRegistrarEntrega } from '../utils/entrega.validacion';
import { responderErrorEntrega } from '../utils/entrega.errores';

export const consultarEntrega: RequestHandler = async (req, res) => {
  try {
    const codven = validarConsultaEntrega(req.params.codven);
    const data = await servicio.consultarEntrega(res.locals.db, codven);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorEntrega(res, error); }
};

export function crearControladorRegistrarEntrega(storageFactory?: FabricaClienteStorageGuia): RequestHandler {
 return async (req, res) => {
  try {
    const archivo = req.file ? {
      buffer: req.file.buffer, originalname: req.file.originalname, mimetype: req.file.mimetype, size: req.file.size
    } : undefined;
    const datos = validarRegistrarEntrega(
      req.params.codven, req.body, obtenerClaveIdempotenciaEntrega(req.rawHeaders), archivo
    );
    const data = await servicio.registrarEntrega(res.locals.db, datos, archivo, storageFactory,
      (res.locals.usuario as { codusu: string }).codusu);
    res.status(data.conflicto ? 409 : data.reutilizada ? 200 : 201).json({ ok: !data.conflicto, data });
  } catch (error) { responderErrorEntrega(res, error); }
 };
}

export const registrarEntrega: RequestHandler = crearControladorRegistrarEntrega();

export function crearControladorUrlGuiaEntrega(storageFactory?: FabricaClienteStorageGuia): RequestHandler {
  return async (req, res) => {
    try {
      const codven = validarConsultaEntrega(req.params.codven);
      const data = await servicio.crearUrlGuiaEntrega(res.locals.db, codven, storageFactory);
      res.status(200).json({ ok: true, data });
    } catch (error) { responderErrorEntrega(res, error); }
  };
}
