// HU-022 · Corregir el comprador o la moto de una venta registrada (base central)
// Desde «Venta registrada» en la ficha, el gerente o la administradora cambian a nombre de quién está la venta, la moto
// que se vendió, ambos, o intercambian las motos de dos ventas que quedaron cruzadas. La venta no se cancela ni se crea
// otra: sus pagos, adelanto, evidencias, importes y comprobante siguen en ella. Antes de confirmar se revisa el antes y
// el después; queda un evento con el motivo, quién y cuándo. La moto anterior vuelve a quedar libre si no tiene otro
// compromiso. Si la red falla, se revisa el historial de la venta antes de decir nada.
// HU-017 (vínculo con el interesado): si la venta está vinculada a un interesado y cambia el comprador, se decide de
// forma explícita qué pasa con ese vínculo (mantenerlo, pasarlo al interesado elegido o quitarlo); el servidor lo exige
// (PT740). Si la moto nueva no es la que pidió el interesado, se confirma que el cliente la decidió.
import { useEffect, useRef, useState } from "react";
import { seguimientoListarApi } from "../../lib/api";
import * as H from "../../lib/hu017";
import { useAuth } from "../../context/AuthContext";
import { mensajeError } from "../../lib/errores";
import { inventarioApi, sinRespuesta, useConsultaCentral, useIntento } from "../../servicios/central";
import * as C from "../../servicios/correccionCentral";
import * as E from "../../servicios/entregaCentral";
import * as S from "../../servicios/separacionCentral";
import * as V from "../../servicios/ventaCentral";
import { Aviso, Campo, Card, Modal, useToast } from "../ui";
import { IconCheck } from "../Icons";
import { Link } from "./LinkPanel";
import { fechaCompleta } from "./Central";
import { fechaLarga } from "../../lib/validar";
import { Opcion } from "./SepararCentral";
import { trasladoDe } from "../../servicios/inventarioCentral";

const ETAPA_LEAD = { Convertido: "Venta concretada", Cerrado: "Cerrado sin venta" };
const COMPRADOR_VACIO = { nombres: "", apellidoPaterno: "", apellidoMaterno: "", telefono: "" };
const FIRMA_COMPRADOR = (c) => JSON.stringify([S.limpio(c.nombres), S.limpio(c.apellidoPaterno), S.limpio(c.apellidoMaterno), c.telefono]);
const NO_CONFIRMADO = "No se pudo confirmar si la corrección se guardó porque falló la conexión. Vuelve a pulsar «Confirmar corrección»: este mismo envío no se registrará dos veces.";
const motoPreview = (u) => (u ? { modelo: u.modelo, motor: u.motor, chasis: u.chasis, color: u.color, coduni: u.coduni } : null);
const motoInventario = (u) => (u ? { modelo: u.nommod, motor: u.nummotuni, chasis: u.chauni, color: u.coluni, coduni: u.coduni } : null);

function Dato({ k, children, data }) {
  return <div className="grid gap-1 py-1.5 sm:grid-cols-[10rem_1fr]" data-dato={data || k}><dt className="text-slate-500">{k}</dt><dd className="font-semibold text-marino [overflow-wrap:anywhere] dark:text-white">{children}</dd></div>;
}
function Moto({ m }) {
  return <>{C.textoMoto(m)}{C.detalleMoto(m) && <span className="block text-[12px] font-normal text-slate-500">{C.detalleMoto(m)}</span>}</>;
}
// «Antes → después» de un dato; si no cambia, solo se muestra el valor
function Cambio({ antes, despues, cambia }) {
  if (!cambia) return <span className="font-normal text-slate-500">{antes} (sin cambio)</span>;
  return <span className="block"><span className="font-normal text-slate-500 line-through decoration-slate-300">{antes}</span><span className="block">{despues}</span></span>;
}

