// Metas mensuales por sede (HU-025 / EMT-203), conectada a la base central.
// Solo Gerente y Administradora la ven y la administran (la base también lo exige). Las ventas del mes las cuenta la
// base: ventas Registradas de la sede de atención en el mes calendario de Lima; las canceladas no cuentan.
// Una sede sin meta se muestra «Sin meta» (no 0 %). El porcentaje real puede pasar de 100 %; la barra llega hasta el borde.
import { useState } from "react";
import { metaCrearApi, metaEditarApi, metaEliminarApi, metasConsultarApi } from "../../lib/api";
import * as M from "../../lib/metas";
import { useConsultaCentral } from "../../servicios/central";
import { AvisoConexion } from "../../components/dashboard/Central";
import { Aviso, Campo, Card, Modal, PageHeader, Stat, Vacio, btnMini, btnMiniPeligro, useConfirm, useToast } from "../../components/ui";

const COLOR_BARRA = { cumplida: "bg-emerald-500", "en-camino": "bg-amber-500", baja: "bg-acento" };

export default function MetasCentral() {
  const toast = useToast(); const confirmar = useConfirm();
  const [mes, setMes] = useState(M.mesLima());
  const consulta = useConsultaCentral(() => metasConsultarApi(M.primerDia(mes)), [mes], { clave: `metas:${mes}` });
  const items = M.itemsDe(consulta.data);
  const r = M.resumen(items);
  const sinMeta = items.filter((i) => i.meta === null);
  const listo = consulta.data !== null;
  const [modal, setModal] = useState(null); // { item } edita; { nueva: true } registra
  const [f, setF] = useState({ codsed: "", meta: "" });
  const [err, setErr] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [eliminando, setEliminando] = useState("");

  const abrirNueva = (item = null) => {
    setErr({});
    setF({ codsed: item?.codsed || (sinMeta.length === 1 ? sinMeta[0].codsed : ""), meta: "" });
    setModal({ nueva: true });
  };
  const abrirEdicion = (item) => { setErr({}); setF({ codsed: item.codsed, meta: String(item.meta) }); setModal({ item }); };
  const cerrar = () => { if (!enviando) setModal(null); };

  async function guardar(e) {
    e.preventDefault();
    if (enviando) return;
    const x = {};
    if (modal?.nueva && !f.codsed) x.codsed = "Elige la sede.";
    const em = M.errorMeta(f.meta);
    if (em) x.meta = em;
    setErr(x);
    if (Object.keys(x).length) return;
    setEnviando(true);
    try {
      const meta = Number(f.meta.trim());
      if (modal.item) await metaEditarApi({ codmet: modal.item.codmet, meta });
      else await metaCrearApi({ codsed: f.codsed, mes: M.primerDia(mes), meta });
      const sede = items.find((i) => i.codsed === (modal.item?.codsed || f.codsed))?.sede || "la sede";
      toast(modal.item ? `Meta de ${sede} actualizada a ${meta}.` : `Meta de ${sede} registrada: ${meta}.`);
      setModal(null);
      await consulta.refrescar(true);
    } catch (er) {
      const texto = M.mensajeMeta(er);
      if (M.metaDesactualizada(er)) { setModal(null); toast(texto, "error"); consulta.refrescar(true); }
      else setErr({ general: texto });
    } finally { setEnviando(false); }
  }

  async function eliminar(item) {
    if (eliminando) return;
    const ok = await confirmar({ titulo: "Eliminar meta", texto: `¿Eliminar la meta de ${item.sede} para ${M.nombreMes(mes)}? Las ventas registradas no se borran.`, boton: "Eliminar", peligro: true });
    if (!ok) return;
    setEliminando(item.codmet);
    try { await metaEliminarApi(item.codmet); toast(`Meta de ${item.sede} eliminada.`); }
    catch (er) { toast(M.mensajeMeta(er), "error"); }
    finally { setEliminando(""); consulta.refrescar(true); }
  }

  const faltaSql = consulta.error?.detalle?.faltaSql;
  return (
    <div data-metas>
      <PageHeader titulo="Metas mensuales" subtitulo="Meta por sede frente a las ventas registradas del mes.">
        <input type="month" className="field-input !w-auto" value={mes} onChange={(e) => setMes(M.mesValido(e.target.value) ? e.target.value : M.mesLima())} aria-label="Mes" data-mes-metas />
        {listo && sinMeta.length > 0 && <button className="btn btn-primary !py-2.5" onClick={() => abrirNueva()} data-registrar-meta>+ Registrar meta</button>}
      </PageHeader>

      {faltaSql
        ? <div className="mb-4"><Aviso tipo="aviso"><b>Metas todavía no está habilitado en el sistema.</b> Avisa al equipo técnico.</Aviso></div>
        : <AvisoConexion consulta={consulta} que="las metas" />}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3" data-resumen-metas>
        <Stat etiqueta="Meta del mes" valor={listo ? (r.sedesConMeta ? r.meta : "—") : "…"} />
        <Stat etiqueta="Ventas registradas" valor={listo ? r.ventas : "…"} tono="verde" />
        <Stat etiqueta="Cumplimiento" valor={listo ? M.textoPorcentaje(r.porcentaje) : "…"} tono={r.porcentaje === null ? "marino" : r.porcentaje >= 100 ? "verde" : "ambar"} />
      </div>

      {listo && items.length === 0 && <div className="mt-6"><Vacio titulo="No hay sedes de venta activas" texto="Cuando haya sedes activas podrás registrar sus metas." /></div>}
      {listo && items.length > 0 && (
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-lista-metas>
          {items.map((i) => (
            <Card key={i.codsed}>
              <div data-meta-sede={i.codsed} data-estado-meta={M.tonoDe(i.porcentaje)}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[17px] font-bold text-marino dark:text-white">{i.sede}</h3>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${i.meta === null ? "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300" : "bg-marino/10 text-marino dark:bg-white/10 dark:text-white"}`} data-meta-valor={i.meta ?? ""}>
                    {i.meta === null ? "Sin meta" : `Meta ${i.meta}`}
                  </span>
                </div>
                {i.meta === null ? (
                  <p className="mt-4 text-[13px] text-slate-500" data-ventas-sede={i.ventas}>{i.ventas === 1 ? "1 venta registrada" : `${i.ventas} ventas registradas`} este mes.</p>
                ) : (
                  <div className="mt-4">
                    <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" role="progressbar" aria-valuenow={Math.round(M.anchoBarra(i.porcentaje))} aria-valuemin={0} aria-valuemax={100} aria-label={`Cumplimiento de ${i.sede}`}>
                      <div className={`h-full rounded-full ${COLOR_BARRA[M.tonoDe(i.porcentaje)]}`} style={{ width: `${M.anchoBarra(i.porcentaje)}%` }} />
                    </div>
                    <p className="mt-1.5 flex items-baseline justify-between text-[12.5px] text-slate-500">
                      <span data-ventas-sede={i.ventas}>{i.ventas} de {i.meta} {i.meta === 1 ? "venta" : "ventas"}</span>
                      <span className="cifra text-[14px] font-bold text-marino dark:text-white" data-porcentaje={i.porcentaje}>{M.textoPorcentaje(i.porcentaje)}</span>
                    </p>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {i.meta === null
                    ? <button className={btnMini} onClick={() => abrirNueva(i)} data-registrar-meta-sede>Registrar meta</button>
                    : <>
                      <button className={btnMini} onClick={() => abrirEdicion(i)} data-editar-meta>Editar meta</button>
                      <button className={btnMiniPeligro} disabled={eliminando === i.codmet} onClick={() => eliminar(i)} data-eliminar-meta>{eliminando === i.codmet ? "Eliminando…" : "Eliminar"}</button>
                    </>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal abierto={!!modal} onClose={cerrar} titulo={modal?.item ? `Editar meta de ${modal.item.sede}` : "Registrar meta"} ancho="max-w-md"
        confirmarGuardar={modal?.item ? { validar: () => !M.errorMeta(f.meta), titulo: "¿Guardar la nueva meta?", texto: `La meta de ${modal.item.sede} para ${M.nombreMes(mes)} pasa de ${modal.item.meta} a ${f.meta.trim()}.`, boton: "Sí, guardar" } : false}
        pie={<><button type="button" className="btn btn-secondary !py-2" onClick={cerrar} disabled={enviando}>Cancelar</button><button form="f-meta" className="btn btn-primary !py-2" disabled={enviando} data-guardar-meta>{enviando ? "Guardando…" : "Guardar meta"}</button></>}>
        <form id="f-meta" onSubmit={guardar} className="grid gap-4" noValidate data-modal-meta>
          <p className="text-[13px] text-slate-500">Mes: <b className="text-marino dark:text-white">{M.nombreMes(mes)}</b></p>
          {modal?.nueva && (
            <Campo etiqueta="Sede" error={err.codsed}>
              <select id="meta-sede" className="field-input" value={f.codsed} onChange={(e) => { setF({ ...f, codsed: e.target.value }); setErr((p) => ({ ...p, codsed: undefined })); }}>
                <option value="">Elige la sede</option>
                {sinMeta.map((i) => <option key={i.codsed} value={i.codsed}>{i.sede}</option>)}
              </select>
            </Campo>
          )}
          <Campo etiqueta={`Meta de ventas (${M.META_MIN} a ${M.META_MAX})`} error={err.meta}>
            <input id="meta-valor" className="field-input" inputMode="numeric" autoComplete="off" maxLength={6} value={f.meta} onChange={(e) => { setF({ ...f, meta: e.target.value }); setErr((p) => ({ ...p, meta: undefined, general: undefined })); }} />
          </Campo>
          {err.general && <p className="text-[12.5px] font-medium text-acento" role="alert" data-error-meta>{err.general}</p>}
        </form>
      </Modal>
    </div>
  );
}
