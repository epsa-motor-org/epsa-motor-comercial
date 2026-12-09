import { ErrorHttp } from './errores';
import { validarIdCompra } from './compra.validacion';
import type { CategoriaHistorialUnidad, ConsultaHistorialUnidadInput } from '../types/historial.unidad.types';

const CATEGORIAS = ['Logística/Preparación', 'Comercial', 'Entregas/Retornos'] as const;
const PARAMETROS = ['categoria', 'limite', 'offset'] as const;

function entero(query: Record<string, unknown>, nombre: 'limite' | 'offset', predeterminado: number): number {
  const valor = query[nombre];
  if (valor === undefined) return predeterminado;
  if (typeof valor !== 'string' || !/^(0|[1-9]\d*)$/.test(valor))
    throw new ErrorHttp(400, `${nombre} debe ser un entero válido`);
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || (nombre === 'limite' && (numero < 1 || numero > 100))
    || (nombre === 'offset' && numero > 2147483647))
    throw new ErrorHttp(400, nombre === 'limite' ? 'limite debe estar entre 1 y 100' : 'offset está fuera del rango permitido');
  return numero;
}

export function validarConsultaHistorialUnidad(coduni: unknown, queryDesconocido: unknown): ConsultaHistorialUnidadInput {
  if (!queryDesconocido || typeof queryDesconocido !== 'object' || Array.isArray(queryDesconocido))
    throw new ErrorHttp(400, 'Filtros no válidos');
  const query = queryDesconocido as Record<string, unknown>;
  const extra = Object.keys(query).find(nombre => !PARAMETROS.includes(nombre as typeof PARAMETROS[number]));
  if (extra) throw new ErrorHttp(400, `Parámetro no permitido: ${extra}`);
  const categoria = query.categoria;
  if (categoria !== undefined && (typeof categoria !== 'string'
    || !CATEGORIAS.includes(categoria as CategoriaHistorialUnidad)))
    throw new ErrorHttp(400, 'categoria no es válida');
  return {
    p_coduni: validarIdCompra(coduni, 'coduni'),
    p_categoria: categoria === undefined ? null : categoria as CategoriaHistorialUnidad,
    p_limite: entero(query, 'limite', 50),
    p_offset: entero(query, 'offset', 0)
  };
}
