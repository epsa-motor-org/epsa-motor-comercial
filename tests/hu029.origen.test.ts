import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ORIGENES_CANONICOS,
  SIN_ORIGEN,
  normalizarNombreOrigen,
  origenHomologadoLead,
  etiquetaCanalOrigen,
  analizarLeadsPorOrigen,
} from '../frontend/src/lib/origenLeads.js';
import { validarLeadManual } from '../src/utils/lead.validacion';

test('HU-029 Escenario 1: homologa Web, Formulario web, Página web y Web de EPSA en una sola categoría Web', () => {
  for (const variante of ['Web', 'web', 'Formulario web', 'FORMULARIO WEB', 'Página web', 'Sitio web', 'Web de EPSA', 'Consulta web']) {
    assert.equal(normalizarNombreOrigen(variante), 'Web', `Falló normalizar variante: ${variante}`);
  }
  assert.equal(normalizarNombreOrigen('Visita a sede'), 'Presencial');
  assert.equal(normalizarNombreOrigen('wsp'), 'WhatsApp');
  assert.equal(normalizarNombreOrigen('tik tok'), 'TikTok');
  assert.equal(normalizarNombreOrigen('fb'), 'Facebook');

  const leads = [
    { codlea: '1', canlea: 'Web', orilea: 'Web', estlea: 'Nuevo', fecreglea: '2026-12-01T15:00:00Z' },
    { codlea: '2', canlea: 'Formulario web', orilea: 'Web', estlea: 'Contactado', fecreglea: '2026-12-01T16:00:00Z' },
    { codlea: '3', canlea: 'Formulario web', orilea: null, estlea: 'En seguimiento', fecreglea: '2026-12-02T10:00:00Z' },
    { codlea: '4', canlea: 'WhatsApp', orilea: null, estlea: 'Nuevo', fecreglea: '2026-12-02T11:00:00Z' },
    { codlea: '5', canlea: 'WhatsApp', orilea: 'Facebook', estlea: 'Contactado', fecreglea: '2026-12-02T12:00:00Z' },
    { codlea: '6', canlea: 'Presencial', orilea: null, estlea: 'Cerrado', fecreglea: '2026-12-02T13:00:00Z' },
  ];

  const r = analizarLeadsPorOrigen(leads, { desde: '2026-12-01', hasta: '2026-12-31' });
  assert.equal(r.totalLeads, 6);
  // Sin duplicación de Web / Formulario web
  const nombres = r.filas.map((f) => f.etiqueta);
  assert.ok(nombres.includes('Web'));
  assert.ok(!nombres.includes('Formulario web'));
  // Suma por orígenes coincide exactamente con el total del periodo
  const suma = r.filas.reduce((acc, f) => acc + f.cantidad, 0);
  assert.equal(suma, r.totalLeads);
  const filaWeb = r.filas.find((f) => f.id === 'Web');
  assert.equal(filaWeb?.cantidad, 3);
  assert.equal(filaWeb?.porcentaje, 50);
  // Lead que ingresó por WhatsApp desde anuncio Facebook se atribuye a Facebook
  assert.equal(r.filas.find((f) => f.id === 'Facebook')?.cantidad, 1);
  assert.equal(r.filas.find((f) => f.id === 'WhatsApp')?.cantidad, 1);
  assert.equal(r.filas.find((f) => f.id === 'Presencial')?.cantidad, 1);
});

