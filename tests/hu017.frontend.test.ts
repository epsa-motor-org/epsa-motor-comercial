import { test } from 'node:test';
import assert from 'node:assert/strict';
// Reglas del panel para HU-017 (sin React): etapas, venta vinculada, color por catálogo y tope de efectivo.
import * as H from '../frontend/src/lib/hu017.js';

const err = (code: string, status = 409, message = '') => ({ status, message, detalle: { code, message } });

test('HU017 frontend: Venta concretada nunca se elige a mano y cerrar o reabrir piden motivo', () => {
  assert.deepEqual(H.ETAPAS_MANUALES, ['Nuevo', 'Contactado', 'En seguimiento', 'Cerrado']);
  assert.ok(!H.ETAPAS_MANUALES.includes('Convertido'));
  assert.deepEqual(H.etapasDestino('Convertido'), []);
  assert.deepEqual(H.etapasDestino('Contactado'), ['Nuevo', 'En seguimiento', 'Cerrado']);
  assert.equal(H.requiereMotivo('Contactado', 'Cerrado'), true);
  assert.equal(H.requiereMotivo('Cerrado', 'En seguimiento'), true);
  assert.equal(H.requiereMotivo('Nuevo', 'Contactado'), false);
  assert.equal(H.requiereMotivo('Cerrado', 'Cerrado'), false);
  assert.ok(H.errorCambioEtapa({ actual: 'Contactado', nueva: 'Cerrado', motivo: '   ' }).motivo);
  assert.ok(H.errorCambioEtapa({ actual: 'Cerrado', nueva: 'Contactado', motivo: '' }).motivo);
  assert.deepEqual(H.errorCambioEtapa({ actual: 'Nuevo', nueva: 'Contactado', motivo: '' }), {});
  assert.ok(H.errorCambioEtapa({ actual: 'Nuevo', nueva: 'Convertido', motivo: 'x' }).etapa);
  assert.ok(H.errorCambioEtapa({ actual: 'Nuevo', nueva: 'Nuevo', motivo: 'x' }).etapa);
  assert.ok(H.errorCambioEtapa({ actual: 'Nuevo', nueva: 'Cerrado', motivo: 'a'.repeat(1001) }).motivo);
  assert.deepEqual(H.errorCambioEtapa({ actual: 'Nuevo', nueva: 'Cerrado', motivo: 'a'.repeat(1000) }), {});
});

test('HU017 frontend: traduce los rechazos de etapa y pide recargar cuando la versión cambió', () => {
  assert.match(H.mensajeEtapa(err('PT733')), /venta vigente/);
  assert.match(H.mensajeEtapa(err('PT734')), /cambió la etapa/);
  assert.match(H.mensajeEtapa(err('PT731', 403)), /a tu cargo/);
  assert.match(H.mensajeEtapa(err('PT738')), /Registrar venta/);
  assert.equal(H.mensajeEtapa({ status: 500, message: 'x' }), '');
  assert.equal(H.etapaDesactualizada(err('PT734')), true);
  assert.equal(H.etapaDesactualizada(err('PT733')), true);
  assert.equal(H.etapaDesactualizada(err('PT730', 400)), false);
});

test('HU017 frontend: la modalidad solo se propone con el dato exacto de la consulta web', () => {
  assert.equal(H.modalidadDeConsulta('Techo por definir · Financiamiento · Total referencial S/ 17,899.00'), 'Crédito');
  assert.equal(H.modalidadDeConsulta('Sin techo · Pago al contado · Precio por confirmar'), 'Contado');
  // Formato guardado por la consulta web: mensaje, contexto y color en líneas separadas
  assert.equal(H.modalidadDeConsulta('Cotización: quiero verla el sábado.\nSin techo · Financiamiento · Total referencial S/ 13,999\nColor de interés: Rojo'), 'Crédito');
  assert.equal(H.modalidadDeConsulta('Cotización: Techo Superlujo (+S/ 3,000) · Pago al contado'), 'Contado');
  // Sin dato, ambiguo o en texto libre: no se inventa
  assert.equal(H.modalidadDeConsulta(''), '');
  assert.equal(H.modalidadDeConsulta(null), '');
  assert.equal(H.modalidadDeConsulta('quiere financiamiento tal vez'), '');
  assert.equal(H.modalidadDeConsulta('Financiamiento · Pago al contado'), '');
});

test('HU017 frontend: compara la moto con lo que pidió el interesado sin bloquear el cambio', () => {
  const lead = { codmod: '3', nommod: 'Torito 4T', colorPreferencia: { estado: 'Catalogado', codcmo: '7', nombre: 'Rojo' } };
  assert.deepEqual(H.diferenciasPreferencia(lead, { codmod: '3', nommod: 'Torito 4T', coluni: 'rojo ' }), []);
  const d = H.diferenciasPreferencia(lead, { codmod: '4', nommod: 'Torito GNV', coluni: 'Azul' });
  assert.deepEqual(d.map((x) => x.campo), ['modelo', 'color']);
  // «Por definir» o sin dato no es una diferencia
  assert.deepEqual(H.diferenciasPreferencia({ codmod: '3', colorPreferencia: { estado: 'Por definir', nombre: 'Por definir' } }, { codmod: '3', coluni: 'Azul' }), []);
  assert.deepEqual(H.diferenciasPreferencia({ codmod: '', collea: '' }, { codmod: '3', coluni: 'Azul' }), []);
  assert.deepEqual(H.diferenciasPreferencia(null, { codmod: '3' }), []);
});

