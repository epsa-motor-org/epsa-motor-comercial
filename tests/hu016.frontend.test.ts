import { test } from 'node:test';
import assert from 'node:assert/strict';
// Reglas compartidas por Leads y Seguimiento para registrar un avance (sin React).
import {
  TIPOS_AVANCE, TIPO_INICIAL, esTipoAvance, textoTipo, esAvance, errorDetalle, largoDetalle,
  datosAvance, avanceGuardadoEn, interesadoDesactualizado, DETALLE_MAX
} from '../frontend/src/lib/avances.js';

test('HU016 frontend: solo se ofrecen los 4 tipos de la historia, con los valores que acepta la base', () => {
  assert.deepEqual(TIPOS_AVANCE.map(t => t.valor), ['Llamada', 'WhatsApp', 'Visita', 'Cotización enviada']);
  assert.equal(TIPO_INICIAL, 'Llamada');
  for (const t of ['Prueba de manejo', 'Correo', 'Nota', 'Venta', '', 'llamada']) assert.equal(esTipoAvance(t), false);
  assert.equal(textoTipo('Visita'), 'Visita en sede');
  assert.equal(textoTipo('Venta'), 'Venta concretada');
  assert.equal(textoTipo('Correo'), 'Correo');
  assert.equal(textoTipo(null), 'Contacto');
});

test('HU016 frontend: el historial distingue avances de lo que registra el sistema', () => {
  for (const t of ['Llamada', 'WhatsApp', 'Visita', 'Cotización enviada', 'Prueba de manejo', 'Correo', 'Nota', 'Venta concretada']) assert.equal(esAvance(t), true, t);
  for (const t of ['Registro', 'Registro manual', 'Asignación', 'Transferencia', 'Cambio de estado', 'Datos actualizados', 'Nueva consulta web', '', null]) assert.equal(esAvance(t as string), false, String(t));
});

test('HU016 frontend: detalle vacío, sin letras o muy largo se bloquea con mensaje breve', () => {
  for (const d of ['', '   ', '\n\t']) assert.equal(errorDetalle(d), 'Escribe qué pasó con el interesado.');
  for (const d of ['....', '!!!!!!!!', 'ab  c', '😀😀😀😀😀😀', '1234']) assert.match(errorDetalle(d), /al menos 5 letras o números/);
  for (const d of ['Llamé', '12345', 'Envié la cotización por WhatsApp', 'Ñandú', '  le   envié   la   proforma  ']) assert.equal(errorDetalle(d), '', d);
  assert.equal(errorDetalle('a'.repeat(DETALLE_MAX)), '');
  assert.equal(errorDetalle('a'.repeat(DETALLE_MAX + 1)), 'Máximo 1000 caracteres.');
  // Los espacios repetidos cuentan como uno, igual que en la base
  assert.equal(errorDetalle('a'.repeat(995) + '          ' + 'b'.repeat(4)), '');
  assert.equal(largoDetalle('  hola    mundo  '), 10);
  // En la venta concretada el detalle es opcional, pero mantiene el máximo
  assert.equal(errorDetalle('', { opcional: true }), '');
  assert.equal(errorDetalle('ok', { opcional: true }), '');
  assert.equal(errorDetalle('a'.repeat(1001), { opcional: true }), 'Máximo 1000 caracteres.');
});

test('HU016 frontend: no se envían autor ni fecha; el detalle va limpio', () => {
  const d = datosAvance({ codlea: '28', tipo: 'WhatsApp', detalle: '  le   envié la cotización \n ', estado: '', proximo: '' });
  assert.deepEqual(d, { codlea: '28', tipo: 'WhatsApp', detalle: 'le envié la cotización', estado: null, proximo: null });
  assert.equal('codusu' in d || 'fecha' in d || 'usuario' in d, false);
});

test('HU016 frontend: tras perder la respuesta, detecta si el avance ya se guardó', () => {
  const desde = Date.parse('2026-11-28T10:00:00Z');
  const lista = [{ codlea: '28', historial: [{ tipo: 'Llamada', detalle: 'le envié la cotización', fecha: '2026-11-28T10:00:01Z' }] }];
  assert.equal(avanceGuardadoEn(lista, { codlea: 28, tipo: 'Llamada', detalle: ' le  envié la cotización ', desde }), true);
  assert.equal(avanceGuardadoEn(lista, { codlea: 28, tipo: 'WhatsApp', detalle: 'le envié la cotización', desde }), false);
  assert.equal(avanceGuardadoEn(lista, { codlea: 31, tipo: 'Llamada', detalle: 'le envié la cotización', desde }), false);
  assert.equal(avanceGuardadoEn(lista, { codlea: 28, tipo: 'Llamada', detalle: 'le envié la cotización', desde: desde + 600000 }), false);
  assert.equal(avanceGuardadoEn(null, { codlea: 28, tipo: 'Llamada', detalle: 'x', desde }), false);
});

test('HU016 frontend: 403 y 404 piden actualizar la lista; los demás errores no', () => {
  assert.equal(interesadoDesactualizado({ status: 403 }), true);
  assert.equal(interesadoDesactualizado({ status: 404 }), true);
  for (const status of [0, 400, 401, 409, 500]) assert.equal(interesadoDesactualizado({ status }), false);
  assert.equal(interesadoDesactualizado(null), false);
});

test('HU016 frontend: un emoji cuenta como un carácter, igual que en la base', () => {
  assert.equal(errorDetalle('Cliente feliz ' + '😀'.repeat(986)), '');
  assert.equal(errorDetalle('Cliente feliz ' + '😀'.repeat(987)), 'Máximo 1000 caracteres.');
  assert.equal(largoDetalle('ok 😀'), 4);
});
