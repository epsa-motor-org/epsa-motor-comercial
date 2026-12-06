// Bóveda de Documentos del expediente por unidad/venta (contratos, comprobantes de pago, boletas, tarjeta/placa, actas)
import { SUPABASE_URL, SUPABASE_ANON_KEY, MODO_REAL } from "../lib/config";
import { leerSesion, urlFirmadaStorage } from "../lib/api";
import { comprimirImagen } from "../lib/archivos";

export const BUCKET_DOCUMENTOS = "documentos-unidad";
export const MAX_TAMANO_DOC_BYTES = 10 * 1024 * 1024; // 10 MB
export const TIPOS_MIME_DOC = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export const TIPOS_DOCUMENTO = [
  "Comprobante de pago",
  "Boleta / Factura",
  "Contrato",
  "Tarjeta / Placa",
  "Acta de entrega",
  "Documento cliente",
  "Otro",
];

function headersAuth(extra = {}) {
  const s = leerSesion();
  const h = { apikey: SUPABASE_ANON_KEY, ...extra };
  if (s?.access_token) h.Authorization = `Bearer ${s.access_token}`;
  return h;
}

function esTablaFaltante(status, txt) {
  return status === 404 || /documentounidad|relation.*does not exist|PGRST205/i.test(String(txt || ""));
}

export function validarArchivoDocumento(archivo) {
  if (!archivo) return "Adjunta un archivo PDF o imagen.";
  if (!TIPOS_MIME_DOC.includes(archivo.type)) {
    return "Solo se admiten archivos PDF, JPG, PNG o WebP.";
  }
  if (archivo.size > MAX_TAMANO_DOC_BYTES) {
    return "El archivo supera el máximo permitido de 10 MB.";
  }
  return "";
}

export async function listarDocumentosUnidad(coduni) {
  if (!MODO_REAL || !coduni) return { docs: [], faltaSql: false };
  const url = `${SUPABASE_URL}/rest/v1/documentounidad?select=coddocuni,coduni,codven,tipodoc,titulo,nota,rutastorage,nombrearchivo,mimetype,tamano,fecregdoc&coduni=eq.${Number(coduni)}&order=fecregdoc.desc,coddocuni.desc`;
  const r = await fetch(url, { headers: headersAuth() });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    if (esTablaFaltante(r.status, txt)) return { docs: [], faltaSql: true };
    throw new Error("No se pudieron cargar los documentos de la unidad.");
  }
  const rows = await r.json().catch(() => []);
  return { docs: Array.isArray(rows) ? rows : [], faltaSql: false };
}

export async function subirDocumentoUnidad(coduni, { archivo, tipodoc, titulo, nota = "", codven = null, codusu = null }) {
  if (!MODO_REAL) throw new Error("Disponible solo con Supabase conectado.");
  const err = validarArchivoDocumento(archivo);
  if (err) throw new Error(err);

  let cuerpo = archivo;
  let mime = archivo.type;
  let ext = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";

  if (mime.startsWith("image/") && archivo.size > 1.5 * 1024 * 1024) {
    cuerpo = await comprimirImagen(archivo, { lado: 1800, calidad: 0.86 });
    mime = cuerpo.type || mime;
    ext = mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
  }

  const ruta = `unidad-${coduni}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const up = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET_DOCUMENTOS}/${ruta}`, {
    method: "POST",
    headers: headersAuth({ "Content-Type": mime, "x-upsert": "false" }),
    body: cuerpo,
  });
  if (!up.ok) {
    const txt = await up.text().catch(() => "");
    if (/bucket.*not found/i.test(txt)) throw new Error("Falta activar el almacenamiento de documentos en Supabase.");
    throw new Error("No se pudo subir el documento. Verifica permisos o tamaño (máx. 10 MB).");
  }

  const nombreArchivo = String(archivo.name || `documento.${ext}`).slice(0, 200);
  const ins = await fetch(`${SUPABASE_URL}/rest/v1/documentounidad`, {
    method: "POST",
    headers: headersAuth({ "Content-Type": "application/json", Prefer: "return=representation" }),
    body: JSON.stringify({
      coduni: Number(coduni),
      codven: codven ? Number(codven) : null,
      tipodoc: tipodoc || "Otro",
      titulo: String(titulo || nombreArchivo).trim().slice(0, 160),
      nota: String(nota || "").trim().slice(0, 300) || null,
      rutastorage: ruta,
      nombrearchivo: nombreArchivo,
      mimetype: mime,
      tamano: Number(cuerpo.size || archivo.size || 0),
      codusu: codusu ? Number(codusu) : null,
    }),
  });

  if (!ins.ok) {
    fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET_DOCUMENTOS}/${ruta}`, { method: "DELETE", headers: headersAuth() }).catch(() => {});
    const errJson = await ins.json().catch(() => ({}));
    throw new Error(errJson?.message || "No se pudo registrar el documento en la ficha.");
  }

  const [fila] = await ins.json().catch(() => []);
  return fila;
}

export async function eliminarDocumentoUnidad(doc) {
  if (!MODO_REAL || !doc?.coddocuni) return;
  const del = await fetch(`${SUPABASE_URL}/rest/v1/documentounidad?coddocuni=eq.${doc.coddocuni}`, {
    method: "DELETE",
    headers: headersAuth(),
  });
  if (!del.ok) throw new Error("No se pudo eliminar el documento.");
  if (doc.rutastorage) {
    fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET_DOCUMENTOS}/${doc.rutastorage}`, {
      method: "DELETE",
      headers: headersAuth(),
    }).catch(() => {});
  }
}

export const urlDocumentoUnidad = (ruta) => urlFirmadaStorage(BUCKET_DOCUMENTOS, ruta, 300);

export function formatoTamano(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
