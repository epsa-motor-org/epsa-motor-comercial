// HU-018 · Próximo contacto (contrato de Michelle, docs/HU-018.md)
// · Es un día calendario de Lima («YYYY-MM-DD»), sin hora: lead.fecprolea, con su versión versionprolea.
// · Se programa o reprograma con hu018_programar_proximo_contacto(codlea, fecha, versión): hoy o después, solo en
//   interesados abiertos. Si otra persona lo cambió antes, la base rechaza la versión vieja (PT754).
// · Al registrar un avance, una fecha vacía deja el compromiso como estaba (no lo borra). Al cerrar el interesado o
//   concretar la venta, la base quita la fecha y deja el antecedente en el historial.
import { hoyLocal } from "./validar.js";
import { diaProximo, esAbierto } from "./seguimiento.js";

const esDia = (t) => /^\d{4}-\d{2}-\d{2}$/.test(String(t || ""));

// Compromiso vigente del interesado: solo en abiertos y con fecha
export function compromisoDe(lead, hoy = hoyLocal()) {
  if (!esAbierto(lead)) return null;
  const fecha = diaProximo(lead);
  if (!fecha) return null;
  return { fecha, vencido: fecha < hoy, hoy: fecha === hoy };
}

// Validación del día elegido. requerido: al programar o reprogramar (en el avance es opcional)
export function errorProximo({ fecha, requerido = false, cierra = false, hoy = hoyLocal() }) {
  if (cierra) return "";
  if (!fecha) return requerido ? "Elige el día del próximo contacto." : "";
  if (!esDia(fecha)) return "Elige una fecha válida.";
  if (fecha < hoy) return "La fecha no puede ser anterior a hoy.";
  return "";
}

// El avance (HU-016) recibe un instante: se envía el mediodía de Lima de ese día y la base guarda el día de Lima
export const instanteDeDia = (fecha) => (esDia(fecha) ? new Date(`${fecha}T12:00:00-05:00`).toISOString() : null);

// «vie 5 dic»
export function textoDia(fecha) {
  if (!esDia(fecha)) return "";
  const [a, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d, 12)).toLocaleDateString("es-PE", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).replace(/[.,]/g, "");
}
export function textoCompromiso(c) {
  if (!c) return "";
  if (c.vencido) return `Tenía contacto el ${textoDia(c.fecha)}: ya pasó, elige el nuevo día.`;
  return c.hoy ? "Contacto programado para hoy." : `Contacto programado: ${textoDia(c.fecha)}.`;
}

// Respuestas de la base (PT750…PT754)
const codigo = (err) => err?.detalle?.code || err?.detalle?.codigo || "";
export function mensajeProximo(err) {
  switch (codigo(err)) {
    case "PT750": return "La fecha debe ser hoy o un día posterior.";
    case "PT751": return "Este interesado ya no está a tu cargo o tu perfil no puede programar su contacto.";
    case "PT752": return "No se encontró el interesado. Actualiza la lista.";
    case "PT753": return "El interesado está cerrado o ya compró: no lleva próximo contacto.";
    case "PT754": return "Otra persona cambió el próximo contacto hace un momento. Se actualizó la lista: revisa la fecha actual y vuelve a intentarlo.";
    default: return "";
  }
}
// Respuestas que obligan a recargar antes de otro intento
export const proximoDesactualizado = (err) => ["PT751", "PT752", "PT753", "PT754"].includes(codigo(err));
