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
