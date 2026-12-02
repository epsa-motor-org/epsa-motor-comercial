import type { RequestHandler } from 'express';
import {
  configurarModoAusencia,
  consultarModoAusencia,
  listarLeadsRepartoPendientes as listarPendientes,
  listarVendedoresHabilitados as listarVendedores
} from '../services/lead.reparto.service';
import { responderErrorRepartoLead } from '../utils/lead.reparto.errores';
import {
  validarConfiguracionModoAusencia,
  validarConsultaModoAusencia,
  validarFiltroVendedoresReparto,
  validarPaginacionRepartoPendiente
} from '../utils/lead.reparto.validacion';

export const consultarModoAusenciaLead: RequestHandler = async (req, res) => {
  try {
    validarConsultaModoAusencia(req.query);
    const data = await consultarModoAusencia(res.locals.db);
    res.json({ ok: true, data });
  } catch (error) {
    responderErrorRepartoLead(res, error);
  }
};

export const configurarModoAusenciaLead: RequestHandler = async (req, res) => {
  try {
    const data = await configurarModoAusencia(res.locals.db, validarConfiguracionModoAusencia(req.body));
    res.json({ ok: true, data });
  } catch (error) {
    responderErrorRepartoLead(res, error);
  }
};

export const listarLeadsRepartoPendientes: RequestHandler = async (req, res) => {
  try {
    const data = await listarPendientes(res.locals.db, validarPaginacionRepartoPendiente(req.query));
    res.json({ ok: true, data });
  } catch (error) {
    responderErrorRepartoLead(res, error);
  }
};

export const listarVendedoresReparto: RequestHandler = async (req, res) => {
  try {
    const data = await listarVendedores(res.locals.db, validarFiltroVendedoresReparto(req.query));
    res.json({ ok: true, data });
  } catch (error) {
    responderErrorRepartoLead(res, error);
  }
};
