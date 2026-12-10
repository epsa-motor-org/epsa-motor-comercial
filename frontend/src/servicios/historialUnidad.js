// HU-020 · GET /api/unidades/:coduni/historial (Gerente, Administradora y Vendedor; el servidor valida sesión y rol)
// Filtros: categoria, limite (1 a 100) y offset. Devuelve { unidad, items, total, limite, offset }.
import { pedir } from "../lib/api";
import { TAMANO_PAGINA } from "../lib/historial";

export function historialUnidadApi(coduni, { categoria = "", offset = 0, limite = TAMANO_PAGINA } = {}) {
  const q = new URLSearchParams();
  if (categoria) q.set("categoria", categoria);
  q.set("limite", String(limite));
  q.set("offset", String(offset));
  return pedir(`/api/unidades/${coduni}/historial?${q.toString()}`).then((r) => ({
    unidad: r.data?.unidad || null,
    items: Array.isArray(r.data?.items) ? r.data.items : [],
    total: Number(r.data?.total) || 0,
    limite: Number(r.data?.limite) || limite,
    offset: Number(r.data?.offset) || 0,
  }));
}

// HU-032 · Dirección temporal (60 segundos) para abrir la guía adjunta de una entrega. El servidor vuelve a validar
// sesión, rol y, para el vendedor, que sea el responsable vigente de la venta.
export const urlGuiaEntregaApi = (codven) => pedir(`/api/ventas/${codven}/entrega/guia/url`).then((r) => r.data?.url || "");

export function mensajeGuia(e) {
  if (e?.status === 404) return "Esta entrega no tiene una guía adjunta.";
  if (e?.status === 403) return "Solo el responsable de la venta, el gerente o la administradora pueden abrir la guía.";
  if (e?.status === 401) return "Tu sesión venció. Vuelve a ingresar para abrir la guía.";
  if (e?.detalle?.sinRuta) return "La guía adjunta estará disponible cuando se publique la versión del servidor.";
  return e?.message ? `No se pudo abrir la guía: ${e.message}` : "No se pudo abrir la guía.";
}
