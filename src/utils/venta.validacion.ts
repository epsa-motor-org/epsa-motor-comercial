import { ErrorHttp } from './errores';
import { validarIdCompra } from './compra.validacion';
import type {
  ConsultaVentasInput, CrearVentaInput, DecisionTechoVenta, ModalidadVenta, PagoVentaInput, TechoVentaRequest
} from '../types/venta.types';

const CAMPOS_VENTA = [
  'codcli', 'codlea', 'codusuResponsable', 'codsedAtencion', 'fechaVenta', 'modalidad',
  'precioBaseAcordado', 'adicionalTechoAcordado', 'codproTecho', 'colorTecho',
  'descuento', 'motivoDescuento', 'codusuAutorizadorDescuento', 'confirmacionTelefonicaRecibida',
  'codsedEntregaPrevista', 'pagos', 'techo', 'comprobanteExterno', 'observacion'
] as const;
const CAMPOS_PAGO = [
  'monto', 'fecha', 'medioPago', 'referencia', 'rutaEvidencia', 'observacion',
  'ingresoConfirmado', 'codusuConfirmador'
] as const;
const DECISIONES_TECHO: readonly DecisionTechoVenta[] = ['Por definir', 'Sin techo', 'Con techo'];
const MODALIDADES: readonly ModalidadVenta[] = ['Contado', 'Crédito'];

function objeto(valor: unknown, nombre: string): Record<string, unknown> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor))
    throw new ErrorHttp(400, `${nombre} debe ser un objeto JSON`);
  return valor as Record<string, unknown>;
}

function idPositivo(valor: unknown, campo: string): string {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor <= 0)
    throw new ErrorHttp(400, `${campo} debe ser un entero positivo`);
  return String(valor);
}

function fecha(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)
    || !Number.isFinite(Date.parse(valor)) || new Date(valor).toISOString().slice(0, 10) !== valor)
    throw new ErrorHttp(400, `${campo} debe ser una fecha válida YYYY-MM-DD`);
  return valor;
}

function texto(valor: unknown, campo: string, maximo: number): string | null {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw new ErrorHttp(400, `${campo} debe ser texto o null`);
  const normalizado = valor.replace(/\s+/g, ' ').trim();
  if (normalizado.length > maximo || /[\u0000-\u001f\u007f]/.test(normalizado))
    throw new ErrorHttp(400, `${campo} no tiene un formato válido`);
  return normalizado || null;
}

function validarImporte(valor: unknown, campo: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0
    || valor > 99999999.99 || Number(valor.toFixed(2)) !== valor)
    throw new ErrorHttp(400, `${campo} debe ser positivo y tener como máximo dos decimales`);
  return valor;
}

function validarAdicionalTecho(valor: unknown, campo: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0
    || valor > 99999999.99 || Number(valor.toFixed(2)) !== valor)
    throw new ErrorHttp(400, `${campo} debe ser un número no negativo con hasta dos decimales`);
  return valor;
}

function validarDescuento(valor: unknown): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0
    || valor > 99999999.99 || Number(valor.toFixed(2)) !== valor)
    throw new ErrorHttp(400, 'descuento debe ser un importe no negativo con hasta dos decimales');
  return valor;
}

function validarTecho(valor: unknown): TechoVentaRequest | null {
  if (valor === undefined || valor === null) return null;
  const datos = objeto(valor, 'techo');
  const extra = Object.keys(datos).find(campo => campo !== 'decision' && campo !== 'codtte');
  if (extra) throw new ErrorHttp(400, `Campo de techo no permitido: ${extra}`);
  if (typeof datos.decision !== 'string' || !DECISIONES_TECHO.includes(datos.decision as DecisionTechoVenta))
    throw new ErrorHttp(400, 'techo.decision debe ser Por definir, Sin techo o Con techo');
  if (datos.decision === 'Con techo') {
    if (typeof datos.codtte !== 'number' || !Number.isSafeInteger(datos.codtte) || datos.codtte <= 0)
      throw new ErrorHttp(400, 'techo.codtte debe ser un entero positivo cuando la decisión es Con techo');
    return { decision: 'Con techo', codtte: datos.codtte };
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'codtte'))
    throw new ErrorHttp(400, 'techo.codtte solo se admite cuando la decisión es Con techo');
  return { decision: datos.decision as 'Por definir' | 'Sin techo' };
}

