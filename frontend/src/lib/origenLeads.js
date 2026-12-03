// HU-029 / EMT-34 · Homologación de canales de origen y análisis de leads por periodo y conversión a venta vigente.
// Módulo puro (sin React) reutilizado por Resumen, Leads y pruebas unitarias.

export const ORIGENES_CANONICOS = [
  "Web",
  "WhatsApp",
  "Facebook",
  "TikTok",
  "Presencial",
  "Llamada",
  "Referido",
];

export const SIN_ORIGEN = "Sin origen";

const ESTADOS_ABIERTOS = new Set(["Nuevo", "Contactado", "En seguimiento", "Cotizado"]);
const ESTADOS_CONVERTIDOS = new Set(["Convertido", "Cerrado ganado"]);
const ESTADOS_CERRADOS_SIN_VENTA = new Set(["Cerrado", "Perdido"]);

const ALIAS_ORIGEN = new Map([
  // Unificación explícita de canales Web (HU-011 + históricos + formulario manual)
  ["web", "Web"],
  ["formulario web", "Web"],
  ["form web", "Web"],
  ["web de epsa", "Web"],
  ["web epsa", "Web"],
  ["pagina web", "Web"],
  ["sitio web", "Web"],
  ["portal web", "Web"],
  ["catalogo web", "Web"],
  ["cotizacion web", "Web"],
  ["consulta web", "Web"],
  // WhatsApp
  ["whatsapp", "WhatsApp"],
  ["wsp", "WhatsApp"],
  ["wa", "WhatsApp"],
  // Redes sociales
  ["facebook", "Facebook"],
  ["fb", "Facebook"],
  ["tiktok", "TikTok"],
  ["tik tok", "TikTok"],
  // Presencial / sede
  ["presencial", "Presencial"],
  ["visita a sede", "Presencial"],
  ["visita sede", "Presencial"],
  ["tienda", "Presencial"],
  ["local", "Presencial"],
  ["showroom", "Presencial"],
  // Otros canales comerciales
  ["llamada", "Llamada"],
  ["telefono", "Llamada"],
  ["referido", "Referido"],
  ["recomendado", "Referido"],
  ["referencia", "Referido"],
]);

