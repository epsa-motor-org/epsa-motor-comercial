import { ErrorHttp } from './errores';
import { validarIdCompra } from './compra.validacion';
import type { ActualizarConfiguracionTechoInput, ActualizarDatosInventarioInput } from '../types/techo.types';

function objeto(valor: unknown, permitidos: readonly string[]): Record<string, unknown> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor))
    throw new ErrorHttp(400, 'El cuerpo debe ser un objeto JSON');
  const datos = valor as Record<string, unknown>;
  const extra = Object.keys(datos).find(campo => !permitidos.includes(campo));
  if (extra) throw new ErrorHttp(400, `Campo no permitido: ${extra}`);
  return datos;
}

export function validarIdUnidad(valor: unknown): string {
  return validarIdCompra(valor, 'coduni');
}

export function validarActualizacionTecho(id: unknown, body: unknown): ActualizarConfiguracionTechoInput {
  const datos = objeto(body, ['codtte', 'codpro', 'detalle']);
  if (typeof datos.codtte !== 'string')
    throw new ErrorHttp(400, 'codtte es obligatorio y debe ser texto');

  const codtte = validarIdCompra(datos.codtte, 'codtte');
  let codpro: string | null = null;
  if (datos.codpro !== undefined && datos.codpro !== null) {
    if (typeof datos.codpro !== 'string') throw new ErrorHttp(400, 'codpro debe ser texto o null');
    codpro = validarIdCompra(datos.codpro, 'codpro');
  }

  let detalle: string | null = null;
  if (datos.detalle !== undefined && datos.detalle !== null) {
    if (typeof datos.detalle !== 'string') throw new ErrorHttp(400, 'detalle debe ser texto o null');
    const normalizado = datos.detalle.trim().replace(/\s+/g, ' ');
    if ([...normalizado].length > 250) throw new ErrorHttp(400, 'detalle admite hasta 250 caracteres');
    detalle = normalizado || null;
  }

  return {
    p_coduni: validarIdUnidad(id),
    p_codtte: codtte,
    p_codpro: codpro,
    p_detalle: detalle
  };
}

const ESTADOS_PLACA = ['Sin iniciar', 'Con tarjeta/placa'] as const;
const CONDICIONES_FISICAS = ['Embalada en caja', 'Armada', 'Exhibición'] as const;
const TAMANOS_ARO = ['8"', '10"'] as const;
const TIPOS_ARO = ['Original', 'Deportivo'] as const;
const TIPOS_VENTANA = ['Mica transparente estática', 'Vidrio templado con sistema eléctrico', 'Pivotante'] as const;
const CAMPOS_FICHA_INV = [
  'colorTecho', 'precioUnidad', 'precioTecho', 'anioFabricacion', 'anioModelo', 'fechaCompra', 'sku',
  'estadoPlaca', 'placa', 'condicionFisica', 'tamanoAro', 'tipoAro', 'tipoVentana',
  'equipamiento', 'costoCompra', 'costoEquipamiento'
] as const;

function validarMontoOpcional(val: unknown, nombre: string): number | null {
  if (val === undefined || val === null || val === '') return null;
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num < 0 || num > 999999.99)
    throw new ErrorHttp(400, `${nombre} debe ser un monto válido entre 0 y 999999.99`);
  return Math.round(num * 100) / 100;
}

function validarAnioOpcional(val: unknown, nombre: string): number | null {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num < 2000 || num > 2100)
    throw new ErrorHttp(400, `${nombre} debe ser un año entre 2000 y 2100`);
  return num;
}

function validarTextoOpcional(val: unknown, nombre: string, max: number): string | null {
  if (val === undefined || val === null) return null;
  if (typeof val !== 'string') throw new ErrorHttp(400, `${nombre} debe ser texto o null`);
  const norm = val.trim().replace(/\s+/g, ' ');
  if ([...norm].length > max) throw new ErrorHttp(400, `${nombre} admite hasta ${max} caracteres`);
  return norm || null;
}

function validarEnumOpcional(val: unknown, nombre: string, permitidos: readonly string[]): string | null {
  const txt = validarTextoOpcional(val, nombre, 60);
  if (txt !== null && !permitidos.includes(txt))
    throw new ErrorHttp(400, `${nombre} inválido`);
  return txt;
}

export function validarDatosInventarioUnidad(id: unknown, body: unknown): ActualizarDatosInventarioInput {
  const datos = objeto(body, CAMPOS_FICHA_INV);
  const salida: Record<string, unknown> = {};

  if ('colorTecho' in datos) salida.colorTecho = validarTextoOpcional(datos.colorTecho, 'colorTecho', 60);
  if ('precioUnidad' in datos) salida.precioUnidad = validarMontoOpcional(datos.precioUnidad, 'precioUnidad');
  if ('precioTecho' in datos) salida.precioTecho = validarMontoOpcional(datos.precioTecho, 'precioTecho');
  if ('anioFabricacion' in datos) salida.anioFabricacion = validarAnioOpcional(datos.anioFabricacion, 'anioFabricacion');
  if ('anioModelo' in datos) salida.anioModelo = validarAnioOpcional(datos.anioModelo, 'anioModelo');
  if ('fechaCompra' in datos) {
    const f = validarTextoOpcional(datos.fechaCompra, 'fechaCompra', 10);
    if (f !== null && !/^\d{4}-\d{2}-\d{2}$/.test(f))
      throw new ErrorHttp(400, 'fechaCompra debe tener formato YYYY-MM-DD');
    salida.fechaCompra = f;
  }
  if ('sku' in datos) salida.sku = validarTextoOpcional(datos.sku, 'sku', 80);
  if ('estadoPlaca' in datos) salida.estadoPlaca = validarEnumOpcional(datos.estadoPlaca, 'estadoPlaca', ESTADOS_PLACA) || 'Sin iniciar';
  if ('placa' in datos) salida.placa = validarTextoOpcional(datos.placa, 'placa', 20);
  if ('condicionFisica' in datos) salida.condicionFisica = validarEnumOpcional(datos.condicionFisica, 'condicionFisica', CONDICIONES_FISICAS);
  if ('tamanoAro' in datos) salida.tamanoAro = validarEnumOpcional(datos.tamanoAro, 'tamanoAro', TAMANOS_ARO);
  if ('tipoAro' in datos) salida.tipoAro = validarEnumOpcional(datos.tipoAro, 'tipoAro', TIPOS_ARO);
  if ('tipoVentana' in datos) salida.tipoVentana = validarEnumOpcional(datos.tipoVentana, 'tipoVentana', TIPOS_VENTANA);
  if ('equipamiento' in datos) {
    const eq = objeto(datos.equipamiento, ['camaraRetroceso', 'autoradio', 'consola', 'pantallaAndroid']);
    salida.equipamiento = {
      camaraRetroceso: Boolean(eq.camaraRetroceso),
      autoradio: Boolean(eq.autoradio),
      consola: Boolean(eq.consola),
      pantallaAndroid: Boolean(eq.pantallaAndroid)
    };
  }
  if ('costoCompra' in datos) salida.costoCompra = validarMontoOpcional(datos.costoCompra, 'costoCompra');
  if ('costoEquipamiento' in datos) salida.costoEquipamiento = validarMontoOpcional(datos.costoEquipamiento, 'costoEquipamiento');

  return {
    p_coduni: validarIdUnidad(id),
    p_datos: salida
  };
}
