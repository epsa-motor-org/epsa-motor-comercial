import { test } from 'node:test';
import assert from 'node:assert/strict';
// Reglas del reparto automático por ausencia que usa la pantalla de Leads (sin React).
import {
  MOTIVOS, textoMotivo, ayudaMotivo, modoDesdeApi, resultadoDesdeApi, pendienteDesdeApi, vendedorDesdeApi,
  vendedoresPorSede, esperanReparto, resumenReparto, RESUMEN_DESACTIVADO, mensajeErrorReparto,
  servicioNoDisponible, textoDetalleHistorial, registroRepartido
} from '../frontend/src/lib/reparto.js';

test('HU035 frontend: el modo se lee tal como lo guarda el servidor, sin inventar estado', () => {
  assert.deepEqual(modoDesdeApi({ activo: true, cambiadoPor: '5', cambiadoEn: '2026-12-02T14:00:00Z' }),
    { activo: true, cambiadoPor: '5', cambiadoEn: '2026-12-02T14:00:00Z' });
  assert.deepEqual(modoDesdeApi({ activo: false, cambiadoPor: null, cambiadoEn: null }), { activo: false, cambiadoPor: null, cambiadoEn: null });
  // Solo true es activo: ni «true» en texto ni 1 encienden el reparto en pantalla
  for (const raro of [undefined, null, {}, { activo: 'true' }, { activo: 1 }]) assert.equal(modoDesdeApi(raro).activo, false);
  assert.equal(modoDesdeApi({ activo: true, cambiadoPor: 7 }).cambiadoPor, '7');
});

test('HU035 frontend: el resultado del reparto conserva los conteos del servidor y descarta valores inválidos', () => {
  const r = resultadoDesdeApi({ activo: true, cambiadoPor: '5', cambiadoEn: 'x', procesados: 4, asignados: 2, sinVendedorElegible: 1, sedeNoValida: 1, omitidos: 0 });
  assert.equal(r.procesados, 4); assert.equal(r.asignados, 2); assert.equal(r.sinVendedorElegible, 1); assert.equal(r.sedeNoValida, 1);
  const raro = resultadoDesdeApi({ activo: true, procesados: -3, asignados: 'abc', omitidos: 2.7 });
  assert.equal(raro.procesados, 0); assert.equal(raro.asignados, 0); assert.equal(raro.omitidos, 2);
});

test('HU035 frontend: los motivos de pendiente se explican en palabras de la empresa', () => {
  assert.deepEqual(Object.keys(MOTIVOS).sort(), ['SEDE_NO_VALIDA', 'SIN_VENDEDOR_ELEGIBLE']);
  assert.equal(textoMotivo('SIN_VENDEDOR_ELEGIBLE'), 'Sin vendedor en su sede');
  assert.equal(textoMotivo('SEDE_NO_VALIDA'), 'Sin sede válida');
  assert.equal(textoMotivo('OTRO'), 'Pendiente de asignación');
  assert.match(ayudaMotivo('SIN_VENDEDOR_ELEGIBLE'), /otra sede/);
  for (const m of Object.keys(MOTIVOS)) assert.doesNotMatch(textoMotivo(m) + ayudaMotivo(m), /_|HU-|null|undefined/);
});

test('HU035 frontend: pendientes y vendedores llegan con códigos en texto y sin datos sensibles', () => {
  const p = pendienteDesdeApi({ codlea: 91, nomlea: '  ', tellea: null, codsed: 1, nomsed: 'Comas', estado: 'Nuevo', motivo: 'SIN_VENDEDOR_ELEGIBLE', actualizadoEn: '2026-12-02T14:00:00Z' });
  assert.deepEqual(p, { codlea: '91', nomlea: 'Sin nombre', tellea: '', codsed: '1', nomsed: 'Comas', estado: 'Nuevo', motivo: 'SIN_VENDEDOR_ELEGIBLE', actualizadoEn: '2026-12-02T14:00:00Z' });
  assert.equal(pendienteDesdeApi({ codlea: 5, codsed: null }).codsed, null);
  const v = vendedorDesdeApi({ codusu: 6, nombreCompleto: ' Cesar   Martell ', codsed: 1, nombreSede: 'Comas', corusu: 'x@y', uuidusu: 'u' });
  assert.deepEqual(v, { codusu: '6', nombre: 'Cesar Martell', codsed: '1', nomsed: 'Comas' });
  assert.equal(vendedorDesdeApi({ codusu: 9, codsed: 2 }).nombre, 'Vendedor N° 9');
});

test('HU035 frontend: vendedores por sede en el orden de turnos, con las sedes que no tienen vendedores', () => {
  const sedes = [{ codsed: '1', nombre: 'Comas' }, { codsed: '2', nombre: 'Puente Piedra' }, { codsed: '7', nombre: 'Ventanilla' }];
  const vendedores = [
    { codusu: '7', nombre: 'Samuel Ramirez', codsed: '1', nomsed: 'Comas' },
    { codusu: '6', nombre: 'Cesar Martell', codsed: '1', nomsed: 'Comas' },
    { codusu: '6', nombre: 'Cesar Martell', codsed: '1', nomsed: 'Comas' },
    { codusu: '6', nombre: 'Cesar Martell', codsed: '7', nomsed: 'Ventanilla' },
    { codusu: '8', nombre: 'Nuevo', codsed: '9', nomsed: 'Sede nueva' },
  ];
  const g = vendedoresPorSede(vendedores, sedes);
  assert.deepEqual(g.map((x) => x.nombre), ['Comas', 'Puente Piedra', 'Sede nueva', 'Ventanilla']);
  assert.deepEqual(g[0].vendedores.map((v) => v.codusu), ['6', '7']);
  assert.equal(g[1].vendedores.length, 0);
  assert.deepEqual(vendedoresPorSede([], []), []);
});

