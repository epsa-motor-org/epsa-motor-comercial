// HU-035 · Reparto automático de interesados durante la ausencia de la administradora (reglas sin React)
// Contrato de la API (PR #84, docs/HU-035.md), solo para Gerente y Administradora:
//   GET /api/leads/reparto/ausencia            → { activo, cambiadoPor (codusu), cambiadoEn }
//   PUT /api/leads/reparto/ausencia            → body exacto { activo }; responde el estado y los conteos del reparto
//   GET /api/leads/reparto/pendientes          → { items, total, limite, offset } con el motivo de cada pendiente
//   GET /api/leads/reparto/vendedores          → vendedores habilitados por sede (solo lectura)
// El servidor decide todo (quién recibe cada interesado, el turno de cada sede, la fecha y el autor); la pantalla
// solo muestra el estado, pide el cambio y explica el resultado.
import { mensajeError } from "./errores.js";

// Motivos con los que el servidor deja un interesado sin asignar (hu035_reparto_pendiente.motivo)
export const MOTIVOS = {
  SIN_VENDEDOR_ELEGIBLE: {
    corto: "Sin vendedor en su sede",
    largo: "La sede que eligió no tiene un vendedor habilitado. Asígnalo a mano o coordina con el cliente otra sede.",
  },
  SEDE_NO_VALIDA: {
    corto: "Sin sede válida",
    largo: "El interesado no tiene una sede activa. Confirma la sede con el cliente y asígnalo a mano.",
  },
};
export const textoMotivo = (m) => MOTIVOS[m]?.corto || "Pendiente de asignación";
export const ayudaMotivo = (m) => MOTIVOS[m]?.largo || "Asígnalo a mano.";

const entero = (x) => { const v = Number(x); return Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0; };
const texto = (x) => (x === null || x === undefined || x === "" ? null : String(x));

// Respuestas de la API, en la forma que usan las pantallas (tolerante a campos ausentes)
export function modoDesdeApi(d) {
  return { activo: d?.activo === true, cambiadoPor: texto(d?.cambiadoPor), cambiadoEn: texto(d?.cambiadoEn) };
}
export function resultadoDesdeApi(d) {
  return {
    ...modoDesdeApi(d),
    procesados: entero(d?.procesados), asignados: entero(d?.asignados),
    sinVendedorElegible: entero(d?.sinVendedorElegible), sedeNoValida: entero(d?.sedeNoValida), omitidos: entero(d?.omitidos),
  };
}
export function pendienteDesdeApi(p) {
  return {
    codlea: String(p?.codlea ?? ""), nomlea: String(p?.nomlea || "").trim() || "Sin nombre", tellea: p?.tellea || "",
    codsed: texto(p?.codsed), nomsed: p?.nomsed || "", estado: p?.estado || "", motivo: p?.motivo || "", actualizadoEn: texto(p?.actualizadoEn),
  };
}
export function vendedorDesdeApi(v) {
  const codusu = String(v?.codusu ?? "");
  return { codusu, nombre: String(v?.nombreCompleto || "").replace(/\s+/g, " ").trim() || `Vendedor N° ${codusu}`, codsed: String(v?.codsed ?? ""), nomsed: v?.nombreSede || "" };
}

