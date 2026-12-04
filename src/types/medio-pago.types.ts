export type MedioPagoOperacion = 'Efectivo' | 'Transferencia' | 'Depósito';
export type MedioPagoBancarizado = Exclude<MedioPagoOperacion, 'Efectivo'>;
export type MedioPagoSeparacion = MedioPagoOperacion | 'Adelanto de pedido';
