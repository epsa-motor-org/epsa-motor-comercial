import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConsultaHistorialUnidadInput, HistorialUnidadResultado } from '../types/historial.unidad.types';

export async function consultarHistorialUnidad(
  db: SupabaseClient, filtros: ConsultaHistorialUnidadInput
): Promise<HistorialUnidadResultado> {
  const { data, error } = await db.rpc('hu020_consultar_historial', filtros);
  if (error) throw error;
  return data as HistorialUnidadResultado;
}
