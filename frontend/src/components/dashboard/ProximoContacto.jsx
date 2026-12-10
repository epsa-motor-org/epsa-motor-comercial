// HU-018 · Programar o reprogramar el próximo contacto de un interesado (contrato de Michelle, docs/HU-018.md)
// Se elige un día de Lima (hoy o después). Se envía la versión que se vio: si otra persona lo cambió antes, la base
// lo rechaza, se avisa y la lista se actualiza. La base guarda el antes y el después con autor y hora.
import { useState } from "react";
import { programarProximoContactoApi } from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import { compromisoDe, errorProximo, mensajeProximo, proximoDesactualizado, textoCompromiso, textoDia } from "../../lib/proximo";
import { hoyLocal } from "../../lib/validar";
import { sinRespuesta } from "../../servicios/central";
import { Aviso, Campo, Modal, useToast } from "../ui";

export function ModalProximoContacto({ lead, nombreDe, onClose, onHecho }) {
  const toast = useToast();
  const [fecha, setFecha] = useState("");
  const [error, setError] = useState(""); const [enviando, setEnviando] = useState(false);
  const [abiertoPara, setAbiertoPara] = useState("");
  const clave = lead ? String(lead.codlea) : "";
  if (abiertoPara !== clave) { setAbiertoPara(clave); setFecha(""); setError(""); setEnviando(false); }
  if (!lead) return null;

  const hoy = hoyLocal();
  const c = compromisoDe(lead, hoy);
  const version = Number(lead.versionProximoContacto);
  const sinVersion = !Number.isInteger(version) || version < 1;

  async function guardar(e) {
    e.preventDefault();
    if (enviando) return;
    const x = errorProximo({ fecha, requerido: true, hoy });
    if (x) { setError(x); return; }
    setEnviando(true); setError("");
    try {
      const r = await programarProximoContactoApi({ codlea: lead.codlea, fecha, version });
      toast(c && r?.proximoContacto === c.fecha ? "La fecha ya estaba programada" : `Próximo contacto: ${textoDia(fecha)}`);
      onHecho?.(); onClose();
    } catch (er) {
      // Sin respuesta: se vuelve a consultar; repetir el mismo día no duplica nada (la base lo trata como ya hecho)
      if (sinRespuesta(er)) { onHecho?.(); setError("No se pudo confirmar el cambio porque falló la conexión. Se actualizó la lista: revisa la fecha antes de volver a intentarlo."); setEnviando(false); return; }
      if (proximoDesactualizado(er)) onHecho?.();
      setError(mensajeProximo(er) || mensajeError(er)); setEnviando(false);
    }
  }

  return (
    <Modal abierto onClose={onClose} titulo={`${c ? "Reprogramar contacto" : "Programar contacto"} · ${lead.nomlea}`} ancho="max-w-md" confirmarGuardar={false}
      pie={<><button className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button><button form="f-proximo" className="btn btn-primary !py-2" disabled={enviando || sinVersion} data-guardar-proximo>{enviando ? "Guardando…" : "Guardar fecha"}</button></>}>
      <form id="f-proximo" onSubmit={guardar} className="space-y-4" noValidate data-modal-proximo={lead.codlea} data-version={lead.versionProximoContacto ?? ""}>
        <p className={`text-[13.5px] ${c?.vencido ? "font-semibold text-red-700 dark:text-red-300" : "text-slate-600 dark:text-slate-300"}`} data-compromiso={c ? (c.vencido ? "vencido" : "vigente") : "sin"}>
          {c ? textoCompromiso(c) : "Todavía no tiene un próximo contacto."}
        </p>
        {sinVersion && <Aviso tipo="aviso">La base conectada todavía no tiene el próximo contacto de HU-018. Actualiza la página o avisa a soporte.</Aviso>}
        <Campo etiqueta="Día del próximo contacto" error={error} ayuda="Hoy o un día posterior (hora de Lima). Si ya no hace falta seguirlo, cambia su etapa a Cerrado.">
          <input id="proximo-fecha" type="date" min={hoy} className="field-input" value={fecha} onChange={(e) => { setFecha(e.target.value); setError(""); }} />
        </Campo>
        <HistorialProximo eventos={lead.historialProximoContacto} nombreDe={nombreDe} />
      </form>
    </Modal>
  );
}

// Cambios del próximo contacto (historialProximoContacto de seguimiento_listar): antes, después, tipo y hora
const TIPO = { Programacion: "Programado", Reprogramacion: "Reprogramado", Cierre: "Quitado al cerrar" };
export function HistorialProximo({ eventos = [], nombreDe = () => "" }) {
  if (!eventos?.length) return null;
  return (
    <div className="space-y-1.5" data-historial-proximo>
      <p className="text-[12.5px] font-semibold text-slate-500">Próximo contacto</p>
      <ul className="space-y-1 text-[13px] text-slate-600 dark:text-slate-300">
        {eventos.slice(0, 10).map((e, i) => (
          <li key={`${e.fechaRegistro}-${i}`} data-evento-proximo={e.tipo}>
            <b>{TIPO[e.tipo] || e.tipo}</b>: {e.fechaAnterior ? textoDia(e.fechaAnterior) : "sin fecha"} → {e.fechaNueva ? textoDia(e.fechaNueva) : "sin fecha"}
            <span className="text-slate-400"> · {new Date(e.fechaRegistro).toLocaleString("es-PE", { timeZone: "America/Lima", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{nombreDe(e.actor) ? ` · ${nombreDe(e.actor)}` : ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
