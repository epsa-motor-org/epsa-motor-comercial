import { ErrorHttp } from './errores';
import type { ConfigurarModoAusenciaInput, FiltroVendedoresReparto, PaginacionRepartoPendiente } from '../types/lead.reparto.types';

function objetoEstricto(valor: unknown, permitidos: string[], mensaje: string): Record<string, unknown> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw new ErrorHttp(400, mensaje);
  const datos = valor as Record<string, unknown>;
  if (Object.keys(datos).some(campo => !permitidos.includes(campo))) throw new ErrorHttp(400, mensaje);
  return datos;
}

export function validarConfiguracionModoAusencia(body: unknown): ConfigurarModoAusenciaInput {
  const datos = objetoEstricto(body, ['activo'], 'El cuerpo debe contener únicamente activo:boolean');
  if (typeof datos.activo !== 'boolean') throw new ErrorHttp(400, 'activo debe ser booleano');
  return { p_activo: datos.activo };
}

export function validarConsultaModoAusencia(query: unknown): void {
  const datos = objetoEstricto(query, [], 'La consulta no admite parámetros');
  if (Object.keys(datos).length) throw new ErrorHttp(400, 'La consulta no admite parámetros');
}

function entero(query: Record<string, unknown>, nombre: string, predeterminado: number, minimo: number, maximo?: number) {
  const valor = query[nombre];
  if (valor === undefined) return predeterminado;
  if (typeof valor !== 'string' || !/^(0|[1-9]\d*)$/.test(valor)) throw new ErrorHttp(400, `${nombre} debe ser entero`);
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero < minimo || (maximo !== undefined && numero > maximo))
    throw new ErrorHttp(400, `${nombre} está fuera del rango permitido`);
  return numero;
}

export function validarPaginacionRepartoPendiente(query: unknown): PaginacionRepartoPendiente {
  const datos = objetoEstricto(query, ['limite', 'offset'], 'Parámetros de pendientes inválidos');
  return {
    p_limite: entero(datos, 'limite', 100, 1, 200),
    p_offset: entero(datos, 'offset', 0, 0, 2147483647)
  };
}

export function validarFiltroVendedoresReparto(query: unknown): FiltroVendedoresReparto {
  const datos = objetoEstricto(query, ['codsed'], 'Parámetros de vendedores por sede inválidos');
  const valor = datos.codsed;
  if (valor === undefined) return { p_codsed: null };
  if (typeof valor !== 'string' || !/^\d+$/.test(valor))
    throw new ErrorHttp(400, 'codsed debe ser un entero positivo');
  try {
    const id = BigInt(valor);
    if (id <= 0n) throw new ErrorHttp(400, 'codsed debe ser un entero positivo');
    if (id > 9223372036854775807n) throw new ErrorHttp(400, 'codsed está fuera del rango permitido');
    return { p_codsed: id.toString() };
  } catch (error) {
    if (error instanceof ErrorHttp) throw error;
    throw new ErrorHttp(400, 'codsed debe ser un entero positivo');
  }
}