test('HU-029 Escenario 2: filtra por periodo y calcula distribución y conversión real a venta vigente', () => {
  const leads = [
    // Fuera del periodo (noviembre)
    { codlea: '10', canlea: 'Web', orilea: 'Web', estlea: 'Convertido', tellea: '999000001', fecreglea: '2026-11-15T15:00:00Z' },
    // Dentro del periodo (diciembre)
    { codlea: '11', canlea: 'Web', orilea: 'Web', estlea: 'Convertido', tellea: '999000011', fecreglea: '2026-12-01T15:00:00Z' },
    { codlea: '12', canlea: 'Formulario web', orilea: 'Web', estlea: 'Contactado', tellea: '999000012', fecreglea: '2026-12-02T15:00:00Z' },
    { codlea: '13', canlea: 'WhatsApp', orilea: null, estlea: 'En seguimiento', tellea: '999000013', fecreglea: '2026-12-02T16:00:00Z' },
    { codlea: '14', canlea: 'WhatsApp', orilea: null, estlea: 'Nuevo', tellea: '999000014', fecreglea: '2026-12-03T16:00:00Z' },
    { codlea: '15', canlea: 'TikTok', orilea: 'TikTok', estlea: 'Cerrado', tellea: '999000015', fecreglea: '2026-12-03T17:00:00Z' },
  ];

  const ventas = [
    // Venta vigente vinculada por celular al lead 13 (WhatsApp)
    { codven: '501', fecha: '2026-12-03', estado: 'Vigente', comprador: { codcli: '80', celular: '999000013' } },
    // Venta cancelada para el lead 14: NO debe contar como conversión vigente
    { codven: '502', fecha: '2026-12-03', estado: 'Cancelada', comprador: { codcli: '81', celular: '999000014' } },
  ];

  const dic = analizarLeadsPorOrigen(leads, { ventas, desde: '2026-12-01', hasta: '2026-12-31' });
  assert.equal(dic.totalLeads, 5);
  assert.equal(dic.totalConvertidos, 2); // lead 11 (Convertido) + lead 13 (venta vigente)
  assert.equal(dic.tasaConversionGlobal, 40);

  const web = dic.filas.find((f) => f.id === 'Web');
  assert.equal(web?.cantidad, 2);
  assert.equal(web?.porcentaje, 40);
  assert.equal(web?.convertidos, 1);
  assert.equal(web?.tasaConversion, 50);

  const wa = dic.filas.find((f) => f.id === 'WhatsApp');
  assert.equal(wa?.cantidad, 2);
  assert.equal(wa?.convertidos, 1); // Solo el 13, no el 14 cancelado
  assert.equal(wa?.tasaConversion, 50);

  const tt = dic.filas.find((f) => f.id === 'TikTok');
  assert.equal(tt?.cantidad, 1);
  assert.equal(tt?.porcentaje, 20);
  assert.equal(tt?.convertidos, 0);
  assert.equal(tt?.tasaConversion, 0);
});

test('HU-029 Escenario 3: nueva consulta web HU-011 y registro manual homologan a Web', () => {
  const base = [
    { codlea: '20', canlea: 'Formulario web', orilea: 'Web', estlea: 'Nuevo', fecreglea: '2026-12-03T14:00:00Z' },
  ];
  const antes = analizarLeadsPorOrigen(base);
  assert.equal(antes.filas.find((f) => f.id === 'Web')?.cantidad, 1);

  // Llega nueva consulta desde catálogo público HU-011 (canlea='Web', orilea='Web')
  const nuevaConsultaWeb = {
    codlea: '21', canlea: 'Web', orilea: 'Web', estlea: 'Nuevo', fecreglea: '2026-12-03T15:00:00Z',
  };
  const despues = analizarLeadsPorOrigen([...base, nuevaConsultaWeb]);
  assert.equal(despues.totalLeads, 2);
  assert.equal(despues.filas.length, 1);
  assert.equal(despues.filas[0].id, 'Web');
  assert.equal(despues.filas[0].cantidad, 2);

  // Validación backend homologa "Formulario web" -> canlea='Web', orilea='Web'
  const futuro = new Date(Date.now() + 3600_000).toISOString();
  const validado = validarLeadManual({
    nomlea: 'Cliente Web Manual',
    tellea: '987654321',
    codmod: '5',
    canlea: 'Formulario web',
    codusu: '5',
    estlea: 'Nuevo',
    fecprosle: futuro,
  });
  assert.equal(validado.p_canlea, 'Web');
  assert.equal(validado.p_orilea, 'Web');
});

test('HU-029: etiquetas de visualización y casos límite sin origen', () => {
  assert.equal(origenHomologadoLead({ canlea: '', orilea: null }), SIN_ORIGEN);
  assert.deepEqual(etiquetaCanalOrigen({ canlea: 'Formulario web', orilea: 'Web' }), { origen: 'Web', secundario: '' });
  assert.deepEqual(etiquetaCanalOrigen({ canlea: 'WhatsApp', orilea: 'Facebook' }), { origen: 'Facebook', secundario: 'Vía WhatsApp' });
  assert.ok(ORIGENES_CANONICOS.includes('Web'));
  assert.ok(!ORIGENES_CANONICOS.includes('Formulario web'));
});