export function validarPagosVenta(valor: unknown, esGerencia = false): PagoVentaInput[] {
  if (valor === undefined) return [];
  if (!Array.isArray(valor)) throw new ErrorHttp(400, 'pagos debe ser una lista');
  return valor.map((pagoDesconocido, indice) => {
    const pago = objeto(pagoDesconocido, `pagos[${indice}]`);
    const extra = Object.keys(pago).find(campo => !CAMPOS_PAGO.includes(campo as typeof CAMPOS_PAGO[number]));
    if (extra) throw new ErrorHttp(400, `Campo no permitido en pagos[${indice}]: ${extra}`);
    const monto = validarImporte(pago.monto, `pagos[${indice}].monto`);
    const fecpag = fecha(pago.fecha, `pagos[${indice}].fecha`);
    if (pago.medioPago !== 'Efectivo' && pago.medioPago !== 'Transferencia'
      && pago.medioPago !== 'Depósito' && pago.medioPago !== 'Yape / Plin')
      throw new ErrorHttp(422, 'El medio de pago debe ser Efectivo, Transferencia, Depósito o Yape / Plin');
    if (typeof pago.ingresoConfirmado !== 'boolean')
      throw new ErrorHttp(400, `pagos[${indice}].ingresoConfirmado debe ser booleano`);
    if (!pago.ingresoConfirmado) throw new ErrorHttp(422, 'Confirma el ingreso antes de registrar el pago');
    const referencia = texto(pago.referencia, `pagos[${indice}].referencia`, 200);
    const rutaEvidencia = texto(pago.rutaEvidencia, `pagos[${indice}].rutaEvidencia`, 2048);
    const observacion = texto(pago.observacion, `pagos[${indice}].observacion`, 2000);
    if (pago.medioPago === 'Transferencia' || pago.medioPago === 'Depósito' || pago.medioPago === 'Yape / Plin') {
      if (!esGerencia && (!referencia || !rutaEvidencia))
        throw new ErrorHttp(422, 'Transferencia, Depósito o Yape / Plin requiere referencia y evidencia guardada');
      let codusuConfirmador: number | null = null;
      if (pago.codusuConfirmador !== undefined && pago.codusuConfirmador !== null) {
        if (typeof pago.codusuConfirmador !== 'number' || !Number.isSafeInteger(pago.codusuConfirmador)
          || pago.codusuConfirmador <= 0)
          throw new ErrorHttp(422, 'Confirmador de pago inválido');
        codusuConfirmador = pago.codusuConfirmador;
      } else if (!esGerencia) {
        throw new ErrorHttp(422, 'Transferencia, Depósito o Yape / Plin requiere un gerente confirmador válido');
      }
      return {
        monto, fecha: fecpag, medioPago: pago.medioPago, referencia, rutaEvidencia,
        observacion, ingresoConfirmado: true, codusuConfirmador
      };
    }
    if (!esGerencia && !observacion) throw new ErrorHttp(422, 'El efectivo requiere una observación de recepción');
    if (referencia || rutaEvidencia || (pago.codusuConfirmador !== undefined && pago.codusuConfirmador !== null))
      throw new ErrorHttp(422, 'El efectivo no requiere referencia, voucher ni confirmador separado');
    return { monto, fecha: fecpag, medioPago: 'Efectivo', referencia: null,
      rutaEvidencia: null, observacion, ingresoConfirmado: true, codusuConfirmador: null };
  });
}

function validarComprobante(valor: unknown): { referencia: string; fecha: string } | null {
  if (valor === undefined || valor === null) return null;
  const datos = objeto(valor, 'comprobanteExterno');
  const extra = Object.keys(datos).find(campo => campo !== 'referencia' && campo !== 'fecha');
  if (extra) throw new ErrorHttp(400, `Campo no permitido en comprobanteExterno: ${extra}`);
  const referencia = texto(datos.referencia, 'comprobanteExterno.referencia', 200);
  const fec = datos.fecha === null || datos.fecha === undefined
    ? null : fecha(datos.fecha, 'comprobanteExterno.fecha');
  if (!referencia && !fec) return null;
  if (!referencia || !fec)
    throw new ErrorHttp(400, 'Referencia y fecha del comprobante externo deben informarse juntas');
  return { referencia, fecha: fec };
}

