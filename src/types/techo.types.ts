export interface ConfiguracionTechoRequest {
  codtte: string;
  codpro?: string | null;
  detalle?: string | null;
}

export interface ActualizarConfiguracionTechoInput {
  p_coduni: string;
  p_codtte: string;
  p_codpro: string | null;
  p_detalle: string | null;
}

export interface TipoTechoCatalogo {
  codtte: string;
  nomtte: string;
  reqprotte: boolean;
}

export interface ProveedorTechoCatalogo {
  codpro: string;
  nompro: string;
}

export interface ReferenciaTipoTecho {
  codtte: string;
  nombre: string;
}

export interface ReferenciaProveedorTecho {
  codpro: string;
  nombre: string;
}

export interface ConfiguracionTecho {
  coduni: string;
  tipoTecho: ReferenciaTipoTecho | null;
  proveedor: ReferenciaProveedorTecho | null;
  detalle: string | null;
}

export interface ActualizarDatosInventarioInput {
  p_coduni: string;
  p_datos: Record<string, unknown>;
}

export interface DatosInventarioUnidad {
  coduni: string;
  colorTecho: string | null;
  precioUnidad: number | null;
  precioModelo: number | null;
  precio: number | null;
  anioFabricacion?: number | null;
  anioModelo?: number | null;
  fechaCompra?: string | null;
  sku?: string | null;
  estadoPlaca?: string | null;
  placa?: string | null;
  condicionFisica?: string | null;
  tamanoAro?: string | null;
  tipoAro?: string | null;
  tipoVentana?: string | null;
  equipamiento?: Record<string, boolean>;
  costoCompra?: number | null;
  costoEquipamiento?: number | null;
}

export interface ErrorTechoBD {
  code?: string;
}
