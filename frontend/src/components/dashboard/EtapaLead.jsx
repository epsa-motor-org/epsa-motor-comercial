// HU-017 · Etapa del interesado y color de su preferencia (contrato de Michelle, docs/HU-017.md)
// · Cambio manual de etapa: Nuevo, Contactado, En seguimiento o Cerrado. Cerrar o reabrir pide motivo. Se envía la
//   versión de la etapa que se vio: si otra persona la cambió antes, la base lo rechaza y se actualiza la lista.
// · «Venta concretada» (Convertido) no se elige aquí: la pone la venta vinculada y se reconcilia al cancelar o corregir.
// · Color de interés: desplegable con los colores del catálogo del modelo más «Por definir». Un color antiguo escrito a
//   mano se sigue mostrando, pero para cambiarlo se elige uno del catálogo.
import { useEffect, useState } from "react";
import { cambiarEtapaLeadApi, guardarColorLeadApi } from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import * as H from "../../lib/hu017";
import { formularioPedidoApi } from "../../servicios/pedidoCentral";
import { sinRespuesta } from "../../servicios/central";
import { Aviso, Campo, Modal, useToast } from "../ui";

export const ETIQUETA_ETAPA = { Nuevo: "Nuevo", Contactado: "Contactado", "En seguimiento": "En seguimiento", Convertido: "Venta concretada", Cerrado: "Cerrado sin venta" };

