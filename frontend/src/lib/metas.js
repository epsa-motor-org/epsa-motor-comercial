// HU-025 (EMT-203): reglas de la pantalla Metas mensuales por sede.
// Contrato: docs/HU-025.md (hu025_consultar_metas, hu025_crear_meta, hu025_editar_meta, hu025_eliminar_meta).
// Solo Gerente y Administradora consultan y administran; la base lo exige también en llamadas directas.

const limpio = (t) => String(t ?? "").trim();
export const META_MIN = 1;
export const META_MAX = 500;
const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/;

// Mes calendario de Lima (YYYY-MM), sin depender de la zona horaria de la computadora
export const mesLima = (fecha = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit" }).format(fecha).slice(0, 7);
export const mesValido = (mes) => MES_VALIDO.test(String(mes || ""));
// La consulta acepta cualquier día del mes: se envía el primero
export const primerDia = (mes) => `${mes}-01`;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
export function nombreMes(mes) {
  if (!mesValido(mes)) return "";
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

// Valida lo escrito tal cual (no se borran caracteres): solo un entero de 1 a 500
export function errorMeta(texto) {
  const t = limpio(texto);
  if (!t) return "Escribe la meta del mes.";
  if (!/^\d+$/.test(t)) return "Escribe solo un número entero, sin decimales ni signos.";
  const n = Number(t);
  if (n < META_MIN || n > META_MAX) return `La meta debe estar entre ${META_MIN} y ${META_MAX} ventas.`;
  return "";
}

// Porcentaje real (puede pasar de 100). La barra se llena hasta 100 sin recortar la cifra.
export const textoPorcentaje = (p) => (p === null || p === undefined || !Number.isFinite(Number(p)) ? "—" : `${Math.round(Number(p) * 10) / 10} %`.replace(".", ","));
export const anchoBarra = (p) => (Number.isFinite(Number(p)) ? Math.max(0, Math.min(100, Number(p))) : 0);
export const tonoDe = (p) => (p === null || p === undefined ? "sin-meta" : Number(p) >= 100 ? "cumplida" : Number(p) >= 50 ? "en-camino" : "baja");

// Normaliza la respuesta: ids como texto, números como número; sin meta = meta null
export function itemsDe(data) {
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.map((it) => ({
    codsed: String(it.codsed),
    sede: it.sede || `Sede ${it.codsed}`,
    codmet: it.codmet === null || it.codmet === undefined ? null : String(it.codmet),
    meta: it.meta === null || it.meta === undefined ? null : Number(it.meta),
    ventas: Number(it.ventasRegistradas) || 0,
    porcentaje: it.porcentajeCumplimiento === null || it.porcentajeCumplimiento === undefined ? null : Number(it.porcentajeCumplimiento),
  }));
}

// Totales del mes. El cumplimiento global solo compara sedes con meta (una sede sin meta no tiene contra qué medirse)
export function resumen(items = []) {
  const conMeta = items.filter((i) => i.meta !== null);
  const meta = conMeta.reduce((s, i) => s + i.meta, 0);
  const ventasConMeta = conMeta.reduce((s, i) => s + i.ventas, 0);
  return {
    meta,
    ventas: items.reduce((s, i) => s + i.ventas, 0),
    ventasConMeta,
    porcentaje: meta > 0 ? Math.round((ventasConMeta / meta) * 1000) / 10 : null,
    sedesConMeta: conMeta.length,
    sedesSinMeta: items.length - conMeta.length,
  };
}

const codigo = (err) => err?.detalle?.code || err?.detalle?.codigo || "";
// Mensajes de los rechazos de la base (PT755–PT761)
export function mensajeMeta(err) {
  if (err?.detalle?.faltaSql) return "Metas todavía no está habilitado en el sistema. Avisa al equipo técnico.";
  switch (codigo(err)) {
    case "PT755": return `La meta debe estar entre ${META_MIN} y ${META_MAX} ventas.`;
    case "PT756": return "Esa sede o esa meta ya no existe. Se actualizó la lista.";
    case "PT757": return "Esa sede está inactiva o no es una sede de venta: no se le puede crear meta.";
    case "PT758": return "Esa sede ya tiene meta para este mes. Se actualizó la lista: edítala.";
    case "PT759": return "Tu perfil no puede consultar ni administrar metas.";
    case "PT760": return "Revisa el mes y la sede elegidos.";
    case "PT761": return "Tu sesión venció. Vuelve a iniciar sesión.";
    default:
      if (err?.status === 401) return "Tu sesión venció. Vuelve a iniciar sesión.";
      if (err?.status === 0) return "No se pudo conectar. Revisa tu internet e inténtalo de nuevo.";
      return err?.message || "No se pudo guardar la meta.";
  }
}
// Rechazos que dejan la pantalla desactualizada: hay que volver a consultar
export const metaDesactualizada = (err) => ["PT756", "PT758"].includes(codigo(err));
