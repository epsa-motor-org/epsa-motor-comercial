import { test } from 'node:test';
import assert from 'node:assert/strict';

import * as H from '../frontend/src/lib/historial.js';
import { cuerpoEntrega, erroresEntrega } from '../frontend/src/servicios/entregaCentral.js';

const ev = (tipo: string, detalle: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  id: `${tipo}-1`, tipo, categoria: 'Comercial', resumen: tipo, fecha: '2026-12-09', hora: '14:05:33',
  fechaHora: '2026-12-09T14:05:33-05:00', zonaHoraria: 'America/Lima', detalle, autor: null, referencias: null, ...extra
});

test('HU020 frontend: la fecha del evento se muestra tal como la da el servidor, sin hora si solo guarda el día', () => {
  assert.equal(H.fechaEvento(ev('VENTA_REGISTRADA')), '9 dic 2026, 14:05');
  assert.equal(H.fechaEvento(ev('ENTREGA_REGISTRADA', {}, { hora: null, fechaHora: null, zonaHoraria: 'Solo fecha' })), '9 dic 2026');
  assert.equal(H.fechaEvento(ev('MOVIMIENTO_INICIADO', {}, { zonaHoraria: 'No especificada', fecha: '2026-01-01', hora: '00:00:00' })), '1 ene 2026, 00:00');
  assert.equal(H.fechaEvento({ fecha: '' }), '');
});

test('HU020 frontend: cada tipo de evento muestra sus datos y la corrección del vendedor queda neutra', () => {
  assert.deepEqual(H.detalleEvento(ev('VENTA_REGISTRADA', { codven: '7', estado: 'Registrada', importe: 18335, descuento: 0, saldo: 16335 })),
    ['Venta N.º 7 · registrada', 'Total S/ 18,335.00 · saldo S/ 16,335.00']);
  assert.deepEqual(H.detalleEvento(ev('PAGO_REGISTRADO', { codven: '7', numero: 1, monto: 2000, medioPago: 'Efectivo' })), ['S/ 2,000.00 en Efectivo · pago N.º 1 · venta N.º 7']);
  assert.deepEqual(H.detalleEvento(ev('PREPARACION_ARMADO_ACTUALIZADA', { etapa: 'Armado', estadoAnterior: 'Pendiente', estadoNuevo: 'Terminado' })), ['Armado: pendiente → terminado']);
  assert.deepEqual(H.detalleEvento(ev('MOVIMIENTO_INICIADO', { origen: 'Almacén Ancón', destino: 'Comas', estado: 'En transito' })), ['De Almacén Ancón a Comas · estado en transito']);
  assert.deepEqual(H.detalleEvento(ev('CORRECCION_RELACION', {})), []);
  assert.deepEqual(H.detalleEvento(ev('CORRECCION_RELACION', { codven: '3', tipo: 'Individual', motivo: 'Error al digitar',
    compradorAnterior: { nombre: 'Ana Pérez' }, compradorNuevo: { nombre: 'Luis Rojas' }, unidadAnterior: '9', unidadNueva: '7' })),
  ['Venta N.º 3 · individual', 'Comprador: Ana Pérez → Luis Rojas', 'Moto N.º 9 → N.º 7', 'Motivo: Error al digitar']);
  assert.deepEqual(H.detalleEvento(ev('TIPO_NUEVO', { x: 1 })), []);
});

test('HU020 frontend: la guía de la entrega distingue referencia, archivo y entregas antiguas sin archivo', () => {
  assert.deepEqual(H.guiaEvento(ev('ENTREGA_REGISTRADA', { codven: '5', referenciaGuia: 'GR-F001-1', tieneGuiaAdjunta: true })), { referencia: 'GR-F001-1', adjunta: true, codven: '5' });
  assert.deepEqual(H.guiaEvento(ev('ENTREGA_REGISTRADA', { codven: '6', referenciaGuia: 'GR-2', tieneGuiaAdjunta: false })), { referencia: 'GR-2', adjunta: false, codven: '6' });
  assert.equal(H.guiaEvento(ev('VENTA_REGISTRADA')), null);
});

test('HU020 frontend: cargar más no repite eventos y los errores se explican', () => {
  assert.deepEqual(H.juntarPaginas([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]).map((e) => e.id), ['a', 'b', 'c']);
  assert.match(H.mensajeHistorial({ status: 403 }), /permiso/);
  assert.match(H.mensajeHistorial({ status: 404 }), /No se encontró/);
  assert.match(H.mensajeHistorial({ status: 401 }), /sesión/);
  assert.match(H.mensajeHistorial({ detalle: { sinRuta: true } }), /publique/);
});

test('HU020 frontend: la guía adjunta solo acepta PDF o imagen de hasta 5 MB', () => {
  const archivo = (type: string, size: number) => ({ type, size, name: 'guia' });
  assert.equal(H.errorArchivoGuia(null), '');
  for (const t of ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']) assert.equal(H.errorArchivoGuia(archivo(t, 1000)), '', t);
  assert.equal(H.errorArchivoGuia(archivo('application/pdf', 5242880)), '');
  assert.match(H.errorArchivoGuia(archivo('application/pdf', 5242881)), /5 MB/);
  assert.match(H.errorArchivoGuia(archivo('text/plain', 10)), /PDF o una imagen/);
  assert.match(H.errorArchivoGuia(archivo('application/x-msdownload', 10)), /PDF o una imagen/);
  assert.match(H.errorArchivoGuia(archivo('image/png', 0)), /vacío/);
});

test('HU020 frontend: con documentos pendientes basta la referencia o el archivo de la guía', () => {
  const base = { fecha: '2026-12-09', receptor: 'Ana Pérez', documentosPendientes: true, observacionDocumentos: 'Tarjeta y placa', referenciaGuia: '', guia: null, observacion: '' };
  const pdf = { type: 'application/pdf', size: 2000, name: 'guia.pdf' };
  assert.ok(erroresEntrega(base, { hoy: '2026-12-09' }).referenciaGuia);
  assert.equal(erroresEntrega({ ...base, guia: pdf }, { hoy: '2026-12-09' }).referenciaGuia, undefined);
  assert.equal(erroresEntrega({ ...base, referenciaGuia: 'GR-1' }, { hoy: '2026-12-09' }).referenciaGuia, undefined);
  assert.ok(erroresEntrega({ ...base, guia: { ...pdf, type: 'text/plain' } }, { hoy: '2026-12-09' }).guia);
  // Sin documentos pendientes la guía es opcional, y si se escribe se envía
  const sin = { ...base, documentosPendientes: false, observacionDocumentos: '' };
  assert.deepEqual(erroresEntrega(sin, { hoy: '2026-12-09' }), {});
  const venta = { coduni: '3', comprador: { codcli: '8' } };
  const estado = { modalidadAcordada: 'Armada' };
  assert.equal(cuerpoEntrega({ ...sin, referenciaGuia: ' GR-9 ' }, venta, estado).referenciaGuia, 'GR-9');
  assert.equal('referenciaGuia' in cuerpoEntrega(sin, venta, estado), false);
  assert.deepEqual(cuerpoEntrega({ ...base, guia: pdf }, venta, estado), {
    coduni: 3, codcli: 8, modalidad: 'Armada', fecha: '2026-12-09', receptor: 'Ana Pérez', documentosPendientes: true, observacionDocumentos: 'Tarjeta y placa'
  });
});
