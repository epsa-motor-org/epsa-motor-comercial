// HU-017 · Reglas del panel para etapas del interesado, venta vinculada, color por catálogo y efectivo (docs/HU-017.md).
// El servidor vuelve a validar todo; aquí solo se avisa antes de enviar y se traducen sus respuestas.

// ---------------------------------------------------------------------------------------------
// Etapas: «Convertido» es solo «Venta concretada» y nunca se elige a mano
// ---------------------------------------------------------------------------------------------
export const ETAPAS_MANUALES = ["Nuevo", "Contactado", "En seguimiento", "Cerrado"];
export const MAX_MOTIVO_ETAPA = 1000;
const limpio = (t) => String(t ?? "").replace(/\s+/g, " ").trim();

// Cerrar o reabrir (salir de Cerrado) exige motivo
export const requiereMotivo = (actual, nueva) => Boolean(nueva) && nueva !== actual && (nueva === "Cerrado" || actual === "Cerrado");

// Etapas a las que se puede pasar desde la actual
export const etapasDestino = (actual) => (actual === "Convertido" ? [] : ETAPAS_MANUALES.filter((e) => e !== actual));

export function errorCambioEtapa({ actual, nueva, motivo }) {
  const e = {};
  if (!ETAPAS_MANUALES.includes(nueva) || nueva === actual) e.etapa = "Elige la nueva etapa.";
  const m = limpio(motivo);
  if (requiereMotivo(actual, nueva) && !m) e.motivo = nueva === "Cerrado" ? "Escribe por qué se cierra sin venta." : "Escribe por qué se reabre.";
  else if ([...m].length > MAX_MOTIVO_ETAPA) e.motivo = `El motivo admite hasta ${MAX_MOTIVO_ETAPA} caracteres.`;
  return e;
}

// Código de negocio que envía la base (PT730…PT742) dentro del error
export const codigoError = (err) => err?.detalle?.code || err?.detalle?.codigo || "";

export function mensajeEtapa(err) {
  switch (codigoError(err)) {
    case "PT733": return "Este interesado tiene una venta vigente: queda como «Venta concretada». Para cambiarlo, cancela o corrige esa venta desde su ficha.";
    case "PT734": return "Otra persona cambió la etapa hace un momento. Se actualizó la lista: revisa la etapa actual y vuelve a intentarlo.";
    case "PT731": return "Este interesado ya no está a tu cargo o tu perfil no puede cambiar su etapa.";
    case "PT732": return "No se encontró el interesado. Actualiza la lista.";
    case "PT738": return "La venta concretada se registra con «Registrar venta», no como avance.";
    case "PT730": return err?.message || "Revisa la etapa y el motivo.";
    default: return "";
  }
}
// Respuestas que obligan a recargar la lista antes de otro intento
export const etapaDesactualizada = (err) => ["PT733", "PT734", "PT731", "PT732"].includes(codigoError(err));

// ---------------------------------------------------------------------------------------------
// Venta vinculada: precarga solo con datos estructurados del interesado
// ---------------------------------------------------------------------------------------------
// La consulta web guarda su contexto con un formato fijo («Techo … · Financiamiento · Total referencial …»).
// Solo se propone la modalidad si una parte coincide exactamente; si no, se deja para que la elija el vendedor.
export function modalidadDeConsulta(obs) {
  const partes = String(obs || "").split(/\s·\s|\n/).map(limpio);
  const fin = partes.includes("Financiamiento");
  const contado = partes.includes("Pago al contado");
  if (fin === contado) return "";
  return fin ? "Crédito" : "Contado";
}

