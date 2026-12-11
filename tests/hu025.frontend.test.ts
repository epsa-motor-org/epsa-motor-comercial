import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../frontend/src/lib/metas.js';

test('HU025 frontend: la meta solo acepta un entero de 1 a 500, sin borrar lo escrito', () => {
  for (const ok of ['1', '10', '500', ' 20 ']) assert.equal(M.errorMeta(ok), '', ok);
  assert.match(M.errorMeta(''), /Escribe la meta/);
  assert.match(M.errorMeta('   '), /Escribe la meta/);
  for (const mal of ['10.5', '10,5', '-3', '+3', '1e2', 'diez', '5 0']) assert.match(M.errorMeta(mal), /entero/, mal);
  assert.match(M.errorMeta('0'), /entre 1 y 500/);
  assert.match(M.errorMeta('501'), /entre 1 y 500/);
});

test('HU025 frontend: sin meta no es 0 %, y el sobrecumplimiento muestra el porcentaje real', () => {
  const items = M.itemsDe({
    mes: '2026-12',
    items: [
      { codsed: '1', sede: 'Comas', codmet: '10', meta: 10, ventasRegistradas: 12, porcentajeCumplimiento: 120 },
      { codsed: '2', sede: 'Ventanilla', codmet: null, meta: null, ventasRegistradas: 3, porcentajeCumplimiento: null },
      { codsed: '3', sede: 'Puente Piedra', codmet: '11', meta: 10, ventasRegistradas: 0, porcentajeCumplimiento: 0 },
    ],
  });
  assert.deepEqual(items.map((i) => [i.codsed, i.meta, i.ventas, i.porcentaje]), [['1', 10, 12, 120], ['2', null, 3, null], ['3', 10, 0, 0]]);
  assert.equal(M.textoPorcentaje(120), '120 %');
  assert.equal(M.textoPorcentaje(null), '—');
  assert.equal(M.textoPorcentaje(0), '0 %');
  assert.equal(M.textoPorcentaje(33.33), '33,3 %');
  assert.equal(M.anchoBarra(120), 100, 'la barra no se desborda');
  assert.equal(M.anchoBarra(30), 30);
  assert.equal(M.tonoDe(null), 'sin-meta');
  assert.equal(M.tonoDe(120), 'cumplida');
  // Totales: el cumplimiento global solo mide sedes con meta (12 de 20 = 60 %); las ventas del mes incluyen todas
  assert.deepEqual(M.resumen(items), { meta: 20, ventas: 15, ventasConMeta: 12, porcentaje: 60, sedesConMeta: 2, sedesSinMeta: 1 });
  assert.equal(M.resumen([]).porcentaje, null);
});

test('HU025 frontend: mes de Lima, primer día y nombre del mes', () => {
  // 1 de enero de 2027 a las 04:59 UTC todavía es diciembre en Lima; a las 05:00 ya es enero
  assert.equal(M.mesLima(new Date('2027-01-01T04:59:00Z')), '2026-12');
  assert.equal(M.mesLima(new Date('2027-01-01T05:00:00Z')), '2027-01');
  assert.equal(M.primerDia('2026-12'), '2026-12-01');
  assert.equal(M.nombreMes('2026-09'), 'setiembre de 2026');
  assert.equal(M.mesValido('2026-13'), false);
  assert.equal(M.mesValido(''), false);
});

test('HU025 frontend: rechazos de la base con mensajes claros', () => {
  const e = (code, status = 400) => ({ status, message: 'x', detalle: { code } });
  assert.match(M.mensajeMeta(e('PT755', 422)), /entre 1 y 500/);
  assert.match(M.mensajeMeta(e('PT758', 409)), /ya tiene meta/);
  assert.match(M.mensajeMeta(e('PT759', 403)), /no puede/);
  assert.match(M.mensajeMeta(e('PT757', 422)), /inactiva/);
  assert.match(M.mensajeMeta({ status: 401, message: 'x' }), /sesión venció/);
  assert.match(M.mensajeMeta({ status: 404, message: 'x', detalle: { faltaSql: true } }), /todavía no está habilitado/);
  assert.equal(M.metaDesactualizada(e('PT758', 409)), true);
  assert.equal(M.metaDesactualizada(e('PT756', 404)), true);
  assert.equal(M.metaDesactualizada(e('PT755', 422)), false);
});
