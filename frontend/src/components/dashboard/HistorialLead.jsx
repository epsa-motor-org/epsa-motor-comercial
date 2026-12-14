// HU-015 · Última actualización e historial de un interesado (docs/supabase-sprint2-mejoras.sql)
// La base guarda en historiallead cada cambio (registro, asignación o transferencia, contactos, cambios de estado,
// venta concretada y datos editados) con fecha, hora y quién lo hizo, y deja el último en lead.fecactlea,
// lead.detactlea y lead.codusuact. En Leads y Seguimiento la «Última actualización» abre ese historial.
import { useEffect, useMemo, useState } from "react";
import { historialLeadApi, ultimasActualizacionesApi } from "../../lib/api";
import { esAvance, textoTipo } from "../../lib/avances";
import { textoDetalleHistorial } from "../../lib/reparto";
import { mensajeError } from "../../lib/errores";
import { useConsultaCentral } from "../../servicios/central";
import { Aviso, Modal } from "../ui";
import { Pill } from "./Sprint2";
import { fechaCompleta } from "./Central";
import { IcoHistorial } from "./LeadsVisuales";

const ETIQUETA = { Convertido: "Venta concretada", Cerrado: "Cerrado sin venta" };
const estadoTexto = (e) => ETIQUETA[e] || e;

// Última actualización de cada interesado visible, por su número (se actualiza sola como las listas)
export function useActualizaciones() {
  const consulta = useConsultaCentral(() => ultimasActualizacionesApi().then((r) => (Array.isArray(r) ? r : [])), [], { clave: "actualizaciones" });
  const porLead = useMemo(() => new Map((consulta.data || []).map((a) => [String(a.codlea), a])), [consulta.data]);
  return { porLead, consulta };
}

// Celda «Última actualización»: fecha compacta + autor en una línea y resumen acotado; al pulsarla se abre el historial
export function UltimaActualizacion({ act, respaldo, onAbrir }) {
  const fecha = act?.fecha || respaldo?.fecha;
  const detalle = textoDetalleHistorial(act?.detalle || respaldo?.detalle);
  const usuario = act ? act.usuario : respaldo?.usuario;
  const autorCorto = usuario ? String(usuario).split(" ").slice(0, 2).join(" ") : "Web";
  return (
    <button
      type="button"
      onClick={onAbrir}
      className="group block w-full min-w-0 rounded-xl border border-transparent px-2.5 py-2 -mx-2.5 -my-1 text-left transition hover:border-slate-200/90 hover:bg-slate-50/90 dark:hover:border-white/10 dark:hover:bg-white/[0.04]"
      title="Abrir historial completo"
      data-ultima-actualizacion
    >
      <span className="flex items-center gap-1.5 text-[11.5px] text-slate-400">
        <IcoHistorial className="h-3.5 w-3.5 shrink-0 text-marino/55 transition group-hover:text-marino dark:text-white/50 dark:group-hover:text-white" />
        <span className="cifra shrink-0 whitespace-nowrap font-semibold text-marino group-hover:underline dark:text-white">
          {fecha ? fechaCompleta(fecha) : "Ver historial"}
        </span>
        {fecha && <span className="min-w-0 truncate text-[11px] text-slate-400">· {autorCorto}</span>}
      </span>
      {detalle && (
        <span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-slate-600 dark:text-slate-300">
          {detalle}
        </span>
      )}
    </button>
  );
}

