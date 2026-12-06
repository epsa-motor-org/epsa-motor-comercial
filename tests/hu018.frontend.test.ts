import { test } from 'node:test';
import assert from 'node:assert/strict';
// Reglas del panel para HU-018 (próximo contacto: un día de Lima, sin hora), sin React
import * as P from '../frontend/src/lib/proximo.js';

const HOY = '2026-12-06';
const err = (code: string, status = 409) => ({ status, message: 'x', detalle: { code } });

test('HU018 frontend: el compromiso es un día de Lima y solo vale en interesados abiertos', () => {
  assert.deepEqual(P.compromisoDe({ estlea: 'Contactado', proximoContacto: '2026-12-08' }, HOY), { fecha: '2026-12-08', vencido: false, hoy: false });
  assert.deepEqual(P.compromisoDe({ estlea: 'Nuevo', proximo: '2026-12-06' }, HOY), { fecha: '2026-12-06', vencido: false, hoy: true });
  assert.equal(P.compromisoDe({ estlea: 'En seguimiento', proximoContacto: '2026-12-01' }, HOY)?.vencido, true);
  assert.equal(P.compromisoDe({ estlea: 'Cerrado', proximoContacto: '2026-12-08' }, HOY), null);
  assert.equal(P.compromisoDe({ estlea: 'Convertido', proximoContacto: '2026-12-08' }, HOY), null);
  assert.equal(P.compromisoDe({ estlea: 'Contactado', proximoContacto: null }, HOY), null);
});

test('HU018 frontend: hoy o después; vacío solo se exige al programar', () => {
  assert.equal(P.errorProximo({ fecha: '2026-12-06', hoy: HOY }), '');
  assert.equal(P.errorProximo({ fecha: '2027-12-31', hoy: HOY }), '');
  assert.match(P.errorProximo({ fecha: '2026-12-05', hoy: HOY }), /anterior a hoy/);
  assert.match(P.errorProximo({ fecha: '06/12/2026', hoy: HOY }), /válida/);
  // En el avance la fecha es opcional (vacía mantiene el compromiso); al programar se pide
  assert.equal(P.errorProximo({ fecha: '', hoy: HOY }), '');
  assert.match(P.errorProximo({ fecha: '', requerido: true, hoy: HOY }), /Elige el día/);
  assert.equal(P.errorProximo({ fecha: '2026-12-01', cierra: true, hoy: HOY }), '');
});

test('HU018 frontend: el avance envía el mediodía de Lima de ese día (no cambia de día en ninguna zona)', () => {
  assert.equal(P.instanteDeDia('2026-12-08'), '2026-12-08T17:00:00.000Z');
  assert.equal(P.instanteDeDia(''), null);
  assert.equal(P.textoDia('2026-12-08'), 'mar 8 dic');
  assert.match(P.textoCompromiso({ fecha: '2026-12-01', vencido: true, hoy: false }), /ya pasó/);
  assert.equal(P.textoCompromiso({ fecha: '2026-12-06', vencido: false, hoy: true }), 'Contacto programado para hoy.');
});

test('HU018 frontend: traduce los rechazos de la base y pide recargar cuando cambió', () => {
  assert.match(P.mensajeProximo(err('PT754')), /Otra persona cambió/);
  assert.match(P.mensajeProximo(err('PT753')), /cerrado o ya compró/);
  assert.match(P.mensajeProximo(err('PT751', 403)), /a tu cargo/);
  assert.match(P.mensajeProximo(err('PT750', 400)), /hoy o un día posterior/);
  assert.equal(P.mensajeProximo({ status: 500 }), '');
  assert.equal(P.proximoDesactualizado(err('PT754')), true);
  assert.equal(P.proximoDesactualizado(err('PT750', 400)), false);
});
