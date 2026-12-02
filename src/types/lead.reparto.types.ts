export interface ModoAusencia {
  activo: boolean;
  cambiadoPor: string | null;
  cambiadoEn: string | null;
}

export interface ConfigurarModoAusenciaInput {
  p_activo: boolean;
}

export interface ConfigurarModoAusenciaResultado extends ModoAusencia {
  procesados: number;
  asignados: number;
  sinVendedorElegible: number;
  sedeNoValida: number;
  omitidos: number;
}

export interface LeadRepartoPendiente {
  codlea: string;
  nomlea: string;
  tellea: string | null;
  codsed: string | null;
  nomsed: string | null;
  estado: string;
  motivo: 'SIN_VENDEDOR_ELEGIBLE' | 'SEDE_NO_VALIDA';
  actualizadoEn: string;
}

export interface ListaLeadRepartoPendiente {
  items: LeadRepartoPendiente[];
  total: number;
  limite: number;
  offset: number;
}

export interface PaginacionRepartoPendiente {
  p_limite: number;
  p_offset: number;
}

export interface FiltroVendedoresReparto {
  p_codsed: string | null;
}

export interface VendedorHabilitadoSede {
  codusu: string;
  nombreCompleto: string;
  codsed: string;
  nombreSede: string;
}
