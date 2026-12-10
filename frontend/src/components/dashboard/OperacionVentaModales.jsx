// Modales de operación de venta vigente: registrar pago posterior con voucher y editar venta antes de entregar
import { useEffect, useState } from "react";
import { proveedoresTechoApi } from "../../lib/api";
import * as S from "../../servicios/separacionCentral";
import * as V from "../../servicios/ventaCentral";
import { mensajeError } from "../../lib/errores";
import * as H from "../../lib/hu017";
import { Aviso, Campo, Modal, useToast } from "../ui";
import { VistaCaptura } from "./SepararCentral";

const MEDIOS = ["Yape / Plin", "Transferencia", "Efectivo", "Depósito"];
const VALOR_OTRO_COLOR = "__otro__";
const esElectronico = (m) => m === "Transferencia" || m === "Depósito" || m === "Yape / Plin";
const montoStr = (n) => (Number.isFinite(Number(n)) ? String(V.redondear(Number(n))).replace(".", ",") : "");

export function ModalAgregarPagoVenta({ venta, unidad, onClose, onGuardado }) {
  const toast = useToast();
  const saldo = V.redondear(Number(venta?.saldo) || 0);
  const [monto, setMonto] = useState(saldo > 0 ? montoStr(saldo) : "");
  const [fecha, setFecha] = useState(S.hoyLima());
  const [medio, setMedio] = useState("Yape / Plin");
  const [referencia, setReferencia] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [observacion, setObservacion] = useState("");
  const [guardando, setGuardando] = useState("");
  const [error, setError] = useState("");

  async function guardar(e) {
    e.preventDefault();
    if (guardando) return;
    setError("");
    const eM = V.errorMontoPago(monto, saldo);
    if (eM) { setError(eM); return; }
    // HU-017 (bancarización): el efectivo acumulado de la venta no pasa de S/ 2,000.00; el servidor también lo valida
    if (medio === "Efectivo") {
      const previo = H.sumaEfectivo(venta?.pagos, { medio: "medioPago", monto: "monto" });
      const total = V.redondear(previo + (S.leerMonto(monto) || 0));
      if (H.superaTope(total)) { setError(H.textoTope(total, { previo })); return; }
    }
    if (!fecha) { setError("Indica la fecha del pago."); return; }
    if (archivo) {
      const eC = S.errorCaptura(archivo);
      if (eC) { setError(eC); return; }
    }

    try {
      let rutaEvidencia = null;
      if (esElectronico(medio) && archivo) {
        setGuardando("Subiendo comprobante…");
        const up = await V.subirEvidenciaVentaApi(unidad.coduni, archivo);
        rutaEvidencia = up.rutaEvidencia;
      }
      setGuardando("Registrando pago…");
      await V.agregarPagoVentaApi(venta.codven, {
        monto: S.montoParaEnviar(monto),
        fecha,
        medioPago: medio,
        referencia: esElectronico(medio) ? (S.limpio(referencia) || null) : null,
        rutaEvidencia,
        observacion: S.limpio(observacion) || null,
      });
      toast("Pago registrado correctamente");
      onGuardado?.();
      onClose?.();
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      setGuardando("");
    }
  }

  return (
    <Modal
      abierto
      onClose={() => !guardando && onClose?.()}
      titulo="Registrar pago / abono"
      ancho="max-w-lg"
      sinAvisoCambios
      pie={
        <>
          <button type="button" className="btn btn-secondary !py-2" disabled={Boolean(guardando)} onClick={onClose}>
            Cancelar
          </button>
          <button form="f-pago-posterior" type="submit" className="btn btn-primary !py-2" disabled={Boolean(guardando)}>
            {guardando || "Guardar pago"}
          </button>
        </>
      }
    >
      <form id="f-pago-posterior" onSubmit={guardar} className="space-y-4" noValidate>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] dark:bg-white/[0.04]">
          <span className="text-slate-500 dark:text-slate-400">Saldo pendiente actual</span>
          <b className="cifra text-[15px] font-extrabold text-marino dark:text-white">{S.soles(saldo)}</b>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Monto recibido (S/) *">
            <input
              className="field-input cifra font-semibold"
              inputMode="decimal"
              autoComplete="off"
              value={monto}
              onChange={(e) => { setMonto(S.filtrarMonto(e.target.value, 6, monto)); setError(""); }}
            />
          </Campo>
          <Campo etiqueta="Fecha del pago *">
            <input
              type="date"
              className="field-input"
              max={S.hoyLima()}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </Campo>
        </div>

        <fieldset>
          <legend className="field-label">Medio de pago *</legend>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {MEDIOS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => { setMedio(m); setError(""); }}
                className={`rounded-xl border px-2.5 py-2 text-[12px] font-semibold transition ${
                  medio === m
                    ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                    : "border-slate-200 bg-white text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </fieldset>

        {esElectronico(medio) && (
          <div className="space-y-3 rounded-xl bg-slate-50/80 p-3 dark:bg-white/[0.03]">
            <Campo etiqueta="N° de operación / referencia (opcional)">
              <input
                className="field-input font-mono"
                maxLength={80}
                value={referencia}
                onChange={(e) => setReferencia(S.filtrarReferencia(e.target.value))}
                placeholder="Ej. 00459123"
              />
            </Campo>
            <Campo etiqueta="Adjuntar voucher o comprobante (imagen o PDF)">
              {archivo ? (
                <VistaCaptura archivo={archivo} guardada={false} onQuitar={() => setArchivo(null)} />
              ) : (
                <input
                  type="file"
                  accept={S.TIPOS_CAPTURA.join(",")}
                  className="field-input !py-1.5 text-[12px]"
                  onChange={(e) => setArchivo(e.target.files?.[0] || null)}
                />
              )}
            </Campo>
          </div>
        )}

        <Campo etiqueta="Nota / observación (opcional)">
          <input
            className="field-input"
            maxLength={300}
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            placeholder="Ej. Cancelación total mediante transferencia BCP"
          />
        </Campo>

        {error && <Aviso tipo="error">{error}</Aviso>}
      </form>
    </Modal>
  );
}

export function ModalEditarVentaPendiente({ venta, unidad, onClose, onGuardado }) {
  const toast = useToast();
  const obsPartes = V.partirObservacion(venta?.observacion);
  const entregaIni = /armada/i.test(obsPartes.entrega) ? "armada" : /embalada/i.test(obsPartes.entrega) ? "embalada" : "";

  const [sedes, setSedes] = useState([]);
  const [tiposTecho, setTiposTecho] = useState([]);
  const [proveedoresTecho, setProveedoresTecho] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  const colorInicial = String(venta?.techoColor || venta?.techo?.color || unidad?.colorTecho || "").trim();
  const colorMatch = colorInicial ? V.COLORES_TECHO_OPCIONES.find((c) => c.toLowerCase() === colorInicial.toLowerCase()) : "";

  const [f, setF] = useState({
    modalidad: venta?.modalidad || "Contado",
    fechaVenta: V.soloFecha(venta?.fechaVenta) || S.hoyLima(),
    codsedAtencion: venta?.sedeAtencion?.codsed ? String(venta.sedeAtencion.codsed) : "",
    codsedEntregaPrevista: venta?.sedeEntregaPrevista?.codsed ? String(venta.sedeEntregaPrevista.codsed) : "",
    entrega: entregaIni,
    precioBase: montoStr(venta?.precioBaseAcordado ?? 0),
    decisionTecho: venta?.techo?.decision || S.CON_TECHO,
    codtte: venta?.techo?.codtte ? String(venta.techo.codtte) : "",
    codproTecho: venta?.codproTecho ? String(venta.codproTecho) : (venta?.techo?.codpro ? String(venta.techo.codpro) : (unidad?.codpro ? String(unidad.codpro) : "")),
    colorTechoSel: colorInicial ? (colorMatch || VALOR_OTRO_COLOR) : "",
    colorTechoOtro: colorInicial && !colorMatch ? colorInicial : "",
    adicional: montoStr(venta?.adicionalTechoAcordado ?? 0),
    descuento: Number(venta?.descuento) > 0 ? montoStr(venta.descuento) : "",
    motivoDescuento: venta?.motivoDescuento || "",
    observacion: obsPartes.resto || "",
  });

  useEffect(() => {
    let vivo = true;
    Promise.all([
      V.sedesVentaApi(),
      S.formularioSeparacionApi(),
      proveedoresTechoApi().then((r) => r?.data || []).catch(() => []),
    ])
      .then(([ss, frm, provs]) => {
        if (!vivo) return;
        setSedes(ss || []);
        setTiposTecho(S.tiposConTecho(frm?.tiposTecho || []));
        setProveedoresTecho(Array.isArray(provs) ? provs : []);
        // Si aún no tiene sede de entrega y la unidad ya está en una sede, sugerirla
        setF((prev) => {
          if (prev.codsedEntregaPrevista) return prev;
          const sedeUbi = unidad?.ubicacion?.tipubi === "Sede"
            ? (ss || []).find((x) => x.nombre === unidad.ubicacion.nomubi)
            : null;
          return sedeUbi ? { ...prev, codsedEntregaPrevista: sedeUbi.codsed } : prev;
        });
      })
      .catch((er) => { if (vivo) setError(mensajeError(er)); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [unidad]);

  const nBase = S.leerMonto(f.precioBase);
  const nAdic = f.decisionTecho === S.CON_TECHO ? S.leerMonto(f.adicional) : 0;
  const nDesc = f.descuento.trim() ? S.leerMonto(f.descuento) : 0;
  const totalNuevo = Number.isFinite(nBase) && Number.isFinite(nAdic) && Number.isFinite(nDesc)
    ? V.redondear(nBase + nAdic - nDesc)
    : null;
  const recibido = V.redondear(Number(venta?.totalRecibido) || 0);
  const saldoNuevo = totalNuevo !== null ? V.redondear(totalNuevo - recibido) : null;

  async function guardar(e) {
    e.preventDefault();
    if (guardando) return;
    setError("");
    if (!Number.isFinite(nBase) || nBase <= 0) { setError("Indica un precio base válido mayor a 0."); return; }
    if (f.decisionTecho === S.CON_TECHO && !f.codtte) { setError("Elige el tipo de techo."); return; }
    const tipoElegido = tiposTecho.find((t) => String(t.codtte) === String(f.codtte));
    const reqMarca = f.decisionTecho === S.CON_TECHO && Boolean(tipoElegido) && proveedoresTecho.length > 0
      && Boolean(tipoElegido?.requiereProveedor ?? tipoElegido?.reqprotte ?? !/^lona$/i.test(tipoElegido?.nombre || ""));
    if (reqMarca && !f.codproTecho) { setError("Elige la marca de techo."); return; }
    const colorFinal = f.decisionTecho === S.CON_TECHO
      ? (f.colorTechoSel === VALOR_OTRO_COLOR ? S.limpio(f.colorTechoOtro) : f.colorTechoSel)
      : null;
    if (f.decisionTecho === S.CON_TECHO && f.colorTechoSel === VALOR_OTRO_COLOR && !colorFinal) {
      setError("Escribe el color de techo o elige uno de la lista.");
      return;
    }
    if (f.decisionTecho === S.CON_TECHO && (!Number.isFinite(nAdic) || nAdic < 0)) { setError("Indica un precio de techo válido (0 o mayor)."); return; }
    if (!Number.isFinite(nDesc) || nDesc < 0) { setError("Indica un descuento válido."); return; }
    if (totalNuevo === null || totalNuevo <= 0) { setError("El total de la venta debe ser mayor a 0."); return; }
    if (totalNuevo < recibido) {
      setError(`El nuevo total (${S.soles(totalNuevo)}) no puede ser menor a lo ya cobrado (${S.soles(recibido)}).`);
      return;
    }

    const nombreSedeEnt = sedes.find((x) => x.codsed === f.codsedEntregaPrevista)?.nombre || "";
    const obsFinal = [V.textoEntrega(f.entrega, nombreSedeEnt), S.limpio(f.observacion)].filter(Boolean).join(" ") || null;

    setGuardando(true);
    try {
      await V.editarVentaPendienteApi(venta.codven, {
        modalidad: f.modalidad,
        fechaVenta: f.fechaVenta,
        ...(f.codsedAtencion ? { codsedAtencion: Number(f.codsedAtencion) } : {}),
        codsedEntregaPrevista: f.codsedEntregaPrevista ? Number(f.codsedEntregaPrevista) : null,
        precioBaseAcordado: V.redondear(nBase),
        decisionTecho: f.decisionTecho,
        ...(f.decisionTecho === S.CON_TECHO ? { codtte: Number(f.codtte) } : {}),
        codproTecho: f.decisionTecho === S.CON_TECHO && f.codproTecho ? Number(f.codproTecho) : null,
        colorTecho: f.decisionTecho === S.CON_TECHO && colorFinal ? colorFinal : null,
        adicionalTechoAcordado: f.decisionTecho === S.CON_TECHO ? V.redondear(nAdic) : 0,
        descuento: V.redondear(nDesc),
        motivoDescuento: nDesc > 0 ? (S.limpio(f.motivoDescuento) || "Ajuste acordado antes de entrega") : null,
        observacion: obsFinal,
      });
      toast("Venta actualizada correctamente");
      onGuardado?.();
      onClose?.();
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      abierto
      onClose={() => !guardando && onClose?.()}
      titulo={`Editar venta #${venta.codven} (antes de entrega)`}
      ancho="max-w-xl"
      sinAvisoCambios
      pie={
        <>
          <button type="button" className="btn btn-secondary !py-2" disabled={guardando} onClick={onClose}>
            Cancelar
          </button>
          <button form="f-editar-venta" type="submit" className="btn btn-primary !py-2" disabled={guardando || cargando}>
            {guardando ? "Guardando…" : "Guardar cambios"}
          </button>
        </>
      }
    >
      <form id="f-editar-venta" onSubmit={guardar} className="space-y-4" noValidate>
        {cargando ? (
          <p className="py-6 text-center text-[13px] text-slate-400">Cargando catálogos…</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo etiqueta="Modalidad">
                <div className="grid grid-cols-2 gap-1.5">
                  {V.MODALIDADES.map((mod) => (
                    <button
                      key={mod}
                      type="button"
                      onClick={() => setF((p) => ({ ...p, modalidad: mod }))}
                      className={`rounded-xl border px-2.5 py-2 text-[12.5px] font-semibold transition ${
                        f.modalidad === mod
                          ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                          : "border-slate-200 bg-white text-slate-700 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                      }`}
                    >
                      {mod}
                    </button>
                  ))}
                </div>
              </Campo>
              <Campo etiqueta="Fecha de venta">
                <input type="date" className="field-input" max={S.hoyLima()} value={f.fechaVenta} onChange={(e) => setF((p) => ({ ...p, fechaVenta: e.target.value }))} />
              </Campo>
              <Campo etiqueta="Sede de atención">
                <select className="field-input" value={f.codsedAtencion} onChange={(e) => setF((p) => ({ ...p, codsedAtencion: e.target.value }))}>
                  <option value="">Selecciona…</option>
                  {sedes.map((s) => <option key={s.codsed} value={s.codsed}>{s.nombre}</option>)}
                </select>
              </Campo>
            </div>

            {/* Precios y techo */}
            <div className="space-y-3 rounded-xl bg-slate-50/80 p-3.5 dark:bg-white/[0.03]">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Precio base moto (S/) *">
                  <input className="field-input cifra font-semibold" inputMode="decimal" value={f.precioBase} onChange={(e) => setF((p) => ({ ...p, precioBase: S.filtrarMonto(e.target.value, 6, p.precioBase) }))} />
                </Campo>
                <Campo etiqueta="Decisión de techo">
                  <select
                    className="field-input"
                    value={f.decisionTecho}
                    onChange={(e) => setF((p) => ({ ...p, decisionTecho: e.target.value, adicional: e.target.value === S.CON_TECHO ? p.adicional : "0" }))}
                  >
                    <option value={S.CON_TECHO}>Con techo</option>
                    <option value={S.SIN_TECHO}>Sin techo</option>
                    <option value={S.POR_DEFINIR}>Por definir</option>
                  </select>
                </Campo>
              </div>

              {f.decisionTecho === S.CON_TECHO && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo etiqueta="Tipo de techo *">
                      <select className="field-input" value={f.codtte} onChange={(e) => setF((p) => ({ ...p, codtte: e.target.value }))}>
                        <option value="">Elige el tipo de techo</option>
                        {tiposTecho.map((t) => <option key={t.codtte} value={t.codtte}>{t.nombre}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Precio acordado del techo (S/) *">
                      <input className="field-input cifra font-semibold" inputMode="decimal" value={f.adicional} onChange={(e) => setF((p) => ({ ...p, adicional: S.filtrarMonto(e.target.value, 5, p.adicional) }))} />
                    </Campo>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo etiqueta="Marca de techo">
                      <select className="field-input" value={f.codproTecho} onChange={(e) => setF((p) => ({ ...p, codproTecho: e.target.value }))}>
                        <option value="">Elige la marca de techo</option>
                        {proveedoresTecho.map((pr) => <option key={pr.codpro} value={pr.codpro}>{pr.nompro}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta="Color de techo">
                      <select
                        className="field-input"
                        value={f.colorTechoSel}
                        onChange={(e) => {
                          const val = e.target.value;
                          setF((p) => ({ ...p, colorTechoSel: val, colorTechoOtro: val === VALOR_OTRO_COLOR ? p.colorTechoOtro : "" }));
                        }}
                      >
                        <option value="">Por definir / sin especificar</option>
                        {V.COLORES_TECHO_OPCIONES.map((c) => <option key={c} value={c}>{c}</option>)}
                        <option value={VALOR_OTRO_COLOR}>Otro color…</option>
                      </select>
                    </Campo>
                  </div>

                  {f.colorTechoSel === VALOR_OTRO_COLOR && (
                    <Campo etiqueta="Especifica el color de techo *">
                      <input className="field-input" maxLength={60} placeholder="Ej. Azul eléctrico / Blanco" value={f.colorTechoOtro} onChange={(e) => setF((p) => ({ ...p, colorTechoOtro: e.target.value }))} />
                    </Campo>
                  )}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Descuento (S/, opcional)">
                  <input className="field-input cifra" inputMode="decimal" placeholder="0" value={f.descuento} onChange={(e) => setF((p) => ({ ...p, descuento: S.filtrarMonto(e.target.value, 5, p.descuento) }))} />
                </Campo>
                {Number(nDesc) > 0 && (
                  <Campo etiqueta="Motivo del descuento">
                    <input className="field-input" maxLength={300} value={f.motivoDescuento} onChange={(e) => setF((p) => ({ ...p, motivoDescuento: e.target.value }))} placeholder="Ej. Aprobado por gerencia" />
                  </Campo>
                )}
              </div>
            </div>

            {/* Entrega pactada */}
            <div className="grid gap-3 rounded-xl border border-slate-200/80 p-3.5 sm:grid-cols-2 dark:border-white/10">
              <Campo etiqueta="Cómo se entregará">
                <div className="grid grid-cols-2 gap-1.5">
                  {[["armada", "Armada"], ["embalada", "Embalada"]].map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setF((p) => ({ ...p, entrega: p.entrega === val ? "" : val }))}
                      className={`rounded-xl border px-2.5 py-2 text-[12.5px] font-semibold transition ${
                        f.entrega === val
                          ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                          : "border-slate-200 bg-white text-slate-700 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </Campo>
              <Campo etiqueta="Sede de entrega acordada">
                <select className="field-input" value={f.codsedEntregaPrevista} onChange={(e) => setF((p) => ({ ...p, codsedEntregaPrevista: e.target.value }))}>
                  <option value="">Aún no se acuerda</option>
                  {sedes.map((s) => <option key={s.codsed} value={s.codsed}>{s.nombre}</option>)}
                </select>
              </Campo>
            </div>

            <Campo etiqueta="Observación de venta (opcional)">
              <textarea rows={2} maxLength={500} className="field-input" value={f.observacion} onChange={(e) => setF((p) => ({ ...p, observacion: e.target.value }))} placeholder="Acuerdos, financiamiento, trámites…" />
            </Campo>

            {/* Resumen en vivo */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-marino/[0.05] px-4 py-3 text-[13px] dark:bg-white/[0.05]">
              <div>
                <span className="text-slate-500">Total venta: </span>
                <b className="cifra text-[15px] text-marino dark:text-white">{totalNuevo !== null ? S.soles(totalNuevo) : "—"}</b>
              </div>
              <div>
                <span className="text-slate-500">Nuevo saldo: </span>
                <b className={`cifra text-[15px] ${saldoNuevo !== null && saldoNuevo < 0 ? "text-acento" : saldoNuevo === 0 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>
                  {saldoNuevo !== null ? S.soles(saldoNuevo) : "—"}
                </b>
              </div>
            </div>
          </>
        )}

        {error && <Aviso tipo="error">{error}</Aviso>}
      </form>
    </Modal>
  );
}
