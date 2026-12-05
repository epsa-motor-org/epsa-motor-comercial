import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConsultaInventarioInput, InventarioResultado } from '../types/inventario.types';

interface ExtraUnidadInventario {
  coduni: string;
  tipoTecho: string | null;
  codtte: string | null;
  marcaTecho: string | null;
  codpro: string | null;
  detalleTecho: string | null;
  colorTecho: string | null;
  precioUnidad: number | null;
  precioModelo: number | null;
  precio: number | null;
}

export async function consultarInventario(
  db: SupabaseClient,
  filtros: ConsultaInventarioInput
): Promise<InventarioResultado> {
  const [invRes, extrasRes] = await Promise.all([
    db.rpc('hu001_consultar_inventario', filtros),
    db.rpc('ux_inventario_extras').then(r => r, () => ({ data: null, error: null }))
  ]);
  if (invRes.error) throw invRes.error;
  const resultado = invRes.data as InventarioResultado;
  const extras = Array.isArray(extrasRes.data) ? (extrasRes.data as ExtraUnidadInventario[]) : [];
  if (extras.length && Array.isArray(resultado?.items)) {
    const mapa = new Map(extras.map(e => [String(e.coduni), e]));
    resultado.items = resultado.items.map(item => {
      const ex = mapa.get(String(item.coduni));
      if (!ex) return item;
      return {
        ...item,
        marcaTecho: ex.marcaTecho ?? null,
        codproTecho: ex.codpro ?? null,
        detalleTecho: ex.detalleTecho ?? null,
        colorTecho: ex.colorTecho ?? null,
        precioUnidad: ex.precioUnidad !== null && ex.precioUnidad !== undefined ? Number(ex.precioUnidad) : null,
        precioModelo: ex.precioModelo !== null && ex.precioModelo !== undefined ? Number(ex.precioModelo) : null,
        precio: ex.precio !== null && ex.precio !== undefined ? Number(ex.precio) : null
      };
    });
  }
  return resultado;
}
