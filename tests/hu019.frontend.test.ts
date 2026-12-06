import { test } from 'node:test';
import assert from 'node:assert/strict';
// Reglas de la bandeja de seguimientos (HU-019) que usa la pantalla Seguimiento (sin React).
// La base (hu019_seguimientos_pendientes) entrega filas, clasificación, orden y resumen; aquí se traduce.
import {
  situacion, situacionDesdeApi, estadoVisual, ESTADOS_VISUALES, contar, conteosDesdeResumen, VISTAS, enVista,
  esAbierto, unirConDetalle, ordenarPorActividad, ordenarComoBandeja, diaProximo,
} from '../frontend/src/lib/seguimiento.js';

const HOY = '2026-12-06';
const lead = (codlea: string, estlea: string, proximo: string | null, extra: Record<string, unknown> = {}) => ({ codlea, estlea, proximo, ...extra });

test('HU019 frontend: usa la clasificación de la base y la traduce a la pantalla', () => {
  assert.equal(situacionDesdeApi('Vencido'), 'vencido');
  assert.equal(situacionDesdeApi('Para hoy'), 'hoy');
  assert.equal(situacionDesdeApi('Próximo'), 'proximo');
  assert.equal(situacionDesdeApi('Sin próximo contacto'), 'sinFecha');
  assert.equal(situacionDesdeApi('otra'), '');
  // La clasificación de la base manda aunque la computadora tenga otro día
  assert.equal(situacion(lead('1', 'Contactado', '2026-12-07', { clasificacion: 'Para hoy' }), HOY), 'hoy');
});

test('HU019 frontend: sin clasificación de la base, el día de Lima decide (fecha sin hora)', () => {
  assert.equal(situacion(lead('1', 'Contactado', '2026-12-05'), HOY), 'vencido');
  assert.equal(situacion(lead('2', 'Contactado', '2026-12-06'), HOY), 'hoy');
  assert.equal(situacion(lead('3', 'En seguimiento', '2026-12-07'), HOY), 'proximo');
  assert.equal(situacion(lead('4', 'Nuevo', null), HOY), 'sinFecha');
  // La fecha «YYYY-MM-DD» es un día de Lima: no se corre al día anterior por la zona horaria
  assert.equal(diaProximo({ proximoContacto: '2026-12-06' }), '2026-12-06');
  assert.equal(diaProximo({ proximo: '2026-12-06' }), '2026-12-06');
  assert.equal(diaProximo({}), '');
});

test('HU019 frontend: los cerrados no son pendientes aunque tengan fecha', () => {
  assert.equal(situacion(lead('1', 'Convertido', '2026-12-01'), HOY), 'cerrado');
  assert.equal(situacion(lead('2', 'Cerrado', '2026-12-09'), HOY), 'cerrado');
  assert.equal(esAbierto(lead('3', 'Nuevo', null)), true);
  assert.equal(esAbierto(null), false);
});

test('HU019 frontend: semáforo rojo vencido, ámbar para hoy o sin fecha, verde al día o vendido', () => {
  const tono = (l: ReturnType<typeof lead>) => estadoVisual(l, HOY).tono;
  assert.equal(tono(lead('1', 'Contactado', null, { clasificacion: 'Vencido' })), 'rojo');
  assert.equal(tono(lead('2', 'Contactado', null, { clasificacion: 'Para hoy' })), 'ambar');
  assert.equal(tono(lead('3', 'Nuevo', null, { clasificacion: 'Sin próximo contacto' })), 'ambar');
  assert.equal(tono(lead('4', 'En seguimiento', null, { clasificacion: 'Próximo' })), 'verde');
  assert.equal(tono(lead('5', 'Convertido', null)), 'verde');
  assert.equal(tono(lead('6', 'Cerrado', null)), 'gris');
  assert.deepEqual(ESTADOS_VISUALES.map((e) => e.texto), ['Vencido', 'Para hoy', 'Sin fecha', 'Al día', 'Venta concretada', 'Cerrado sin venta']);
});