// Vendedores agrupados por sede, en el orden en que reciben interesados (el servidor rota por codusu ascendente).
// Se listan todas las sedes activas aunque no tengan vendedores, para que se vea dónde quedarían pendientes.
export function vendedoresPorSede(vendedores = [], sedes = []) {
  const grupos = new Map();
  for (const s of sedes) {
    if (s?.codsed === undefined || s?.codsed === null || s.codsed === "") continue;
    const codsed = String(s.codsed);
    if (!grupos.has(codsed)) grupos.set(codsed, { codsed, nombre: String(s.nombre || s.nomsed || `Sede ${codsed}`), vendedores: [] });
  }
  for (const v of vendedores) {
    if (!v?.codsed) continue;
    if (!grupos.has(v.codsed)) grupos.set(v.codsed, { codsed: v.codsed, nombre: v.nomsed || `Sede ${v.codsed}`, vendedores: [] });
    const g = grupos.get(v.codsed);
    if (!g.vendedores.some((x) => x.codusu === v.codusu)) g.vendedores.push(v);
  }
  return [...grupos.values()]
    .map((g) => ({ ...g, vendedores: [...g.vendedores].sort((a, b) => Number(a.codusu) - Number(b.codusu)) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

// Interesados que entrarían al reparto ahora mismo (el servidor procesa los Nuevo sin responsable)
export const esperanReparto = (leads = []) => leads.filter((l) => l?.estlea === "Nuevo" && !l?.responsable);

const plural = (n, uno, varios) => (n === 1 ? uno : varios.replace("#", String(n)));

// Mensaje después de activar (o de volver a repartir los pendientes con el reparto ya activo)
export function resumenReparto(r, { reintento = false } = {}) {
  const inicio = reintento ? "Se volvió a intentar el reparto." : "Reparto activado.";
  if (!r?.procesados) {
    return { tipo: "ok", texto: `${inicio} No había interesados nuevos sin responsable; los próximos que lleguen se asignarán solos.` };
  }
  const partes = [`${inicio} ${plural(r.asignados, "Se asignó 1 interesado", "Se asignaron # interesados")} de ${r.procesados} sin responsable.`];
  const pendientes = r.sinVendedorElegible + r.sedeNoValida;
  if (pendientes) {
    const motivos = [
      r.sinVendedorElegible ? plural(r.sinVendedorElegible, "1 sin vendedor en su sede", "# sin vendedor en su sede") : "",
      r.sedeNoValida ? plural(r.sedeNoValida, "1 sin sede válida", "# sin sede válida") : "",
    ].filter(Boolean).join(" y ");
    partes.push(`${plural(pendientes, "Queda 1 pendiente", "Quedan # pendientes")} (${motivos}): asígnalos a mano desde la lista.`);
  }
  if (r.omitidos) partes.push(plural(r.omitidos, "1 ya había sido asignado por otra persona.", "# ya habían sido asignados por otra persona."));
  return { tipo: pendientes ? "aviso" : "ok", texto: partes.join(" ") };
}
export const RESUMEN_DESACTIVADO = {
  tipo: "ok",
  texto: "Reparto desactivado. Los interesados ya asignados conservan su responsable; los nuevos vuelven a esperar asignación manual.",
};

// Errores del reparto en palabras de la pantalla
export const servicioNoDisponible = (e) => Boolean(e?.detalle?.sinRuta);
export function mensajeErrorReparto(e) {
  if (servicioNoDisponible(e)) return "El reparto automático todavía no está disponible en el servidor publicado.";
  if (e?.status === 403) return "Solo la gerencia y la administración pueden gestionar el reparto automático.";
  if (e?.status === 409) return "Otra persona cambió el reparto en ese momento. Revisa el estado actual y vuelve a intentarlo.";
  return mensajeError(e);
}

// El historial guarda el motivo técnico «Reparto automático HU-035»: se muestra en palabras de la empresa
const MOTIVO_TECNICO = /\.?\s*Motivo:\s*Reparto autom[aá]tico HU-035\.?/i;
export function textoDetalleHistorial(detalle) {
  if (!detalle) return detalle;
  const t = String(detalle);
  if (MOTIVO_TECNICO.test(t)) return t.replace(MOTIVO_TECNICO, " por el reparto automático de ausencia.");
  return t.replace(/Reparto autom[aá]tico HU-035/gi, "Reparto automático de ausencia");
}

// HU-014 con el reparto activo: el servidor ignora el responsable y el primer contacto elegidos, deja el interesado
// «Nuevo» y lo reparte. Se reconoce porque la respuesta no trae primer contacto aunque el formulario lo envió.
export function registroRepartido(respuesta, primerContactoEnviado) {
  if (!respuesta || !primerContactoEnviado) return null;
  if (respuesta.fecprosle) return null;
  const codusu = respuesta.codusu === null || respuesta.codusu === undefined || respuesta.codusu === "" ? null : String(respuesta.codusu);
  return { codusu };
}
