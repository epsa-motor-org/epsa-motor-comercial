// Pestaña «Documentos» en Ficha de Unidad: contratos, comprobantes de pago, boletas, tarjeta/placa, actas y vouchers de venta
import { useMemo, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import {
  TIPOS_DOCUMENTO,
  TIPOS_MIME_DOC,
  eliminarDocumentoUnidad,
  formatoTamano,
  subirDocumentoUnidad,
  urlDocumentoUnidad,
  validarArchivoDocumento,
} from "../../servicios/documentosUnidad";
import * as V from "../../servicios/ventaCentral";
import * as S from "../../servicios/separacionCentral";
import { mensajeError } from "../../lib/errores";
import { fechaLarga } from "../../lib/validar";
import { Aviso, Card, useConfirm, useToast } from "../ui";

const BADGE_TIPO = {
  "Comprobante de pago": "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  "Boleta / Factura": "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  Contrato: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300",
  "Tarjeta / Placa": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "Acta de entrega": "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300",
  "Documento cliente": "bg-slate-200 text-slate-700 dark:bg-white/15 dark:text-slate-200",
  Otro: "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300",
};

export default function DocumentosUnidadPanel({
  unidad,
  venta = null,
  documentos = [],
  faltaSql = false,
  puedeEditar = true,
  onCambio,
}) {
  const { user } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const fileRef = useRef(null);

  const [abiertoSubir, setAbiertoSubir] = useState(false);
  const [filtro, setFiltro] = useState("Todos");
  const [tipodoc, setTipodoc] = useState("Comprobante de pago");
  const [titulo, setTitulo] = useState("");
  const [nota, setNota] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");

  const vouchersVenta = useMemo(() => {
    const pagos = Array.isArray(venta?.pagos) ? venta.pagos : [];
    return pagos
      .filter((p) => Boolean(p.rutaEvidencia))
      .map((p) => ({
        id: `voucher-${p.codpagven}`,
        esVoucherVenta: true,
        tipodoc: "Comprobante de pago",
        titulo: `Voucher Pago #${p.numero} · ${S.soles(p.monto)} (${p.medioPago})`,
        nota: [p.referencia ? `Op. ${p.referencia}` : "", p.observacion || ""].filter(Boolean).join(" · "),
        fecha: p.fecha,
        ruta: p.rutaEvidencia,
        esPdf: /\.pdf$/i.test(p.rutaEvidencia),
      }));
  }, [venta]);

  const todos = useMemo(() => {
    const subidos = (documentos || []).map((d) => ({
      id: `doc-${d.coddocuni}`,
      esVoucherVenta: false,
      raw: d,
      tipodoc: d.tipodoc || "Otro",
      titulo: d.titulo || d.nombrearchivo,
      nota: d.nota || "",
      fecha: d.fecregdoc ? String(d.fecregdoc).slice(0, 10) : "",
      tamano: d.tamano,
      ruta: d.rutastorage,
      esPdf: d.mimetype === "application/pdf" || /\.pdf$/i.test(d.nombrearchivo || ""),
    }));
    return [...subidos, ...vouchersVenta];
  }, [documentos, vouchersVenta]);

  const tiposPresentes = useMemo(() => {
    const s = new Set(todos.map((x) => x.tipodoc));
    return ["Todos", ...TIPOS_DOCUMENTO.filter((t) => s.has(t))];
  }, [todos]);

  const visibles = useMemo(
    () => (filtro === "Todos" ? todos : todos.filter((x) => x.tipodoc === filtro)),
    [todos, filtro]
  );

  async function verDocumento(item) {
    const ventana = window.open("", "_blank");
    try {
      const url = item.esVoucherVenta
        ? await V.urlEvidenciaVentaApi(item.ruta)
        : await urlDocumentoUnidad(item.ruta);
      if (ventana) ventana.location.href = url;
      else window.open(url, "_blank");
    } catch (er) {
      ventana?.close();
      toast(mensajeError(er), "error");
    }
  }

  async function subir(e) {
    e.preventDefault();
    setError("");
    const errArch = validarArchivoDocumento(archivo);
    if (errArch) { setError(errArch); return; }
    setSubiendo(true);
    try {
      await subirDocumentoUnidad(unidad.coduni, {
        archivo,
        tipodoc,
        titulo: titulo.trim() || archivo.name.replace(/\.[^.]+$/, ""),
        nota: nota.trim(),
        codven: venta?.codven || null,
        codusu: user?.codusu || null,
      });
      toast("Documento guardado en el expediente");
      setArchivo(null);
      setTitulo("");
      setNota("");
      setAbiertoSubir(false);
      if (fileRef.current) fileRef.current.value = "";
      onCambio?.();
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      setSubiendo(false);
    }
  }

  async function eliminar(item) {
    if (item.esVoucherVenta || !item.raw) return;
    const ok = await confirmar({
      titulo: "Eliminar documento",
      texto: `¿Eliminar «${item.titulo}» del expediente de esta unidad?`,
      boton: "Eliminar",
      peligro: true,
    });
    if (!ok) return;
    try {
      await eliminarDocumentoUnidad(item.raw);
      toast("Documento eliminado");
      onCambio?.();
    } catch (er) {
      toast(mensajeError(er), "error");
    }
  }

  return (
    <div className="space-y-4" data-documentos-unidad>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-bold text-marino dark:text-white">Expediente y documentos</h2>
            <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">
              Contratos, comprobantes de pago, boletas/facturas de Crosland, tarjeta de propiedad y actas de entrega en un solo lugar.
            </p>
          </div>
          {puedeEditar && !faltaSql && (
            <button
              type="button"
              onClick={() => { setAbiertoSubir((o) => !o); setError(""); }}
              className="btn btn-primary !py-2 !px-3.5 text-[13px]"
            >
              {abiertoSubir ? "Cerrar formulario" : "+ Subir documento"}
            </button>
          )}
        </div>

        {faltaSql && (
          <div className="mt-3">
            <Aviso tipo="aviso">La bóveda de documentos aún no está habilitada en la base de datos.</Aviso>
          </div>
        )}

        {abiertoSubir && !faltaSql && (
          <form onSubmit={subir} className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
            {error && <Aviso tipo="error">{error}</Aviso>}
            <div>
              <p className="field-label">Tipo de documento *</p>
              <div className="flex flex-wrap gap-1.5">
                {TIPOS_DOCUMENTO.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTipodoc(t)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
                      tipodoc === t
                        ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                        : "border-slate-200 bg-white text-slate-600 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="doc-archivo" className="field-label">Archivo (PDF, JPG, PNG o WebP · máx. 10 MB) *</label>
                <input
                  id="doc-archivo"
                  ref={fileRef}
                  type="file"
                  accept={TIPOS_MIME_DOC.join(",")}
                  className="field-input !py-1.5 text-[12.5px]"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setArchivo(f);
                    setError("");
                    if (f && !titulo.trim()) setTitulo(f.name.replace(/\.[^.]+$/, ""));
                  }}
                />
              </div>
              <div>
                <label htmlFor="doc-titulo" className="field-label">Título / referencia</label>
                <input
                  id="doc-titulo"
                  className="field-input"
                  maxLength={160}
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej. Boleta B001-00412 o Contrato firmado"
                />
              </div>
            </div>

            <div>
              <label htmlFor="doc-nota" className="field-label">Nota breve (opcional)</label>
              <input
                id="doc-nota"
                className="field-input"
                maxLength={300}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Ej. Transferencia BCP por saldo completo"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setAbiertoSubir(false)} disabled={subiendo} className="btn btn-secondary !py-1.5 text-[12.5px]">
                Cancelar
              </button>
              <button type="submit" disabled={subiendo || !archivo} className="btn btn-primary !py-1.5 text-[12.5px]">
                {subiendo ? "Subiendo…" : "Guardar documento"}
              </button>
            </div>
          </form>
        )}

        {/* Filtros por categoría */}
        {todos.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {tiposPresentes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFiltro(t)}
                className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${
                  filtro === t
                    ? "bg-marino text-white dark:bg-white dark:text-marino"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        {/* Lista de documentos */}
        {visibles.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-200 px-6 py-8 text-center dark:border-white/15">
            <p className="text-[14px] font-semibold text-marino dark:text-white">Aún no hay documentos adjuntos</p>
            <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">
              Sube contratos, boletas de Crosland, comprobantes de pago o la tarjeta de propiedad para tener todo el expediente a mano.
            </p>
            {puedeEditar && !faltaSql && !abiertoSubir && (
              <button
                type="button"
                onClick={() => setAbiertoSubir(true)}
                className="btn btn-secondary mt-3 !py-1.5 text-[12.5px]"
              >
                + Subir primer documento
              </button>
            )}
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200/80 dark:divide-white/10 dark:border-white/10">
            {visibles.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[11px] font-extrabold ${
                    item.esPdf
                      ? "bg-red-100 text-acento dark:bg-red-500/15 dark:text-red-300"
                      : "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
                  }`}>
                    {item.esPdf ? "PDF" : "IMG"}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold ${BADGE_TIPO[item.tipodoc] || BADGE_TIPO.Otro}`}>
                        {item.tipodoc}
                      </span>
                      <p className="truncate text-[13.5px] font-semibold text-marino dark:text-white">{item.titulo}</p>
                    </div>
                    <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
                      {item.fecha ? fechaLarga(item.fecha) : "Sin fecha"}
                      {item.tamano ? ` · ${formatoTamano(item.tamano)}` : ""}
                      {item.nota ? ` · ${item.nota}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => verDocumento(item)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-marino transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  >
                    Ver / Descargar
                  </button>
                  {!item.esVoucherVenta && puedeEditar && (
                    <button
                      type="button"
                      onClick={() => eliminar(item)}
                      className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-acento hover:bg-red-50 dark:hover:bg-red-500/10"
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