test('HU019 frontend: une la fila de la bandeja con los datos completos sin perder su orden ni su fecha', () => {
  const items = [
    lead('9', 'Contactado', '2026-12-01', { clasificacion: 'Vencido', historial: [{ fecha: 'x' }] }),
    lead('3', 'Nuevo', null, { clasificacion: 'Sin próximo contacto' }),
  ];
  const detalle = [
    lead('3', 'Nuevo', null, { versionEtapa: 2, colorPreferencia: { estado: 'Catalogado' }, historial: [{ fecha: 'a' }, { fecha: 'b' }] }),
    lead('9', 'Contactado', '2026-11-30', { versionEtapa: 5, codmod: '7', historial: [] }),
  ];
  const r = unirConDetalle(items, detalle);
  assert.deepEqual(r.map((x) => x.codlea), ['9', '3']);
  assert.equal(r[0].proximo, '2026-12-01');
  assert.equal(r[0].versionEtapa, 5);
  assert.equal(r[0].historial.length, 1);
  assert.equal(r[1].historial.length, 2);
  assert.equal(r[1].colorPreferencia.estado, 'Catalogado');
  assert.deepEqual(unirConDetalle(items, []).map((x) => x.codlea), ['9', '3']);
});

test('HU019 frontend: contadores iguales al resumen de la base y suma exacta', () => {
  const resumen = { vencidos: 2, paraHoy: 1, proximos: 3, sinProximoContacto: 4, totalPendientes: 10 };
  assert.deepEqual(conteosDesdeResumen(resumen), { vencido: 2, hoy: 1, proximo: 3, sinFecha: 4, pendientes: 10 });
  assert.equal(conteosDesdeResumen(null), null);
  const lista = [
    lead('1', 'Contactado', null, { clasificacion: 'Vencido' }), lead('2', 'Contactado', null, { clasificacion: 'Vencido' }),
    lead('3', 'Nuevo', null, { clasificacion: 'Para hoy' }), lead('4', 'En seguimiento', null, { clasificacion: 'Próximo' }),
    lead('5', 'Nuevo', null, { clasificacion: 'Sin próximo contacto' }), lead('6', 'Convertido', null), lead('7', 'Cerrado', null),
  ];
  const n = contar(lista, HOY);
  assert.deepEqual(n, { pendientes: 5, vencido: 2, hoy: 1, proximo: 1, sinFecha: 1, cerrado: 2 });
  assert.equal(n.vencido + n.hoy + n.proximo + n.sinFecha, n.pendientes);
});

test('HU019 frontend: pestañas y orden de los cerrados por actividad reciente', () => {
  assert.deepEqual(VISTAS.map((v) => v.id), ['pendientes', 'vencido', 'hoy', 'proximo', 'sinFecha', 'cerrado']);
  const vencido = lead('1', 'Contactado', null, { clasificacion: 'Vencido' });
  const cerrado = lead('2', 'Convertido', null);
  assert.equal(enVista(vencido, 'pendientes', HOY), true);
  assert.equal(enVista(vencido, 'vencido', HOY), true);
  assert.equal(enVista(vencido, 'hoy', HOY), false);
  assert.equal(enVista(cerrado, 'pendientes', HOY), false);
  assert.equal(enVista(cerrado, 'cerrado', HOY), true);
  const c = ordenarPorActividad([
    lead('5', 'Cerrado', null, { fecreglea: '2026-11-01T10:00:00Z' }),
    lead('6', 'Cerrado', null, { fecreglea: '2026-11-01T10:00:00Z', historial: [{ fecha: '2026-12-05T10:00:00Z' }] }),
  ]);
  assert.deepEqual(c.map((x) => x.codlea), ['6', '5']);
});

test('HU019 frontend: sin la bandeja en la base (producción aún), el respaldo ordena igual que la base', () => {
  const act = (f: string) => ({ historial: [{ fecha: f }] });
  const lista = [
    lead('103', 'En seguimiento', '2026-12-09', act('2026-12-05T10:00:00-05:00')),
    lead('101', 'Contactado', '2026-12-04', act('2026-12-03T10:00:00-05:00')),
    lead('104', 'Contactado', null, act('2026-11-28T10:00:00-05:00')),
    lead('109', 'Nuevo', null, act('2026-11-30T10:00:00-05:00')),
    lead('102', 'Nuevo', '2026-12-06', act('2026-11-26T10:00:00-05:00')),
    lead('110', 'Nuevo', '2026-12-06', act('2026-12-01T10:00:00-05:00')),
    lead('106', 'Contactado', '2026-12-01', act('2026-11-21T10:00:00-05:00')),
    lead('108', 'En seguimiento', '2026-12-07', act('2026-12-02T10:00:00-05:00')),
  ];
  // Vencidos por fecha más antigua, para hoy por actividad reciente, sin fecha por actividad antigua, próximos por cercanía
  assert.deepEqual(ordenarComoBandeja(lista, HOY).map((l) => l.codlea), ['106', '101', '110', '102', '104', '109', '108', '103']);
  assert.deepEqual(lista.map((l) => l.codlea)[0], '103', 'no modifica la lista original');
});
