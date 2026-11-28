// HU-016 · Avances comerciales de un interesado (contrato de Michelle: seguimiento_registrar y seguimiento_listar).
// Lo usan Leads y Seguimiento con las mismas reglas; HU-017, HU-018 y HU-019 reutilizan este módulo.
// La base guarda el autor y la fecha y hora (Lima) desde la sesión: el panel nunca los envía.
import { limpiarTexto } from "./validar.js";

// Tipos de avance que se registran: valor que acepta la base y texto en pantalla
export const TIPOS_AVANCE = [
  { valor: "Llamada", texto: "Llamada" },
  { valor: "WhatsApp", texto: "WhatsApp" },
  { valor: "Visita", texto: "Visita en sede" },
  { valor: "Cotización enviada", texto: "Cotización enviada" },
];
export const TIPO_INICIAL = TIPOS_AVANCE[0].valor;
export const esTipoAvance = (t) => TIPOS_AVANCE.some((x) => x.valor === t);

// Nombre de cada tipo en el historial (los anteriores a HU-016 se siguen mostrando tal cual)
const TEXTO_TIPO = { Visita: "Visita en sede", Venta: "Venta concretada" };
export const textoTipo = (t) => TEXTO_TIPO[t] || t || "Contacto";

// Lo que registra el sistema (no es un avance con el interesado)
const DEL_SISTEMA = new Set(["Registro", "Registro manual", "Asignación", "Transferencia", "Cambio de estado", "Datos actualizados", "Nueva consulta web"]);
export const esAvance = (tipo) => Boolean(tipo) && !DEL_SISTEMA.has(tipo);

// Detalle: el mismo límite que la base (5 a 1000 caracteres, espacios repetidos cuentan como uno)
export const DETALLE_MIN = 5;
export const DETALLE_MAX = 1000;
// Se cuentan caracteres reales (un emoji es uno), igual que char_length en la base
export const largo = (texto) => Array.from(String(texto ?? "")).length;
export const largoDetalle = (texto) => largo(limpiarTexto(texto));
export function errorDetalle(texto, { opcional = false } = {}) {
  const d = limpiarTexto(texto);
  if (!d) return opcional ? "" : "Escribe qué pasó con el interesado.";
  if (largo(d) > DETALLE_MAX) return `Máximo ${DETALLE_MAX} caracteres.`;
  if (!opcional && (d.match(/[\p{L}\d]/gu) || []).length < DETALLE_MIN) return `Cuéntalo con al menos ${DETALLE_MIN} letras o números.`;
  return "";
}

// Datos que se envían a la base (sin autor ni fecha)
export function datosAvance({ codlea, tipo, detalle, estado = null, proximo = null }) {
  return { codlea, tipo, detalle: limpiarTexto(detalle), estado: estado || null, proximo: proximo || null };
}

// Si la respuesta del servidor se perdió, revisa si el avance ya quedó guardado antes de permitir otro intento
// (así un reintento no lo registra dos veces). «lista» es la respuesta de seguimiento_listar.
export function avanceGuardadoEn(lista, { codlea, tipo, detalle, desde }) {
  const lead = (Array.isArray(lista) ? lista : []).find((l) => String(l.codlea) === String(codlea));
  const texto = limpiarTexto(detalle);
  return Boolean(lead?.historial?.some((h) => h.tipo === tipo && limpiarTexto(h.detalle) === texto && Date.parse(h.fecha) >= desde - 120000));
}

// Respuesta del servidor que indica que el interesado cambió (ya no es tuyo o ya no existe): hay que actualizar la lista
export const interesadoDesactualizado = (e) => e?.status === 403 || e?.status === 404;