test('HU017 frontend: mensajes del vínculo interesado-venta', () => {
  assert.match(H.mensajeVinculo({ status: 409, message: 'El lead seleccionado ya está vinculado a otro comprador' }), /otro comprador/);
  assert.match(H.mensajeVinculo({ status: 409, message: 'Idempotency-Key ya fue usada con otra relación de lead' }), /otro interesado/);
  assert.equal(H.esErrorVinculo({ status: 409, message: 'La unidad ya tiene una venta' }), false);
});

test('HU017 frontend: color por catálogo, Por definir y lectura de históricos', () => {
  assert.equal(H.valorColor({ estado: 'Catalogado', codcmo: '12', nombre: 'Azul' }), '12');
  assert.equal(H.valorColor({ estado: 'Por definir' }), H.VALOR_POR_DEFINIR);
  assert.equal(H.valorColor({ estado: 'Historico', nombre: 'Celeste perla' }), '');
  assert.equal(H.valorColor(null), '');
  assert.deepEqual(H.datosColor('12'), { codcmo: 12, porDefinir: false });
  assert.deepEqual(H.datosColor(H.VALOR_POR_DEFINIR), { codcmo: null, porDefinir: true });
  assert.equal(H.datosColor(''), null);
  assert.equal(H.textoColor({ estado: 'Historico', nombre: 'Celeste perla' }), 'Celeste perla');
  assert.equal(H.textoColor({ estado: 'Por definir', nombre: 'Por definir' }), 'Color por definir');
  assert.equal(H.textoColor({ estado: 'No registrado', nombre: null }), 'Color no registrado');
  const form = { modelos: [{ codmod: '3', colores: [{ codcmo: '7', nombre: 'Rojo' }] }, { codmod: '4', colores: [] }] };
  assert.deepEqual(H.coloresDe(form, 3).map((c: { nombre: string }) => c.nombre), ['Rojo']);
  assert.deepEqual(H.coloresDe(form, '4'), []);
  assert.deepEqual(H.coloresDe(null, '3'), []);
});

test('HU017 frontend: el efectivo acumulado admite S/ 2,000.00 y rechaza S/ 2,000.01', () => {
  assert.equal(H.superaTope(2000), false);
  assert.equal(H.superaTope(2000.0), false);
  assert.equal(H.superaTope(2000.01), true);
  // Suma todos los abonos en efectivo, no cada uno por separado; los bancarizados no cuentan
  const pagos = [{ medioPago: 'Efectivo', monto: 1500 }, { medioPago: 'Transferencia', monto: 9000 }, { medioPago: 'Efectivo', monto: 500.01 }];
  assert.equal(H.sumaEfectivo(pagos, { medio: 'medioPago', monto: 'monto' }), 2000.01);
  assert.equal(H.superaTope(H.sumaEfectivo(pagos, { medio: 'medioPago', monto: 'monto' })), true);
  assert.equal(H.sumaEfectivo([{ medio: 'Efectivo', monto: '999,99' }, { medio: 'Depósito', monto: '5000' }]), 999.99);
  assert.ok(H.esBancarizado('Depósito') && H.esBancarizado('Transferencia') && !H.esBancarizado('Efectivo'));
  assert.match(H.textoTope(2500, { previo: 1500 }), /2,000\.00.*transferencia o depósito/);
  assert.equal(H.esErrorEfectivo({ status: 422, message: 'El efectivo acumulado de la operación no puede superar S/ 2,000.00' }), true);
});

test('HU017 frontend: el techo pedido en la consulta web se propone sin inventarlo', () => {
  // Formato que guarda HU-011 en la misma línea que la forma de pago
  assert.deepEqual(H.techoDeConsulta('Cotización: PRUEBA QA\nTecho Lona (+S/ 200) · Pago al contado · Total referencial S/ 18,535'), { decision: 'con', nombre: 'Lona' });
  assert.deepEqual(H.techoDeConsulta('Sin techo · Financiamiento · Precio por confirmar'), { decision: 'sin', nombre: '' });
  assert.deepEqual(H.techoDeConsulta('Techo por definir · Financiamiento · Total referencial S/ 18,335'), { decision: 'por-definir', nombre: '' });
  assert.deepEqual(H.techoDeConsulta('Techo Deportivo reforzado (+S/ 1,250.50) · Financiamiento'), { decision: 'con', nombre: 'Deportivo reforzado' });
  // Sin dato o texto libre que solo menciona techos: no se propone nada
  assert.equal(H.techoDeConsulta(''), null);
  assert.equal(H.techoDeConsulta(null), null);
  assert.equal(H.techoDeConsulta('PRUEBA QA pidió fotos del techo'), null);
  assert.equal(H.techoDeConsulta('Quiere techo deportivo, lo confirma luego'), null);
});
