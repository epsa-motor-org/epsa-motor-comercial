// HU-017 · Etapa del interesado y color de su preferencia (contrato de Michelle, docs/HU-017.md)
// · Cambio manual de etapa: Nuevo, Contactado, En seguimiento o Cerrado. Cerrar o reabrir pide motivo. Se envía la
//   versión de la etapa que se vio: si otra persona la cambió antes, la base lo rechaza y se actualiza la lista.
// · «Venta concretada» (Convertido) no se elige aquí: la pone la venta vinculada y se reconcilia al cancelar o corregir.
// · Color de interés: desplegable con los colores del catálogo del modelo más «Por definir». Un color antiguo escrito a
//   mano se sigue mostrando, pero para cambiarlo se elige uno del catálogo.
import { useEffect, useState } from "react";
import { actualizarInteresLeadApi, cambiarEtapaLeadApi } from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import * as H from "../../lib/hu017";
import { formularioPedidoApi } from "../../servicios/pedidoCentral";
import { COLORES_TECHO_OPCIONES } from "../../servicios/ventaCentral";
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
// Preferencias de vehículo y techo del interesado (modelo, color de moto, techo y color de techo)
// Reutilizable tanto en el modal independiente (Seguimiento/Leads) como dentro de Registrar avance.
// ---------------------------------------------------------------------------------------------
const VALOR_OTRO_COLOR_TECHO = "__otro__";
const DECISIONES_TECHO = [
  { valor: "Con techo", etiqueta: "Con techo" },
  { valor: "Sin techo", etiqueta: "Sin techo" },
  { valor: "Por definir", etiqueta: "Por definir" },
];

export function estadoInicialInteres(lead, form = null) {
  const codmod = String(lead?.codmod || lead?.modelo?.codmod || "");
  const techo = H.techoEfectivoLead(lead);
  const tiposCon = (form?.tiposTecho || []).filter((t) => !/^sin techo$/i.test(String(t?.nombre || "").trim()));
  let codtte = techo?.codtte ? String(techo.codtte) : "";
  if (!codtte && techo?.decision === "Con techo" && techo?.nombre && tiposCon.length) {
    const match = tiposCon.find((t) => H.mismoTexto(t.nombre, techo.nombre));
    if (match) codtte = String(match.codtte);
  }
  const colorTecho = String(techo?.color || "").trim();
  const esEstandar = colorTecho && COLORES_TECHO_OPCIONES.some((c) => H.mismoTexto(c, colorTecho));
  const colorTechoSel = !colorTecho
    ? ""
    : esEstandar
      ? COLORES_TECHO_OPCIONES.find((c) => H.mismoTexto(c, colorTecho))
      : VALOR_OTRO_COLOR_TECHO;
  return {
    codmod,
    color: H.valorColor(lead?.colorPreferencia),
    decisionTecho: techo?.decision || "",
    codtte,
    colorTechoSel,
    colorTechoOtro: !colorTecho || esEstandar ? "" : colorTecho,
  };
}

export function datosInteresParaApi(codlea, estado) {
  const codmod = estado.codmod ? Number(estado.codmod) : null;
  const colorDatos = codmod ? H.datosColor(estado.color) : null;
  const decisionTecho = estado.decisionTecho || null;
  const colorTecho = decisionTecho === "Con techo"
    ? (estado.colorTechoSel === VALOR_OTRO_COLOR_TECHO ? estado.colorTechoOtro : estado.colorTechoSel).trim() || null
    : null;
  return {
    codlea: Number(codlea),
    codmod,
    codcmo: colorDatos?.codcmo ?? null,
    colorPorDefinir: colorDatos?.porDefinir === true,
    decisionTecho,
    codtte: decisionTecho === "Con techo" && estado.codtte ? Number(estado.codtte) : null,
    colorTecho,
  };
}

export function validarInteresLead(estado, form) {
  if (estado.decisionTecho === "Con techo" && !estado.codtte) {
    return "Elige el tipo de techo o cambia a «Sin techo» / «Por definir».";
  }
  if (estado.decisionTecho === "Con techo" && estado.colorTechoSel === VALOR_OTRO_COLOR_TECHO && !estado.colorTechoOtro.trim()) {
    return "Escribe el color de techo o elige uno de la lista.";
  }
  if (estado.codmod && estado.color && estado.color !== H.VALOR_POR_DEFINIR) {
    const colores = H.coloresDe(form, estado.codmod);
    if (colores.length && !colores.some((c) => String(c.codcmo) === String(estado.color))) {
      return "El color elegido no corresponde al modelo seleccionado.";
    }
  }
  return "";
}

