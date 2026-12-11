// HU-020 / HU-032 · Abrir la guía de remisión adjunta de una entrega. El archivo está en un almacenamiento privado:
// se pide al servidor una dirección temporal en el momento del clic (no se guarda ni se muestra la ruta).
import { useState } from "react";
import { mensajeGuia, urlGuiaEntregaApi } from "../../servicios/historialUnidad";

export function BotonGuia({ codven, nombre = "", className = "" }) {
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState("");
  async function abrir() {
    if (abriendo || !codven) return;
    setError("");
    setAbriendo(true);
    // La ventana se abre en el clic (si no, el navegador la bloquea) y recibe la dirección cuando llega
    const ventana = typeof window !== "undefined" ? window.open("", "_blank") : null;
    try {
      const url = await urlGuiaEntregaApi(codven);
      if (!url) throw new Error("El servidor no devolvió la dirección de la guía");
      if (ventana) ventana.location.href = url; else window.location.assign(url);
    } catch (e) {
      ventana?.close();
      setError(mensajeGuia(e));
    } finally { setAbriendo(false); }
  }
  return (
    <span className={`inline-flex flex-col ${className}`}>
      <button type="button" className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 px-2.5 py-1 text-[12.5px] font-semibold text-marino transition hover:border-marino/40 disabled:opacity-60 dark:border-white/15 dark:text-white" onClick={abrir} disabled={abriendo} data-ver-guia={codven}>
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /></svg>
        {abriendo ? "Abriendo…" : nombre ? `Ver guía (${nombre})` : "Ver guía adjunta"}
      </button>
      {error && <span className="mt-1 text-[12px] font-medium text-acento" data-error-guia>{error}</span>}
    </span>
  );
}
