// Correspondencia exacta entre modelos de la línea 4V y sus títulos SVG flotantes animados (1 sola vez, sin bucle)
export const TITULO_4V_GENERAL = "/assets/nuevo_torito_4v_animado.svg";

export function esModelo4V(modelo) {
  if (!modelo) return false;
  const id = String(modelo.id || "").toLowerCase();
  const texto = `${modelo.nombre || ""} ${modelo.familia || ""}`;
  return /\b4v\b|4\s*v[aá]lvulas/i.test(texto) || id.includes("4v");
}

export function tituloAnimado4V(modelo) {
  if (!modelo) return null;
  const id = String(modelo.id || "").toLowerCase();
  const nombre = String(modelo.nombre || "");
  const combustible = String(modelo.combustible || "").toUpperCase();
  const es4V = esModelo4V(modelo);

  if (id === "torito-maxima-4v-glp" || id === "maxima-4v-glp" || id === "maxima-glp" || (/maxima/i.test(nombre) && es4V)) {
    return "/assets/maxima_4v_glp_animado.svg";
  }
  if (id === "torito-250-4v-glp" || id === "torito-250-glp" || id === "torito-250" || (/250/i.test(nombre) && es4V)) {
    return "/assets/torito_250_4v_glp_animado.svg";
  }
  if (id === "torito-4v-gsl" || (es4V && (combustible === "GASOLINA" || /\bgsl\b|gasolina/i.test(nombre)))) {
    return "/assets/torito_4v_gsl_animado.svg";
  }
  if (id === "torito-4v-glp" || (es4V && (combustible === "GLP" || /\bglp\b/i.test(nombre)))) {
    return "/assets/torito_4v_glp_animado.svg";
  }
  if (id === "torito-4v-gnv" || (es4V && (combustible === "GNV" || /\bgnv\b/i.test(nombre)))) {
    return "/assets/torito_4v_gnv_animado.svg";
  }
  if (es4V) return TITULO_4V_GENERAL;
  return null;
}

// Normalización óptica medida sobre el bounding box real (píxeles opacos) de los recortes 700x615 de torito.pe:
// Torito 4V GNV ocupa 456 px de alto (74.1%); los demás 4V tienen ~413-415 px (67.5%) con el mismo piso (botPad ~67 px).
export function escalaVisualUnidad(modelo) {
  if (!modelo) return 1;
  const id = String(modelo.id || "").toLowerCase();
  const nombre = String(modelo.nombre || "");
  const combustible = String(modelo.combustible || "").toUpperCase();
  const es4V = esModelo4V(modelo);
  if (!es4V) return 1;

  if (id === "torito-4v-gnv" || (combustible === "GNV" && !/maxima|250/i.test(nombre))) {
    return 1;
  }
  if (id === "torito-250-4v-glp" || id === "torito-250-glp" || id === "torito-250" || /250/i.test(nombre)) {
    return 1.105;
  }
  return 1.1;
}
