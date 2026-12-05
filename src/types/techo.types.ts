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
  p_coltecuni: string | null;
  p_preuni: number | null;
}

export interface DatosInventarioUnidad {
  coduni: string;
  colorTecho: string | null;
  precioUnidad: number | null;
  precioModelo: number | null;
  precio: number | null;
}

export interface ErrorTechoBD {
  code?: string;
}
