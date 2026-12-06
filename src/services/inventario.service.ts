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
  precioBase?: number | null;
  precioTecho?: number | null;
  precio: number | null;
  anioFabricacion?: number | null;
  anioModelo?: number | null;
  fechaCompra?: string | null;
  fechaCompraPropia?: string | null;
  fechaCompraFactura?: string | null;
  sku?: string | null;
  estadoPlaca?: string | null;
  placa?: string | null;
  condicionFisica?: string | null;
  tamanoAro?: string | null;
  tipoAro?: string | null;
  tipoVentana?: string | null;
  equipamiento?: {
    camaraRetroceso?: boolean;
    autoradio?: boolean;
    consola?: boolean;
    pantallaAndroid?: boolean;
  } | null;
  costoCompra?: number | null;
  costoEquipamiento?: number | null;
}

const numONull = (v: unknown): number | null => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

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
        precioUnidad: numONull(ex.precioUnidad),
        precioModelo: numONull(ex.precioModelo),
        precioBase: numONull(ex.precioBase ?? ex.precioUnidad ?? ex.precioModelo),
        precioTecho: numONull(ex.precioTecho),
        precio: numONull(ex.precio),
        anioFabricacion: numONull(ex.anioFabricacion),
        anioModelo: numONull(ex.anioModelo),
        fechaCompra: ex.fechaCompra ?? null,
        fechaCompraPropia: ex.fechaCompraPropia ?? null,
        fechaCompraFactura: ex.fechaCompraFactura ?? null,
        sku: ex.sku ?? null,
        estadoPlaca: ex.estadoPlaca ?? 'Sin iniciar',
        placa: ex.placa ?? null,
        condicionFisica: ex.condicionFisica ?? null,
        tamanoAro: ex.tamanoAro ?? null,
        tipoAro: ex.tipoAro ?? null,
        tipoVentana: ex.tipoVentana ?? null,
        equipamiento: ex.equipamiento && typeof ex.equipamiento === 'object' ? ex.equipamiento : {},
        costoCompra: numONull(ex.costoCompra),
        costoEquipamiento: numONull(ex.costoEquipamiento)
      };
    });
  }
  return resultado;
}
