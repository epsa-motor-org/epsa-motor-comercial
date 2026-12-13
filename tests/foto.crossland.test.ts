import test from 'node:test';
import assert from 'node:assert/strict';
import {
  URL_FOTO_CROSSLAND_ANCON,
  esUbicacionCrosslandAncon,
  fotosVisiblesUnidad,
  tieneTechoModificadoManualmente,
  usaFotoDefectoCrosslandAncon,
} from '../frontend/src/servicios/fotoDefectoUnidad.js';

const unidadFacturaCrossland = () => ({
  coduni: '101',
  ubicacion: { codubi: '4', nomubi: 'Crossland Ancón', tipubi: 'Almacen' },
  movimiento_activo: null,
  preparacion: {
    central: true,
    operativa: {
      armado: 'Pendiente',
      techo: { estado: 'Pendiente', codtte: null, configuracion: null, requiereInstalacion: null },
    },
    techo: { configuracion: '', avance: 'No requiere', proveedor: '', detalle: '' },
  },
  marcaTecho: '',
  colorTecho: '',
  detalleTecho: '',
});

test('Crossland Ancón: usa imagen por defecto para vehículos ingresados por factura y variantes de nombre', () => {
  const u = unidadFacturaCrossland();
  assert.equal(esUbicacionCrosslandAncon(u), true);
  assert.equal(esUbicacionCrosslandAncon({ ubicacion: { nomubi: 'Crosland Ancon' } }), true);
  assert.equal(usaFotoDefectoCrosslandAncon(u), true);

  const visibles = fotosVisiblesUnidad(u, []);
  assert.equal(visibles.length, 1);
  assert.equal(visibles[0].urlimguni, URL_FOTO_CROSSLAND_ANCON);
  assert.equal(visibles[0].esDefecto, true);

  // También mantiene la imagen por defecto si la configuración está en "Sin techo"
  // incluso cuando dettecuni conserva metadata heredada de SKU Crosland
  const sinTecho = {
    ...u,
    detalleTecho: 'SKU Crosland: B3-4TLPG250UG4V · Año fab: 2026 · Año mod: 2026',
    preparacion: {
      central: true,
      operativa: {
        armado: 'Pendiente',
        techo: { estado: 'No requiere', codtte: '1', configuracion: 'Sin techo', requiereInstalacion: false },
      },
      techo: {
        configuracion: 'Sin techo',
        avance: 'No requiere',
        proveedor: '',
        detalle: 'SKU Crosland: B3-4TLPG250UG4V · Año fab: 2026 · Año mod: 2026',
      },
    },
  };
  assert.equal(usaFotoDefectoCrosslandAncon(sinTecho), true);
});

test('Crossland Ancón: deja de mostrar imagen por defecto si cambia ubicación o entra en tránsito', () => {
  const trasladada = {
    ...unidadFacturaCrossland(),
    ubicacion: { codubi: '1', nomubi: 'Comas', tipubi: 'Sede' },
  };
  assert.equal(usaFotoDefectoCrosslandAncon(trasladada), false);
  assert.deepEqual(fotosVisiblesUnidad(trasladada, []), []);

  const enTransito = {
    ...unidadFacturaCrossland(),
    movimiento_activo: { estado: 'En transito', destino: { nomubi: 'Comas' } },
  };
  assert.equal(usaFotoDefectoCrosslandAncon(enTransito), false);
});

test('Crossland Ancón: deja de mostrar imagen por defecto si alguien cambia el techo o su estado manualmente', () => {
  const conTecho = {
    ...unidadFacturaCrossland(),
    preparacion: {
      central: true,
      operativa: {
        armado: 'Pendiente',
        techo: { estado: 'Pendiente', codtte: '2', configuracion: 'Lona', requiereInstalacion: true },
      },
      techo: { configuracion: 'Lona', avance: 'Pendiente', proveedor: '', detalle: '' },
    },
  };
  assert.equal(tieneTechoModificadoManualmente(conTecho), true);
  assert.equal(usaFotoDefectoCrosslandAncon(conTecho), false);

  const techoEnProceso = {
    ...unidadFacturaCrossland(),
    preparacion: {
      central: true,
      operativa: {
        armado: 'Pendiente',
        techo: { estado: 'En proceso', codtte: null, configuracion: null, requiereInstalacion: true },
      },
      techo: { configuracion: '', avance: 'En proceso', proveedor: '', detalle: '' },
    },
  };
  assert.equal(tieneTechoModificadoManualmente(techoEnProceso), true);
  assert.equal(usaFotoDefectoCrosslandAncon(techoEnProceso), false);

  const conColorTecho = { ...unidadFacturaCrossland(), colorTecho: 'Rojo' };
  assert.equal(usaFotoDefectoCrosslandAncon(conColorTecho), false);
});

test('Crossland Ancón: una foto real subida siempre tiene prioridad sobre la imagen por defecto', () => {
  const u = unidadFacturaCrossland();
  const real = [{ codimguni: 55, coduni: 101, urlimguni: 'https://example.com/moto.webp', ordimguni: 1 }];
  assert.deepEqual(fotosVisiblesUnidad(u, real), real);
});