function validarClaveIdempotencia(valor: unknown): string {
  if (typeof valor !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(valor.trim()))
    throw new ErrorHttp(400, 'Idempotency-Key es obligatorio y debe ser un UUID válido');
  return valor.trim().toLowerCase();
}

export function obtenerClaveIdempotenciaVenta(rawHeaders: readonly string[]): string {
  const valores: string[] = [];
  for (let indice = 0; indice < rawHeaders.length; indice += 2) {
    if (rawHeaders[indice]?.toLowerCase() === 'idempotency-key') valores.push(rawHeaders[indice + 1] ?? '');
  }
  if (valores.length !== 1)
    throw new ErrorHttp(400, 'El header Idempotency-Key es obligatorio y debe enviarse una sola vez');
  return validarClaveIdempotencia(valores[0]);
}

export function validarCrearVenta(coduni: unknown, body: unknown, clave: unknown, esGerencia = false): CrearVentaInput {
  const datos = objeto(body, 'El cuerpo');
  const extra = Object.keys(datos).find(campo => !CAMPOS_VENTA.includes(campo as typeof CAMPOS_VENTA[number]));
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);
  if (typeof datos.modalidad !== 'string' || !MODALIDADES.includes(datos.modalidad as ModalidadVenta))
    throw new ErrorHttp(400, 'modalidad debe ser Contado o Crédito');
  const comprobante = validarComprobante(datos.comprobanteExterno);
  const obsven = texto(datos.observacion, 'observacion', 2000);
  const techo = validarTecho(datos.techo);
  const precioBaseAcordado = datos.precioBaseAcordado === undefined || datos.precioBaseAcordado === null
    ? null : validarImporte(datos.precioBaseAcordado, 'precioBaseAcordado');
  const adicionalTechoAcordado = datos.adicionalTechoAcordado === undefined || datos.adicionalTechoAcordado === null
    ? null : validarAdicionalTecho(datos.adicionalTechoAcordado, 'adicionalTechoAcordado');
  const codproTecho = datos.codproTecho === undefined || datos.codproTecho === null || datos.codproTecho === ''
    ? null : idPositivo(typeof datos.codproTecho === 'string' ? Number(datos.codproTecho) : datos.codproTecho, 'codproTecho');
  const colorTecho = texto(datos.colorTecho, 'colorTecho', 60);
  const descuento = datos.descuento === undefined ? 0 : validarDescuento(datos.descuento);
  const motivoDescuento = texto(datos.motivoDescuento, 'motivoDescuento', 500);
  const codusuAutorizadorDescuento = datos.codusuAutorizadorDescuento === undefined
    || datos.codusuAutorizadorDescuento === null ? null
    : idPositivo(datos.codusuAutorizadorDescuento, 'codusuAutorizadorDescuento');
  const confirmacionTelefonicaRecibida = datos.confirmacionTelefonicaRecibida === undefined
    ? false : datos.confirmacionTelefonicaRecibida;
  if (typeof confirmacionTelefonicaRecibida !== 'boolean')
    throw new ErrorHttp(400, 'confirmacionTelefonicaRecibida debe ser booleano');
  if (descuento === 0 && (motivoDescuento !== null || codusuAutorizadorDescuento !== null || confirmacionTelefonicaRecibida))
    throw new ErrorHttp(400, 'Los datos de autorización solo se admiten con descuento mayor a cero');
  if (descuento > 0 && (!motivoDescuento || !codusuAutorizadorDescuento || !confirmacionTelefonicaRecibida))
    throw new ErrorHttp(400, 'Un descuento mayor a cero requiere motivo, autorizador y confirmación telefónica');
  if (techo?.decision === 'Con techo' && adicionalTechoAcordado === null)
    throw new ErrorHttp(400, 'adicionalTechoAcordado es obligatorio cuando la decisión es Con techo');
  if (techo && techo.decision !== 'Con techo' && adicionalTechoAcordado !== null && adicionalTechoAcordado !== 0)
    throw new ErrorHttp(400, 'adicionalTechoAcordado debe ser 0 si la decisión no es Con techo');
  const entrega = datos.codsedEntregaPrevista === undefined || datos.codsedEntregaPrevista === null
    ? null : idPositivo(datos.codsedEntregaPrevista, 'codsedEntregaPrevista');
  return {
    p_coduni: validarIdCompra(coduni, 'coduni'),
    p_codcli: idPositivo(datos.codcli, 'codcli'),
    p_codlea: datos.codlea === undefined || datos.codlea === null ? null : idPositivo(datos.codlea, 'codlea'),
    p_codusuresp: idPositivo(datos.codusuResponsable, 'codusuResponsable'),
    p_codsedatencion: idPositivo(datos.codsedAtencion, 'codsedAtencion'),
    p_fecven: fecha(datos.fechaVenta, 'fechaVenta'),
    p_modcomven: datos.modalidad as ModalidadVenta,
    p_prebaseacordado: precioBaseAcordado,
    p_adicionalacordado: adicionalTechoAcordado,
    ...(codproTecho !== null ? { p_codprotecho: codproTecho } : {}),
    ...(colorTecho !== null ? { p_colortecho: colorTecho } : {}),
    p_descuento: descuento,
    p_motivodescuento: motivoDescuento,
    p_codusuautorizadesc: codusuAutorizadorDescuento,
    p_conftelefonicadesc: confirmacionTelefonicaRecibida,
    p_codsedentregaprevista: entrega,
    p_pagos: validarPagosVenta(datos.pagos, esGerencia),
    p_techo: techo,
    p_refcompven: comprobante?.referencia ?? null,
    p_feccompven: comprobante?.fecha ?? null,
    p_obsven: obsven,
    p_idempotenciaven: validarClaveIdempotencia(clave)
  };
}

