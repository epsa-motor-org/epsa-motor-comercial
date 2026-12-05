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

export function validarDatosInventarioUnidad(id: unknown, body: unknown): ActualizarDatosInventarioInput {
  const datos = objeto(body, ['colorTecho', 'precioUnidad']);

  let colorTecho: string | null = null;
  if (datos.colorTecho !== undefined && datos.colorTecho !== null) {
    if (typeof datos.colorTecho !== 'string') throw new ErrorHttp(400, 'colorTecho debe ser texto o null');
    const normalizado = datos.colorTecho.trim().replace(/\s+/g, ' ');
    if ([...normalizado].length > 60) throw new ErrorHttp(400, 'colorTecho admite hasta 60 caracteres');
    colorTecho = normalizado || null;
  }

  let precioUnidad: number | null = null;
  if (datos.precioUnidad !== undefined && datos.precioUnidad !== null && datos.precioUnidad !== '') {
    const num = typeof datos.precioUnidad === 'number' ? datos.precioUnidad : Number(datos.precioUnidad);
    if (!Number.isFinite(num) || num < 0 || num > 999999.99)
      throw new ErrorHttp(400, 'precioUnidad debe ser un monto válido entre 0 y 999999.99');
    precioUnidad = Math.round(num * 100) / 100;
  }

  return {
    p_coduni: validarIdUnidad(id),
    p_coltecuni: colorTecho,
    p_preuni: precioUnidad
  };
}
