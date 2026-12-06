export type MedioPagoOperacion = 'Efectivo' | 'Transferencia' | 'Depósito' | 'Yape / Plin';
export type MedioPagoBancarizado = Exclude<MedioPagoOperacion, 'Efectivo'>;
export type MedioPagoSeparacion = MedioPagoOperacion | 'Adelanto de pedido';