export function validarGuardarTechoVenta(codven: unknown, body: unknown) {
  const datos = objeto(body, 'El cuerpo');
  const extra = Object.keys(datos).find(campo => !['decision', 'codtte', 'adicionalAcordado', 'codproTecho', 'colorTecho'].includes(campo));
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);
  if (typeof datos.decision !== 'string' || !DECISIONES_TECHO.includes(datos.decision as DecisionTechoVenta))
    throw new ErrorHttp(400, 'decision debe ser Por definir, Sin techo o Con techo');
  let codtte: string | null = null;
  let adicionalAcordado: number | null = null;
  let codproTecho: string | null = null;
  let colorTecho: string | null = null;
  if (datos.decision === 'Con techo') {
    codtte = idPositivo(datos.codtte, 'codtte');
    adicionalAcordado = validarAdicionalTecho(datos.adicionalAcordado, 'adicionalAcordado');
    if (datos.codproTecho !== undefined && datos.codproTecho !== null && datos.codproTecho !== '') {
      codproTecho = idPositivo(typeof datos.codproTecho === 'string' ? Number(datos.codproTecho) : datos.codproTecho, 'codproTecho');
    }
    colorTecho = texto(datos.colorTecho, 'colorTecho', 60);
  } else if (Object.prototype.hasOwnProperty.call(datos, 'codtte')
    || Object.prototype.hasOwnProperty.call(datos, 'adicionalAcordado')) {
    throw new ErrorHttp(400, 'codtte y adicionalAcordado solo se admiten cuando la decisión es Con techo');
  }
  return {
    p_codven: validarIdCompra(codven, 'codven'),
    p_decisiontecho: datos.decision as DecisionTechoVenta,
    p_codtte: codtte,
    p_adicionalacordado: adicionalAcordado,
    ...(codproTecho !== null ? { p_codprotecho: codproTecho } : {}),
    ...(colorTecho !== null ? { p_colortecho: colorTecho } : {}),
  };
}

