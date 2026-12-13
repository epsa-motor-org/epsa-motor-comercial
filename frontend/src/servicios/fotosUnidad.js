// Fotos por vehículo en Inventario (hasta 5 por unidad, almacenadas en Supabase Storage + public.imagenunidad)
import { SUPABASE_URL, SUPABASE_ANON_KEY, MODO_REAL } from "../lib/config";
import { leerSesion } from "../lib/api";
import { comprimirImagen, validarFoto } from "../lib/archivos";
export {
  URL_FOTO_CROSSLAND_ANCON,
  esUbicacionCrosslandAncon,
  tieneTechoModificadoManualmente,
  usaFotoDefectoCrosslandAncon,
  fotosVisiblesUnidad,
} from "./fotoDefectoUnidad";

export const MAX_FOTOS_UNIDAD = 5;
const BUCKET = "unidades-fotos";

function headersAuth(extra = {}) {
  const s = leerSesion();
  const h = { apikey: SUPABASE_ANON_KEY, ...extra };
  if (s?.access_token) h.Authorization = `Bearer ${s.access_token}`;
  return h;
}

function esTablaFaltante(status, txt) {
  return status === 404 || /imagenunidad|relation.*does not exist|PGRST205/i.test(String(txt || ""));
}

// Agrupa las fotos de varias unidades en una sola consulta REST
export async function listarFotosUnidades(codunis = []) {
  if (!MODO_REAL || !codunis.length) return { mapa: {}, faltaSql: false };
  const ids = [...new Set(codunis.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0))];
  if (!ids.length) return { mapa: {}, faltaSql: false };
  const url = `${SUPABASE_URL}/rest/v1/imagenunidad?select=codimguni,coduni,rutastorage,urlimguni,ordimguni,fecregimg&coduni=in.(${ids.join(",")})&order=ordimguni.asc,codimguni.asc`;
  const r = await fetch(url, { headers: headersAuth() });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    if (esTablaFaltante(r.status, txt)) return { mapa: {}, faltaSql: true };
    throw new Error("No se pudieron cargar las fotos de los vehículos.");
  }
  const rows = await r.json().catch(() => []);
  const mapa = {};
  for (const row of rows) {
    const k = String(row.coduni);
    if (!mapa[k]) mapa[k] = [];
    mapa[k].push(row);
  }
  return { mapa, faltaSql: false };
}

export async function listarFotosUnidad(coduni) {
  const { mapa, faltaSql } = await listarFotosUnidades([coduni]);
  return { fotos: mapa[String(coduni)] || [], faltaSql };
}

export async function subirFotosUnidad(coduni, archivos, existentes = [], codusu = null) {
  if (!MODO_REAL) throw new Error("Disponible solo con Supabase conectado.");
  const lista = Array.from(archivos || []);
  if (!lista.length) return [];
  const disponibles = MAX_FOTOS_UNIDAD - existentes.length;
  if (disponibles <= 0) throw new Error(`Máximo ${MAX_FOTOS_UNIDAD} fotos por vehículo.`);
  const seleccion = lista.slice(0, disponibles);

  for (const a of seleccion) {
    const err = validarFoto(a);
    if (err) throw new Error(err);
  }

  const usadas = new Set(existentes.map((f) => Number(f.ordimguni)));
  const ordenesLibres = [1, 2, 3, 4, 5].filter((n) => !usadas.has(n));
  const creadas = [];

  for (let i = 0; i < seleccion.length; i++) {
    const archivo = seleccion[i];
    const orden = ordenesLibres[i] || Math.min(MAX_FOTOS_UNIDAD, existentes.length + i + 1);
    const blob = await comprimirImagen(archivo, { lado: 1600, calidad: 0.84 });
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/jpeg" ? "jpg" : "webp";
    const ruta = `unidad-${coduni}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

    const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${ruta}`, {
      method: "POST",
      headers: headersAuth({ "Content-Type": blob.type || "image/webp", "x-upsert": "false" }),
      body: blob,
    });
    if (!up.ok) {
      const txt = await up.text().catch(() => "");
      if (/bucket.*not found/i.test(txt)) throw new Error("Falta activar el almacenamiento de fotos en Supabase (SQL).");
      throw new Error("No se pudo subir la imagen. Verifica permisos o tamaño.");
    }

    const urlPublica = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${ruta}`;
    const ins = await fetch(`${SUPABASE_URL}/rest/v1/imagenunidad`, {
      method: "POST",
      headers: headersAuth({ "Content-Type": "application/json", Prefer: "return=representation" }),
      body: JSON.stringify({
        coduni: Number(coduni),
        rutastorage: ruta,
        urlimguni: urlPublica,
        ordimguni: orden,
        codusu: codusu ? Number(codusu) : null,
      }),
    });

    if (!ins.ok) {
      // Limpia el archivo huérfano si falló el registro en BD
      fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${ruta}`, { method: "DELETE", headers: headersAuth() }).catch(() => {});
      const errJson = await ins.json().catch(() => ({}));
      throw new Error(errJson?.message || "No se pudo guardar la foto en la ficha.");
    }
    const [fila] = await ins.json().catch(() => []);
    if (fila) creadas.push(fila);
  }

  return creadas;
}