test('HU035 frontend: solo esperan reparto los interesados Nuevo sin responsable', () => {
  const leads = [
    { codlea: '1', estlea: 'Nuevo', responsable: null },
    { codlea: '2', estlea: 'Nuevo', responsable: { codusu: '6' } },
    { codlea: '3', estlea: 'Contactado', responsable: null },
    { codlea: '4', estlea: 'Nuevo' },
  ];
  assert.deepEqual(esperanReparto(leads).map((l) => l.codlea), ['1', '4']);
  assert.deepEqual(esperanReparto(), []);
});

test('HU035 frontend: el resumen dice cuántos se asignaron y cuántos quedaron pendientes, sin contar dos veces', () => {
  const vacio = resumenReparto({ procesados: 0, asignados: 0, sinVendedorElegible: 0, sedeNoValida: 0, omitidos: 0 });
  assert.equal(vacio.tipo, 'ok'); assert.match(vacio.texto, /No había interesados nuevos sin responsable/);
  const todos = resumenReparto({ procesados: 3, asignados: 3, sinVendedorElegible: 0, sedeNoValida: 0, omitidos: 0 });
  assert.equal(todos.tipo, 'ok'); assert.match(todos.texto, /Se asignaron 3 interesados de 3/); assert.doesNotMatch(todos.texto, /pendiente/);
  const mixto = resumenReparto({ procesados: 4, asignados: 1, sinVendedorElegible: 2, sedeNoValida: 1, omitidos: 0 });
  assert.equal(mixto.tipo, 'aviso');
  assert.match(mixto.texto, /Se asignó 1 interesado de 4/);
  assert.match(mixto.texto, /Quedan 3 pendientes \(2 sin vendedor en su sede y 1 sin sede válida\)/);
  const uno = resumenReparto({ procesados: 1, asignados: 0, sinVendedorElegible: 1, sedeNoValida: 0, omitidos: 0 });
  assert.match(uno.texto, /Queda 1 pendiente \(1 sin vendedor en su sede\)/);
  const carrera = resumenReparto({ procesados: 2, asignados: 1, sinVendedorElegible: 0, sedeNoValida: 0, omitidos: 1 });
  assert.match(carrera.texto, /1 ya había sido asignado por otra persona/);
  assert.match(resumenReparto({ procesados: 0 }, { reintento: true }).texto, /^Se volvió a intentar el reparto/);
  assert.match(RESUMEN_DESACTIVADO.texto, /conservan su responsable/);
  assert.equal(resumenReparto(null).tipo, 'ok');
});

test('HU035 frontend: los errores se explican sin códigos técnicos', () => {
  const sinRuta = { status: 404, message: 'Esta función todavía no está disponible.', detalle: { sinRuta: true, endpoint: 'GET /api/leads/reparto/ausencia' } };
  assert.equal(servicioNoDisponible(sinRuta), true);
  assert.match(mensajeErrorReparto(sinRuta), /todavía no está disponible en el servidor/);
  assert.match(mensajeErrorReparto({ status: 403, message: 'No tienes permisos para gestionar el reparto de leads' }), /Solo la gerencia y la administración/);
  assert.match(mensajeErrorReparto({ status: 409, message: 'Conflicto' }), /Otra persona cambió el reparto/);
  assert.equal(mensajeErrorReparto({ status: 400, message: 'Revisa los datos enviados para el reparto' }), 'Revisa los datos enviados para el reparto');
  assert.match(mensajeErrorReparto({ status: 0, message: 'x' }), /No hay conexión/);
  assert.equal(servicioNoDisponible({ status: 404, message: 'El lead no existe' }), false);
});

test('HU035 frontend: el historial muestra el reparto automático en palabras de la empresa', () => {
  assert.equal(textoDetalleHistorial('Asignado a Cesar Martell. Motivo: Reparto automático HU-035'), 'Asignado a Cesar Martell por el reparto automático de ausencia.');
  assert.equal(textoDetalleHistorial('Asignado a Cesar Martell. Motivo: vacaciones'), 'Asignado a Cesar Martell. Motivo: vacaciones');
  assert.equal(textoDetalleHistorial('Reparto automático HU-035'), 'Reparto automático de ausencia');
  assert.equal(textoDetalleHistorial(''), '');
  assert.equal(textoDetalleHistorial(null), null);
});

test('HU035 frontend: un registro con el reparto activo se reconoce porque no trae primer contacto', () => {
  const enviado = '2026-12-02';
  assert.equal(registroRepartido({ codlea: '95', codusu: '6', fecprosle: '2026-12-02T15:00:00Z' }, enviado), null);
  assert.deepEqual(registroRepartido({ codlea: '95', codusu: '7', fecprosle: null }, enviado), { codusu: '7' });
  assert.deepEqual(registroRepartido({ codlea: '96', codusu: null, fecprosle: null }, enviado), { codusu: null });
  assert.deepEqual(registroRepartido({ codlea: '96', fecprosle: null }, enviado), { codusu: null });
  assert.equal(registroRepartido(null, enviado), null);
  assert.equal(registroRepartido({ codlea: '1', fecprosle: null }, ''), null);
});