export function validarConsultaVentas(queryDesconocido: unknown): ConsultaVentasInput {
  if (!queryDesconocido || typeof queryDesconocido !== 'object' || Array.isArray(queryDesconocido))
    throw new ErrorHttp(400, 'Parámetros de consulta no válidos');
  const query = queryDesconocido as Record<string, unknown>;
  const extra = Object.keys(query).find(campo => !['q', 'limite', 'offset'].includes(campo));
  if (extra) throw new ErrorHttp(400, `Parámetro no permitido: ${extra}`);
  const valorTexto = (campo: string): string | undefined => {
    const valor = query[campo];
    if (valor === undefined) return undefined;
    if (typeof valor !== 'string') throw new ErrorHttp(400, `${campo} debe enviarse una sola vez como texto`);
    return valor;
  };
  const busqueda = valorTexto('q')?.trim().replace(/\s+/g, ' ') ?? '';
  if (busqueda.length > 200) throw new ErrorHttp(400, 'q admite hasta 200 caracteres');
  const entero = (campo: 'limite' | 'offset', defecto: number): number => {
    const valor = valorTexto(campo);
    if (valor === undefined) return defecto;
    if (!/^(0|[1-9]\d*)$/.test(valor)) throw new ErrorHttp(400, `${campo} debe ser un entero no negativo`);
    const numero = Number(valor);
    if (!Number.isSafeInteger(numero)) throw new ErrorHttp(400, `${campo} excede el rango permitido`);
    if (campo === 'limite' && (numero < 1 || numero > 100)) throw new ErrorHttp(400, 'limite debe estar entre 1 y 100');
    if (campo === 'offset' && numero > 2147483647) throw new ErrorHttp(400, 'offset excede el rango permitido');
    return numero;
  };
  return { p_busqueda: busqueda || null, p_limite: entero('limite', 50), p_offset: entero('offset', 0) };
}

export function validarGuardarComprobanteVenta(codven: unknown, body: unknown) {
  const datos = objeto(body, 'El cuerpo');
  const extra = Object.keys(datos).find(campo => campo !== 'referencia' && campo !== 'fecha');
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);
  const referencia = texto(datos.referencia, 'referencia', 200);
  if (!referencia) throw new ErrorHttp(400, 'referencia es obligatoria y no puede estar vacía');
  return {
    p_codven: validarIdCompra(codven, 'codven'),
    p_referencia: referencia,
    p_fecha: fecha(datos.fecha, 'fecha')
  };
}

const CAMPOS_CLIENTE_VENTA = [
  'nombres', 'apellidoPaterno', 'apellidoMaterno', 'codtdo', 'numeroDocumento',
  'celular', 'correo', 'direccion', 'departamento', 'provincia', 'distrito',
  'estadoPlaca', 'placa', 'observacion'
] as const;

export function validarActualizarClienteVenta(codven: unknown, body: unknown) {
  const id = validarIdCompra(codven, 'codven');
  const datos = objeto(body, 'El cuerpo');
  const claves = Object.keys(datos);
  if (!claves.length) throw new ErrorHttp(400, 'Envía al menos un campo para actualizar');
  const extra = claves.find(campo => !CAMPOS_CLIENTE_VENTA.includes(campo as typeof CAMPOS_CLIENTE_VENTA[number]));
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);

  const limpio: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(datos, 'nombres')) {
    const v = texto(datos.nombres, 'nombres', 100);
    if (!v) throw new ErrorHttp(400, 'El nombre del cliente es obligatorio');
    limpio.nombres = v;
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'apellidoPaterno')) {
    limpio.apellidoPaterno = texto(datos.apellidoPaterno, 'apellidoPaterno', 100);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'apellidoMaterno')) {
    limpio.apellidoMaterno = texto(datos.apellidoMaterno, 'apellidoMaterno', 100);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'codtdo')) {
    const v = datos.codtdo;
    limpio.codtdo = v === null || v === '' ? null : idPositivo(typeof v === 'string' ? Number(v) : v, 'codtdo');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'numeroDocumento')) {
    limpio.numeroDocumento = texto(datos.numeroDocumento, 'numeroDocumento', 20);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'celular')) {
    limpio.celular = texto(datos.celular, 'celular', 25);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'correo')) {
    const v = texto(datos.correo, 'correo', 120);
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new ErrorHttp(400, 'Correo electrónico inválido');
    limpio.correo = v;
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'direccion')) {
    limpio.direccion = texto(datos.direccion, 'direccion', 200);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'departamento')) {
    limpio.departamento = texto(datos.departamento, 'departamento', 80);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'provincia')) {
    limpio.provincia = texto(datos.provincia, 'provincia', 80);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'distrito')) {
    limpio.distrito = texto(datos.distrito, 'distrito', 80);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'estadoPlaca')) {
    const v = texto(datos.estadoPlaca, 'estadoPlaca', 30) ?? 'Sin iniciar';
    if (!['Sin iniciar', 'Con tarjeta/placa'].includes(v)) throw new ErrorHttp(400, 'estadoPlaca inválido');
    limpio.estadoPlaca = v;
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'placa')) {
    limpio.placa = texto(datos.placa, 'placa', 20);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'observacion')) {
    limpio.observacion = texto(datos.observacion, 'observacion', 500);
  }
  return { codven: id, datos: limpio };
}

