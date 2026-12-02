import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ConfigurarModoAusenciaInput,
  ConfigurarModoAusenciaResultado,
  FiltroVendedoresReparto,
  ListaLeadRepartoPendiente,
  ModoAusencia,
  PaginacionRepartoPendiente,
  VendedorHabilitadoSede
} from '../types/lead.reparto.types';

export async function consultarModoAusencia(db: SupabaseClient): Promise<ModoAusencia> {
  const { data, error } = await db.rpc('hu035_consultar_modo_ausencia');
  if (error) throw error;
  return data as ModoAusencia;
}

export async function configurarModoAusencia(
  db: SupabaseClient,
  datos: ConfigurarModoAusenciaInput
): Promise<ConfigurarModoAusenciaResultado> {
  const { data, error } = await db.rpc('hu035_configurar_modo_ausencia', datos);
  if (error) throw error;
  return data as ConfigurarModoAusenciaResultado;
}

export async function listarLeadsRepartoPendientes(
  db: SupabaseClient,
  paginacion: PaginacionRepartoPendiente
): Promise<ListaLeadRepartoPendiente> {
  const { data, error } = await db.rpc('hu035_listar_reparto_pendientes', paginacion);
  if (error) throw error;
  return data as ListaLeadRepartoPendiente;
}

export async function listarVendedoresHabilitados(
  db: SupabaseClient,
  filtro: FiltroVendedoresReparto
): Promise<VendedorHabilitadoSede[]> {
  const { data, error } = await db.rpc('hu035_listar_vendedores_habilitados', filtro);
  if (error) throw error;
  return data as VendedorHabilitadoSede[];
}