// ---------------------------------------------------------------------------------------------
// Cambiar la etapa
// ---------------------------------------------------------------------------------------------
export function ModalEtapaLead({ lead, onClose, onHecho }) {
  const toast = useToast();
  const [f, setF] = useState({ etapa: "", motivo: "" });
  const [err, setErr] = useState({}); const [enviando, setEnviando] = useState(false);
  const [abiertoPara, setAbiertoPara] = useState("");
  const clave = lead ? String(lead.codlea) : "";
  if (abiertoPara !== clave) { setAbiertoPara(clave); setF({ etapa: "", motivo: "" }); setErr({}); setEnviando(false); }
  if (!lead) return null;

  const actual = lead.estlea;
  const destinos = H.etapasDestino(actual);
  const pideMotivo = H.requiereMotivo(actual, f.etapa);
  const sinVersion = !(Number(lead.versionEtapa) > 0);
  const set = (k, v) => { setF((p) => ({ ...p, [k]: v })); setErr((e) => ({ ...e, [k]: undefined, general: undefined })); };

  async function guardar(e) {
    e.preventDefault();
    if (enviando) return;
    const x = H.errorCambioEtapa({ actual, nueva: f.etapa, motivo: f.motivo });
    setErr(x);
    if (Object.keys(x).length) return;
    setEnviando(true);
    try {
      const r = await cambiarEtapaLeadApi({ codlea: lead.codlea, etapa: f.etapa, motivo: f.motivo.replace(/\s+/g, " ").trim(), version: lead.versionEtapa });
      toast(r?.cambio === false ? "La etapa ya estaba así" : `Etapa actualizada: ${ETIQUETA_ETAPA[r?.etapa || f.etapa]}`);
      onHecho?.(); onClose();
    } catch (er) {
      // Sin respuesta: se vuelve a consultar; si la etapa ya quedó, se da por guardada (no se repite el envío)
      if (sinRespuesta(er)) { onHecho?.(); setErr({ general: "No se pudo confirmar el cambio porque falló la conexión. Se actualizó la lista: revisa la etapa antes de volver a intentarlo." }); setEnviando(false); return; }
      if (H.etapaDesactualizada(er)) onHecho?.();
      setErr({ general: H.mensajeEtapa(er) || mensajeError(er) }); setEnviando(false);
    }
  }

  return (
    <Modal abierto onClose={onClose} titulo={`Cambiar etapa · ${lead.nomlea}`} ancho="max-w-md" confirmarGuardar={false}
      pie={<><button className="btn btn-secondary !py-2" onClick={onClose}>{destinos.length ? "Cancelar" : "Cerrar"}</button>{destinos.length > 0 && <button form="f-etapa" className="btn btn-primary !py-2" disabled={enviando || sinVersion} data-guardar-etapa>{enviando ? "Guardando…" : "Guardar etapa"}</button>}</>}>
      <form id="f-etapa" onSubmit={guardar} className="space-y-4" noValidate data-modal-etapa={lead.codlea} data-version={lead.versionEtapa ?? ""}>
        <p className="text-[13.5px] text-slate-600 dark:text-slate-300">Etapa actual: <b data-etapa-actual={actual}>{ETIQUETA_ETAPA[actual] || actual}</b></p>
        {actual === "Convertido" ? (
          <Aviso tipo="info"><span data-convertido-protegido>Este interesado tiene una venta registrada, por eso figura como «Venta concretada». Esa etapa no se cambia a mano: si la venta se cancela o se corrige desde su ficha, la etapa se actualiza sola.</span></Aviso>
        ) : (
          <>
            {sinVersion && <Aviso tipo="aviso">La base conectada todavía no tiene el cambio de etapa de HU-017. Actualiza la página o avisa a soporte.</Aviso>}
            <Campo etiqueta="Nueva etapa" error={err.etapa}>
              <select id="etapa-nueva" className="field-input" value={f.etapa} onChange={(e) => set("etapa", e.target.value)}>
                <option value="">Elige la etapa</option>
                {destinos.map((x) => <option key={x} value={x}>{ETIQUETA_ETAPA[x]}</option>)}
              </select>
            </Campo>
            <Campo etiqueta={pideMotivo ? "Motivo" : "Motivo (opcional)"} error={err.motivo} ayuda={`${[...f.motivo].length}/${H.MAX_MOTIVO_ETAPA}${pideMotivo ? ". Obligatorio al cerrar o reabrir." : ""}`}>
              <textarea id="etapa-motivo" rows={3} maxLength={H.MAX_MOTIVO_ETAPA + 50} className="field-input" value={f.motivo} onChange={(e) => set("motivo", e.target.value)}
                placeholder={f.etapa === "Cerrado" ? "Ej.: compró en otra tienda" : actual === "Cerrado" ? "Ej.: volvió a escribir, quiere cotizar otra vez" : "Ej.: ya respondió por WhatsApp"} />
            </Campo>
            <p className="text-[12.5px] text-slate-500">«Venta concretada» no se marca aquí: se registra con «Venta concretada» o «Registrar venta», eligiendo al interesado.</p>
          </>
        )}
        {err.general && <Aviso tipo="error"><span data-error-etapa>{err.general}</span></Aviso>}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Color de interés por catálogo del modelo
// ---------------------------------------------------------------------------------------------
export function ModalColorLead({ lead, onClose, onHecho }) {
  const toast = useToast();
  const [form, setForm] = useState(null); const [errCarga, setErrCarga] = useState(null);
  const [valor, setValor] = useState(""); const [error, setError] = useState(""); const [enviando, setEnviando] = useState(false);
  const codlea = lead?.codlea;
  useEffect(() => {
    if (!codlea) return undefined;
    let vivo = true;
    setForm(null); setErrCarga(null); setError(""); setEnviando(false); setValor(H.valorColor(lead?.colorPreferencia));
    formularioPedidoApi().then((d) => { if (vivo) setForm(d); }).catch((e) => { if (vivo) setErrCarga(e); });
    return () => { vivo = false; };
  }, [codlea]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lead) return null;
  const pref = lead.colorPreferencia;
  const colores = H.coloresDe(form, lead.codmod);
  const sinModelo = !lead.codmod;

  async function guardar(e) {
    e.preventDefault();
    if (enviando) return;
    const d = H.datosColor(valor);
    if (!d) { setError("Elige un color del catálogo o «Por definir»."); return; }
    setEnviando(true); setError("");
    try {
      await guardarColorLeadApi({ codlea: lead.codlea, ...d });
      toast(d.porDefinir ? "Color por definir" : `Color guardado: ${colores.find((c) => String(c.codcmo) === valor)?.nombre || ""}`);
      onHecho?.(); onClose();
    } catch (er) {
      if (sinRespuesta(er)) onHecho?.();
      setError(sinRespuesta(er) ? "No se pudo confirmar si se guardó porque falló la conexión. Se actualizó la lista: revisa el color antes de volver a intentarlo." : mensajeError(er));
      setEnviando(false);
    }
  }

  return (
    <Modal abierto onClose={onClose} titulo={`Color de interés · ${lead.nomlea}`} ancho="max-w-md" confirmarGuardar={false}
      pie={<><button className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button><button form="f-color-lead" className="btn btn-primary !py-2" disabled={enviando || !form || sinModelo} data-guardar-color>{enviando ? "Guardando…" : "Guardar color"}</button></>}>
      <form id="f-color-lead" onSubmit={guardar} className="space-y-4" noValidate data-modal-color={lead.codlea}>
        <p className="text-[13.5px] text-slate-600 dark:text-slate-300">Modelo de interés: <b>{lead.nommod || "Sin modelo"}</b>. Color actual: <b data-color-actual={pref?.estado || ""}>{H.textoColor(pref, lead.collea)}</b></p>
        {sinModelo && <Aviso tipo="aviso">Este interesado no tiene modelo de interés: sin modelo no hay colores del catálogo para elegir.</Aviso>}
        {H.esHistorico(pref) && <Aviso tipo="aviso"><span data-color-historico>«{pref.nombre}» se guardó como texto, antes del catálogo de colores. Se conserva como antecedente; para cambiarlo elige un color del catálogo o «Por definir».</span></Aviso>}
        {errCarga && <Aviso tipo="error">No se pudieron cargar los colores: {mensajeError(errCarga)}</Aviso>}
        {!form && !errCarga && !sinModelo && <p className="text-[13.5px] text-slate-500">Cargando los colores del modelo…</p>}
        {form && !sinModelo && (
          <Campo etiqueta="Color solicitado" error={error} ayuda={colores.length ? "Colores activos del catálogo de este modelo." : "Este modelo no tiene colores activos en el catálogo: solo se puede dejar «Por definir»."}>
            <select id="lead-color" className="field-input" value={valor} onChange={(e) => { setValor(e.target.value); setError(""); }} data-colores={colores.length}>
              <option value="">Elige el color</option>
              {colores.map((c) => <option key={c.codcmo} value={String(c.codcmo)}>{c.nombre}</option>)}
              <option value={H.VALOR_POR_DEFINIR}>{H.POR_DEFINIR}</option>
            </select>
          </Campo>
        )}
        {error && (!form || sinModelo) && <Aviso tipo="error">{error}</Aviso>}
      </form>
    </Modal>
  );
}