const CAMPOS_COMPLETAR_CLIENTE = [
  'codtdo', 'numeroDocumento', 'correo', 'direccion', 'departamento', 'provincia', 'distrito'
] as const;

export function validarCompletarClienteVenta(codcli: unknown, body: unknown) {
  const id = validarIdCompra(codcli, 'codcli');
  const datos = objeto(body, 'El cuerpo');
  const claves = Object.keys(datos);
  if (!claves.length) throw new ErrorHttp(400, 'Envía al menos un campo para actualizar');
  const extra = claves.find(campo => !CAMPOS_COMPLETAR_CLIENTE.includes(campo as typeof CAMPOS_COMPLETAR_CLIENTE[number]));
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);
  const limpio: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(datos, 'codtdo')) {
    const v = datos.codtdo;
    limpio.codtdo = v === null || v === '' ? null : idPositivo(typeof v === 'string' ? Number(v) : v, 'codtdo');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'numeroDocumento')) {
    limpio.numeroDocumento = texto(datos.numeroDocumento, 'numeroDocumento', 20);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'correo')) {
    const v = texto(datos.correo, 'correo', 120);
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new ErrorHttp(400, 'Correo electrónico inválido');
    limpio.correo = v;
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'direccion')) {
    limpio.direccion = texto(datos.direccion, 'direccion', 200);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'departamento')) {
    limpio.departamento = texto(datos.departamento, 'departamento', 80);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'provincia')) {
    limpio.provincia = texto(datos.provincia, 'provincia', 80);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'distrito')) {
    limpio.distrito = texto(datos.distrito, 'distrito', 80);
  }
  return { codcli: id, datos: limpio };
}

const CAMPOS_PAGO_POSTERIOR = [
  'monto', 'fecha', 'medioPago', 'referencia', 'rutaEvidencia', 'observacion', 'codusuConfirmador'
] as const;

export function validarAgregarPagoVenta(codven: unknown, body: unknown) {
  const id = validarIdCompra(codven, 'codven');
  const datos = objeto(body, 'El cuerpo');
  const extra = Object.keys(datos).find(campo => !CAMPOS_PAGO_POSTERIOR.includes(campo as typeof CAMPOS_PAGO_POSTERIOR[number]));
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);
  const monto = validarImporte(datos.monto, 'monto');
  const fecpag = fecha(datos.fecha, 'fecha');
  if (datos.medioPago !== 'Efectivo' && datos.medioPago !== 'Transferencia'
    && datos.medioPago !== 'Depósito' && datos.medioPago !== 'Yape / Plin')
    throw new ErrorHttp(422, 'El medio de pago debe ser Efectivo, Transferencia, Depósito o Yape / Plin');
  const referencia = texto(datos.referencia, 'referencia', 200);
  const rutaEvidencia = texto(datos.rutaEvidencia, 'rutaEvidencia', 2048);
  const observacion = texto(datos.observacion, 'observacion', 2000);
  let codusuConfirmador: string | null = null;
  if (datos.codusuConfirmador !== undefined && datos.codusuConfirmador !== null && datos.codusuConfirmador !== '') {
    codusuConfirmador = idPositivo(typeof datos.codusuConfirmador === 'string' ? Number(datos.codusuConfirmador) : datos.codusuConfirmador, 'codusuConfirmador');
  }
  return {
    codven: id,
    pago: {
      monto,
      fecha: fecpag,
      medioPago: datos.medioPago,
      referencia: datos.medioPago === 'Efectivo' ? null : referencia,
      rutaEvidencia: datos.medioPago === 'Efectivo' ? null : rutaEvidencia,
      observacion,
      codusuConfirmador
    }
  };
}