export async function eliminarFotoUnidad(foto) {
  if (!MODO_REAL || !foto?.codimguni) return;
  const del = await fetch(`${SUPABASE_URL}/rest/v1/imagenunidad?codimguni=eq.${foto.codimguni}`, {
    method: "DELETE",
    headers: headersAuth(),
  });
  if (!del.ok) throw new Error("No se pudo eliminar la foto.");
  if (foto.rutastorage) {
    fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${foto.rutastorage}`, {
      method: "DELETE",
      headers: headersAuth(),
    }).catch(() => {});
  }
}

// Clona la foto principal de otra unidad a un objeto propio en Storage (evita enlaces compartidos que se rompan al borrar)
export async function copiarFotoDesdeUnidad(coduniDestino, fotoOrigen, existentesDestino = [], codusu = null, reemplazar = true) {
  if (!MODO_REAL || !fotoOrigen?.urlimguni) throw new Error("La unidad de referencia no tiene foto principal.");
  const resp = await fetch(fotoOrigen.urlimguni);
  if (!resp.ok) throw new Error("No se pudo descargar la foto de referencia.");
  const blob = await resp.blob();
  const ext = blob.type === "image/png" ? "png" : blob.type === "image/jpeg" ? "jpg" : "webp";
  const ruta = `unidad-${coduniDestino}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

  const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${ruta}`, {
    method: "POST",
    headers: headersAuth({ "Content-Type": blob.type || "image/webp", "x-upsert": "false" }),
    body: blob,
  });
  if (!up.ok) throw new Error("No se pudo copiar la foto al almacenamiento.");

  if (reemplazar && existentesDestino.length) {
    for (const vieja of existentesDestino) {
      await eliminarFotoUnidad(vieja).catch(() => {});
    }
  }

  const orden = reemplazar ? 1 : Math.min(MAX_FOTOS_UNIDAD, existentesDestino.length + 1);
  const urlPublica = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${ruta}`;
  const ins = await fetch(`${SUPABASE_URL}/rest/v1/imagenunidad`, {
    method: "POST",
    headers: headersAuth({ "Content-Type": "application/json", Prefer: "return=representation" }),
    body: JSON.stringify({
      coduni: Number(coduniDestino),
      rutastorage: ruta,
      urlimguni: urlPublica,
      ordimguni: orden,
      codusu: codusu ? Number(codusu) : null,
    }),
  });
  if (!ins.ok) {
    fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${ruta}`, { method: "DELETE", headers: headersAuth() }).catch(() => {});
    throw new Error("No se pudo asociar la foto copiada a la unidad.");
  }
  const [fila] = await ins.json().catch(() => []);
  return fila;
}
