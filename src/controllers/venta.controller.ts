import type { RequestHandler } from 'express';
import * as servicio from '../services/venta.service';
import { ErrorHttp } from '../utils/errores';
import { validarIdCompra } from '../utils/compra.validacion';
import {
  obtenerClaveIdempotenciaVenta, validarCrearVenta, validarGuardarTechoVenta,
  validarGuardarComprobanteVenta, validarConsultaVentas, validarActualizarClienteVenta,
  validarCompletarClienteVenta, validarAgregarPagoVenta, validarEditarVentaPendiente
} from '../utils/venta.validacion';
import { responderErrorVenta } from '../utils/venta.errores';
import { verificarBytesEvidencia } from '../utils/separacion.apoyo.validacion';
import { consultarDniComprador } from '../services/consulta.dni.service';

const FRECUENCIA_DNI = { ventanaMs: 60_000, maximo: 10 };
const consultasDni = new Map<string, { vence: number; cantidad: number }>();

export const consultarDniVenta: RequestHandler = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const dni = req.body?.dni;
  if (typeof dni !== 'string' || !/^\d{8}$/.test(dni)) {
    res.status(400).json({ ok: false, message: 'El DNI debe tener 8 dígitos.' });
    return;
  }
  const usuario = String(res.locals.usuario.codusu);
  const ahora = Date.now();
  for (const [id, ventana] of consultasDni) {
    if (ventana.vence <= ahora) consultasDni.delete(id);
  }
  const ventana = consultasDni.get(usuario) ?? { vence: ahora + FRECUENCIA_DNI.ventanaMs, cantidad: 0 };
  if (ventana.cantidad >= FRECUENCIA_DNI.maximo) {
    res.set('Retry-After', String(Math.ceil((ventana.vence - ahora) / 1000)));
    res.status(429).json({ ok: false, message: 'Espera un momento para volver a consultar. Puedes completar los datos manualmente.' });
    return;
  }
  ventana.cantidad += 1;
  consultasDni.set(usuario, ventana);
  try {
    const data = await consultarDniComprador(res.locals.db, dni);
    console.info('consulta_dni', { usuario, resultado: data.fuente });
    res.json({ ok: true, data });
  } catch (error) {
    console.info('consulta_dni', { usuario, resultado: error instanceof ErrorHttp ? error.status : 500 });
    if (error instanceof ErrorHttp) {
      res.status(error.status).json({ ok: false, message: error.message });
      return;
    }
    res.status(503).json({ ok: false, message: 'No se pudo consultar el documento. Puedes completar los datos manualmente.' });
  }
};

export const crearVenta: RequestHandler = async (req, res) => {
  try {
    const esGerencia = res.locals.rol === 'Gerente' || res.locals.rol === 'Administradora';
    const datos = validarCrearVenta(req.params.coduni, req.body, obtenerClaveIdempotenciaVenta(req.rawHeaders), esGerencia);
    const data = await servicio.crearVenta(res.locals.db, datos);
    res.status(data.reutilizada ? 200 : 201).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const guardarTechoVenta: RequestHandler = async (req, res) => {
  try {
    const datos = validarGuardarTechoVenta(req.params.codven, req.body);
    const data = await servicio.guardarTechoVenta(res.locals.db, datos);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const guardarComprobanteVenta: RequestHandler = async (req, res) => {
  try {
    const datos = validarGuardarComprobanteVenta(req.params.codven, req.body);
    const data = await servicio.guardarComprobanteVenta(res.locals.db, datos);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const consultarVentas: RequestHandler = async (req, res) => {
  try {
    const filtros = validarConsultaVentas(req.query);
    const data = await servicio.consultarVentas(res.locals.db, filtros);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const listarMotosVendidas: RequestHandler = async (_req, res) => {
  try {
    const data = await servicio.listarMotosVendidas(res.locals.db);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const actualizarClienteVenta: RequestHandler = async (req, res) => {
  try {
    const input = validarActualizarClienteVenta(req.params.codven, req.body);
    const data = await servicio.actualizarClienteVenta(res.locals.db, input);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const buscarCompradoresVenta: RequestHandler = async (_req, res) => {
  try {
    const data = await servicio.buscarCompradoresVenta(res.locals.db);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const completarClienteVenta: RequestHandler = async (req, res) => {
  try {
    const input = validarCompletarClienteVenta(req.params.codcli, req.body);
    const data = await servicio.completarClienteVenta(res.locals.db, input);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const subirEvidenciaVenta: RequestHandler = async (req, res) => {
  try {
    const coduni = validarIdCompra(req.params.coduni, 'coduni');
    if (!req.file) throw new ErrorHttp(400, 'Adjunta la evidencia de pago en el campo archivo');
    const formato = verificarBytesEvidencia(req.file.buffer);
    const data = await servicio.subirEvidenciaVenta(res.locals.db, coduni, req.file.buffer, formato);
    res.status(201).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const agregarPagoVenta: RequestHandler = async (req, res) => {
  try {
    const input = validarAgregarPagoVenta(req.params.codven, req.body);
    const data = await servicio.agregarPagoVenta(res.locals.db, input.codven, input.pago);
    res.status(201).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};

export const editarVentaPendiente: RequestHandler = async (req, res) => {
  try {
    const input = validarEditarVentaPendiente(req.params.codven, req.body);
    const data = await servicio.editarVentaPendiente(res.locals.db, input.codven, input.datos);
    res.status(200).json({ ok: true, data });
  } catch (error) { responderErrorVenta(res, error); }
};
