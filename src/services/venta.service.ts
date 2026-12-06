import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorHttp } from '../utils/errores';
import { TIPO_EVIDENCIA } from '../utils/separacion.apoyo.validacion';
import type { FormatoEvidencia } from '../types/separacion.apoyo.types';
import type {
  CrearVentaInput, CrearVentaResultado, EvidenciaVentaSubida, GuardarTechoVentaInput,
  GuardarTechoVentaResultado, GuardarComprobanteVentaInput, GuardarComprobanteVentaResultado,
  ConsultaVentasInput, ConsultaVentasResultado, MotoVendidaItem, ActualizarClienteVentaInput,
  CompletarClienteVentaInput
} from '../types/venta.types';

export const BUCKET_EVIDENCIA_VENTA = 'ventas-evidencia';

export async function crearVenta(db: SupabaseClient, datos: CrearVentaInput): Promise<CrearVentaResultado> {
  if (datos.p_prebaseacordado !== null && datos.p_prebaseacordado !== undefined) {
    const { data, error } = await db.rpc('ux_crear_venta_http', { ...datos });
    if (error) throw error;
    return data as CrearVentaResultado;
  }
  const { p_prebaseacordado: _omit, ...sinBase } = datos;
  const { data, error } = await db.rpc('hu006_crear_venta_http', sinBase);
  if (error) throw error;
  return data as CrearVentaResultado;
}

export async function guardarTechoVenta(
  db: SupabaseClient, datos: GuardarTechoVentaInput
): Promise<GuardarTechoVentaResultado> {
  const { data, error } = await db.rpc('hu006_guardar_techo_venta_http', { ...datos });
  if (error) throw error;
  return data as GuardarTechoVentaResultado;
}

export async function guardarComprobanteVenta(
  db: SupabaseClient, datos: GuardarComprobanteVentaInput
): Promise<GuardarComprobanteVentaResultado> {
  const { data, error } = await db.rpc('hu006_guardar_comprobante_venta_http', { ...datos });
  if (error) throw error;
  return data as GuardarComprobanteVentaResultado;
}

export async function consultarVentas(
  db: SupabaseClient, filtros: ConsultaVentasInput
): Promise<ConsultaVentasResultado> {
  const { data, error } = await db.rpc('hu006_listar_ventas_http', filtros);
  if (error) throw error;
  return data as ConsultaVentasResultado;
}

export async function listarMotosVendidas(db: SupabaseClient): Promise<MotoVendidaItem[]> {
  const { data, error } = await db.rpc('ux_listar_motos_vendidas');
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as MotoVendidaItem[];
}

export async function actualizarClienteVenta(
  db: SupabaseClient, input: ActualizarClienteVentaInput
): Promise<Record<string, unknown>> {
  const { data, error } = await db.rpc('ux_actualizar_cliente_venta', {
    p_codven: Number(input.codven),
    p_datos: input.datos
  });
  if (error) throw error;
  return (data ?? {}) as Record<string, unknown>;
}

export async function buscarCompradoresVenta(db: SupabaseClient): Promise<Record<string, unknown>> {
  const { data, error } = await db.rpc('ux_buscar_compradores_venta');
  if (error) throw error;
  return (data ?? { leads: [], clientes: [] }) as Record<string, unknown>;
}

export async function completarClienteVenta(
  db: SupabaseClient, input: CompletarClienteVentaInput
): Promise<Record<string, unknown>> {
  const { data, error } = await db.rpc('ux_completar_cliente_venta', {
    p_codcli: Number(input.codcli),
    p_datos: input.datos
  });
  if (error) throw error;
  return (data ?? {}) as Record<string, unknown>;
}

export async function agregarPagoVenta(
  db: SupabaseClient, codven: string, pago: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { data, error } = await db.rpc('ux_agregar_pago_venta', {
    p_codven: Number(codven),
    p_pago: pago
  });
  if (error) throw error;
  return (data ?? {}) as Record<string, unknown>;
}

export async function editarVentaPendiente(
  db: SupabaseClient, codven: string, datos: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { data, error } = await db.rpc('ux_editar_venta_pendiente', {
    p_codven: Number(codven),
    p_datos: datos
  });
  if (error) throw error;
  return (data ?? {}) as Record<string, unknown>;
}

function errorStorage(error: unknown): never {
  const detalle = error as { status?: number; statusCode?: string; error?: string };
  if (detalle?.status === 403 || ['403', 'Unauthorized', 'AccessDenied'].includes(detalle?.statusCode ?? detalle?.error ?? ''))
    throw new ErrorHttp(403, 'No tienes permisos para guardar la evidencia del pago');
  if (detalle?.status === 413 || detalle?.statusCode === '413')
    throw new ErrorHttp(400, 'La evidencia pesa más de 5 MB. Sube un archivo más liviano.');
  throw new ErrorHttp(502, 'No se pudo guardar la evidencia del pago. Vuelve a intentarlo.');
}

export async function subirEvidenciaVenta(
  db: SupabaseClient, coduni: string, buffer: Buffer, formato: FormatoEvidencia
): Promise<EvidenciaVentaSubida> {
  const { contentType, extension } = TIPO_EVIDENCIA[formato];
  const ruta = `ventas/${coduni}/${randomUUID()}.${extension}`;
  try {
    const { error } = await db.storage.from(BUCKET_EVIDENCIA_VENTA)
      .upload(ruta, buffer, { contentType, upsert: false });
    if (error) errorStorage(error);
  } catch (error) {
    if (error instanceof ErrorHttp) throw error;
    errorStorage(error);
  }
  return { rutaEvidencia: ruta, tipo: contentType, tamano: buffer.length };
}
