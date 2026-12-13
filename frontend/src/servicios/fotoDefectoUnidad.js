// Imagen por defecto para vehículos ubicados en Crossland Ancón (embalados en caja),
// incluidos los ingresados por automatización de facturas, hasta que alguien cambie
// su ubicación o configure/modifique manualmente el techo o su estado (o suba una foto real).

export const URL_FOTO_CROSSLAND_ANCON = "/images/caja-crossland-ancon.jpg";

function normalizarTexto(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function esUbicacionCrosslandAncon(unidad) {
  const nombre = unidad?.ubicacion?.nomubi || unidad?.ubicacionNombre || "";
  return /\bcross?land\s+ancon\b/.test(normalizarTexto(nombre));
}

export function tieneTechoModificadoManualmente(unidad) {
  const prep = unidad?.preparacion;
  const techoOperativo = prep?.operativa?.techo;
  const config = normalizarTexto(techoOperativo?.configuracion || prep?.techo?.configuracion || "");
  if (config && config !== "sin techo" && config !== "por definir") return true;

  const estadoTecho = normalizarTexto(techoOperativo?.estado || prep?.techo?.avance || "");
  if (estadoTecho === "en proceso" || estadoTecho === "instalado") return true;

  if (
    String(unidad?.marcaTecho || "").trim()
    || String(unidad?.colorTecho || "").trim()
    || String(unidad?.detalleTecho || "").trim()
  ) {
    return true;
  }

  return false;
}

export function usaFotoDefectoCrosslandAncon(unidad) {
  if (!unidad || !esUbicacionCrosslandAncon(unidad)) return false;
  if (unidad?.movimiento_activo?.estado === "En transito") return false;
  if (tieneTechoModificadoManualmente(unidad)) return false;
  return true;
}

export function fotosVisiblesUnidad(unidad, fotosReales = []) {
  const reales = Array.isArray(fotosReales) ? fotosReales : [];
  if (reales.length > 0) return reales;
  if (!usaFotoDefectoCrosslandAncon(unidad)) return [];
  return [
    {
      codimguni: `default-crossland-ancon-${unidad.coduni || "u"}`,
      coduni: unidad.coduni,
      urlimguni: URL_FOTO_CROSSLAND_ANCON,
      ordimguni: 0,
      esDefecto: true,
      etiquetaDefecto: "Crossland Ancón (en caja)",
    },
  ];
}
