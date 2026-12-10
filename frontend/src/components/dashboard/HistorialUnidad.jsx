// HU-020 · Historial de la moto en su ficha: lo que pasó con ella, del más reciente al más antiguo, leído del servidor
// (compra y factura, traslados, armado y techo, pedidos, separaciones, ventas, pagos, cancelaciones, correcciones,
// entregas y retornos). Se filtra por categoría y se cargan más eventos sin perder el orden ni el conteo real.
import { useEffect, useRef, useState } from "react";
import * as H from "../../lib/historial";
import { historialUnidadApi } from "../../servicios/historialUnidad";
import { Card } from "../ui";
import { BotonGuia } from "./GuiaEntrega";

const PUNTO = {
  logistica: "bg-sky-500",
  comercial: "bg-marino dark:bg-white",
  entregas: "bg-emerald-500",
};
const ETIQUETA = {
  logistica: "bg-sky-50 text-sky-800 ring-sky-600/20 dark:bg-sky-500/10 dark:text-sky-300",
  comercial: "bg-slate-100 text-marino ring-slate-500/20 dark:bg-white/10 dark:text-white",
  entregas: "bg-emerald-50 text-emerald-800 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-300",
};

export default function HistorialUnidad({ coduni }) {
  const [categoria, setCategoria] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [masCargando, setMasCargando] = useState(false);
  const [error, setError] = useState(null);
  const turno = useRef(0);

  async function cargar({ desde = 0, reemplazar = true } = {}) {
    const n = ++turno.current;
    if (reemplazar) { setCargando(true); setError(null); } else setMasCargando(true);
    try {
      const r = await historialUnidadApi(coduni, { categoria, offset: desde });
      if (n !== turno.current) return;
      setItems((prev) => (reemplazar ? r.items : H.juntarPaginas(prev, r.items)));
      setTotal(r.total);
      setError(null);
    } catch (e) {
      if (n === turno.current) setError(e);
    } finally {
      if (n === turno.current) { setCargando(false); setMasCargando(false); }
    }
  }
  useEffect(() => { cargar(); }, [coduni, categoria]); // eslint-disable-line react-hooks/exhaustive-deps

  const quedan = Math.max(0, total - items.length);
  return (
    <Card data-historial-unidad={coduni}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-marino dark:text-white">Historial de la moto</h2>
          <p className="text-[13px] text-slate-500" data-total-historial={cargando ? "" : total}>{cargando ? "Cargando…" : total === 1 ? "1 evento" : `${total} eventos`}</p>
        </div>
        <button type="button" className="btn btn-secondary !py-1.5 text-[12.5px]" onClick={() => cargar()} disabled={cargando} data-actualizar-historial>Actualizar</button>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por categoría" data-filtro-historial>
        {H.CATEGORIAS.map((c) => (
          <button key={c.id || "todo"} type="button" aria-pressed={categoria === c.id} onClick={() => setCategoria(c.id)}
            className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold transition ${categoria === c.id ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino" : "border-slate-200 text-slate-600 hover:border-marino/40 dark:border-white/15 dark:text-slate-300"}`}
            data-categoria-historial={c.id || "todo"}>{c.nombre}</button>
        ))}
      </div>

      {error && !cargando && (
        <div className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:bg-red-500/10 dark:text-red-200" data-error-historial={error.status ?? ""}>
          {H.mensajeHistorial(error)}
          {error.status !== 403 && error.status !== 404 && <button type="button" className="ml-2 font-semibold underline" onClick={() => cargar()}>Reintentar</button>}
        </div>
      )}

      {!error && !cargando && items.length === 0 && (
        <p className="mt-6 text-center text-[13.5px] text-slate-500" data-historial-vacio>{categoria ? "No hay eventos de esta categoría." : "Esta moto todavía no tiene eventos registrados."}</p>
      )}

      {items.length > 0 && (
        <ol className="relative mt-5 space-y-5 border-l border-slate-200 pl-5 dark:border-white/10" data-lista-historial>
          {items.map((ev) => {
            const tono = H.TONO_CATEGORIA[ev.categoria] || "comercial";
            const lineas = H.detalleEvento(ev);
            const guia = H.guiaEvento(ev);
            return (
              <li key={ev.id} className="relative" data-evento={ev.tipo} data-evento-id={ev.id}>
                <span className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-[#121a2b] ${PUNTO[tono]}`} aria-hidden="true" />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <time className="text-[12.5px] font-semibold text-slate-500" dateTime={ev.fechaHora || ev.fecha} data-fecha-evento>{H.fechaEvento(ev)}</time>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${ETIQUETA[tono]}`} data-categoria-evento={ev.categoria}>{H.NOMBRE_CATEGORIA[ev.categoria] || ev.categoria}</span>
                </div>
                <p className="mt-0.5 text-[14px] font-semibold text-marino dark:text-white" data-resumen-evento>{ev.resumen}</p>
                {lineas.map((t, i) => <p key={i} className="text-[13px] text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">{t}</p>)}
                {guia && (
                  <div className="mt-1 text-[13px] text-slate-600 dark:text-slate-300" data-guia-evento={guia.adjunta ? "adjunta" : guia.referencia ? "referencia" : "sin-guia"}>
                    <p>{guia.referencia ? `Guía de remisión: ${guia.referencia}` : "Guía de remisión: sin referencia escrita"}{!guia.adjunta && " · sin archivo adjunto"}</p>
                    {guia.adjunta && <BotonGuia codven={guia.codven} className="mt-1" />}
                  </div>
                )}
                {ev.autor?.nombre && <p className="mt-0.5 text-[12px] text-slate-400" data-autor-evento>Por {ev.autor.nombre}</p>}
              </li>
            );
          })}
        </ol>
      )}

      {quedan > 0 && !error && (
        <div className="mt-5 text-center">
          <button type="button" className="btn btn-secondary !py-2 text-[13px]" onClick={() => cargar({ desde: items.length, reemplazar: false })} disabled={masCargando} data-mas-historial>
            {masCargando ? "Cargando…" : `Ver ${Math.min(quedan, H.TAMANO_PAGINA)} más (${quedan} restantes)`}
          </button>
        </div>
      )}
    </Card>
  );
}