export function CamposInteresLead({ idPrefijo = "lead-int", lead, form, errCarga, estado, onCambio, error = "" }) {
  const modelos = form?.modelos || [];
  const tiposTecho = (form?.tiposTecho || []).filter((t) => !/^sin techo$/i.test(String(t?.nombre || "").trim()));
  const colores = H.coloresDe(form, estado.codmod);
  const pref = lead?.colorPreferencia;
  const mismoModeloInicial = String(estado.codmod || "") === String(lead?.codmod || lead?.modelo?.codmod || "");

  const cambiarModelo = (nuevoCodmod) => {
    const coloresActuales = H.coloresDe(form, estado.codmod);
    const nombreColorPrevio = coloresActuales.find((c) => String(c.codcmo) === String(estado.color))?.nombre || "";
    const coloresNuevos = H.coloresDe(form, nuevoCodmod);
    const equivalente = nombreColorPrevio
      ? coloresNuevos.find((c) => H.mismoTexto(c.nombre, nombreColorPrevio))
      : null;
    onCambio({
      ...estado,
      codmod: nuevoCodmod,
      color: !nuevoCodmod ? "" : equivalente ? String(equivalente.codcmo) : H.VALOR_POR_DEFINIR,
    });
  };

  const cambiarDecision = (nueva) => {
    const sig = estado.decisionTecho === nueva ? "" : nueva;
    onCambio({
      ...estado,
      decisionTecho: sig,
      ...(sig !== "Con techo" ? { codtte: "", colorTechoSel: "", colorTechoOtro: "" } : {}),
    });
  };

  if (errCarga) {
    return <Aviso tipo="error">No se pudo cargar el catálogo de modelos y techos: {mensajeError(errCarga)}</Aviso>;
  }
  if (!form) {
    return <p className="text-[13px] text-slate-500">Cargando catálogo de modelos, colores y techos…</p>;
  }

  return (
    <div className="space-y-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Modelo de interés">
          <select
            id={`${idPrefijo}-modelo`}
            className="field-input"
            value={estado.codmod}
            onChange={(e) => cambiarModelo(e.target.value)}
            data-lead-modelo
          >
            <option value="">Sin modelo específico</option>
            {modelos.map((m) => (
              <option key={m.codmod} value={String(m.codmod)}>{m.nombre}</option>
            ))}
          </select>
        </Campo>

        <Campo
          etiqueta="Color de moto"
          ayuda={!estado.codmod ? "Elige primero el modelo." : colores.length ? undefined : "Sin colores activos: quedará por definir."}
        >
          <select
            id={`${idPrefijo}-color`}
            className="field-input"
            value={estado.color}
            disabled={!estado.codmod}
            onChange={(e) => onCambio({ ...estado, color: e.target.value })}
            data-colores={colores.length}
            data-lead-color
          >
            <option value="">{mismoModeloInicial && H.esHistorico(pref) ? `${pref.nombre} (conservar anterior)` : "Elige el color"}</option>
            {colores.map((c) => (
              <option key={c.codcmo} value={String(c.codcmo)}>{c.nombre}</option>
            ))}
            <option value={H.VALOR_POR_DEFINIR}>{H.POR_DEFINIR}</option>
          </select>
        </Campo>
      </div>

      {mismoModeloInicial && H.esHistorico(pref) && !estado.color && (
        <p className="text-[12px] text-amber-700 dark:text-amber-300" data-color-historico>
          Color anterior guardado como texto («{pref.nombre}»). Puedes conservarlo o elegir uno del catálogo.
        </p>
      )}

      <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-marino dark:text-white">Techo de interés</span>
          {estado.decisionTecho && (
            <button
              type="button"
              onClick={() => cambiarDecision(estado.decisionTecho)}
              className="text-[11.5px] font-medium text-slate-400 hover:text-marino dark:hover:text-white"
            >
              Limpiar techo
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Decisión de techo">
          {DECISIONES_TECHO.map((op) => {
            const activo = estado.decisionTecho === op.valor;
            return (
              <button
                key={op.valor}
                type="button"
                aria-pressed={activo}
                onClick={() => onCambio({
                  ...estado,
                  decisionTecho: op.valor,
                  ...(op.valor !== "Con techo" ? { codtte: "", colorTechoSel: "", colorTechoOtro: "" } : {}),
                })}
                className={`rounded-lg border px-2.5 py-2 text-[12px] font-semibold transition ${
                  activo
                    ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
                    : "border-slate-200 bg-white text-slate-600 hover:border-marino/40 hover:text-marino dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:text-white"
                }`}
              >
                {op.etiqueta}
              </button>
            );
          })}
        </div>

        {estado.decisionTecho === "Con techo" && (
          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <Campo etiqueta="Tipo de techo">
              <select
                id={`${idPrefijo}-tipo-techo`}
                className="field-input"
                value={estado.codtte}
                onChange={(e) => onCambio({ ...estado, codtte: e.target.value })}
                data-lead-tipo-techo
              >
                <option value="">Elige el tipo de techo</option>
                {tiposTecho.map((t) => (
                  <option key={t.codtte} value={String(t.codtte)}>
                    {t.nombre}{Number(t.adicionalReferencial) > 0 ? ` (+S/ ${Number(t.adicionalReferencial).toLocaleString("es-PE")})` : ""}
                  </option>
                ))}
              </select>
            </Campo>

            <Campo etiqueta="Color de techo (opcional)">
              <select
                id={`${idPrefijo}-color-techo`}
                className="field-input"
                value={estado.colorTechoSel}
                onChange={(e) => onCambio({
                  ...estado,
                  colorTechoSel: e.target.value,
                  colorTechoOtro: e.target.value === VALOR_OTRO_COLOR_TECHO ? estado.colorTechoOtro : "",
                })}
                data-lead-color-techo
              >
                <option value="">Por definir / sin especificar</option>
                {COLORES_TECHO_OPCIONES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                <option value={VALOR_OTRO_COLOR_TECHO}>Otro color…</option>
              </select>
            </Campo>

            {estado.colorTechoSel === VALOR_OTRO_COLOR_TECHO && (
              <Campo etiqueta="Especifica el color de techo" className="sm:col-span-2">
                <input
                  id={`${idPrefijo}-color-techo-otro`}
                  className="field-input"
                  maxLength={80}
                  value={estado.colorTechoOtro}
                  onChange={(e) => onCambio({ ...estado, colorTechoOtro: e.target.value })}
                  placeholder="Ej.: Blanco con franja roja"
                />
              </Campo>
            )}
          </div>
        )}
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

export function ModalInteresLead({ lead, onClose, onHecho }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [errCarga, setErrCarga] = useState(null);
  const [estado, setEstado] = useState(() => estadoInicialInteres(null));
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const codlea = lead?.codlea;

  useEffect(() => {
    if (!codlea) return undefined;
    let vivo = true;
    setForm(null); setErrCarga(null); setError(""); setEnviando(false);
    setEstado(estadoInicialInteres(lead));
    formularioPedidoApi()
      .then((d) => {
        if (!vivo) return;
        setForm(d);
        setEstado(estadoInicialInteres(lead, d));
      })
      .catch((e) => { if (vivo) setErrCarga(e); });
    return () => { vivo = false; };
  }, [codlea]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lead) return null;

  async function guardar(e) {
    e.preventDefault();
    if (enviando || !form) return;
    const msg = validarInteresLead(estado, form);
    if (msg) { setError(msg); return; }
    setEnviando(true); setError("");
    try {
      await actualizarInteresLeadApi(datosInteresParaApi(lead.codlea, estado));
      toast("Preferencias de vehículo y techo actualizadas");
      onHecho?.(); onClose();
    } catch (er) {
      if (sinRespuesta(er)) onHecho?.();
      setError(sinRespuesta(er) ? "No se pudo confirmar si se guardó porque falló la conexión. Se actualizó la lista: revisa los datos antes de reintentar." : mensajeError(er));
      setEnviando(false);
    }
  }

  return (
    <Modal
      abierto
      onClose={onClose}
      titulo={`Moto y techo de interés · ${lead.nomlea}`}
      ancho="max-w-lg"
      confirmarGuardar={false}
      pie={(
        <>
          <button className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button>
          <button
            form="f-interes-lead"
            className="btn btn-primary !py-2"
            disabled={enviando || !form}
            data-guardar-color
            data-guardar-interes
          >
            {enviando ? "Guardando…" : "Guardar cambios"}
          </button>
        </>
      )}
    >
      <form id="f-interes-lead" onSubmit={guardar} className="space-y-4" noValidate data-modal-color={lead.codlea} data-modal-interes={lead.codlea}>
        <p className="text-[13px] text-slate-500 dark:text-slate-400">
          Actualiza el modelo, color de moto, techo y color de techo que eligió el interesado. Al concretar la venta se precargarán automáticamente.
        </p>
        <CamposInteresLead
          idPrefijo="modal-int"
          lead={lead}
          form={form}
          errCarga={errCarga}
          estado={estado}
          onCambio={(next) => { setEstado(next); setError(""); }}
          error={error}
        />
      </form>
    </Modal>
  );
}

// Alias de compatibilidad
export const ModalColorLead = ModalInteresLead;
