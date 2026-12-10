// HU-019 · Bandeja de seguimientos pendientes (reglas sin React)
// La bandeja la arma la base con hu019_seguimientos_pendientes (docs/HU-019.md): solo interesados abiertos, su
// clasificación por el día de Lima (Vencido, Para hoy, Próximo, Sin próximo contacto), el orden y los conteos.
// El vendedor recibe solo sus interesados; gerencia y administración, a todo el equipo o a un responsable.
// Aquí se traduce esa respuesta para la pantalla y se calcula lo mismo cuando la fila viene de seguimiento_listar
// (pestaña Cerrados y datos de etapa y color).
import { diaLima, hoyLocal } from "./validar.js";

// El próximo contacto es un día calendario de Lima (lead.fecprolea, «YYYY-MM-DD»), sin hora (HU-018)
export const diaProximo = (l) => diaLima(l?.proximoContacto ?? l?.proximo ?? "");

export const ETAPAS_ABIERTAS = ["Nuevo", "Contactado", "En seguimiento"];
export const esAbierto = (l) => ETAPAS_ABIERTAS.includes(l?.estlea);

// Clasificación que envía la base → identificador de la pantalla
const DESDE_API = { Vencido: "vencido", "Para hoy": "hoy", Próximo: "proximo", "Sin próximo contacto": "sinFecha" };
export const situacionDesdeApi = (c) => DESDE_API[c] || "";

export function situacion(l, hoy = hoyLocal()) {
  if (!esAbierto(l)) return "cerrado";
  const api = situacionDesdeApi(l?.clasificacion);
  if (api) return api;
  const dia = diaProximo(l);
  if (!dia) return "sinFecha";
  if (dia < hoy) return "vencido";
  return dia === hoy ? "hoy" : "proximo";
}

// Semáforo de la historia: rojo = vencido, ámbar = para hoy o sin fecha, verde = al día o venta concretada
export const ESTADOS_VISUALES = [
  { id: "vencido", texto: "Vencido", tono: "rojo", ayuda: "Su próximo contacto ya pasó" },
  { id: "hoy", texto: "Para hoy", tono: "ambar", ayuda: "Toca contactarlo hoy" },
  { id: "sinFecha", texto: "Sin fecha", tono: "ambar", ayuda: "Abierto sin próximo contacto" },
  { id: "proximo", texto: "Al día", tono: "verde", ayuda: "Su próximo contacto es más adelante" },
  { id: "Convertido", texto: "Venta concretada", tono: "verde", ayuda: "Ya compró" },
  { id: "Cerrado", texto: "Cerrado sin venta", tono: "gris", ayuda: "No compró" },
];
const VISUAL = Object.fromEntries(ESTADOS_VISUALES.map((e) => [e.id, e]));
export function estadoVisual(l, hoy = hoyLocal()) {
  const s = situacion(l, hoy);
  if (s !== "cerrado") return VISUAL[s];
  return VISUAL[l?.estlea] || VISUAL.Cerrado;
}

// Une la fila de la bandeja con los datos completos del mismo interesado (etapa, color, versión, historial).
// La clasificación y el próximo contacto se toman siempre de la bandeja.
export function unirConDetalle(items = [], detalle = []) {
  const porLead = new Map((detalle || []).map((d) => [String(d.codlea), d]));
  return (items || []).map((it) => {
    const d = porLead.get(String(it.codlea));
    return d ? { ...d, ...it, historial: d.historial?.length ? d.historial : it.historial } : it;
  });
}

// Orden para filas que no vienen de la bandeja (Cerrados): la actividad más reciente primero
const instante = (v) => { const t = Date.parse(v || ""); return Number.isNaN(t) ? 0 : t; };
const actividad = (l) => Math.max(instante(l?.historial?.[0]?.fecha), instante(l?.fecreglea));
export const ordenarPorActividad = (lista = []) => [...lista].sort((a, b) => actividad(b) - actividad(a) || Number(b.codlea) - Number(a.codlea));

// Respaldo si la base aún no tiene la bandeja (HU-019): mismo orden que hu019_seguimientos_pendientes.
// Vencidos (el más antiguo primero), para hoy (actividad más reciente primero), sin próximo contacto (actividad más
// antigua primero) y próximos (el más cercano primero).
const PRIORIDAD = { vencido: 1, hoy: 2, sinFecha: 3, proximo: 4 };
export function ordenarComoBandeja(lista = [], hoy = hoyLocal()) {
  const fila = (l) => ({ l, s: situacion(l, hoy), dia: diaProximo(l), act: actividad(l), cod: Number(l.codlea) });
  return lista.map(fila).sort((a, b) => {
    if (a.s !== b.s) return (PRIORIDAD[a.s] || 9) - (PRIORIDAD[b.s] || 9);
    if (a.s === "vencido" || a.s === "proximo") return a.dia.localeCompare(b.dia) || a.cod - b.cod;
    if (a.s === "hoy") return b.act - a.act || b.cod - a.cod;
    return a.act - b.act || a.cod - b.cod;
  }).map((x) => x.l);
}

// Conteos de la bandeja. Sin filtros coinciden con el «resumen» de la base; con filtro de etapa se recalculan
// sobre las mismas filas.
export function contar(lista = [], hoy = hoyLocal()) {
  const n = { pendientes: 0, vencido: 0, hoy: 0, proximo: 0, sinFecha: 0, cerrado: 0 };
  for (const l of lista) {
    const s = situacion(l, hoy);
    n[s] += 1;
    if (s !== "cerrado") n.pendientes += 1;
  }
  return n;
}
export const conteosDesdeResumen = (r) => (r ? {
  vencido: Number(r.vencidos) || 0, hoy: Number(r.paraHoy) || 0, proximo: Number(r.proximos) || 0,
  sinFecha: Number(r.sinProximoContacto) || 0, pendientes: Number(r.totalPendientes) || 0,
} : null);

// Vistas de la bandeja (pestañas)
export const VISTAS = [
  { id: "pendientes", texto: "Pendientes" },
  { id: "vencido", texto: "Vencidos", alerta: true },
  { id: "hoy", texto: "Para hoy", alerta: true },
  { id: "proximo", texto: "Próximos" },
  { id: "sinFecha", texto: "Sin fecha", alerta: true },
  { id: "cerrado", texto: "Cerrados" },
];
export const enVista = (l, vista, hoy = hoyLocal()) => {
  const s = situacion(l, hoy);
  return vista === "pendientes" ? s !== "cerrado" : s === vista;
};