const CAMPOS_EDITAR_VENTA = [
  'modalidad', 'fechaVenta', 'codsedAtencion', 'codsedEntregaPrevista',
  'precioBaseAcordado', 'decisionTecho', 'codtte', 'codproTecho', 'colorTecho', 'adicionalTechoAcordado',
  'descuento', 'motivoDescuento', 'observacion'
] as const;

export function validarEditarVentaPendiente(codven: unknown, body: unknown) {
  const id = validarIdCompra(codven, 'codven');
  const datos = objeto(body, 'El cuerpo');
  const claves = Object.keys(datos);
  if (!claves.length) throw new ErrorHttp(400, 'Envía al menos un campo para actualizar');
  const extra = claves.find(campo => !CAMPOS_EDITAR_VENTA.includes(campo as typeof CAMPOS_EDITAR_VENTA[number]));
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);

  const limpio: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(datos, 'modalidad')) {
    if (typeof datos.modalidad !== 'string' || !MODALIDADES.includes(datos.modalidad as ModalidadVenta))
      throw new ErrorHttp(400, 'modalidad debe ser Contado o Crédito');
    limpio.modalidad = datos.modalidad;
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'fechaVenta')) {
    limpio.fechaVenta = fecha(datos.fechaVenta, 'fechaVenta');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'codsedAtencion')) {
    const v = datos.codsedAtencion;
    limpio.codsedAtencion = idPositivo(typeof v === 'string' ? Number(v) : v, 'codsedAtencion');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'codsedEntregaPrevista')) {
    const v = datos.codsedEntregaPrevista;
    limpio.codsedEntregaPrevista = v === null || v === '' ? null : idPositivo(typeof v === 'string' ? Number(v) : v, 'codsedEntregaPrevista');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'precioBaseAcordado')) {
    limpio.precioBaseAcordado = validarImporte(datos.precioBaseAcordado, 'precioBaseAcordado');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'decisionTecho')) {
    if (typeof datos.decisionTecho !== 'string' || !DECISIONES_TECHO.includes(datos.decisionTecho as DecisionTechoVenta))
      throw new ErrorHttp(400, 'decisionTecho debe ser Por definir, Sin techo o Con techo');
    limpio.decisionTecho = datos.decisionTecho;
    if (datos.decisionTecho === 'Con techo') {
      const c = datos.codtte;
      limpio.codtte = idPositivo(typeof c === 'string' ? Number(c) : c, 'codtte');
    } else {
      limpio.codtte = null;
      limpio.codproTecho = null;
      limpio.colorTecho = null;
    }
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'codproTecho')) {
    const v = datos.codproTecho;
    limpio.codproTecho = v === null || v === '' ? null : idPositivo(typeof v === 'string' ? Number(v) : v, 'codproTecho');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'colorTecho')) {
    limpio.colorTecho = texto(datos.colorTecho, 'colorTecho', 60);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'adicionalTechoAcordado')) {
    limpio.adicionalTechoAcordado = validarAdicionalTecho(datos.adicionalTechoAcordado, 'adicionalTechoAcordado');
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'descuento')) {
    limpio.descuento = validarDescuento(datos.descuento);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'motivoDescuento')) {
    limpio.motivoDescuento = texto(datos.motivoDescuento, 'motivoDescuento', 500);
  }
  if (Object.prototype.hasOwnProperty.call(datos, 'observacion')) {
    limpio.observacion = texto(datos.observacion, 'observacion', 2000);
  }
  return { codven: id, datos: limpio };
}