// ---------------------------------------------------------------------------------------------
// Ventana
// ---------------------------------------------------------------------------------------------
export function CorregirVentaModal({ venta: vta, unidad, onClose, onHecho, onCambio }) {
  const { user } = useAuth();
  const toast = useToast();
  const intento = useIntento();
  const [preview, setPreview] = useState(null); const [errCarga, setErrCarga] = useState(null);
  const [form, setForm] = useState(null);
  const [unidades, setUnidades] = useState(null); const [errMotos, setErrMotos] = useState("");
  const [que, setQue] = useState("");
  const [nuevo, setNuevo] = useState(COMPRADOR_VACIO); const [desdeLead, setDesdeLead] = useState(null);
  const [registrado, setRegistrado] = useState(null);
  const [coduni, setCoduni] = useState(""); const [qMoto, setQMoto] = useState("");
  const [otra, setOtra] = useState(null); // venta B del intercambio: { item, preview }
  const [motivo, setMotivo] = useState("");
  // HU-017: decisión sobre el interesado vinculado (mantener | otro | quitar) y confirmación de cambio de preferencia
  const [vinculo, setVinculo] = useState(""); const [prefOk, setPrefOk] = useState(false);
  // Solo el interesado: «quitar» el vínculo u «otro» interesado (comprador y moto se quedan)
  const [vinculoSolo, setVinculoSolo] = useState(""); const [leadSolo, setLeadSolo] = useState(null);
  const [leadsDetalle, setLeadsDetalle] = useState(null);
  const [paso, setPaso] = useState("form"); // form | revision
  const [intentado, setIntentado] = useState(false);
  const [err, setErr] = useState({}); const [enviando, setEnviando] = useState(""); const [bloqueada, setBloqueada] = useState(false);
  const [hecho, setHecho] = useState(null);
  const [renovar, setRenovar] = useState(0); // fuerza una clave nueva tras un 409 de idempotencia
  const refError = useRef(null);
  useEffect(() => { if (err.general) refError.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [err.general]);

  const cargarPreview = () => C.previewCorreccionApi(vta.codven).then((d) => { setPreview(d); setErrCarga(null); return d; }).catch((e) => { setErrCarga(e); return null; });
  const cargarMotos = () => { setErrMotos(""); return inventarioApi().then(({ unidades: u }) => setUnidades(u)).catch((e) => setErrMotos(mensajeError(e))); };
  useEffect(() => {
    cargarPreview();
    S.formularioSeparacionApi().then(setForm).catch(() => setForm({}));
    cargarMotos();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const p = preview?.venta;
  const f = p?.finanzas;
  const conDinero = C.tieneDinero(f);
  const bloqueoComprador = conDinero && !C.esGerente(user);
  const cambiaComprador = que === C.COMPRADOR || que === C.AMBOS;
  const cambiaMoto = que === C.MOTO || que === C.AMBOS;
  const soloInteresado = que === C.INTERESADO;
  const actual = unidades?.find((u) => String(u.coduni) === String(p?.unidad?.coduni ?? unidad.coduni)) || unidad;
  const motos = unidades && p ? C.motosParaCorregir(unidades, { actual, venta: p, form, q: qMoto }) : [];
  const elegida = motos.find((m) => String(m.unidad.coduni) === String(coduni)) || null;
  const largoMotivo = C.normalizar(motivo).length;

  // HU-017: vínculo con el interesado. La vista previa trae lead: { codlea, etapa } | null
  const leadActual = p?.lead?.codlea ? p.lead : null;
  const leadElegido = desdeLead?.codlead && String(desdeLead.codlead) !== String(leadActual?.codlea || "") ? desdeLead : null;
  const decideVinculo = cambiaComprador && Boolean(leadActual || leadElegido);
  const vinculoEfectivo = decideVinculo ? vinculo || (leadActual ? "" : "ninguno") : "";
  // Interesado con el que queda la venta (para comparar la moto con lo que pidió)
  const codleaFinal = !cambiaComprador ? leadActual?.codlea
    : vinculoEfectivo === "mantener" ? leadActual?.codlea : vinculoEfectivo === "otro" ? leadElegido?.codlead : null;
  const leadFinal = codleaFinal && leadsDetalle ? leadsDetalle.find((l) => String(l.codlea) === String(codleaFinal)) || null : null;
  const diferencias = cambiaMoto && elegida?.ok && leadFinal ? H.diferenciasPreferencia(leadFinal, elegida.unidad) : [];
  useEffect(() => {
    if (!codleaFinal || !cambiaMoto || leadsDetalle) return undefined;
    let vivo = true;
    seguimientoListarApi().then((d) => { if (vivo) setLeadsDetalle(Array.isArray(d) ? d : []); }).catch(() => { if (vivo) setLeadsDetalle([]); });
    return () => { vivo = false; };
  }, [codleaFinal, cambiaMoto]); // eslint-disable-line react-hooks/exhaustive-deps
  const cuerpoVinculo = () => {
    if (soloInteresado) return { codleaNuevo: vinculoSolo === "quitar" ? null : Number(leadSolo?.codlead) };
    if (!decideVinculo) return {};
    if (vinculoEfectivo === "mantener") return { codleaNuevo: Number(leadActual.codlea) };
    if (vinculoEfectivo === "otro") return { codleaNuevo: Number(leadElegido.codlead) };
    if (vinculoEfectivo === "quitar") return { codleaNuevo: null };
    return {};
  };

  // Intercambio: cada venta queda con la moto de la otra
  const pB = otra?.preview?.venta;
  const motoDe = (cod) => unidades?.find((u) => String(u.coduni) === String(cod)) || null;
  const compatA = pB ? C.compatibilidadMoto(motoDe(pB.unidad?.coduni), { actual: motoDe(p?.unidad?.coduni) || unidad, venta: p, form }) : null;
  const compatB = pB ? C.compatibilidadMoto(motoDe(p?.unidad?.coduni) || unidad, { actual: motoDe(pB.unidad?.coduni), venta: pB, form }) : null;
  // HU-022 (QA 19/11, CP-022-09): con la entrega registrada no hay corrección ordinaria; se bloquea desde el formulario,
  // no solo con un aviso al revisar. En un intercambio, basta con que una de las dos ventas esté entregada.
  const entregadaA = C.tieneEntrega(p);
  const entregadaB = que === C.INTERCAMBIO && C.tieneEntrega(pB);
  const bloqueoEntrega = entregadaA || entregadaB;

  function calcularErrores() {
    const e = {};
    if (!que) e.que = "Elige qué hay que corregir.";
    if (cambiaComprador) {
      if (bloqueoComprador) e.que = "Esta venta ya tiene dinero recibido o comprobante: cambiar su comprador solo lo confirma el gerente.";
      Object.assign(e, Object.fromEntries(Object.entries(S.erroresComprador(nuevo)).map(([k, v]) => [`c_${k}`, v])));
      if (decideVinculo && !vinculoEfectivo) e.vinculo = "Decide qué pasa con el interesado vinculado a esta venta.";
    }
    if (cambiaMoto) {
      if (!elegida) e.moto = "Elige la moto a la que pasa la venta.";
      else if (!elegida.ok) e.moto = `No se puede elegir esa moto: ${elegida.motivo}`;
      else if (diferencias.length && !prefOk) e.preferencia = "Confirma que el cliente decidió esta moto, distinta de la que pidió.";
    }
    if (soloInteresado) {
      if (!vinculoSolo) e.vinculo = leadActual ? "Elige si se quita el vínculo o se vincula a otro interesado." : "Elige el interesado al que se vincula la venta.";
      else if (vinculoSolo === "otro" && !leadSolo) e.vinculo = "Elige el interesado al que se vincula la venta.";
    }
    if (que === C.INTERCAMBIO) {
      if (!pB) e.otra = "Elige la otra venta.";
      else if (entregadaB) e.otra = `La venta N° ${pB.codven} ya tiene la entrega registrada: no se puede intercambiar. Elige otra venta.`;
      else if (!compatA?.ok) e.otra = `Esta venta no puede quedarse con la moto de la otra: ${compatA.motivo}`;
      else if (!compatB?.ok) e.otra = `La otra venta no puede quedarse con esta moto: ${compatB.motivo}`;
    }
    const m = C.errorMotivo(motivo);
    if (m) e.motivo = m;
    return e;
  }
  const vivos = p ? calcularErrores() : {};
  const ver = (k) => err[k] || (intentado ? vivos[k] : undefined);
  const limpiarErr = (...ks) => setErr((x) => ({ ...x, general: bloqueada ? x.general : undefined, ...Object.fromEntries(ks.map((k) => [k, undefined])) }));
  const cambiarNuevo = (k, v) => { setNuevo((x) => ({ ...x, [k]: v })); limpiarErr(`c_${k}`, "comprador"); };

  function revisar(ev) {
    ev.preventDefault();
    setIntentado(true);
    const e = calcularErrores();
    setErr(e);
    if (Object.keys(e).length || bloqueada || bloqueoEntrega) return;
    setPaso("revision");
  }

  function terminar(r, nota = "") {
    const n = nota || (r?.reutilizada ? "Ya estaba registrada con estos mismos datos: no se corrigió dos veces." : "");
    setHecho({ ...r, nota: n });
    toast(r?.tipo === "Intercambio" ? "Motos intercambiadas" : "Venta corregida");
    onHecho?.(r);
  }
  // Algo cambió en el servidor: se vuelve a leer la venta; si ya no es de esta moto o no está registrada, se bloquea
  async function releer(texto) {
    const d = await cargarPreview();
    if (otra) await elegirOtra(otra.item, true);
    if (!d || String(d.venta?.unidad?.coduni) !== String(unidad.coduni) || d.venta?.estado !== "Registrada") {
      setBloqueada(true); onCambio?.();
      setErr({ general: "Esta venta ya cambió (otra persona la corrigió o la canceló). Cierra la ventana: la ficha se actualizó." });
    } else { setPaso("form"); setErr({ general: texto }); }
  }

  async function confirmar() {
    if (enviando || hecho || bloqueada || bloqueoEntrega) return;
    setErr({});
    let codcliNuevo = null;
    // 1) Comprador nuevo: se registra una vez (si ya existe con esos datos, la base lo reutiliza)
    if (cambiaComprador) {
      const firma = FIRMA_COMPRADOR(nuevo);
      let c = registrado?.firma === firma ? registrado.comprador : null;
      if (!c) {
        setEnviando("Registrando al comprador…");
        try {
          c = await S.registrarCompradorApi({ nombres: S.limpio(nuevo.nombres), apellidoPaterno: S.limpio(nuevo.apellidoPaterno), apellidoMaterno: S.limpio(nuevo.apellidoMaterno) || null, telefono: nuevo.telefono });
        } catch (er) {
          setEnviando("");
          setErr({ general: sinRespuesta(er) ? "No se pudo confirmar si el comprador se registró porque falló la conexión. Vuelve a intentarlo: no se duplicará." : `No se pudo registrar al comprador: ${mensajeError(er)}` });
          return;
        }
        setRegistrado({ firma, comprador: c });
      }
      if (c.activo === false) { setEnviando(""); setPaso("form"); setErr({ comprador: "Este comprador está inactivo: no se puede pasar la venta a su nombre." }); return; }
      if (String(c.codcli) === String(p.comprador?.codcli)) { setEnviando(""); setPaso("form"); setErr({ comprador: "Es el mismo comprador que ya tiene la venta. Revisa los datos." }); return; }
      codcliNuevo = String(c.codcli);
    }
    // 2) Corrección (una clave por intento)
    const intercambio = que === C.INTERCAMBIO;
    const datos = intercambio
      ? { motivo: C.normalizar(motivo), operaciones: [
          { codven: Number(p.codven), versionEsperada: Number(p.versionRelacion), coduniNuevo: Number(pB.unidad.coduni) },
          { codven: Number(pB.codven), versionEsperada: Number(pB.versionRelacion), coduniNuevo: Number(p.unidad.coduni) }] }
      : { motivo: C.normalizar(motivo), versionEsperada: Number(p.versionRelacion), ...(codcliNuevo ? { codcliNuevo: Number(codcliNuevo) } : {}), ...(cambiaMoto ? { coduniNuevo: Number(coduni) } : {}), ...cuerpoVinculo() };
    const clave = intento(C.firmaCorreccion([vta.codven, datos, renovar]));
    setEnviando(intercambio ? "Intercambiando…" : "Corrigiendo…");
    try {
      const r = intercambio ? await C.intercambiarApi(datos, clave) : await C.corregirVentaApi(vta.codven, datos, clave);
      terminar(r);
    } catch (er) {
      if (sinRespuesta(er)) {
        setEnviando("Revisando si la corrección se guardó…");
        const causa = er?.status >= 500 ? `El servidor respondió con un error (${er.status})` : "Se perdió la conexión con el servidor";
        const h = await C.historialVentaApi(vta.codven).catch(() => undefined);
        const ev = h && C.correccionYaGuardada(h, { codusu: user?.codusu, motivo, versionEsperada: p.versionRelacion, codven: p.codven,
          codcliNuevo, coduniNuevo: intercambio ? pB.unidad.coduni : cambiaMoto ? coduni : null });
        if (ev) terminar({ ...ev, operaciones: ev.operaciones }, `${causa}, pero la corrección sí quedó registrada en el servidor (se verificó). No se corrigió dos veces.`);
        else if (h && er?.status >= 500) await explicarFalla(intercambio, causa);
        else if (h) setErr({ general: `${causa} y la venta no se corrigió: sigue como estaba y tus datos siguen aquí. Vuelve a pulsar «Confirmar corrección»: este mismo envío no se registra dos veces.` });
        else setErr({ general: NO_CONFIRMADO });
      } else {
        const x = C.errorCorreccion(er);
        if (x.nuevaClave) setRenovar((n) => n + 1);
        if (x.recargar) await releer(x.texto);
        else if (x.bloquear) { setBloqueada(true); onCambio?.(); setErr({ general: x.texto }); }
        else {
          if (x.motos) { setCoduni(""); await cargarMotos(); }
          setPaso("form");
          setErr(x.campo ? { [x.campo]: x.texto } : { general: x.texto });
        }
      }
    } finally { setEnviando(""); }
  }

  // El servidor respondió 5xx y la corrección no se guardó (QA 19/11, CP-022-09/10: con la venta ya entregada o con
  // datos desactualizados el backend respondía 500). No se invita a repetir a ciegas: se vuelve a leer la venta (y la
  // otra del intercambio) y se explica lo que cambió; la ficha se actualiza.
  async function explicarFalla(intercambio, causa) {
    setEnviando("Revisando la venta…");
    const d = await cargarPreview();
    const b = intercambio && pB ? await C.previewIntercambioApi(vta.codven, pB.codven).then((x) => { const [, ob] = x?.operaciones || []; return ob?.venta || ob || null; }).catch(() => null) : null;
    const a = d?.venta;
    if (!a) { setErr({ general: `${causa} y no se pudo volver a leer la venta. No se corrigió nada. Cierra la ventana y vuelve a abrir la ficha.` }); return; }
    if (C.tieneEntrega(a) || C.tieneEntrega(b)) {
      setBloqueada(true); onCambio?.();
      setErr({ general: `${intercambio && C.tieneEntrega(b) && !C.tieneEntrega(a) ? `La venta N° ${pB.codven} ya tiene` : "Esta venta ya tiene"} la entrega registrada (se registró mientras corregías): no se corrige el comprador ni la moto. Si hay que revertirla, se cancela la venta con la decisión del gerente.` });
      return;
    }
    const cambioA = String(a.versionRelacion) !== String(p.versionRelacion) || String(a.unidad?.coduni) !== String(p.unidad?.coduni) || a.estado !== "Registrada";
    const cambioB = intercambio && b && (String(b.versionRelacion) !== String(pB.versionRelacion) || String(b.unidad?.coduni) !== String(pB.unidad?.coduni) || b.estado !== "Registrada");
    if (cambioA || cambioB) { onCambio?.(); await releer("Otra persona cambió esta venta mientras la revisabas y no se corrigió nada. Se volvió a leer: revisa los datos actuales antes de confirmar."); return; }
    if (que === C.MOTO || que === C.AMBOS) {
      const libres = await inventarioApi().then(({ unidades: u }) => { setUnidades(u); return u; }).catch(() => null);
      const destino = libres?.find((u) => String(u.coduni) === String(coduni));
      if (libres && (!destino || destino.comercial !== "Libre")) { setCoduni(""); setPaso("form"); setErr({ moto: "La moto elegida ya no está libre (otra persona la separó o la vendió). Elige otra.", general: `${causa} y no se corrigió nada: la moto elegida ya no está libre.` }); return; }
    }
    setErr({ general: `${causa} y la venta no se corrigió: sigue como estaba. No se encontró ningún cambio en la venta ni en las motos; si vuelve a pasar, avisa al equipo técnico con el número de venta.` });
  }

  async function elegirOtra(item, silencioso = false) {
    if (!item) { setOtra(null); return; }
    if (!silencioso) { setOtra({ item, preview: null }); limpiarErr("otra"); }
    try {
      const d = await C.previewIntercambioApi(vta.codven, item.codven);
      const [, b] = d?.operaciones || [];
      setOtra({ item, preview: { venta: b?.venta || b, advertencias: d?.advertencias || [] } });
    } catch (e) { setOtra({ item, preview: null, error: C.errorCorreccion(e).texto || mensajeError(e) }); }
  }

  // ---- Resultado ----
  if (hecho) {
    const ops = hecho.operaciones || [];
    return (
      <Modal abierto onClose={onClose} titulo={hecho.tipo === "Intercambio" ? "Motos intercambiadas" : "Venta corregida"} ancho="max-w-lg" sinAvisoCambios pie={<button className="btn btn-primary !py-2" onClick={onClose} data-listo-correccion>Listo</button>}>
        <div className="space-y-4" data-correccion-hecha={hecho.codcor || ""}>
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><IconCheck className="h-5 w-5" /></span>
            <div>
              <p className="text-[16px] font-bold text-marino dark:text-white">{hecho.tipo === "Intercambio" ? "Las dos ventas quedaron con sus motos" : "La venta quedó corregida"}</p>
              <p className="text-[13px] text-slate-500" data-nota-correccion={hecho.nota ? "verificada" : ""}>{hecho.nota || "Quedó registrado con tu nombre, la fecha y el motivo."}</p>
            </div>
          </div>
          {ops.map((o) => {
            const propia = String(o.codven) === String(vta.codven);
            const ant = propia ? p : pB;
            const nueva = motoInventario(motoDe(o.coduniNueva)) || motoPreview(o.venta?.unidad);
            const cambioMoto = String(o.coduniAnterior) !== String(o.coduniNueva);
            const cambioCli = String(o.codcliAnterior) !== String(o.codcliNuevo);
            return (
              <dl key={o.codven} className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 text-[13.5px] dark:divide-white/10 dark:border-white/10" data-operacion-corregida={o.codven}>
                <Dato k="Venta">N° {o.codven}</Dato>
                <Dato k="Comprador" data="comprador"><Cambio cambia={cambioCli} antes={ant?.comprador?.nombre || `Cliente N° ${o.codcliAnterior}`} despues={o.venta?.comprador?.nombre || S.nombreComprador(registrado?.comprador) || `Cliente N° ${o.codcliNuevo}`} /></Dato>
                <Dato k="Moto" data="moto"><Cambio cambia={cambioMoto} antes={C.textoMoto(motoPreview(ant?.unidad))} despues={C.textoMoto(nueva)} /></Dato>
                {cambioMoto && o.estadoUnidadOrigenResultante && hecho.tipo !== "Intercambio" && <Dato k="La moto anterior queda" data="moto-anterior"><span data-estado-origen={o.estadoUnidadOrigenResultante}>{C.textoEstado(o.estadoUnidadOrigenResultante, String(unidad?.coduni) === String(o.coduniAnterior) ? trasladoDe(unidad) : "")}</span></Dato>}
                {o.lead !== undefined && (o.lead || ant?.lead) && <Dato k="Interesado" data="lead-resultado">{o.lead ? `N.º ${o.lead.codlea} · ${ETAPA_LEAD[o.lead.etapa] || o.lead.etapa}` : "Sin interesado vinculado"}</Dato>}
                {cambioMoto && <div className="py-2"><Link className="text-[13px] font-semibold text-marino-700 hover:underline dark:text-white" to={`/admin/inventario/${o.coduniNueva}`} onClick={onClose} data-ficha-nueva={o.coduniNueva}>Ver la ficha de la moto {nueva?.motor ? `con motor ${nueva.motor}` : `N° ${o.coduniNueva}`}</Link></div>}
              </dl>
            );
          })}
          <p className="text-[12.5px] text-slate-500">Los pagos, el adelanto, las evidencias, los importes y el comprobante siguen en la misma venta. La ubicación, la preparación y la configuración de techo de las motos no cambiaron.</p>
        </div>
      </Modal>
    );
  }

  const titulo = "Corregir comprador o moto";
  const pie = paso === "revision"
    ? <>
        <button type="button" className="btn btn-secondary !py-2" onClick={() => { setPaso("form"); setErr({}); }} disabled={Boolean(enviando)} data-editar-correccion>Volver a editar</button>
        <button type="button" className="btn btn-primary !py-2" onClick={confirmar} disabled={Boolean(enviando) || bloqueada || bloqueoEntrega} data-confirmar-correccion>{enviando || "Confirmar corrección"}</button>
      </>
    : <>
        <button type="button" className="btn btn-secondary !py-2" onClick={onClose} data-volver-correccion>Volver</button>
        <button form="f-corregir" className="btn btn-primary !py-2 disabled:opacity-60" disabled={!p || bloqueada || entregadaA} data-revisar-correccion>Revisar corrección</button>
      </>;

  return (
    <Modal abierto onClose={onClose} titulo={titulo} ancho="max-w-2xl" sinAvisoCambios={Boolean(enviando) || bloqueada || bloqueoEntrega} pie={pie}>
      <div className="space-y-4" data-corregir-modal={vta.codven}>
        {errCarga && !p && <Aviso tipo="error">{C.errorCorreccion(errCarga).texto}</Aviso>}
        {!p && !errCarga && <p className="text-[13.5px] text-slate-500">Cargando la venta…</p>}
        {p && (
          <div className="rounded-xl border border-slate-200 p-4 dark:border-white/10">
            <dl className="divide-y divide-slate-100 text-[13.5px] dark:divide-white/10">
              <Dato k="Venta">N° {p.codven}</Dato>
              <Dato k="Comprador" data="comprador-actual">{p.comprador?.nombre || "Sin dato"}</Dato>
              <Dato k="Moto" data="moto-actual"><Moto m={motoPreview(p.unidad)} /></Dato>
              <Dato k="Total y recibido" data="dinero"><span className="cifra">{S.soles(f.total)}</span>{` · recibido `}<span className="cifra">{S.soles(f.totalRecibido)}</span>{f.tieneAdelanto ? " (incluye el adelanto de la separación)" : ""}{Number(vta.descuento) > 0 ? <span className="block text-[12px] font-normal text-slate-500">Incluye un descuento autorizado de {S.soles(vta.descuento)}.</span> : null}</Dato>
              {f.comprobanteExterno && <Dato k="Comprobante">{`${f.comprobanteExterno.referencia || f.comprobanteExterno.numero || "Registrado"}: sigue en esta venta`}</Dato>}
            </dl>
          </div>
        )}
        {p && paso === "form" && (
          <form id="f-corregir" onSubmit={revisar} className="space-y-4" noValidate>
            {entregadaA && <Aviso tipo="error"><span data-bloqueo-entrega>Esta venta ya tiene la entrega registrada: no se corrige el comprador ni la moto. Si hay que revertirla, se cancela la venta con la decisión del gerente.</span></Aviso>}
            <Aviso tipo="info">La venta no se cancela ni se crea otra. Sus pagos, adelanto, evidencias, importes y comprobante siguen en ella. Solo cambia a nombre de quién está o qué moto se vendió.</Aviso>
            <fieldset>
              <legend className="field-label">¿Qué hay que corregir?</legend>
              <div className="grid gap-2 sm:grid-cols-2" data-que-corregir>
                <Opcion nombre="cor-que" valor={C.COMPRADOR} actual={que} onElegir={(v) => { setQue(v); limpiarErr("que"); }} titulo="El comprador" texto="La moto se queda; la venta pasa a nombre de otra persona." deshabilitada={bloqueoComprador} />
                <Opcion nombre="cor-que" valor={C.MOTO} actual={que} onElegir={(v) => { setQue(v); limpiarErr("que"); }} titulo="La moto" texto="El comprador se queda; la venta pasa a otra moto libre." />
                <Opcion nombre="cor-que" valor={C.AMBOS} actual={que} onElegir={(v) => { setQue(v); limpiarErr("que"); }} titulo="Comprador y moto" texto="Cambian los dos en la misma corrección." deshabilitada={bloqueoComprador} />
                <Opcion nombre="cor-que" valor={C.INTERCAMBIO} actual={que} onElegir={(v) => { setQue(v); limpiarErr("que"); }} titulo="Intercambiar con otra venta" texto="Dos ventas quedaron con las motos cruzadas: cada una pasa a la moto de la otra." />
                <Opcion nombre="cor-que" valor={C.INTERESADO} actual={que} onElegir={(v) => { setQue(v); limpiarErr("que", "vinculo"); if (!leadActual) setVinculoSolo("otro"); }} titulo="Solo el interesado" texto="Comprador y moto se quedan; se cambia o se quita el interesado vinculado." />
              </div>
              {bloqueoComprador && <p className="mt-1.5 text-[12.5px] text-slate-500" data-nota-gerente>Esta venta ya tiene dinero recibido o comprobante: cambiar su comprador solo lo confirma el gerente.</p>}
              {ver("que") && <p className="mt-1 text-[12px] font-medium text-acento">{ver("que")}</p>}
            </fieldset>

            {cambiaComprador && (
              <section className="space-y-3" aria-labelledby="cor-comprador">
                <h3 id="cor-comprador" className="text-[15px] font-bold text-marino dark:text-white">Comprador correcto</h3>
                <BuscarInteresadoVenta id="cor-buscar-interesado" disabled={Boolean(enviando)} onElegir={(l) => {
                  // Si el interesado ya es cliente, se toman sus datos de cliente (así la base lo reconoce y no lo duplica)
                  const c = l.cliente;
                  setNuevo(c ? { nombres: c.nombres || "", apellidoPaterno: c.apellidoPaterno || "", apellidoMaterno: c.apellidoMaterno || "", telefono: S.filtrarTelefono(c.celular || l.celular) } : { ...S.separarNombreLead(l.nombre), telefono: S.filtrarTelefono(l.celular) });
                  setDesdeLead(l); limpiarErr("comprador", "c_nombres", "c_apellidoPaterno", "c_telefono");
                }} />
                {desdeLead && <p className="text-[12.5px] text-slate-500" data-desde-interesado={desdeLead.codlead}>Datos tomados del interesado «{desdeLead.nombre}». Revisa nombres y apellidos.</p>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo etiqueta="Nombres" error={ver("c_nombres")}><input id="cor-nombres" className="field-input" value={nuevo.nombres} maxLength={100} autoComplete="off" onChange={(e) => cambiarNuevo("nombres", S.soloNombre(e.target.value))} /></Campo>
                  <Campo etiqueta="Apellido paterno" error={ver("c_apellidoPaterno")}><input id="cor-paterno" className="field-input" value={nuevo.apellidoPaterno} maxLength={100} autoComplete="off" onChange={(e) => cambiarNuevo("apellidoPaterno", S.soloNombre(e.target.value))} /></Campo>
                  <Campo etiqueta="Apellido materno" error={ver("c_apellidoMaterno")} ayuda="Déjalo vacío si tiene un solo apellido"><input id="cor-materno" className="field-input" value={nuevo.apellidoMaterno} maxLength={100} autoComplete="off" onChange={(e) => cambiarNuevo("apellidoMaterno", S.soloNombre(e.target.value))} /></Campo>
                  <Campo etiqueta="Celular" error={ver("c_telefono")} ayuda="9 dígitos, empieza con 9"><input id="cor-telefono" className="field-input cifra" inputMode="numeric" autoComplete="off" placeholder="9XXXXXXXX" value={nuevo.telefono} onChange={(e) => cambiarNuevo("telefono", S.filtrarTelefono(e.target.value))} /></Campo>
                </div>
                {err.comprador && <Aviso tipo="error"><span data-error-comprador>{err.comprador}</span></Aviso>}
                {decideVinculo && (
                  <fieldset className="space-y-2" data-vinculo-lead={leadActual?.codlea || ""}>
                    <legend className="field-label">Interesado vinculado</legend>
                    <p className="text-[12.5px] text-slate-500">{leadActual ? `Esta venta está vinculada al interesado N.º ${leadActual.codlea} (${ETAPA_LEAD[leadActual.etapa] || leadActual.etapa}). Al cambiar el comprador, decide qué pasa con ese vínculo.` : "Esta venta no tiene interesado vinculado."}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {leadActual && <Opcion nombre="cor-vinculo" valor="mantener" actual={vinculoEfectivo} onElegir={(v) => { setVinculo(v); limpiarErr("vinculo"); }} titulo={`Mantener el N.º ${leadActual.codlea}`} texto="Solo si es la misma persona que consultó." />}
                      {leadElegido && <Opcion nombre="cor-vinculo" valor="otro" actual={vinculoEfectivo} onElegir={(v) => { setVinculo(v); limpiarErr("vinculo"); }} titulo={`Vincular a ${leadElegido.nombre}`} texto={`Interesado N.º ${leadElegido.codlead}: pasa a Venta concretada.`} />}
                      <Opcion nombre="cor-vinculo" valor={leadActual ? "quitar" : "ninguno"} actual={vinculoEfectivo} onElegir={(v) => { setVinculo(v); limpiarErr("vinculo"); }} titulo={leadActual ? "Quitar el vínculo" : "No vincular"} texto={leadActual ? "Si no tiene otra venta, el interesado vuelve a En seguimiento." : "La venta sigue sin interesado."} />
                    </div>
                    {ver("vinculo") && <p className="text-[12px] font-medium text-acento" data-error-vinculo>{ver("vinculo")}</p>}
                  </fieldset>
                )}
              </section>
            )}

            {soloInteresado && (
              <section className="space-y-3" aria-labelledby="cor-interesado" data-solo-interesado={leadActual?.codlea || ""}>
                <h3 id="cor-interesado" className="text-[15px] font-bold text-marino dark:text-white">Interesado vinculado</h3>
                <p className="text-[12.5px] text-slate-500">{leadActual ? `Esta venta está vinculada al interesado N.º ${leadActual.codlea} (${ETAPA_LEAD[leadActual.etapa] || leadActual.etapa}). El comprador y la moto no cambian.` : "Esta venta no tiene interesado vinculado. El comprador y la moto no cambian."}</p>
                {leadActual && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Opcion nombre="cor-vinculo-solo" valor="quitar" actual={vinculoSolo} onElegir={(v) => { setVinculoSolo(v); limpiarErr("vinculo"); }} titulo="Quitar el vínculo" texto="Si no tiene otra venta, el interesado vuelve a En seguimiento." />
                    <Opcion nombre="cor-vinculo-solo" valor="otro" actual={vinculoSolo} onElegir={(v) => { setVinculoSolo(v); limpiarErr("vinculo"); }} titulo="Vincular a otro interesado" texto="El elegido pasa a Venta concretada." />
                  </div>
                )}
                {vinculoSolo === "otro" && (leadSolo ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-marino-700 bg-marino-50 p-3 text-[13.5px] dark:border-white/50 dark:bg-white/10" data-lead-solo={leadSolo.codlead}>
                    <span className="min-w-0"><span className="block font-semibold text-marino dark:text-white">{leadSolo.nombre}</span><span className="block text-[12px] text-slate-500">{`N.º ${leadSolo.codlead} · ${ETAPA_LEAD[leadSolo.etapa] || leadSolo.etapa || ""}${leadSolo.celular ? ` · ${leadSolo.celular}` : ""}`}</span></span>
                    <button type="button" className="shrink-0 text-[12.5px] font-semibold text-acento hover:underline" onClick={() => setLeadSolo(null)}>Cambiar</button>
                  </div>
                ) : (
                  <BuscarInteresadoVenta id="cor-buscar-interesado-solo" titulo="Interesado al que se vincula" excluir={leadActual?.codlea} comprador={p.comprador?.codcli} disabled={Boolean(enviando)} onElegir={(l) => { setLeadSolo(l); limpiarErr("vinculo"); }} />
                ))}
                {ver("vinculo") && <p className="text-[12px] font-medium text-acento" data-error-vinculo>{ver("vinculo")}</p>}
              </section>
            )}

            {cambiaMoto && (
              <section className="space-y-2" aria-labelledby="cor-moto">
                <h3 id="cor-moto" className="text-[15px] font-bold text-marino dark:text-white">Moto correcta</h3>
                <input id="cor-buscar-moto" type="search" className="field-input" placeholder="Busca por motor, chasis, modelo, color o sede" maxLength={60} value={qMoto} onChange={(e) => setQMoto(e.target.value)} />
                {errMotos && <Aviso tipo="error">No se pudieron cargar las motos libres: {errMotos}</Aviso>}
                {!unidades && !errMotos && <p className="text-[13px] text-slate-500">Cargando las motos libres…</p>}
                {unidades && (motos.length ? (
                  <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1" data-motos-libres={motos.length}>
                    {motos.map(({ unidad: u, ok, motivo: porQue, aviso }) => (
                      <li key={u.coduni}>
                        <label className={`flex items-start gap-3 rounded-xl border-2 p-2.5 text-[13.5px] ${!ok ? "cursor-not-allowed border-slate-100 opacity-60 dark:border-white/5" : String(coduni) === String(u.coduni) ? "cursor-pointer border-marino-700 bg-marino-50 dark:border-white/50 dark:bg-white/10" : "cursor-pointer border-slate-200 hover:border-slate-300 dark:border-white/10"}`} data-moto-libre={u.coduni} data-compatible={ok ? "si" : "no"}>
                          <input type="radio" name="cor-moto" className="mt-1 accent-marino-700" checked={String(coduni) === String(u.coduni)} disabled={!ok} onChange={() => { setCoduni(String(u.coduni)); limpiarErr("moto"); }} />
                          <span className="min-w-0">
                            <span className="block font-semibold text-marino dark:text-white">{u.nommod} · motor {u.nummotuni}</span>
                            <span className="block text-[12px] text-slate-500">{[u.coluni, `chasis ${u.chauni}`, u.ubicacion?.nomubi].filter(Boolean).join(" · ")}</span>
                            {!ok && <span className="block text-[12px] text-acento">{porQue}</span>}
                            {ok && aviso && <span className="block text-[12px] text-amber-700 dark:text-amber-300" data-aviso-techo>{aviso}</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-[13px] text-slate-500" data-sin-motos>{qMoto ? "Ninguna moto libre coincide con la búsqueda." : "No hay otras motos libres con motor y chasis registrados."}</p>)}
                {ver("moto") && <p className="text-[12px] font-medium text-acento">{ver("moto")}</p>}
                {diferencias.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-[13px] dark:border-amber-500/30 dark:bg-amber-500/10" data-cambio-preferencia={diferencias.map((d) => d.campo).join(",")}>
                    <p className="text-slate-700 dark:text-slate-200"><span className="font-semibold text-marino dark:text-white">Esta moto no es la que pidió el interesado.</span> {diferencias.map((d) => `Pidió ${d.campo} ${d.pidio}; esta moto es ${d.moto}.`).join(" ")} Su pedido original se conserva; explica el cambio en el motivo.</p>
                    <label className="flex items-start gap-2.5"><input id="cor-cambio-confirmado" type="checkbox" className="mt-0.5 h-4 w-4 accent-marino-700" checked={prefOk} onChange={(e) => { setPrefOk(e.target.checked); limpiarErr("preferencia"); }} /><span>El cliente decidió esta moto.</span></label>
                    {ver("preferencia") && <p className="text-[12px] font-medium text-acento">{ver("preferencia")}</p>}
                  </div>
                )}
              </section>
            )}

            {que === C.INTERCAMBIO && <ElegirOtraVenta codven={vta.codven} otra={otra} onElegir={elegirOtra} compatA={compatA} compatB={compatB} venta={p} error={ver("otra")} />}

            <Campo etiqueta="Motivo de la corrección" error={ver("motivo") || err.motivo} ayuda={`${largoMotivo}/${C.MAX_MOTIVO}. Queda en el historial con tu nombre y la fecha.`}>
              <textarea id="cor-motivo" className="field-input" rows={2} value={motivo} maxLength={C.MAX_MOTIVO + 50} placeholder="Ej.: Se registró la moto con otro motor por error al digitar" onChange={(x) => { setMotivo(x.target.value); limpiarErr("motivo"); }} />
            </Campo>
          </form>
        )}

        {p && paso === "revision" && <Revision {...{ p, pB, que, nuevo, elegida, motivo, compatA, compatB, vinculo: decideVinculo ? vinculoEfectivo : soloInteresado ? vinculoSolo : "", leadActual, leadElegido: soloInteresado ? leadSolo : leadElegido }} />}
        {err.general && <div ref={refError}><Aviso tipo={bloqueada ? "aviso" : "error"}><span data-error-correccion>{err.general}</span></Aviso></div>}
      </div>
    </Modal>
  );
}

// Antes y después, para confirmar
function Revision({ p, pB, que, nuevo, elegida, motivo, compatA, compatB, vinculo = "", leadActual = null, leadElegido = null }) {
  const intercambio = que === C.INTERCAMBIO;
  const cambiaCli = que === C.COMPRADOR || que === C.AMBOS;
  const cambiaMoto = que === C.MOTO || que === C.AMBOS;
  const avisos = intercambio ? [compatA?.aviso && `Venta N° ${p.codven}: la moto que recibe ${compatA.aviso.charAt(0).toLowerCase()}${compatA.aviso.slice(1)}`, compatB?.aviso && `Venta N° ${pB.codven}: la moto que recibe ${compatB.aviso.charAt(0).toLowerCase()}${compatB.aviso.slice(1)}`].filter(Boolean) : [elegida?.aviso && `La moto nueva ${elegida.aviso.charAt(0).toLowerCase()}${elegida.aviso.slice(1)}`].filter(Boolean);
  return (
    <div className="space-y-3" data-revision-correccion={que}>
      <p className="text-[14px] font-semibold text-marino dark:text-white">Revisa la corrección antes de confirmarla</p>
      {intercambio ? (
        [[p, pB], [pB, p]].map(([a, b]) => (
          <dl key={a.codven} className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 text-[13.5px] dark:divide-white/10 dark:border-white/10" data-revision-venta={a.codven}>
            <Dato k="Venta">N° {a.codven} · {a.comprador?.nombre}</Dato>
            <Dato k="Moto" data="moto"><Cambio cambia antes={C.textoMoto(motoPreview(a.unidad))} despues={C.textoMoto(motoPreview(b.unidad))} /></Dato>
          </dl>
        ))
      ) : (
        <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 text-[13.5px] dark:divide-white/10 dark:border-white/10" data-revision-venta={p.codven}>
          <Dato k="Comprador" data="comprador"><Cambio cambia={cambiaCli} antes={p.comprador?.nombre} despues={`${S.nombreComprador({ nombres: S.limpio(nuevo.nombres), apellidoPaterno: S.limpio(nuevo.apellidoPaterno), apellidoMaterno: S.limpio(nuevo.apellidoMaterno) })}, celular ${nuevo.telefono}`} /></Dato>
          <Dato k="Moto" data="moto"><Cambio cambia={cambiaMoto} antes={C.textoMoto(motoPreview(p.unidad))} despues={C.textoMoto(motoInventario(elegida?.unidad))} /></Dato>
          {cambiaMoto && <Dato k="La moto anterior">Vuelve a quedar libre si no tiene otro compromiso.</Dato>}
          {vinculo && <Dato k="Interesado" data="vinculo-lead"><Cambio cambia={vinculo !== "mantener" && vinculo !== "ninguno"} antes={leadActual ? `N.º ${leadActual.codlea}` : "Sin interesado"}
            despues={vinculo === "otro" ? `${leadElegido?.nombre} (N.º ${leadElegido?.codlead})` : vinculo === "quitar" ? "Sin interesado" : `N.º ${leadActual?.codlea}`} /></Dato>}
        </dl>
      )}
      <dl className="px-3 text-[13.5px]"><Dato k="Motivo">{C.normalizar(motivo)}</Dato></dl>
      {avisos.map((t) => <Aviso key={t} tipo="aviso"><span data-aviso-revision>{t}</span></Aviso>)}
      <p className="text-[12.5px] text-slate-500">Queda registrado con tu nombre y la fecha. Los pagos, el adelanto y el comprobante siguen en {intercambio ? "cada venta" : "esta venta"}; no se recalcula el precio pactado.</p>
      {(intercambio ? [p, pB] : [p]).filter((x) => x?.finanzas?.comprobanteExterno && (intercambio || cambiaCli || cambiaMoto)).map((x) => (
        <Aviso key={`comp-${x.codven}`} tipo="aviso"><span data-aviso-comprobante={x.codven}>La venta N° {x.codven} ya tiene la boleta o factura {x.finanzas.comprobanteExterno.referencia || ""} emitida{x.finanzas.comprobanteExterno.fecha ? ` el ${fechaLarga(x.finanzas.comprobanteExterno.fecha)}` : ""}. Esta corrección no la cambia: coordina con administración su corrección en SUNAT, porque fue emitida con el comprador y la moto anteriores.</span></Aviso>
      ))}
      {(intercambio ? [p, pB] : [p]).some((x) => x?.entrega && typeof x.entrega === "object") ? <Aviso tipo="error"><span data-aviso-entregada>Una de estas ventas ya tiene la entrega registrada: no se puede corregir. Si hay que revertirla, se cancela la venta con la decisión del gerente.</span></Aviso>
        : <p className="text-[12.5px] text-slate-500" data-nota-entrega>Si la moto ya se entregó al comprador (entrega registrada), la corrección no se permite; el servidor lo vuelve a revisar al confirmar.</p>}
    </div>
  );
}

// Intercambio: buscar la otra venta registrada
function ElegirOtraVenta({ codven, otra, onElegir, compatA, compatB, venta, error }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null); const [cargando, setCargando] = useState(false); const [falla, setFalla] = useState("");
  const turno = useRef(0);
  useEffect(() => {
    const n = ++turno.current;
    setCargando(true);
    const h = setTimeout(() => {
      // Se consulta la entrega de cada candidata: una venta entregada no se intercambia (QA 19/11, CP-022-06/09)
      V.ventasApi({ q, limite: 20 })
        .then((r) => Promise.all((r.items || []).filter((v) => v.estado === "Registrada" && String(v.codven) !== String(codven))
          .map((v) => E.entregaDeVentaApi(v.codven).then((e) => ({ ...v, entregada: e?.estado === E.ENTREGADA || Boolean(e?.entrega) })).catch(() => ({ ...v, entregada: null })))))
        .then((lista) => { if (n === turno.current) { setRes(lista); setFalla(""); } })
        .catch((e) => { if (n === turno.current) setFalla(mensajeError(e)); })
        .finally(() => { if (n === turno.current) setCargando(false); });
    }, q ? 350 : 0);
    return () => clearTimeout(h);
  }, [q, codven]);
  const pB = otra?.preview?.venta;
  return (
    <section className="space-y-2" aria-labelledby="cor-otra">
      <h3 id="cor-otra" className="text-[15px] font-bold text-marino dark:text-white">Otra venta del intercambio</h3>
      {!otra && (
        <>
          <input id="cor-buscar-venta" type="search" className="field-input" placeholder="Busca por comprador, motor o chasis" maxLength={V.MAX_BUSQUEDA_VENTAS} value={q} onChange={(e) => setQ(e.target.value)} />
          {cargando && <p className="text-[12.5px] text-slate-500">Buscando…</p>}
          {falla && <p className="text-[12.5px] font-medium text-acento">No se pudo buscar: {falla}</p>}
          {res && !cargando && (res.length ? (
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-white/10 dark:border-white/10" data-ventas-intercambio={res.length}>
              {res.map((v) => (
                <li key={v.codven}><button type="button" className="flex w-full flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-left text-[13.5px] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent dark:hover:bg-white/5" onClick={() => onElegir(v)} disabled={v.entregada === true} data-venta-intercambio={v.codven} data-entregada={v.entregada === true ? "si" : v.entregada === null ? "sin-dato" : "no"}>
                  <span className="font-semibold text-marino dark:text-white">N° {v.codven} · {v.comprador?.nombre}</span>
                  <span className="text-[12.5px] text-slate-500">{v.modelo?.nombre} · motor {v.unidad?.motor}{v.entregada === true && <b className="ml-1 font-semibold text-rose-700 dark:text-rose-300"> · Ya entregada: no se intercambia</b>}</span>
                </button></li>
              ))}
            </ul>
          ) : <p className="text-[12.5px] text-slate-500" data-sin-ventas>No hay otras ventas registradas que coincidan.</p>)}
        </>
      )}
      {otra && (
        <div className="rounded-xl border border-slate-200 p-3 text-[13.5px] dark:border-white/10" data-otra-venta={otra.item.codven}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold text-marino dark:text-white">Venta N° {otra.item.codven} · {otra.item.comprador?.nombre}</p>
            <button type="button" className="text-[13px] font-semibold text-marino-700 hover:underline dark:text-white" onClick={() => onElegir(null)} data-cambiar-otra>Elegir otra</button>
          </div>
          {!pB && !otra.error && <p className="mt-1 text-slate-500">Revisando las dos ventas…</p>}
          {otra.error && <p className="mt-1 font-medium text-acento">{otra.error}</p>}
          {pB && (
            <ul className="mt-2 space-y-1">
              <li data-intercambio-a={compatA?.ok ? "ok" : "no"}>Venta N° {venta.codven} pasa a la moto <b>{C.textoMoto(motoPreview(pB.unidad))}</b>{!compatA?.ok && <span className="block text-[12px] text-acento">{compatA?.motivo}</span>}</li>
              <li data-intercambio-b={compatB?.ok ? "ok" : "no"}>Venta N° {pB.codven} pasa a la moto <b>{C.textoMoto(motoPreview(venta.unidad))}</b>{!compatB?.ok && <span className="block text-[12px] text-acento">{compatB?.motivo}</span>}</li>
            </ul>
          )}
        </div>
      )}
      {error && <p className="text-[12px] font-medium text-acento">{error}</p>}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Botón en «Venta registrada» (solo gerente y administradora)
// ---------------------------------------------------------------------------------------------
export function BotonCorregir({ venta, onCorregir }) {
  const { user } = useAuth();
  if (!venta || !onCorregir || !C.puedeCorregir(user) || venta.estado === "Cancelada") return null;
  return <button className="btn btn-secondary !py-2 text-[13px]" onClick={() => onCorregir(venta)} data-corregir-venta>Corregir comprador o moto</button>;
}

// ---------------------------------------------------------------------------------------------
// Historial de correcciones de la moto (ficha; solo gerente y administradora)
// ---------------------------------------------------------------------------------------------
export function CorreccionesUnidadCard({ unidad, version = 0 }) {
  const { user } = useAuth();
  const activo = Boolean(unidad?.coduni) && C.puedeCorregir(user);
  const consulta = useConsultaCentral(() => C.correccionesDeUnidadApi(unidad.coduni), [unidad?.coduni, version], { activo, intervalo: 30000, clave: `correcciones:${unidad?.coduni}` });
  const lista = consulta.data || [];
  if (!activo || !lista.length) return null;
  return (
    <Card data-correcciones={lista.length}>
      <h2 className="text-lg font-bold text-marino dark:text-white">Correcciones de comprador o moto</h2>
      <p className="text-[13px] text-slate-500">Cambios hechos a ventas de esta moto: a nombre de quién quedaron y qué moto se vendió. No se pueden modificar.</p>
      <ul className="mt-3 space-y-3">
        {lista.map((c) => {
          const cambioMoto = c.unidadAnterior?.coduni !== c.unidadNueva?.coduni;
          const cambioCli = c.compradorAnterior?.codcli !== c.compradorNuevo?.codcli;
          const salio = String(c.unidadAnterior?.coduni) === String(unidad.coduni) && cambioMoto;
          return (
            <li key={`${c.codcor}-${c.codven}`} className="rounded-xl border border-slate-200 p-3 text-[13.5px] [overflow-wrap:anywhere] dark:border-white/10" data-correccion={`${c.codcor}-${c.codven}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-marino dark:text-white">{c.tipo === "Intercambio" ? "Intercambio de motos" : "Corrección"} · venta N° {c.codven}</p>
                <p className="text-[12.5px] text-slate-500">{fechaCompleta(c.fecha)}, por {c.actor?.nombre || "Sin dato"}</p>
              </div>
              {cambioCli && <p className="mt-1"><span className="text-slate-500">Comprador:</span> {c.compradorAnterior?.nombre} → {c.compradorNuevo?.nombre}</p>}
              {cambioMoto && <p className="mt-1"><span className="text-slate-500">Moto:</span> {C.textoMoto(c.unidadAnterior)} → {C.textoMoto(c.unidadNueva)}</p>}
              <p className="mt-0.5"><span className="text-slate-500">Motivo:</span> {c.motivo}</p>
              {salio && c.tipo !== "Intercambio" && <p className="mt-0.5 text-[12.5px] text-slate-500">Esta moto quedó {C.textoEstado(c.estadoUnidadOrigenResultante)}.</p>}
              {c.otrasVentas?.length ? <p className="mt-0.5 text-[12.5px] text-slate-500">En el mismo cambio: venta N° {c.otrasVentas.join(", ")}.</p> : null}
            </li>
          );
        })}
      </ul>
      {consulta.error && <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-300">No se pudo actualizar: {mensajeError(consulta.error)}</p>}
    </Card>
  );
}

// HU-017 (QA 09/12): búsqueda de interesados para la corrección. Usa la misma lista del registro de venta, que incluye a
// los que ya tienen una venta (Venta concretada): un interesado puede tener más de una venta vigente.
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const soloDigitos = (t) => String(t ?? "").replace(/\D/g, "");
function BuscarInteresadoVenta({ id, onElegir, disabled = false, excluir = "", comprador = "", titulo = "¿Ya es un interesado registrado? (opcional)" }) {
  const [lista, setLista] = useState(null); const [falla, setFalla] = useState("");
  const [texto, setTexto] = useState("");
  const cargar = () => { setFalla(""); V.compradoresVentaApi().then((d) => setLista(Array.isArray(d?.leads) ? d.leads : [])).catch((e) => setFalla(mensajeError(e))); };
  useEffect(() => { cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const t = sinTildes(texto); const dig = soloDigitos(texto);
  const valido = t.length >= 2 || dig.length >= 3;
  const res = lista && valido
    ? lista.filter((l) => String(l.codlead) !== String(excluir || "") && (sinTildes(l.nombre).includes(t) || (dig.length >= 3 && soloDigitos(l.celular).includes(dig)) || String(l.codlead) === texto.trim())).slice(0, 8)
    : [];
  return (
    <div className="rounded-xl border border-dashed border-slate-200 p-3 dark:border-white/10" data-buscar-interesado>
      <label className="field-label" htmlFor={id}>{titulo}</label>
      <input id={id} type="search" className="field-input" placeholder="Busca por nombre o celular" maxLength={100} value={texto} autoComplete="off" disabled={disabled || !lista} onChange={(e) => setTexto(e.target.value)} />
      {!lista && !falla && <p className="mt-1 text-[12.5px] text-slate-500">Cargando interesados…</p>}
      {falla && <p className="mt-1 text-[12.5px] font-medium text-acento" data-error-busqueda>No se pudieron cargar los interesados: {falla} <button type="button" className="font-semibold underline" onClick={cargar}>Reintentar</button></p>}
      {lista && texto && !valido && <p className="mt-1 text-[12px] text-slate-400">Escribe al menos 2 letras o 3 dígitos del celular.</p>}
      {lista && valido && (res.length ? (
        <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-white/10 dark:border-white/10" data-resultados-interesados>
          {res.map((l) => {
            // El servidor rechaza vincular un interesado que ya es de otro comprador (PT740): se avisa antes
            const deOtro = Boolean(comprador && l.codcli && String(l.codcli) !== String(comprador));
            return (
              <li key={l.codlead}>
                <button type="button" disabled={deOtro} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13.5px] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-white/5" onClick={() => { onElegir(l); setTexto(""); }} data-interesado={l.codlead}>
                  <span className="min-w-0">
                    <span className="block font-semibold text-marino dark:text-white">{l.nombre}</span>
                    <span className="block text-[12px] text-slate-500">{[`N.º ${l.codlead}`, ETAPA_LEAD[l.etapa] || l.etapa, l.modeloInteres].filter(Boolean).join(" · ")}</span>
                    {deOtro && <span className="block text-[12px] text-acento">Está vinculado a otro comprador.</span>}
                  </span>
                  <span className="cifra shrink-0 text-slate-500">{l.celular}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-1 text-[12.5px] text-slate-500" data-sin-interesados>No hay interesados con ese nombre o celular.</p>)}
    </div>
  );
}