const sinTildes = (t) => limpio(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Techo que eligió en la consulta web (HU-011 guarda «Sin techo», «Techo por definir» o «Techo <tipo> (+S/ …)» en la
// misma línea que la forma de pago). Devuelve { decision: "sin" | "por-definir" | "con", nombre } o null si no lo dijo.
export function techoDeConsulta(obs) {
  const partes = String(obs || "").split(/\s·\s|\n/).map(limpio);
  if (partes.some((p) => /^sin techo$/i.test(p))) return { decision: "sin", nombre: "" };
  if (partes.some((p) => /^techo por definir$/i.test(p))) return { decision: "por-definir", nombre: "" };
  const con = partes.find((p) => /^techo\s+.+\(\+\s*S\/\s*[\d.,]+\)$/i.test(p));
  if (con) return { decision: "con", nombre: limpio(con.replace(/^techo\s+/i, "").replace(/\s*\(\+\s*S\/.*$/, "")) };
  return null;
}

// Preferencia de techo vigente del interesado: prioriza los campos estructurados del CRM
// (techoPreferencia) y usa como respaldo la consulta web guardada en obslea.
export function techoEfectivoLead(lead) {
  const pref = lead?.techoPreferencia;
  if (pref?.decision) {
    return {
      decision: pref.decision, // "Con techo" | "Sin techo" | "Por definir"
      codtte: pref.codtte ? String(pref.codtte) : "",
      nombre: pref.nombre || "",
      color: pref.color || "",
      desdeCrm: true,
    };
  }
  const web = techoDeConsulta(lead?.obslea);
  if (!web) return null;
  if (web.decision === "sin") return { decision: "Sin techo", codtte: "", nombre: "", color: "", desdeCrm: false };
  if (web.decision === "por-definir") return { decision: "Por definir", codtte: "", nombre: "", color: "", desdeCrm: false };
  return { decision: "Con techo", codtte: "", nombre: web.nombre || "", color: "", desdeCrm: false };
}

export function textoTechoLead(techo) {
  if (!techo?.decision) return "";
  if (techo.decision === "Sin techo") return "Sin techo";
  if (techo.decision === "Por definir") return "Techo por definir";
  const base = techo.nombre || "Con techo";
  return techo.color ? `${base} · ${techo.color}` : base;
}
export const mismoTexto = (a, b) => Boolean(limpio(a)) && sinTildes(a) === sinTildes(b);

// Diferencias entre lo que pidió el interesado y la moto elegida (no bloquean: el cliente puede cambiar)
export function diferenciasPreferencia(lead, unidad) {
  if (!lead || !unidad) return [];
  const d = [];
  if (lead.codmod && unidad.codmod && String(lead.codmod) !== String(unidad.codmod)) d.push({ campo: "modelo", pidio: lead.nommod || "otro modelo", moto: unidad.nommod || "" });
  const color = lead.colorPreferencia?.estado === "Por definir" ? "" : lead.colorPreferencia?.nombre || lead.collea || "";
  if (color && sinTildes(color) !== "por definir" && unidad.coluni && !mismoTexto(color, unidad.coluni)) d.push({ campo: "color", pidio: color, moto: unidad.coluni });
  return d;
}

// Mensaje de los rechazos propios del vínculo
export function mensajeVinculo(err) {
  const m = String(err?.message || "");
  if (/vinculado a otro comprador/i.test(m)) return "Ese interesado ya está vinculado a otro comprador. Quita el vínculo y registra la venta sin interesado, o elige al comprador correcto.";
  if (/lead/i.test(m) && err?.status === 404) return "No se encontró el interesado elegido. Quita el vínculo o vuelve a buscarlo.";
  if (/responsable vigente del lead|lead que tiene asignado/i.test(m)) return "Ese interesado ya no está a tu cargo. Quita el vínculo o pide que te lo asignen en Leads.";
  if (/Idempotency-Key ya fue usada con otra relación/i.test(m)) return "Este envío ya se usó con otro interesado. Vuelve a abrir «Registrar venta» para empezar uno nuevo.";
  return "";
}
export const esErrorVinculo = (err) => Boolean(mensajeVinculo(err));

// ---------------------------------------------------------------------------------------------
// Color por catálogo del modelo (colormodelo) + «Por definir»
// ---------------------------------------------------------------------------------------------
export const POR_DEFINIR = "Por definir";
export const VALOR_POR_DEFINIR = "por-definir";
// Valor del desplegable a partir de lo guardado (un histórico de texto libre no se preselecciona)
export function valorColor(pref) {
  if (!pref) return "";
  if (pref.estado === "Catalogado" && pref.codcmo) return String(pref.codcmo);
  if (pref.estado === "Por definir") return VALOR_POR_DEFINIR;
  return "";
}
export const datosColor = (valor) => (valor === VALOR_POR_DEFINIR ? { codcmo: null, porDefinir: true } : valor ? { codcmo: Number(valor), porDefinir: false } : null);
export const esHistorico = (pref) => pref?.estado === "Historico";
export function textoColor(pref, respaldo = "") {
  if (!pref) return respaldo || "Color no registrado";
  if (pref.estado === "Por definir") return "Color por definir";
  if (pref.estado === "No registrado") return "Color no registrado";
  return pref.nombre || respaldo || "Color no registrado";
}
export const coloresDe = (form, codmod) => (form?.modelos || []).find((m) => String(m.codmod) === String(codmod))?.colores || [];

// ---------------------------------------------------------------------------------------------
// Bancarización: el efectivo acumulado de una operación no supera S/ 2,000.00 (escenario 18)
// ---------------------------------------------------------------------------------------------
export const TOPE_EFECTIVO = 2000;
export const MEDIOS_BANCARIZADOS = ["Transferencia", "Depósito"];
export const esBancarizado = (m) => MEDIOS_BANCARIZADOS.includes(m);
const centimos = (n) => Math.round((Number(n) || 0) * 100);
export const sumaEfectivo = (pagos, { medio = "medio", monto = "monto" } = {}) =>
  (pagos || []).reduce((a, p) => a + (p?.[medio] === "Efectivo" ? centimos(typeof p[monto] === "string" ? String(p[monto]).replace(",", ".") : p[monto]) : 0), 0) / 100;
export const superaTope = (total) => centimos(total) > centimos(TOPE_EFECTIVO);
export function textoTope(total, { previo = 0 } = {}) {
  const f = (n) => `S/ ${(Number(n) || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `El efectivo de esta operación sumaría ${f(total)}${previo > 0 ? ` (ya hay ${f(previo)} en efectivo)` : ""}. El máximo en efectivo es S/ 2,000.00: registra el resto por transferencia o depósito.`;
}
export const esErrorEfectivo = (err) => codigoError(err) === "PT741" || /efectivo acumulado/i.test(String(err?.message || ""));