// Ventana con el historial completo, del cambio más reciente al más antiguo
export function ModalHistorialLead({ lead, respaldo = [], onClose }) {
  const [estado, setEstado] = useState({ cargando: true, datos: null, error: "" });
  const [soloAvances, setSoloAvances] = useState(false);
  useEffect(() => {
    if (!lead) return undefined;
    let vigente = true;
    setSoloAvances(false);
    setEstado({ cargando: true, datos: null, error: "" });
    historialLeadApi(lead.codlea)
      .then((datos) => { if (vigente) setEstado({ cargando: false, datos, error: "" }); })
      .catch((e) => { if (vigente) setEstado({ cargando: false, datos: null, error: e?.detalle?.faltaSql ? "" : mensajeError(e), faltaSql: Boolean(e?.detalle?.faltaSql) }); });
    return () => { vigente = false; };
  }, [lead?.codlea]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lead) return null;
  // Sin el SQL de mejoras se muestran los contactos del seguimiento
  const items = estado.datos?.historial || (estado.faltaSql ? respaldo.map((h) => ({ codhle: h.codsle, fecha: h.fecha, tipo: h.tipo === "Venta" ? "Venta concretada" : h.tipo, detalle: h.detalle, proximo: h.proximo, usuario: h.usuario })) : []);
  const ultima = estado.datos?.actualizado;
  // HU-016: los avances con el interesado (llamadas, WhatsApp, visitas, cotizaciones…) se pueden ver solos
  const avances = items.filter((h) => esAvance(h.tipo));
  const visibles = soloAvances ? avances : items;
  return (
    <Modal abierto onClose={onClose} titulo={`Historial · ${lead.nomlea}`} ancho="max-w-xl" sinAvisoCambios confirmarGuardar={false}
      pie={<button className="btn btn-secondary !py-2" onClick={onClose}>Cerrar</button>}>
      <div data-historial-lead>
        {ultima?.fecha && (
          <div className="mb-4 rounded-xl bg-marino-50 px-4 py-3 dark:bg-white/10">
            <p className="text-[12.5px] font-semibold text-marino-700 dark:text-white/80">Última actualización</p>
            <p className="text-[14px] font-semibold text-marino dark:text-white">{fechaCompleta(ultima.fecha)}{ultima.usuario ? ` · ${ultima.usuario}` : " · Web"}</p>
            {ultima.detalle && <p className="text-[13px] text-slate-600 dark:text-slate-300">{textoDetalleHistorial(ultima.detalle)}</p>}
          </div>
        )}
        {estado.cargando && <p className="text-[13.5px] text-slate-500">Cargando el historial…</p>}
        {estado.error && <Aviso tipo="error">{estado.error}</Aviso>}
        {!estado.cargando && !estado.error && items.length === 0 && <p className="text-[13.5px] text-slate-500">Todavía no hay cambios registrados.</p>}
        {items.length > 0 && (
          <div className="mb-3 flex gap-1.5" role="group" aria-label="Qué mostrar" data-filtro-historial>
            {[[false, `Todo (${items.length})`], [true, `Solo avances (${avances.length})`]].map(([v, t]) => (
              <button key={t} type="button" aria-pressed={soloAvances === v} onClick={() => setSoloAvances(v)}
                className={`rounded-full px-3 py-1 text-[12.5px] font-semibold ${soloAvances === v ? "bg-marino text-white dark:bg-white dark:text-marino" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"}`}>{t}</button>
            ))}
          </div>
        )}
        {soloAvances && avances.length === 0 && <p className="text-[13.5px] text-slate-500">Todavía no hay avances registrados con este interesado.</p>}
        <ol className="space-y-3 border-l-2 border-slate-200 pl-4 dark:border-white/15">
          {visibles.map((h) => (
            <li key={h.codhle} className="relative" data-historial-item={h.tipo}>
              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-marino dark:bg-white" />
              <p className="text-[12.5px] text-slate-400">{fechaCompleta(h.fecha)} · {h.usuario || "Web"}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[14px]">
                <b className="text-marino dark:text-white">{textoTipo(h.tipo)}</b>
                {h.estadoNuevo && h.estadoAnterior && <Pill tono="marino">{estadoTexto(h.estadoAnterior)} → {estadoTexto(h.estadoNuevo)}</Pill>}
              </p>
              {h.detalle && <p className="mt-0.5 whitespace-pre-line text-[13.5px] text-slate-600 dark:text-slate-300">{textoDetalleHistorial(h.detalle)}</p>}
              {h.proximo && <p className="mt-0.5 text-[12.5px] text-slate-500">Próximo contacto: {fechaCompleta(h.proximo)}</p>}
            </li>
          ))}
        </ol>
        {lead.obslea && <p className="mt-4 text-[12.5px] text-slate-500">Al registrarse: {lead.obslea}</p>}
      </div>
    </Modal>
  );
}
