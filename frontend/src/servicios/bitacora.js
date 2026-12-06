// Servicio de lectura de la Bitácora de actividad (exclusiva para Gerente)
import { SUPABASE_URL, SUPABASE_ANON_KEY, MODO_REAL } from "../lib/config";
import { leerSesion } from "../lib/api";

export const MODULOS_BITACORA = [
  "Inventario",
  "Ventas",
  "Pagos",
  "Entregas",
  "Documentos",
  "Leads",
];

function headersAuth(extra = {}) {
  const s = leerSesion();
  const h = { apikey: SUPABASE_ANON_KEY, ...extra };
  if (s?.access_token) h.Authorization = `Bearer ${s.access_token}`;
  return h;
}

export function hoyLimaIso() {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return f.format(new Date());
}

export function restarDiasLima(dias) {
  const ahora = new Date();
  ahora.setDate(ahora.getDate() - Number(dias || 0));
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return f.format(ahora);
}

export function formatearHoraLima(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      timeZone: "America/Lima",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function formatearDiaLima(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      timeZone: "America/Lima",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function claveDiaLima(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Lima",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function esTablaFaltante(status, txt) {
  return status === 404 || /bitacora_actividad|ux_usuarios_bitacora|relation.*does not exist|PGRST205|PGRST202/i.test(String(txt || ""));
}

export async function listarUsuariosBitacora() {
  if (!MODO_REAL) return [];
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ux_usuarios_bitacora`, {
    method: "POST",
    headers: headersAuth({ "Content-Type": "application/json" }),
    body: "{}",
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    if (esTablaFaltante(r.status, txt)) return [];
    return [];
  }
  const rows = await r.json().catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

export async function listarBitacora({
  desde,
  hasta,
  codusu = "",
  modulo = "",
  q = "",
  limit = 200,
} = {}) {
  if (!MODO_REAL) return { items: [], faltaSql: false };

  const params = new URLSearchParams();
  params.set(
    "select",
    "codbit,fecbit,codusu,nomusu,rolusu,modulo,accion,tabla,registro_id,coduni,resumen,cambios,ruta_app"
  );
  params.set("order", "fecbit.desc,codbit.desc");
  params.set("limit", String(limit));

  if (desde) params.append("fecbit", `gte.${desde}T00:00:00-05:00`);
  if (hasta) params.append("fecbit", `lte.${hasta}T23:59:59.999-05:00`);
  if (codusu) params.set("codusu", `eq.${Number(codusu)}`);
  if (modulo) params.set("modulo", `eq.${modulo}`);

  const limpio = String(q || "").trim().replace(/[(),*]/g, " ");
  if (limpio) {
    params.set("or", `(resumen.ilike.*${limpio}*,nomusu.ilike.*${limpio}*,accion.ilike.*${limpio}*)`);
  }

  const r = await fetch(`${SUPABASE_URL}/rest/v1/bitacora_actividad?${params.toString()}`, {
    headers: headersAuth(),
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    if (esTablaFaltante(r.status, txt)) return { items: [], faltaSql: true };
    if (r.status === 401 || r.status === 403) {
      throw new Error("Solo el Gerente tiene permisos para consultar la bitácora.");
    }
    throw new Error("No se pudo cargar la bitácora de actividad.");
  }
  const rows = await r.json().catch(() => []);
  return { items: Array.isArray(rows) ? rows : [], faltaSql: false };
}