function limpiarClave(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function redondear1(n) {
  return Math.round(Number(n || 0) * 10) / 10;
}

export function diaLimaIso(valor) {
  if (!valor) return "";
  const texto = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;
  const dt = new Date(texto);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

export function telefonoNormalizado(valor) {
  const digitos = String(valor || "").replace(/\D/g, "");
  if (digitos.length < 7) return "";
  return digitos.length > 9 ? digitos.slice(-9) : digitos;
}

export function normalizarNombreOrigen(valor) {
  const clave = limpiarClave(valor);
  if (!clave) return "";
  if (ALIAS_ORIGEN.has(clave)) return ALIAS_ORIGEN.get(clave);
  const limpio = String(valor || "").trim().replace(/\s+/g, " ");
  return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

/**
 * Devuelve la categoría comercial homologada del lead.
 * Prioriza el origen comercial (`orilea` / `origen`) cuando existe (ej. lead que entra por WhatsApp desde Facebook)
 * y consolida cualquier variante web («Web», «Formulario web», «Web de EPSA», etc.) bajo «Web».
 */
export function origenHomologadoLead(lead) {
  if (!lead || typeof lead !== "object") return SIN_ORIGEN;
  const origen = normalizarNombreOrigen(lead.orilea ?? lead.origen);
  const canal = normalizarNombreOrigen(lead.canlea ?? lead.canal);
  if (origen === "Web" || canal === "Web") return "Web";
  if (origen) return origen;
  if (canal) return canal;
  return SIN_ORIGEN;
}

/**
 * Etiqueta principal + detalle secundario para mostrar en la tabla de Leads sin duplicar «Formulario web / Origen: Web».
 */
export function etiquetaCanalOrigen(lead) {
  const origen = origenHomologadoLead(lead);
  const canal = normalizarNombreOrigen(lead?.canlea ?? lead?.canal);
  const secundario = canal && canal !== origen && origen !== SIN_ORIGEN ? `Vía ${canal}` : "";
  return { origen, secundario };
}

function indiceVentasVigentes(ventas = [], diaDe = diaLimaIso) {
  const vigentes = (ventas || []).filter((v) => v && v.estado !== "Cancelada");
  const porCliente = new Map();
  const porTelefono = new Map();
  for (const v of vigentes) {
    const fecha = diaDe(v.fecha || v.creado || v.fecven);
    const codcli = v.comprador?.codcli ?? v.codcli ?? null;
    if (codcli != null && String(codcli).trim() !== "") {
      const k = String(codcli);
      const lista = porCliente.get(k) || [];
      lista.push(fecha);
      porCliente.set(k, lista);
    }
    const tel = telefonoNormalizado(v.comprador?.celular ?? v.celular ?? v.telcli);
    if (tel) {
      const lista = porTelefono.get(tel) || [];
      lista.push(fecha);
      porTelefono.set(tel, lista);
    }
  }
  return { porCliente, porTelefono };
}

export function leadConvertidoAVenta(lead, ventasIndex, diaDe = diaLimaIso) {
  if (!lead) return false;
  const estado = String(lead.estlea ?? lead.estado ?? "").trim();
  if (ESTADOS_CONVERTIDOS.has(estado)) return true;
  if (!ventasIndex) return false;

  const fechaLead = diaDe(lead.fecreglea ?? lead.fecha);
  const codcli = lead.codcli != null ? String(lead.codcli) : "";
  if (codcli && ventasIndex.porCliente.has(codcli)) {
    const fechas = ventasIndex.porCliente.get(codcli);
    if (!fechaLead || fechas.some((f) => !f || f >= fechaLead)) return true;
  }

  const tel = telefonoNormalizado(lead.tellea ?? lead.telefono);
  if (tel && ventasIndex.porTelefono.has(tel)) {
    const fechas = ventasIndex.porTelefono.get(tel);
    if (!fechaLead || fechas.some((f) => !f || f >= fechaLead)) return true;
  }

  return false;
}

/**
 * Agrupa leads por origen homologado en el periodo [desde, hasta] (YYYY-MM-DD, inclusive)
 * y calcula distribución (% del total) y conversión real a venta vigente.
 */
export function analizarLeadsPorOrigen(
  leads = [],
  { ventas = [], desde = "", hasta = "", diaDe = diaLimaIso } = {},
) {
  const desdeLimpio = String(desde || "").trim();
  const hastaLimpio = String(hasta || "").trim();

  const filtrados = (leads || []).filter((l) => {
    if (!l) return false;
    if (!desdeLimpio && !hastaLimpio) return true;
    const d = diaDe(l.fecreglea ?? l.fecha);
    if (!d) return false;
    if (desdeLimpio && d < desdeLimpio) return false;
    if (hastaLimpio && d > hastaLimpio) return false;
    return true;
  });

  const ventasIndex = indiceVentasVigentes(ventas, diaDe);
  const grupos = new Map();

  for (const lead of filtrados) {
    const origen = origenHomologadoLead(lead);
    let g = grupos.get(origen);
    if (!g) {
      g = {
        id: origen,
        etiqueta: origen,
        cantidad: 0,
        v: 0,
        convertidos: 0,
        abiertos: 0,
        cerradosSinVenta: 0,
        sinAsignar: 0,
      };
      grupos.set(origen, g);
    }
    g.cantidad += 1;
    g.v += 1;

    const estado = String(lead.estlea ?? lead.estado ?? "").trim();
    const convertido = leadConvertidoAVenta(lead, ventasIndex, diaDe);
    if (convertido) g.convertidos += 1;
    if (ESTADOS_ABIERTOS.has(estado)) {
      g.abiertos += 1;
      const tieneResp = Boolean(lead.responsable && lead.responsable !== "Sin asignar");
      if (!tieneResp) g.sinAsignar += 1;
    } else if (ESTADOS_CERRADOS_SIN_VENTA.has(estado) && !convertido) {
      g.cerradosSinVenta += 1;
    }
  }

  const totalLeads = filtrados.length;
  const filas = Array.from(grupos.values())
    .map((g) => ({
      ...g,
      porcentaje: totalLeads ? redondear1((g.cantidad / totalLeads) * 100) : 0,
      tasaConversion: g.cantidad ? redondear1((g.convertidos / g.cantidad) * 100) : 0,
    }))
    .sort((a, b) => b.cantidad - a.cantidad || b.convertidos - a.convertidos || a.etiqueta.localeCompare(b.etiqueta, "es"));

  const totalConvertidos = filas.reduce((acc, f) => acc + f.convertidos, 0);
  const totalAbiertos = filas.reduce((acc, f) => acc + f.abiertos, 0);
  const tasaConversionGlobal = totalLeads ? redondear1((totalConvertidos / totalLeads) * 100) : 0;
  const canalPrincipal = filas[0] || null;
  const mejorConversion = [...filas]
    .filter((f) => f.convertidos > 0)
    .sort((a, b) => b.tasaConversion - a.tasaConversion || b.convertidos - a.convertidos || b.cantidad - a.cantidad)[0] || null;

  return {
    totalLeads,
    totalConvertidos,
    tasaConversionGlobal,
    totalAbiertos,
    canalPrincipal,
    mejorConversion,
    filas,
    donutDatos: filas.map((f) => ({ id: f.id, etiqueta: f.etiqueta, v: f.cantidad })),
  };
}
