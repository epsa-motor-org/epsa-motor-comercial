export type CategoriaHistorialUnidad = 'Logística/Preparación' | 'Comercial' | 'Entregas/Retornos';

export type TipoEventoHistorialUnidad =
  | 'COMPRA_REGISTRADA' | 'FACTURA_COMPRA_REGISTRADA' | 'DOCUMENTO_COMPRA_IMPORTADO' | 'UNIDAD_IDENTIFICADA'
  | 'MOVIMIENTO_INICIADO' | 'RECEPCION_CONFIRMADA' | 'PREPARACION_ARMADO_ACTUALIZADA' | 'PREPARACION_TECHO_ACTUALIZADA'
  | 'SEPARACION_REGISTRADA' | 'DECISION_TECHO_SEPARACION' | 'DECISION_TECHO_VENTA'
  | 'VENTA_REGISTRADA' | 'PAGO_REGISTRADO' | 'VENTA_CANCELADA' | 'OPERACION_CANCELADA'
  | 'SEPARACION_CANCELADA' | 'ENTREGA_REGISTRADA' | 'RETORNO_FISICO_REGISTRADO' | 'CORRECCION_RELACION'
  | 'PEDIDO_CREADO' | 'PEDIDO_UNIDAD_PROPUESTA' | 'PEDIDO_VINCULADO' | 'PEDIDO_CANCELADO' | 'PEDIDO_ACTUALIZADO';

export interface ReferenciasHistorialUnidad {
  coduni?: string;
  codven?: string;
}

export interface AutorHistorialUnidad {
  codusu: string;
  nombre: string;
}

export interface EventoHistorialUnidad {
  id: string;
  categoria: CategoriaHistorialUnidad;
  tipo: TipoEventoHistorialUnidad;
  resumen: string;
  fecha: string;
  hora: string | null;
  fechaHora: string | null;
  zonaHoraria: 'America/Lima' | 'No especificada' | 'Solo fecha';
  detalle: Record<string, unknown>;
  autor: AutorHistorialUnidad | null;
  referencias: ReferenciasHistorialUnidad | null;
}

export interface UnidadHistorialIdentidad {
  coduni: string;
  nummotuni: string | null;
  chauni: string | null;
}

export interface HistorialUnidadResultado {
  unidad: UnidadHistorialIdentidad;
  items: EventoHistorialUnidad[];
  total: number;
  limite: number;
  offset: number;
}

export interface ConsultaHistorialUnidadInput {
  p_coduni: string;
  p_categoria: CategoriaHistorialUnidad | null;
  p_limite: number;
  p_offset: number;
}
