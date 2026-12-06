// HU-006 Â· Registrar una venta con cliente y unidad (base central)
// Flujo claro en 2 escenarios reales de EPSA Motor:
//   Â· Moto ya armada con techo en sede: precarga Precio base (editable) + Precio techo/armada (editable).
//   Â· Moto sin techo (en caja/base): precarga Precio base (editable) y permite elegir techo con su precio editable.
// Combobox inteligente de Leads + Clientes (con vÃ­nculo real codlea â†’ lead pasa a Convertido), detecciÃ³n de
// celular duplicado, datos opcionales del cliente (DNI/RUC, correo, direcciÃ³n), Yape/Plin, y flujo Ã¡gil para
// Gerente/Administradora preservando los controles estrictos de HU-006 para Vendedor.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { mensajeError } from "../../lib/errores";
import { fechaLarga } from "../../lib/validar";
import { sinRespuesta, useConsultaCentral, useIntento } from "../../servicios/central";
import { etapaConEntrega, etapaConTechoComercial, ubicacionDe } from "../../servicios/inventarioCentral";
import * as S from "../../servicios/separacionCentral";
import * as V from "../../servicios/ventaCentral";
import { Aviso, Campo, Card, Modal, useToast } from "../ui";
import { IconCheck } from "../Icons";
import { CabeceraMoto, ElegirTechoModal, VistaCaptura } from "./SepararCentral";
import BuscarCompradorCombobox, { detectarCoincidenciaCelular } from "./BuscarCompradorCombobox";
import { BotonCancelar, NotaPermisoCancelar } from "./CancelarCentral";
import { BotonCorregir } from "./CorregirCentral";
import { EntregaVenta, VentaCanceladaEntregadaCard } from "./EntregaCentral";
import { useAuth } from "../../context/AuthContext";
import * as E from "../../servicios/entregaCentral";
import { VENTA } from "../../servicios/cancelacionCentral";

const NO_CONFIRMADO = "No se pudo confirmar si la venta se guardÃ³ porque fallÃ³ la conexiÃ³n. Vuelve a pulsar Â«Registrar ventaÂ»: este mismo envÃ­o no se registrarÃ¡ dos veces.";
const COMPRADOR_VACIO = {
  nombres: "", apellidoPaterno: "", apellidoMaterno: "", telefono: "",
  codtdo: "1", numeroDocumento: "", correo: "", direccion: "",
};
const TIPOS_DOC = [
  { codtdo: "1", label: "DNI" },
  { codtdo: "2", label: "RUC" },
  { codtdo: "3", label: "CarnÃ© de extranjerÃ­a" },
  { codtdo: "4", label: "Pasaporte" },
];
const FIRMA_COMPRADOR = (c) => JSON.stringify([S.limpio(c.nombres), S.limpio(c.apellidoPaterno), S.limpio(c.apellidoMaterno), c.telefono]);
const ARCHIVO_DE = (a) => (a ? `${a.name}|${a.size}|${a.lastModified}` : "");
const largo = (t) => [...S.limpio(t)].length;
let siguientePago = 1;
const PAGO_VACIO = (monto = "", esGerencia = false) => ({
  id: siguientePago++,
  monto,
  fecha: S.hoyLima(),
  medio: "",
  referencia: "",
  archivo: null,
  confirmador: "",
  confirmado: esGerencia,
  observacion: "",
});
const valor = (t) => { const n = S.leerMonto(t); return Number.isFinite(n) && n > 0 ? n : 0; };
const montoTexto = (n) => String(V.redondear(n)).replace(".", ",");
const esMedioElectronico = (m) => m === "Transferencia" || m === "DepÃ³sito" || m === "Yape / Plin";

function Fila({ k, children, tono = "", data }) {
  return <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr]" data-fila={data || k}><dt className="text-slate-500">{k}</dt><dd className={`font-semibold ${tono || "text-marino dark:text-white"}`}>{children}</dd></div>;
}

// Cuentas de la venta: siempre visibles (base + techo âˆ’ descuento = total; total âˆ’ recibido = saldo)
export function Cuentas({ precio, decision, techoNombre, adicional, antes, descuento = 0, total, adelanto, pagos, saldo, modalidad }) {
  const techo = decision === S.CON_TECHO
    ? [S.rotuloTecho(techoNombre), Number.isFinite(adicional) ? `+ ${S.soles(adicional)}` : "â€”"]
    : decision === S.SIN_TECHO ? ["Sin techo", `+ ${S.soles(0)}`] : ["Techo por definir", "Se suma al elegirlo"];
  const filas = [
    ["Precio base de la moto", typeof precio === "number" ? S.soles(precio) : "Sin precio base", "base"],
    [...techo, "adicional"],
  ];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-[13.5px] dark:border-white/10 dark:bg-white/5" data-cuentas>
      <dl className="space-y-1.5">
        {filas.map(([k, v, d]) => <div key={d} className="flex items-baseline justify-between gap-3" data-cuenta={d}><dt className="text-slate-500">{k}</dt><dd className="cifra font-semibold text-marino dark:text-white">{v}</dd></div>)}
        {descuento > 0 && (
          <>
            <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2 dark:border-white/10" data-cuenta="antes" data-antes={antes ?? ""}><dt className="text-slate-500">Subtotal</dt><dd className="cifra font-semibold text-marino dark:text-white">{typeof antes === "number" ? S.soles(antes) : "â€”"}</dd></div>
            <div className="flex items-baseline justify-between gap-3" data-cuenta="descuento" data-descuento={descuento}><dt className="text-slate-500">Descuento</dt><dd className="cifra font-semibold text-acento">âˆ’ {S.soles(descuento)}</dd></div>
          </>
        )}
        <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2 dark:border-white/10" data-cuenta="total" data-total={total ?? ""}><dt className="font-semibold text-marino dark:text-white">Total de la venta</dt><dd className="cifra text-[16px] font-bold text-marino dark:text-white">{total !== null && total !== undefined ? S.soles(total) : "â€”"}</dd></div>
        {adelanto > 0 && <div className="flex items-baseline justify-between gap-3" data-cuenta="adelanto"><dt className="text-slate-500">Adelanto de separaciÃ³n</dt><dd className="cifra font-semibold text-marino dark:text-white">âˆ’ {S.soles(adelanto)}</dd></div>}
        {pagos > 0 && <div className="flex items-baseline justify-between gap-3" data-cuenta="pagos"><dt className="text-slate-500">Pagos registrados</dt><dd className="cifra font-semibold text-emerald-700 dark:text-emerald-300">âˆ’ {S.soles(pagos)}</dd></div>}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2 dark:border-white/10" data-cuenta="saldo" data-saldo={saldo ?? ""}>
          <dt className="font-semibold text-marino dark:text-white">{modalidad === "CrÃ©dito" ? "Saldo a crÃ©dito" : "Saldo pendiente"}</dt>
          <dd className={`cifra text-[17px] font-bold ${saldo === null || saldo === undefined ? "text-slate-400" : saldo < 0 ? "text-acento" : saldo === 0 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>{saldo === null || saldo === undefined ? "â€”" : S.soles(saldo)}</dd>
        </div>
      </dl>
      {modalidad === "Contado" && saldo > 0 && <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-300" data-aviso-saldo-contado>Venta al contado con saldo pendiente: puedes agregar pagos recibidos arriba o registrar el saldo por cobrar.</p>}
    </div>
  );
}

export default function VenderMotoCentral({ unidad, onClose, onCambiarMoto, onHecho, onConflicto }) {
  const toast = useToast();
  const intento = useIntento();
  const conversion = unidad.comercial === "Separada";
  const [form, setForm] = useState(null);
  const [sedes, setSedes] = useState(null);
  const [sep, setSep] = useState(null);
  const [errCarga, setErrCarga] = useState(null);

  const [nuevo, setNuevo] = useState(COMPRADOR_VACIO);
  const [registrado, setRegistrado] = useState(null);
  const [compradorElegido, setCompradorElegido] = useState(null);
  const [compradoresLista, setCompradoresLista] = useState(null);
  const [mostrarExtrasCli, setMostrarExtrasCli] = useState(false);

  const [v, setV] = useState({
    responsable: "", sedeAtencion: "", fecha: S.hoyLima(), modalidad: "Contado",
    precioBase: "", adicional: "", sedeEntrega: "", entrega: "", observacion: "",
  });
  const [decision, setDecision] = useState(S.POR_DEFINIR);
  const [codtteCon, setCodtteCon] = useState("");
  const [cambiaTecho, setCambiaTecho] = useState(false);
  const [editandoTechoArmado, setEditandoTechoArmado] = useState(false);

  const [abEntrega, setAbEntrega] = useState(false);
  const [abObs, setAbObs] = useState(false);

  const [pagos, setPagos] = useState([]);
  const [evidencias, setEvidencias] = useState({});
  const [comp, setComp] = useState({ tiene: false, referencia: "", fecha: "" });
  const [desc, setDesc] = useState(V.DESCUENTO_VACIO);
  const [err, setErr] = useState({});
  const [tocados, setTocados] = useState({});
  const [intentado, setIntentado] = useState(false);
  const [enviando, setEnviando] = useState("");
  const [bloqueada, setBloqueada] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const [hecho, setHecho] = useState(null);
  const [eligiendoTecho, setEligiendoTecho] = useState(false);
  const formRef = useRef(null);

  const verError = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    formRef.current?.querySelector("p.text-acento, [data-error-general], .bg-red-50")?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }));

  const cargar = useCallback(() => {
    setErrCarga(null);
    Promise.all([S.formularioSeparacionApi(), V.sedesVentaApi(), conversion ? S.separacionActivaApi(unidad.coduni) : Promise.resolve(null)]).then(([f, ss, s]) => {
      if (conversion && !s) throw Object.assign(new Error("La moto figura separada, pero no se encontrÃ³ su separaciÃ³n activa. Actualiza la pÃ¡gina."), { status: 409 });
      setForm(f); setSedes(ss); setSep(s);
      const lugar = unidad.ubicacion?.tipubi === "Sede" ? ss.find((x) => x.nombre === unidad.ubicacion.nomubi) : null;
      const tipos = f.tiposTecho || [];
      let tipoIni = null;
      if (s) {
        tipoIni = s.decisionTecho?.decision === S.CON_TECHO ? tipos.find((t) => t.codtte === String(s.decisionTecho.codtte)) || null : null;
        setDecision(s.decisionTecho?.decision || S.POR_DEFINIR);
        setCodtteCon(tipoIni?.codtte || "");
      } else {
        const ini = S.decisionInicial(tipos, unidad?.preparacion?.techo?.configuracion || "");
        setDecision(ini.decision);
        setCodtteCon(ini.codtte);
        if (ini.decision === S.CON_TECHO) tipoIni = tipos.find((t) => t.codtte === ini.codtte) || null;
        const fijo = S.techoDeLaMoto(unidad, tipos);
        const tipoFijo = fijo ? S.tiposConTecho(tipos).find((t) => t.codtte === fijo.codtte) : null;
        if (tipoFijo) {
          setDecision(S.CON_TECHO);
          setCodtteCon(tipoFijo.codtte);
          tipoIni = tipoFijo;
        }
      }
      const baseCatalogo = S.precioListaDe(f, unidad);
      const baseInicial = unidad.precioBase !== null && unidad.precioBase !== undefined && Number(unidad.precioBase) > 0
        ? Number(unidad.precioBase)
        : baseCatalogo;
      const adicionalUnidad = unidad.precioTecho !== null && unidad.precioTecho !== undefined && Number(unidad.precioTecho) >= 0
        ? Number(unidad.precioTecho)
        : null;
      const adicionalRef = S.adicionalDe(tipoIni);
      const adicionalIni = adicionalUnidad !== null ? adicionalUnidad : adicionalRef;

      setV((x) => ({
        ...x,
        responsable: x.responsable || (s?.responsable?.codusu && S.responsablesPermitidos(f, s.responsable.codusu).some((r) => r.codusu === String(s.responsable.codusu))
          ? String(s.responsable.codusu)
          : f.responsables.some((r) => r.codusu === f.usuarioActual.codusu) ? f.usuarioActual.codusu : ""),
        sedeAtencion: x.sedeAtencion || lugar?.codsed || (ss.length === 1 ? ss[0].codsed : ""),
        precioBase: x.precioBase || (baseInicial !== null ? montoTexto(baseInicial) : ""),
        adicional: x.adicional || (adicionalIni !== null ? montoTexto(adicionalIni) : ""),
      }));
    }).catch(setErrCarga);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargar(); }, [cargar]);

  const gerentes = form?.gerentes || [];
  const yo = form?.usuarioActual;
  const esGerencia = yo?.rol === "Gerente" || yo?.rol === "Administradora";

  const precioCatalogo = S.precioListaDe(form, unidad);
  const nPrecioBase = S.leerMonto(v.precioBase);
  const precioBaseValido = Number.isFinite(nPrecioBase) && nPrecioBase > 0 && nPrecioBase <= 99999999.99;
  const precio = precioBaseValido ? V.redondear(nPrecioBase) : precioCatalogo;
  const adelanto = conversion && sep?.ingresoConfirmado ? V.redondear(Number(sep.monto) || 0) : 0;
  const totalPagos = V.redondear(pagos.reduce((a, p) => a + valor(p.monto), 0));

  const tipoTecho = S.tipoDeDecision(form?.tiposTecho, decision, codtteCon);
  const tipoSin = S.tipoSinTecho(form?.tiposTecho);
  const tiposCon = S.tiposConTecho(form?.tiposTecho);
  const instaladoBase = S.techoDeLaMoto(unidad, form?.tiposTecho || []);
  const instalado = instaladoBase && tiposCon.some((t) => t.codtte === instaladoBase.codtte) ? instaladoBase : null;
  const eligeTecho = !conversion || cambiaTecho;
  const decisionFinal = eligeTecho ? decision : sep?.decisionTecho?.decision || "";
  const tipoFinal = eligeTecho ? tipoTecho : (decisionFinal === S.CON_TECHO ? (form?.tiposTecho || []).find((t) => t.codtte === String(sep?.decisionTecho?.codtte)) || null : null);
  const techoDeSeparacionCambio = conversion && cambiaTecho && (decision !== sep?.decisionTecho?.decision || (decision === S.CON_TECHO && String(tipoTecho?.codtte || "") !== String(sep?.decisionTecho?.codtte || "")));
  const nombreTechoFinal = tipoFinal?.nombre || (conversion ? sep?.decisionTecho?.nombre : "") || "";
  const referencial = decisionFinal === S.CON_TECHO ? V.adicionalReferencialDe(tipoFinal) : null;

  const nAdicional = decisionFinal === S.CON_TECHO ? S.leerMonto(v.adicional) : 0;
  const adicionalValido = decisionFinal !== S.CON_TECHO || (Number.isFinite(nAdicional) && nAdicional >= 0 && nAdicional <= 99999999.99 && !/[.,]$/.test(String(v.adicional || "").trim()) && !/[.,]\d{3,}$/.test(String(v.adicional || "").trim()));

  const autorizadores = V.autorizadoresDescuento(form);
  const antesVista = precioBaseValido && adicionalValido ? V.cuentasVenta({ base: precio, adicional: nAdicional }).antes : null;
  const nDesc = desc.tiene ? S.leerMonto(desc.monto) : 0;
  const descValido = !desc.tiene || !V.errorMontoDescuento(desc.monto, antesVista ?? undefined);
  const descVista = desc.tiene && descValido ? nDesc : 0;
  const { total, saldo } = V.cuentasVenta({ base: precio, adicional: adicionalValido ? nAdicional : NaN, descuento: descVista, adelanto, pagos: totalPagos });
  const totalVista = precioBaseValido && adicionalValido && descValido ? total : null;
  const saldoVista = precioBaseValido && adicionalValido && descValido ? saldo : null;
  const difCfg = S.adecuacionPendiente(S.techoConfiguradoDe(unidad, form?.tiposTecho || []), decisionFinal, tipoFinal);
  const disponiblePara = (id) => (totalVista !== null ? V.redondear(totalVista - adelanto - pagos.filter((p) => p.id !== id).reduce((a, p) => a + valor(p.monto), 0)) : undefined);
  const elegirTipo = (codtte) => {
    setCodtteCon(codtte);
    const t = tiposCon.find((x) => x.codtte === codtte);
    const esMismoInstalado = instalado && String(instalado.codtte) === String(codtte);
    const montoProp = esMismoInstalado && unidad.precioTecho !== null && unidad.precioTecho !== undefined
      ? Number(unidad.precioTecho)
      : S.adicionalDe(t);
    setV((p) => ({ ...p, adicional: montoProp !== null ? montoTexto(montoProp) : "" }));
    setErr((p) => ({ ...p, techo: undefined, adicional: undefined }));
  };
  const nombreSede = (codsed) => sedes?.find((x) => x.codsed === codsed)?.nombre || "";
  const nombreDe = (codusu) => form?.responsables.find((r) => r.codusu === codusu)?.nombre || gerentes.find((g) => g.codusu === codusu)?.nombre || "";
  const comprador = conversion ? sep?.comprador : { nombres: S.limpio(nuevo.nombres), apellidoPaterno: S.limpio(nuevo.apellidoPaterno), apellidoMaterno: S.limpio(nuevo.apellidoMaterno), telefono: nuevo.telefono };

  const coincidenciaCel = useMemo(() => {
    if (conversion || compradorElegido) return null;
    return detectarCoincidenciaCelular(nuevo.telefono, compradoresLista);
  }, [conversion, compradorElegido, nuevo.telefono, compradoresLista]);

  function aplicarComprador(it) {
    if (!it) return;
    setCompradorElegido(it);
    const cli = it.tipo === "lead" ? it.cliente : it;
    const partes = cli?.nombres
      ? { nombres: cli.nombres || "", apellidoPaterno: cli.apellidoPaterno || "", apellidoMaterno: cli.apellidoMaterno || "" }
      : S.separarNombreLead(it.nombre || "");
    const next = {
      ...partes,
      telefono: S.filtrarTelefono(cli?.celular || it.celular || ""),
      codtdo: cli?.codtdo ? String(cli.codtdo) : "1",
      numeroDocumento: cli?.numeroDocumento || "",
      correo: cli?.correo || it.correo || "",
      direccion: cli?.direccion || "",
    };
    setNuevo(next);
    if (next.numeroDocumento || next.correo || next.direccion) setMostrarExtrasCli(true);
    if (it.tipo === "lead" && it.responsableCodusu && form && esGerencia) {
      const permitidos = S.responsablesPermitidos(form, null);
      if (permitidos.some((r) => r.codusu === String(it.responsableCodusu))) {
        setV((p) => ({ ...p, responsable: String(it.responsableCodusu) }));
      }
    }
    setErr((e) => ({ ...e, comprador: undefined, c_nombres: undefined, c_apellidoPaterno: undefined, c_telefono: undefined }));
    setTocados((p) => ({ ...p, c_nombres: true, c_apellidoPaterno: true, c_telefono: true }));
  }

  const tocar = (k) => setTocados((p) => (p[k] ? p : { ...p, [k]: true }));
  const cambiarV = (k, val) => { setV((p) => ({ ...p, [k]: val })); tocar(k); setErr((e) => ({ ...e, [k]: undefined, general: undefined })); };
  const cambiarDesc = (k, val, campo) => { setDesc((p) => ({ ...p, [k]: val })); if (campo) tocar(campo); setErr((e) => ({ ...e, [campo]: undefined, descuento: undefined, general: undefined })); };
  const cambiarNuevo = (k, val) => { setNuevo((p) => ({ ...p, [k]: val })); tocar(`c_${k}`); setErr((e) => ({ ...e, [`c_${k}`]: undefined, comprador: undefined })); };
  const cambiarPago = (id, k, val) => {
    setPagos((ps) => ps.map((p) => (p.id === id ? { ...p, [k]: val } : p))); tocar(`p${id}_${k}`);
    setErr((e) => (k === "medio"
      ? Object.fromEntries(Object.entries(e).filter(([x]) => !x.startsWith(`p${id}_`) && x !== "pagos"))
      : { ...e, [`p${id}_${k}`]: undefined, pagos: undefined }));
  };
  const agregarPago = () => {
    const resto = v.modalidad === "Contado" && saldoVista !== null && saldoVista > 0 ? montoTexto(saldoVista) : "";
    const p = PAGO_VACIO(resto, esGerencia);
    const confDefault = esGerencia ? (yo?.codusu || "") : (gerentes.length === 1 ? gerentes[0].codusu : "");
    setPagos((ps) => [...ps, { ...p, confirmador: confDefault }]);
    setErr((e) => ({ ...e, pagos: undefined }));
  };
  const quitarPago = (id) => { setPagos((ps) => ps.filter((p) => p.id !== id)); setEvidencias((x) => { const y = { ...x }; delete y[id]; return y; }); };

  function calcularErrores() {
    const e = {};
    if (!conversion) {
      Object.assign(e, Object.fromEntries(Object.entries(S.erroresComprador(nuevo)).map(([k, x]) => [`c_${k}`, x])));
      if (nuevo.correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevo.correo.trim())) {
        e.c_correo = "Escribe un correo electrÃ³nico vÃ¡lido.";
      }
    }
    if (!S.responsablesPermitidos(form, sep?.responsable?.codusu).some((r) => r.codusu === v.responsable)) e.responsable = S.esVendedor(form?.usuarioActual) ? "Como vendedor, la venta queda a tu nombre." : "Elige quiÃ©n es responsable de esta venta.";
    if (!sedes?.some((x) => x.codsed === v.sedeAtencion)) e.sedeAtencion = "Elige la sede donde se atendiÃ³ la venta.";
    const eFecha = V.errorFechaVenta(v.fecha, conversion ? V.fechaLima(sep?.fechaRegistro) : "", esGerencia);
    if (eFecha) e.fecha = eFecha;
    if (!V.MODALIDADES.includes(v.modalidad)) e.modalidad = "Elige si la venta es al contado o a crÃ©dito.";
    if (!precioBaseValido) e.precioBase = "Indica un precio base vÃ¡lido mayor a 0.";
    if (eligeTecho) {
      if (decision === S.CON_TECHO && !tipoTecho) e.techo = "Elige el tipo de techo.";
      if (decision === S.SIN_TECHO && !tipoTecho) e.techo = "No hay un tipo Â«Sin techoÂ» activo.";
    }
    if (decisionFinal === S.CON_TECHO && (!eligeTecho || tipoTecho) && !adicionalValido) {
      e.adicional = "Escribe un precio de techo vÃ¡lido (0 o mayor, mÃ¡x. 2 decimales).";
    }
    pagos.forEach((p) => {
      const k = (x) => `p${p.id}_${x}`;
      const eM = V.errorMontoPago(p.monto, disponiblePara(p.id));
      if (eM) e[k("monto")] = eM;
      const eF = V.errorFechaPago(p.fecha, esGerencia);
      if (eF) e[k("fecha")] = eF;
      if (!p.medio) e[k("medio")] = "Elige el medio de pago.";
      if (esMedioElectronico(p.medio)) {
        if (!esGerencia) {
          const eR = S.errorReferencia(p.referencia); if (eR) e[k("referencia")] = eR;
          if (evidencias[p.id]?.firma !== ARCHIVO_DE(p.archivo)) {
            const c = S.errorCaptura(p.archivo);
            if (c) e[k("archivo")] = c.replace("captura de la transferencia", "evidencia del pago");
          }
          if (!gerentes.some((g) => g.codusu === p.confirmador)) e[k("confirmador")] = "Elige al gerente que confirmÃ³ el ingreso.";
          if (!p.confirmado) e[k("confirmado")] = "Marca la confirmaciÃ³n cuando el gerente haya verificado el ingreso.";
        } else if (p.archivo && evidencias[p.id]?.firma !== ARCHIVO_DE(p.archivo)) {
          const c = S.errorCaptura(p.archivo);
          if (c) e[k("archivo")] = c.replace("captura de la transferencia", "evidencia del pago");
        }
        const eO = S.errorObservacion(p.observacion, false); if (eO) e[k("observacion")] = eO;
      }
      if (p.medio === "Efectivo") {
        const eO = S.errorObservacion(p.observacion, !esGerencia); if (eO) e[k("observacion")] = eO;
        if (!esGerencia && !p.confirmado) e[k("confirmado")] = "Confirma que recibiste el dinero en efectivo.";
      }
    });
    if (desc.tiene) {
      if (esGerencia) {
        const eM = V.errorMontoDescuento(desc.monto, antesVista ?? undefined);
        if (eM) e.descMonto = eM;
        else if (typeof antesVista === "number" && nDesc > V.redondear(antesVista - (adelanto + totalPagos))) {
          e.descMonto = "El descuento dejarÃ­a el total por debajo de lo ya recibido.";
        }
      } else {
        Object.assign(e, V.erroresDescuento(desc, { antes: antesVista ?? undefined, recibido: adelanto + totalPagos, autorizadores }));
      }
    }
    const eObs = V.errorTextoLibre(v.observacion, V.MAX_OBS_VENTA);
    if (eObs) e.observacion = eObs;
    if (comp.tiene) {
      const c = V.errorComprobante(comp.referencia, comp.fecha, v.fecha);
      if (c.referencia) e.compReferencia = c.referencia;
      if (c.fecha) e.compFecha = c.fecha;
    }
    return e;
  }

  const vivos = form && sedes ? calcularErrores() : {};
  const ver = (k) => err[k] || ((intentado || tocados[k]) ? vivos[k] : undefined);
  function validar() {
    const e = calcularErrores();
    setIntentado(true); setErr(e);
    if (Object.keys(e).length) verError();
    return Object.keys(e).length === 0;
  }

  const obsCompuesta = [V.textoEntrega(v.entrega, nombreSede(v.sedeEntrega)), S.limpio(v.observacion)].filter(Boolean).join(" ");
  function revisar(ev) {
    ev.preventDefault();
    if (enviando || bloqueada || hecho || !validar()) return;
    setRevisando(true);
  }

  async function guardar() {
    if (enviando || bloqueada || hecho) return;
    if (!validar()) { setRevisando(false); return; }
    let codcli = conversion ? sep?.comprador?.codcli : null;
    try {
      if (!conversion) {
        const firma = FIRMA_COMPRADOR(nuevo);
        let elegido = registrado?.firma === firma ? registrado.comprador : null;
        if (!elegido) {
          setEnviando("Registrando al compradorâ€¦");
          try {
            elegido = await S.registrarCompradorApi({
              nombres: S.limpio(nuevo.nombres),
              apellidoPaterno: S.limpio(nuevo.apellidoPaterno),
              apellidoMaterno: S.limpio(nuevo.apellidoMaterno) || null,
              telefono: nuevo.telefono,
            });
          } catch (er) {
            setRevisando(false);
            setErr({ comprador: sinRespuesta(er) ? "No se pudo confirmar si el comprador se registrÃ³ porque fallÃ³ la conexiÃ³n. Vuelve a intentarlo." : `No se pudo registrar al comprador: ${mensajeError(er)}` });
            return;
          }
          setRegistrado({ firma, comprador: elegido });
          if (!elegido.activo) { setRevisando(false); setErr({ comprador: "Este comprador estÃ¡ inactivo: no se puede vender a su nombre." }); return; }
        }
        codcli = elegido.codcli;
        const tieneExtras = Boolean(nuevo.numeroDocumento.trim() || nuevo.correo.trim() || nuevo.direccion.trim());
        if (tieneExtras && codcli) {
          await V.completarClienteVentaApi(codcli, {
            codtdo: nuevo.numeroDocumento.trim() ? (nuevo.codtdo || "1") : null,
            numeroDocumento: nuevo.numeroDocumento.trim().toUpperCase() || null,
            correo: nuevo.correo.trim() || null,
            direccion: nuevo.direccion.trim() || null,
          }).catch(() => {});
        }
      }

      const rutas = {};
      for (const p of pagos.filter((x) => esMedioElectronico(x.medio) && x.archivo)) {
        const firma = ARCHIVO_DE(p.archivo);
        if (evidencias[p.id]?.firma === firma) { rutas[p.id] = evidencias[p.id].ruta; continue; }
        setEnviando("Guardando la evidencia del pagoâ€¦");
        try {
          const d = await V.subirEvidenciaVentaApi(unidad.coduni, p.archivo);
          rutas[p.id] = d.rutaEvidencia;
          setEvidencias((x) => ({ ...x, [p.id]: { firma, ruta: d.rutaEvidencia } }));
        } catch (er) {
          setRevisando(false);
          setErr({ [`p${p.id}_archivo`]: sinRespuesta(er) ? "No se pudo guardar la evidencia porque fallÃ³ la conexiÃ³n." : mensajeError(er) });
          return;
        }
      }

      let descPayload = {};
      if (desc.tiene && nDesc > 0) {
        if (esGerencia) {
          descPayload = {
            descuento: V.redondear(nDesc),
            motivoDescuento: S.limpio(desc.motivo) || "Descuento directo autorizado por Gerencia/AdministraciÃ³n",
            codusuAutorizadorDescuento: Number(yo?.codusu || autorizadores[0]?.codusu),
            confirmacionTelefonicaRecibida: true,
          };
        } else {
          descPayload = V.descuentoParaEnviar(desc);
        }
      }

      const enviaPrecioBase = precioBaseValido && (precioCatalogo === null || V.redondear(nPrecioBase) !== V.redondear(precioCatalogo));
      const codleaVincular = !conversion && compradorElegido?.tipo === "lead" && compradorElegido.codlead
        ? Number(compradorElegido.codlead)
        : null;

      const cuerpo = {
        codcli: Number(codcli),
        ...(codleaVincular ? { codlea: codleaVincular } : {}),
        codusuResponsable: Number(v.responsable),
        codsedAtencion: Number(v.sedeAtencion),
        fechaVenta: v.fecha,
        modalidad: v.modalidad,
        ...(enviaPrecioBase ? { precioBaseAcordado: V.redondear(nPrecioBase) } : {}),
        ...(decisionFinal === S.CON_TECHO ? { adicionalTechoAcordado: S.montoParaEnviar(v.adicional) } : {}),
        ...descPayload,
        ...(v.sedeEntrega ? { codsedEntregaPrevista: Number(v.sedeEntrega) } : {}),
        pagos: pagos.map((p) => (esMedioElectronico(p.medio)
          ? {
            monto: S.montoParaEnviar(p.monto),
            fecha: p.fecha,
            medioPago: p.medio,
            referencia: S.limpio(p.referencia) || null,
            rutaEvidencia: rutas[p.id] || null,
            observacion: S.limpio(p.observacion) || null,
            ingresoConfirmado: true,
            codusuConfirmador: p.confirmador ? Number(p.confirmador) : (esGerencia && yo?.codusu ? Number(yo.codusu) : null),
          }
          : {
            monto: S.montoParaEnviar(p.monto),
            fecha: p.fecha,
            medioPago: "Efectivo",
            observacion: S.limpio(p.observacion) || null,
            ingresoConfirmado: true,
          })),
        techo: eligeTecho ? S.techoParaEnviar(decision, tipoTecho) : null,
        ...(comp.tiene ? { comprobanteExterno: { referencia: comp.referencia, fecha: comp.fecha } } : {}),
        observacion: obsCompuesta || null,
      };

      setEnviando("Registrando la ventaâ€¦");
      const r = await V.crearVentaApi(unidad.coduni, cuerpo, intento(JSON.stringify({ u: unidad.coduni, ...cuerpo })));
      const venta = r.data || {};
      setHecho({ ...venta, reutilizada: r.status === 200 || venta.reutilizada === true, comprador });
      toast(r.status === 200 ? "La venta ya estaba guardada" : (codleaVincular ? "Venta registrada y lead convertido" : "Venta registrada"));
      onHecho?.(venta);
    } catch (er) {
      setRevisando(false);
      const campo = V.campoDelError(er);
      if (sinRespuesta(er)) {
        setEnviando("Revisando si la venta se guardÃ³â€¦");
        const ahora = await V.ventaDeUnidadApi(unidad.coduni).catch(() => undefined);
        const motivo = er.status >= 500 ? `El servidor respondiÃ³ con un error (${er.status})` : "Se perdiÃ³ la conexiÃ³n con el servidor";
        if (ahora && codcli && String(ahora.comprador?.codcli ?? "") === String(codcli) && ahora.estado !== "Cancelada") {
          setHecho({ ...ahora, reutilizada: true, comprador: ahora.comprador || null });
          toast("La venta sÃ­ quedÃ³ guardada");
          onHecho?.(ahora);
        } else if (ahora && ahora.estado !== "Cancelada") {
          setBloqueada(true); onConflicto?.();
          setErr({ general: V.OTRA_VENTA });
        } else if (ahora === null || ahora?.estado === "Cancelada") {
          setErr({ general: `${motivo} y la venta no se guardÃ³: tus datos siguen aquÃ­. Vuelve a pulsar Â«Registrar ventaÂ».` });
        } else setErr({ general: NO_CONFIRMADO });
      } else if (er.status === 409 && !["techo", "comprobante"].includes(campo)) {
        setBloqueada(true); onConflicto?.();
        const ahora = await V.ventaDeUnidadApi(unidad.coduni).catch(() => undefined);
        if (ahora && ahora.estado !== "Cancelada" && !(codcli && String(ahora.comprador?.codcli ?? "") === String(codcli))) setErr({ general: V.OTRA_VENTA });
        else setErr({ general: `${mensajeError(er)}. La moto cambiÃ³ antes; revisa su ficha.` });
      } else if (campo === "adicional") setErr({ adicional: mensajeError(er) });
      else if (campo === "descuento") setErr({ descuento: mensajeError(er) });
      else if (campo === "techo") setErr({ techo: V.textoErrorTecho(er, { cambioSeparacion: techoDeSeparacionCambio, instalado }) });
      else if (campo === "comprobante") setErr({ compReferencia: mensajeError(er) });
      else if (campo === "responsable") setErr({ responsable: mensajeError(er) });
      else if (campo === "sede") setErr({ sedeAtencion: mensajeError(er) });
      else if (campo === "comprador") setErr({ comprador: mensajeError(er) });
      else if (campo === "pagos") { if (/evidencia/i.test(er.message || "")) setEvidencias({}); setErr({ pagos: mensajeError(er) }); }
      else setErr({ general: mensajeError(er) });
    } finally { setEnviando(""); verError(); }
  }

  if (hecho) {
    const t = hecho.techo || {};
    const techoNombreHecho = (form?.tiposTecho || []).find((x) => x.codtte === String(t.codtte))?.nombre || nombreTechoFinal;
    const techoTexto = S.textoDecision({ ...t, nombre: techoNombreHecho }, form?.tiposTecho);
    const entrega = hecho.sedeEntregaPrevista?.nombre || "";
    return (
      <Modal abierto onClose={onClose} titulo="Venta registrada" ancho="max-w-xl" sinAvisoCambios pie={<>
        {t.decision === S.POR_DEFINIR && <button className="btn btn-secondary !py-2" onClick={() => setEligiendoTecho(true)} data-elegir-techo-venta>Elegir techo ahora</button>}
        <button className="btn btn-primary !py-2" onClick={onClose} autoFocus>Listo</button>
      </>}>
        <div className="space-y-4" data-venta-guardada={hecho.codven} data-reutilizada={hecho.reutilizada ? "si" : "no"}>
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><IconCheck className="h-5 w-5" /></span>
            <div>
              <p className="text-[17px] font-bold text-marino dark:text-white">{hecho.reutilizada ? "Esta venta ya estaba guardada" : "Venta registrada con Ã©xito"}</p>
              <p className="text-[13.5px] text-slate-500">
                La moto ya aparece en <b>Motos vendidas</b> y queda pendiente de entrega.
                {hecho.lead?.codlea ? " El lead vinculado pasÃ³ automÃ¡ticamente a Convertido." : ""}
              </p>
            </div>
          </div>
          <CabeceraMoto unidad={unidad} precio={precio} />
          <dl className="divide-y divide-slate-100 text-[13.5px] dark:divide-white/10">
            <Fila k="Comprador">{S.textoComprador(hecho.comprador) || "Sin dato"}</Fila>
            <Fila k="Modalidad">{hecho.modalidad}</Fila>
            <Fila k="Precio base" data="base"><span className="cifra">{S.soles(hecho.precioBaseAcordado ?? precio)}</span></Fila>
            <Fila k="Techo" data="adicional">{`${techoTexto}${t.decision === S.CON_TECHO ? ` Â· + ${S.soles(hecho.adicionalTechoAcordado)}` : ""}`}</Fila>
            {Number(hecho.descuento) > 0 && <Fila k="Descuento" data="descuento"><span className="cifra text-acento" data-descuento-guardado={hecho.descuento}>âˆ’ {S.soles(hecho.descuento)}</span></Fila>}
            <Fila k="Total de la venta" data="total"><span className="cifra" data-total-guardado={hecho.importe}>{S.soles(hecho.importe)}</span></Fila>
            <Fila k="Total recibido"><span className="cifra text-emerald-700 dark:text-emerald-300">{S.soles(hecho.totalRecibido)}</span></Fila>
            <Fila k={hecho.modalidad === "CrÃ©dito" ? "Saldo a crÃ©dito" : "Saldo pendiente"} data="saldo"><span className="cifra" data-saldo-guardado={hecho.saldo}>{S.soles(hecho.saldo)}</span></Fila>
            <Fila k="Sede / Responsable">{[hecho.sedeAtencion?.nombre, hecho.responsable?.nombre].filter(Boolean).join(" Â· ")}</Fila>
            {(v.entrega || entrega) && <Fila k="Entrega pactada">{[v.entrega, entrega ? `en ${entrega}` : ""].filter(Boolean).join(" ")}</Fila>}
          </dl>
        </div>
        {eligiendoTecho && <ElegirTechoModal unidad={unidad} comprador={hecho.comprador} que="venta" venta={{ precioBaseAcordado: hecho.precioBaseAcordado ?? precio, totalRecibido: hecho.totalRecibido, descuento: hecho.descuento }} guardar={(d, tipo, adicional) => V.guardarTechoVentaApi(hecho.codven, d, tipo, adicional)} onClose={() => setEligiendoTecho(false)} onGuardado={() => { setEligiendoTecho(false); onHecho?.(); onClose(); }} />}
      </Modal>
    );
  }

  if (revisando) {
    const pie = (
      <>
        <button type="button" className="btn btn-secondary !py-2" onClick={() => setRevisando(false)} disabled={Boolean(enviando)}>Volver a editar</button>
        <button type="button" className="btn btn-primary !py-2" onClick={guardar} disabled={Boolean(enviando) || bloqueada} data-confirmar-venta>{enviando || "Confirmar venta"}</button>
      </>
    );
    return (
      <Modal abierto onClose={onClose} titulo="Confirmar venta" ancho="max-w-xl" sinAvisoCambios={Boolean(enviando)} confirmarGuardar={false} pie={pie}>
        <div className="space-y-4" data-revision-venta>
          <CabeceraMoto unidad={unidad} precio={precio} />
          <dl className="divide-y divide-slate-100 text-[13.5px] dark:divide-white/10">
            <Fila k="Comprador">
              {S.textoComprador(comprador)}
              {nuevo.numeroDocumento && <span className="block text-[12px] font-normal text-slate-500">Doc. {nuevo.numeroDocumento}</span>}
              {compradorElegido?.tipo === "lead" && <span className="mt-0.5 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">Lead #{compradorElegido.codlead} â†’ Convertido</span>}
            </Fila>
            <Fila k="Modalidad y fecha">{v.modalidad} Â· {fechaLarga(v.fecha)}</Fila>
            <Fila k="Sede / Responsable">{nombreSede(v.sedeAtencion)} Â· {nombreDe(v.responsable)}</Fila>
            <Fila k="Techo">{!eligeTecho ? S.textoDecision(sep?.decisionTecho) : S.textoDecision({ decision, codtte: tipoTecho?.codtte, nombre: tipoTecho?.nombre })}</Fila>
            {pagos.map((p, i) => (
              <Fila key={p.id} k={`Pago ${i + 1}`}>
                {`${S.soles(valor(p.monto))} Â· ${p.medio}${p.referencia ? ` (Op. ${S.limpio(p.referencia)})` : ""} Â· ${fechaLarga(p.fecha)}`}
              </Fila>
            ))}
            {comp.tiene && <Fila k="Comprobante">{comp.referencia} ({fechaLarga(comp.fecha)})</Fila>}
            {obsCompuesta && <Fila k="ObservaciÃ³n">{obsCompuesta}</Fila>}
          </dl>
          <Cuentas precio={precio} decision={decisionFinal} techoNombre={nombreTechoFinal} adicional={adicionalValido ? nAdicional : NaN} antes={antesVista} descuento={descVista} total={totalVista} adelanto={adelanto} pagos={totalPagos} saldo={saldoVista} modalidad={v.modalidad} />
          {err.general && <Aviso tipo={bloqueada ? "aviso" : "error"}><span data-error-general>{err.general}</span></Aviso>}
        </div>
      </Modal>
    );
  }

  const pie = (
    <>
      <button type="button" className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button>
      <button form="f-vender" className="btn btn-primary !py-2" disabled={Boolean(enviando) || bloqueada || !form || !sedes} data-vender-enviar>Revisar y confirmar</button>
    </>
  );

  const muestraTechoArmadoResumen = !conversion && instalado && !editandoTechoArmado && decision === S.CON_TECHO && String(codtteCon) === String(instalado.codtte);
  const fechaMin = esGerencia ? V.FECHA_MINIMA_GERENCIA : V.fechaMinimaVenta();

  return (
    <Modal abierto onClose={onClose} titulo={conversion ? "Registrar venta de separaciÃ³n" : "Registrar venta"} ancho="max-w-2xl" sinAvisoCambios={Boolean(enviando)} confirmarGuardar={false} pie={pie}>
      <form id="f-vender" ref={formRef} onSubmit={revisar} className="space-y-5" noValidate data-vender-modal={unidad.coduni} data-conversion={conversion ? "si" : "no"}>
        {onCambiarMoto && (
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2 text-[12.5px] dark:bg-white/[0.04]">
            <button type="button" onClick={onCambiarMoto} className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:underline dark:text-emerald-300">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-[11px] font-bold text-white">âœ“</span>
              <span>1. Moto elegida</span>
              <span className="text-[11.5px] font-normal text-slate-500 underline dark:text-slate-400">(Cambiar)</span>
            </button>
            <span className="h-px flex-1 bg-slate-200 dark:bg-white/15" />
            <span className="inline-flex items-center gap-1.5 font-bold text-marino dark:text-white">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-marino text-[11px] font-bold text-white dark:bg-white dark:text-marino">2</span>
              Datos del cliente y pago
            </span>
          </div>
        )}

        <CabeceraMoto unidad={unidad} precio={precio} />

        {errCarga && (
          <Aviso tipo="error">
            No se pudo preparar el formulario: {mensajeError(errCarga)}{" "}
            <button type="button" className="font-semibold underline" onClick={cargar}>Reintentar</button>
          </Aviso>
        )}
        {(!form || !sedes) && !errCarga && <p className="text-[13.5px] text-slate-500">Cargando el formularioâ€¦</p>}

        {form && sedes && (
          <>
            {/* 1. COMPRADOR */}
            <section aria-labelledby="ven-comprador" className="space-y-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
              <h3 id="ven-comprador" className="text-[14.5px] font-bold text-marino dark:text-white">1. Comprador</h3>
              {conversion ? (
                <div className="rounded-xl bg-amber-50 px-4 py-3 text-[13px] dark:bg-amber-500/10" data-comprador-separacion={sep?.comprador?.codcli || ""}>
                  <p className="font-semibold text-marino dark:text-white">{S.textoComprador(sep?.comprador)}</p>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                    Comprador de la separaciÃ³n Â· Adelanto conservado: <span className="cifra font-semibold">{S.soles(adelanto)}</span>
                  </p>
                </div>
              ) : (
                <>
                  <BuscarCompradorCombobox
                    codmodActual={unidad.codmod}
                    seleccionado={compradorElegido}
                    disabled={Boolean(enviando)}
                    onSeleccionar={aplicarComprador}
                    onQuitar={() => setCompradorElegido(null)}
                    onDatosCargados={setCompradoresLista}
                  />

                  <div className="grid gap-3 sm:grid-cols-2" data-comprador-datos>
                    <Campo etiqueta="Nombres *" error={ver("c_nombres")}>
                      <input id="ven-nombres" className="field-input" value={nuevo.nombres} maxLength={100} autoComplete="off" placeholder="Ej. Rosa MarÃ­a" onChange={(e) => cambiarNuevo("nombres", S.soloNombre(e.target.value))} onBlur={() => tocar("c_nombres")} />
                    </Campo>
                    <Campo etiqueta="Apellido paterno *" error={ver("c_apellidoPaterno")}>
                      <input id="ven-paterno" className="field-input" value={nuevo.apellidoPaterno} maxLength={100} autoComplete="off" placeholder="Ej. Quispe" onChange={(e) => cambiarNuevo("apellidoPaterno", S.soloNombre(e.target.value))} onBlur={() => tocar("c_apellidoPaterno")} />
                    </Campo>
                    <Campo etiqueta="Apellido materno" error={ver("c_apellidoMaterno")}>
                      <input id="ven-materno" className="field-input" value={nuevo.apellidoMaterno} maxLength={100} autoComplete="off" placeholder="Opcional" onChange={(e) => cambiarNuevo("apellidoMaterno", S.soloNombre(e.target.value))} />
                    </Campo>
                    <Campo etiqueta="Celular *" error={ver("c_telefono")}>
                      <input id="ven-telefono" className="field-input cifra" inputMode="numeric" autoComplete="off" placeholder="9XXXXXXXX" value={nuevo.telefono} onChange={(e) => cambiarNuevo("telefono", S.filtrarTelefono(e.target.value))} onPaste={(e) => { e.preventDefault(); cambiarNuevo("telefono", S.filtrarTelefono(e.clipboardData.getData("text"))); }} onBlur={() => tocar("c_telefono")} />
                    </Campo>
                  </div>

                  {coincidenciaCel && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-[12.5px] dark:border-sky-500/30 dark:bg-sky-500/10">
                      <span className="text-sky-900 dark:text-sky-200">
                        Encontramos a <b>{coincidenciaCel.nombre}</b> en {coincidenciaCel.tipo === "lead" ? "Leads" : "Clientes"} con este celular.
                      </span>
                      <button
                        type="button"
                        onClick={() => aplicarComprador(coincidenciaCel)}
                        className="rounded-lg bg-marino px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-marino-700"
                      >
                        Autocompletar datos
                      </button>
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => setMostrarExtrasCli((o) => !o)}
                      className="text-[12.5px] font-semibold text-marino hover:underline dark:text-sky-300"
                    >
                      {mostrarExtrasCli ? "â–¾ Ocultar DNI/RUC, correo y direcciÃ³n" : "+ Agregar DNI/RUC, correo y direcciÃ³n (opcional)"}
                    </button>
                    {mostrarExtrasCli && (
                      <div className="mt-2.5 grid gap-3 rounded-xl bg-slate-50/80 p-3 sm:grid-cols-2 dark:bg-white/[0.03]">
                        <Campo etiqueta="Tipo de documento">
                          <select id="ven-tdoc" className="field-input" value={nuevo.codtdo} onChange={(e) => cambiarNuevo("codtdo", e.target.value)}>
                            {TIPOS_DOC.map((d) => <option key={d.codtdo} value={d.codtdo}>{d.label}</option>)}
                          </select>
                        </Campo>
                        <Campo etiqueta="NÂ° de documento">
                          <input id="ven-ndoc" className="field-input font-mono uppercase" maxLength={20} placeholder="DNI / RUC" value={nuevo.numeroDocumento} onChange={(e) => cambiarNuevo("numeroDocumento", e.target.value.toUpperCase())} />
                        </Campo>
                        <Campo etiqueta="Correo electrÃ³nico" error={ver("c_correo")}>
                          <input id="ven-correo" type="email" className="field-input" maxLength={120} placeholder="cliente@correo.com" value={nuevo.correo} onChange={(e) => cambiarNuevo("correo", e.target.value)} />
                        </Campo>
                        <Campo etiqueta="DirecciÃ³n / distrito">
                          <input id="ven-direccion" className="field-input" maxLength={200} placeholder="Ej. Av. TÃºpac Amaru, Comas" value={nuevo.direccion} onChange={(e) => cambiarNuevo("direccion", e.target.value)} />
                        </Campo>
                      </div>
                    )}
                  </div>
                </>
              )}
              {err.comprador && <Aviso tipo="error">{err.comprador}</Aviso>}
            </section>

            {/* 2. VENTA, TECHO Y PRECIOS EDITABLES */}
            <section aria-labelledby="ven-datos" className="space-y-4 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
              <h3 id="ven-datos" className="text-[14.5px] font-bold text-marino dark:text-white">2. Venta, techo y precios</h3>

              <div className="grid gap-3 sm:grid-cols-3">
                <Campo etiqueta="Modalidad *" error={ver("modalidad")}>
                  <div className="grid grid-cols-2 gap-1.5" data-modalidad>
                    {V.MODALIDADES.map((mod) => (
                      <button
                        key={mod}
                        type="button"
                        onClick={() => cambiarV("modalidad", mod)}
                        className={`rounded-xl border px-3 py-2 text-[13px] font-semibold transition ${
                          v.modalidad === mod
                            ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                            : "border-slate-200 bg-white text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                        }`}
                      >
                        {mod}
                      </button>
                    ))}
                  </div>
                </Campo>

                <Campo etiqueta="Fecha de venta *" error={ver("fecha")}>
                  <input id="ven-fecha" type="date" className="field-input" value={v.fecha} min={[fechaMin, conversion ? V.fechaLima(sep?.fechaRegistro) : ""].sort().pop()} max={S.hoyLima()} onChange={(e) => cambiarV("fecha", e.target.value)} />
                </Campo>

                <Campo etiqueta="Sede de atenciÃ³n *" error={ver("sedeAtencion")}>
                  <select id="ven-sede" className="field-input" value={v.sedeAtencion} onChange={(e) => cambiarV("sedeAtencion", e.target.value)}>
                    <option value="">Elige la sede</option>
                    {sedes.map((x) => <option key={x.codsed} value={x.codsed}>{x.nombre}</option>)}
                  </select>
                </Campo>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Campo etiqueta="Vendedor responsable *" error={ver("responsable")}>
                  {(() => {
                    const opciones = S.responsablesPermitidos(form, sep?.responsable?.codusu);
                    const fijo = S.esVendedor(yo) && opciones.length <= 1;
                    return (
                      <select id="ven-responsable" className="field-input" value={v.responsable} disabled={fijo} data-responsable-fijo={fijo ? "1" : undefined} onChange={(e) => cambiarV("responsable", e.target.value)}>
                        {!fijo && <option value="">Elige al responsable</option>}
                        {opciones.map((r) => <option key={r.codusu} value={r.codusu}>{r.nombre} ({r.rol}){r.codusu === yo?.codusu ? ", tÃº" : ""}</option>)}
                      </select>
                    );
                  })()}
                </Campo>

                <Campo
                  etiqueta="Precio base de la moto (S/) *"
                  error={ver("precioBase")}
                  ayuda={precioCatalogo !== null ? `Lista vigente del modelo: ${S.soles(precioCatalogo)} (editable)` : "Precio base acordado"}
                >
                  <input
                    id="ven-precio-base"
                    className="field-input cifra font-semibold"
                    inputMode="decimal"
                    autoComplete="off"
                    value={v.precioBase}
                    onChange={(e) => cambiarV("precioBase", S.filtrarMonto(e.target.value, 6, v.precioBase))}
                  />
                </Campo>
              </div>

              <div className="space-y-3 rounded-xl bg-slate-50/80 p-3.5 dark:bg-white/[0.03]">
                {muestraTechoArmadoResumen ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Moto armada con techo</p>
                        <p className="text-[13.5px] font-bold text-marino dark:text-white">
                          {instalado.nombre}
                          {unidad.marcaTecho ? ` Â· ${unidad.marcaTecho}` : ""}
                          {unidad.colorTecho ? ` Â· ${unidad.colorTecho}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditandoTechoArmado(true)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-marino hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white"
                      >
                        Cambiar techo
                      </button>
                    </div>
                    <Campo
                      etiqueta="Precio del techo / equipamiento (S/)"
                      error={ver("adicional")}
                      ayuda={referencial !== null ? `Referencial: ${S.soles(referencial)} Â· Editable segÃºn acuerdo` : "Editable segÃºn acuerdo"}
                    >
                      <input id="ven-adicional" className="field-input cifra font-semibold" inputMode="decimal" autoComplete="off" value={v.adicional} onChange={(e) => cambiarV("adicional", S.filtrarMonto(e.target.value, V.MAX_ENTEROS_ADICIONAL, v.adicional))} />
                    </Campo>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {conversion && (
                      <div className="space-y-1.5" data-techo-de-separacion={sep?.decisionTecho?.decision || ""}>
                        <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
                          Techo de la separaciÃ³n: <b className="text-marino dark:text-white">{S.textoDecision(sep?.decisionTecho)}</b>
                        </p>
                        <label className="flex items-center gap-2 text-[12.5px]">
                          <input id="ven-cambia-techo" type="checkbox" className="h-4 w-4 accent-marino" checked={cambiaTecho} data-cambiar-techo-separacion onChange={(e) => {
                            const si = e.target.checked; setCambiaTecho(si);
                            const t = sep?.decisionTecho?.decision === S.CON_TECHO ? tiposCon.find((x) => x.codtte === String(sep.decisionTecho.codtte)) : null;
                            if (!si) { setDecision(sep?.decisionTecho?.decision || S.POR_DEFINIR); setCodtteCon(t?.codtte || ""); setV((x) => ({ ...x, adicional: S.adicionalDe(t) !== null ? montoTexto(S.adicionalDe(t)) : "" })); }
                          }} />
                          <span>Cambiar elecciÃ³n de techo de la separaciÃ³n</span>
                        </label>
                      </div>
                    )}

                    {eligeTecho && (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="field-label !mb-0">Techo elegido por el comprador</span>
                          {instalado && editandoTechoArmado && (
                            <button
                              type="button"
                              onClick={() => { setDecision(S.CON_TECHO); elegirTipo(instalado.codtte); setEditandoTechoArmado(false); }}
                              className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300"
                            >
                              Conservar techo armado ({instalado.nombre})
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5" data-techo-opciones>
                          {[
                            [S.CON_TECHO, "Con techo"],
                            ...(tipoSin ? [[S.SIN_TECHO, "Sin techo"]] : []),
                            [S.POR_DEFINIR, "Por definir"],
                          ].map(([val, lbl]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                setDecision(val);
                                if (val === S.CON_TECHO && instalado && !codtteCon) elegirTipo(instalado.codtte);
                                setErr((p) => ({ ...p, techo: undefined, adicional: undefined }));
                              }}
                              className={`rounded-xl border px-2.5 py-2 text-[12.5px] font-semibold transition ${
                                decision === val
                                  ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>

                        {decision === S.CON_TECHO && (
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Campo etiqueta="Tipo de techo *" error={ver("techo")}>
                              <select id="ven-tipo-techo" className="field-input" value={codtteCon} onChange={(e) => { elegirTipo(e.target.value); tocar("techo"); }}>
                                <option value="">Elige el tipo de techo</option>
                                {tiposCon.map((t) => <option key={t.codtte} value={t.codtte}>{S.etiquetaTipoTecho(t)}{instalado?.codtte === t.codtte ? " Â· instalado" : ""}</option>)}
                              </select>
                            </Campo>
                            <Campo etiqueta="Precio del techo (S/) *" error={ver("adicional")} ayuda={referencial !== null ? `Ref. ${S.soles(referencial)} (editable)` : "Editable"}>
                              <input id="ven-adicional" className="field-input cifra font-semibold" inputMode="decimal" autoComplete="off" value={v.adicional} onChange={(e) => cambiarV("adicional", S.filtrarMonto(e.target.value, V.MAX_ENTEROS_ADICIONAL, v.adicional))} />
                            </Campo>
                          </div>
                        )}
                      </>
                    )}
                    {difCfg && <p className="text-[12px] font-medium text-amber-700 dark:text-amber-300" data-techo-diferencia data-adecuacion-pendiente>{difCfg}</p>}
                  </div>
                )}
              </div>

              <div data-seccion-descuento>
                <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-marino dark:text-sky-200">
                  <input
                    id="ven-tiene-descuento"
                    type="checkbox"
                    className="h-4 w-4 accent-marino"
                    checked={desc.tiene}
                    onChange={(e) => {
                      setDesc((d) => (e.target.checked
                        ? { ...d, tiene: true, autorizador: d.autorizador || (esGerencia ? yo?.codusu || "" : autorizadores.length === 1 ? autorizadores[0].codusu : ""), confirmado: esGerencia }
                        : V.DESCUENTO_VACIO));
                      setErr((x) => ({ ...x, descMonto: undefined, descMotivo: undefined, descAutorizador: undefined, descConfirmado: undefined, descuento: undefined }));
                    }}
                  />
                  <span>Aplicar descuento (opcional)</span>
                </label>

                {desc.tiene && (
                  <div className="mt-2.5 space-y-3 rounded-xl border border-slate-200 p-3 dark:border-white/10" data-descuento>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Campo etiqueta="Monto del descuento (S/) *" error={ver("descMonto")}>
                        <input id="ven-descuento-monto" className="field-input cifra" inputMode="decimal" autoComplete="off" placeholder="Ej. 300" value={desc.monto} onChange={(e) => cambiarDesc("monto", S.filtrarMonto(e.target.value, V.MAX_ENTEROS_DESCUENTO, desc.monto), "descMonto")} />
                      </Campo>
                      {esGerencia ? (
                        <Campo etiqueta="Motivo (opcional)">
                          <input id="ven-descuento-motivo" className="field-input" maxLength={V.MAX_MOTIVO_DESCUENTO} value={desc.motivo} placeholder="Ej. pago al contado" onChange={(e) => cambiarDesc("motivo", e.target.value, "descMotivo")} />
                        </Campo>
                      ) : (
                        <Campo etiqueta="AutorizÃ³ por llamada *" error={ver("descAutorizador")}>
                          <select id="ven-descuento-autorizador" className="field-input" value={desc.autorizador} onChange={(e) => cambiarDesc("autorizador", e.target.value, "descAutorizador")}>
                            <option value="">Elige gerente o administradora</option>
                            {autorizadores.map((a) => <option key={a.codusu} value={a.codusu}>{a.nombre} ({a.rol})</option>)}
                          </select>
                        </Campo>
                      )}
                    </div>
                    {!esGerencia && (
                      <>
                        <Campo etiqueta="Motivo del descuento *" error={ver("descMotivo")} ayuda={`${largo(desc.motivo)}/${V.MAX_MOTIVO_DESCUENTO}`}>
                          <input id="ven-descuento-motivo" className="field-input" maxLength={V.MAX_MOTIVO_DESCUENTO} value={desc.motivo} placeholder="Ej. descuento acordado con gerencia" onChange={(e) => cambiarDesc("motivo", e.target.value, "descMotivo")} />
                        </Campo>
                        <label className="flex items-start gap-2 text-[12.5px]">
                          <input id="ven-descuento-confirmado" type="checkbox" className="mt-0.5 h-4 w-4 accent-marino" checked={desc.confirmado} onChange={(e) => cambiarDesc("confirmado", e.target.checked, "descConfirmado")} />
                          <span>{nombreDe(desc.autorizador) || "Gerencia / AdministraciÃ³n"} me autorizÃ³ este descuento por llamada antes de registrar la venta.</span>
                        </label>
                        {ver("descConfirmado") && <p className="text-[12px] font-medium text-acento">{ver("descConfirmado")}</p>}
                      </>
                    )}
                  </div>
                )}
                {err.descuento && <Aviso tipo="error"><span data-error-descuento>{err.descuento}</span></Aviso>}
              </div>
            </section>

            {/* 3. PAGOS RECIBIDOS + RESUMEN */}
            <section aria-labelledby="ven-pagos" className="space-y-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="ven-pagos" className="text-[14.5px] font-bold text-marino dark:text-white">3. Pagos recibidos</h3>
                <button type="button" className="btn btn-secondary !py-1.5 text-[12.5px]" onClick={agregarPago} disabled={pagos.length >= 10 || (saldoVista !== null && saldoVista <= 0)} data-agregar-pago>+ Agregar pago</button>
              </div>
              {pagos.length === 0 && <p className="text-[12.5px] text-slate-400" data-sin-pagos>Sin pagos registrados aÃºn (puedes agregar efectivo, Yape/Plin o transferencia, o dejarlo como saldo).</p>}

              {pagos.map((p, i) => {
                const k = (x) => `p${p.id}_${x}`;
                const electronico = esMedioElectronico(p.medio);
                return (
                  <div key={p.id} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-white/10 dark:bg-white/[0.02]" data-pago={i + 1}>
                    <div className="flex items-center justify-between">
                      <p className="text-[13px] font-bold text-marino dark:text-white">Pago {i + 1}</p>
                      <button type="button" className="text-[12px] font-semibold text-acento hover:underline" onClick={() => quitarPago(p.id)} data-quitar-pago>Quitar</button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Campo etiqueta="Monto (S/) *" error={ver(k("monto"))} ayuda={disponiblePara(p.id) > 0 ? `Saldo: ${S.soles(disponiblePara(p.id))}` : undefined}>
                        <input id={`ven-pago-monto-${i + 1}`} className="field-input cifra font-semibold" inputMode="decimal" autoComplete="off" value={p.monto} onChange={(e) => cambiarPago(p.id, "monto", S.filtrarMonto(e.target.value, S.cifrasEnteras(totalVista > 0 ? totalVista : (precio || 0) * 2), p.monto))} />
                      </Campo>
                      <Campo etiqueta="Fecha del pago *" error={ver(k("fecha"))}>
                        <input id={`ven-pago-fecha-${i + 1}`} type="date" className="field-input" value={p.fecha} min={fechaMin} max={S.hoyLima()} onChange={(e) => cambiarPago(p.id, "fecha", e.target.value)} />
                      </Campo>
                    </div>

                    <fieldset>
                      <legend className="field-label">Medio de pago *</legend>
                      <div className="grid grid-cols-3 gap-1.5">
                        {["Efectivo", "Yape / Plin", "Transferencia"].map((medio) => (
                          <button
                            key={medio}
                            type="button"
                            onClick={() => cambiarPago(p.id, "medio", medio)}
                            className={`rounded-xl border px-2.5 py-2 text-[12.5px] font-semibold transition ${
                              p.medio === medio
                                ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                : "border-slate-200 bg-white text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                            }`}
                          >
                            {medio}
                          </button>
                        ))}
                      </div>
                      {ver(k("medio")) && <p className="mt-1 text-[12px] font-medium text-acento">{ver(k("medio"))}</p>}
                    </fieldset>

                    {electronico && (
                      <div className="space-y-2.5">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Campo etiqueta={`NÂ° de operaciÃ³n ${esGerencia ? "(opcional)" : "*"}`} error={ver(k("referencia"))}>
                            <input id={`ven-pago-referencia-${i + 1}`} className="field-input cifra" value={p.referencia} autoComplete="off" placeholder="Ej. 00123456" onChange={(e) => cambiarPago(p.id, "referencia", S.filtrarReferencia(e.target.value))} />
                          </Campo>
                          {!esGerencia && (
                            <Campo etiqueta="Gerente confirmador *" error={ver(k("confirmador"))}>
                              <select id={`ven-pago-confirmador-${i + 1}`} className="field-input" value={p.confirmador} onChange={(e) => cambiarPago(p.id, "confirmador", e.target.value)}>
                                <option value="">Elige al gerente</option>
                                {gerentes.map((g) => <option key={g.codusu} value={g.codusu}>{g.nombre}</option>)}
                              </select>
                            </Campo>
                          )}
                          <Campo etiqueta={`Evidencia / voucher ${esGerencia ? "(opcional)" : "*"}`} error={ver(k("archivo"))}>
                            {p.archivo
                              ? <VistaCaptura archivo={p.archivo} guardada={evidencias[p.id]?.firma === ARCHIVO_DE(p.archivo)} onQuitar={() => cambiarPago(p.id, "archivo", null)} />
                              : <input id={`ven-pago-evidencia-${i + 1}`} type="file" accept={S.TIPOS_CAPTURA.join(",")} className="field-input !py-1.5 text-[12px]" onChange={(e) => cambiarPago(p.id, "archivo", e.target.files?.[0] || null)} />}
                          </Campo>
                        </div>
                        {!esGerencia && (
                          <>
                            <label className="flex items-start gap-2 text-[12.5px]">
                              <input id={`ven-pago-confirmado-${i + 1}`} type="checkbox" className="mt-0.5 h-4 w-4 accent-marino" checked={p.confirmado} onChange={(e) => cambiarPago(p.id, "confirmado", e.target.checked)} />
                              <span>El gerente confirmÃ³ que el dinero ingresÃ³ a la cuenta de EPSA Motor.</span>
                            </label>
                            {ver(k("confirmado")) && <p className="text-[12px] font-medium text-acento">{ver(k("confirmado"))}</p>}
                          </>
                        )}
                      </div>
                    )}

                    {p.medio === "Efectivo" && !esGerencia && (
                      <>
                        <label className="flex items-start gap-2 text-[12.5px]">
                          <input id={`ven-pago-confirmado-${i + 1}`} type="checkbox" className="mt-0.5 h-4 w-4 accent-marino" checked={p.confirmado} onChange={(e) => cambiarPago(p.id, "confirmado", e.target.checked)} />
                          <span>RecibÃ­ el dinero en efectivo.</span>
                        </label>
                        {ver(k("confirmado")) && <p className="text-[12px] font-medium text-acento">{ver(k("confirmado"))}</p>}
                      </>
                    )}

                    {p.medio && (
                      <Campo etiqueta={p.medio === "Efectivo" && !esGerencia ? "ObservaciÃ³n de recepciÃ³n *" : "Nota del pago (opcional)"} error={ver(k("observacion"))}>
                        <input id={`ven-pago-observacion-${i + 1}`} className="field-input" maxLength={S.MAX_OBSERVACION} value={p.observacion} placeholder="Ej. Recibo caja Comas NÂ° 0045" onChange={(e) => cambiarPago(p.id, "observacion", e.target.value)} />
                      </Campo>
                    )}
                  </div>
                );
              })}

              {err.pagos && <Aviso tipo="error"><span data-error-pagos>{err.pagos}</span></Aviso>}
              <Cuentas precio={precio} decision={decisionFinal} techoNombre={nombreTechoFinal} adicional={adicionalValido ? nAdicional : NaN} antes={antesVista} descuento={descVista} total={totalVista} adelanto={adelanto} pagos={totalPagos} saldo={saldoVista} modalidad={v.modalidad} />
            </section>

            {/* 4. OPCIONES ADICIONALES COLAPSABLES */}
            <div className="space-y-2.5 rounded-2xl border border-slate-200/80 p-3.5 text-[13px] dark:border-white/10">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setAbEntrega((o) => !o)} className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition ${abEntrega || v.sedeEntrega || v.entrega ? "border-marino bg-marino/10 text-marino dark:border-sky-300 dark:text-sky-200" : "border-slate-200 text-slate-600 hover:border-marino/40 dark:border-white/15 dark:text-slate-300"}`}>
                  {abEntrega ? "â–¾ Entrega pactada" : "+ Entrega pactada"}
                </button>
                <button type="button" onClick={() => { setComp((c) => ({ ...c, tiene: !c.tiene })); setErr((x) => ({ ...x, compReferencia: undefined, compFecha: undefined })); }} className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition ${comp.tiene ? "border-marino bg-marino/10 text-marino dark:border-sky-300 dark:text-sky-200" : "border-slate-200 text-slate-600 hover:border-marino/40 dark:border-white/15 dark:text-slate-300"}`}>
                  {comp.tiene ? "â–¾ Comprobante SUNAT" : "+ Comprobante SUNAT"}
                </button>
                <button type="button" onClick={() => setAbObs((o) => !o)} className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition ${abObs || v.observacion ? "border-marino bg-marino/10 text-marino dark:border-sky-300 dark:text-sky-200" : "border-slate-200 text-slate-600 hover:border-marino/40 dark:border-white/15 dark:text-slate-300"}`}>
                  {abObs ? "â–¾ ObservaciÃ³n" : "+ ObservaciÃ³n"}
                </button>
              </div>

              {abEntrega && (
                <div className="grid gap-3 rounded-xl bg-slate-50/80 p-3 sm:grid-cols-2 dark:bg-white/[0.03]">
                  <Campo etiqueta="Sede de entrega">
                    <select id="ven-sede-entrega" className="field-input" value={v.sedeEntrega} onChange={(e) => cambiarV("sedeEntrega", e.target.value)}>
                      <option value="">AÃºn no se acuerda</option>
                      {sedes.map((x) => <option key={x.codsed} value={x.codsed}>{x.nombre}</option>)}
                    </select>
                  </Campo>
                  <Campo etiqueta="CÃ³mo se entregarÃ¡">
                    <select id="ven-modo-entrega" className="field-input" value={v.entrega} onChange={(e) => cambiarV("entrega", e.target.value)}>
                      {V.ENTREGAS.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
                    </select>
                  </Campo>
                </div>
              )}

              {comp.tiene && (
                <div className="grid gap-3 rounded-xl bg-slate-50/80 p-3 sm:grid-cols-2 dark:bg-white/[0.03]">
                  <Campo etiqueta="Serie y nÃºmero (boleta/factura) *" error={ver("compReferencia")}>
                    <input id="ven-comprobante-referencia" className="field-input cifra" value={comp.referencia} autoComplete="off" placeholder="B001-00012345" onChange={(e) => { setComp((c) => ({ ...c, referencia: V.filtrarComprobante(e.target.value) })); tocar("compReferencia"); setErr((x) => ({ ...x, compReferencia: undefined })); }} />
                  </Campo>
                  <Campo etiqueta="Fecha de emisiÃ³n *" error={ver("compFecha")}>
                    <input id="ven-comprobante-fecha" type="date" className="field-input" value={comp.fecha} min={v.fecha} max={S.hoyLima()} onChange={(e) => { setComp((c) => ({ ...c, fecha: e.target.value })); tocar("compFecha"); setErr((x) => ({ ...x, compFecha: undefined })); }} />
                  </Campo>
                </div>
              )}

              {abObs && (
                <div className="rounded-xl bg-slate-50/80 p-3 dark:bg-white/[0.03]">
                  <Campo etiqueta="ObservaciÃ³n de venta (opcional)" error={ver("observacion")} ayuda={`${largo(v.observacion)}/${V.MAX_OBS_VENTA}`}>
                    <textarea id="ven-observacion" className="field-input" rows={2} maxLength={V.MAX_OBS_VENTA + 20} value={v.observacion} placeholder="Condiciones comerciales, entrega de documentos, etc." onChange={(e) => cambiarV("observacion", e.target.value)} />
                  </Campo>
                </div>
              )}
            </div>
          </>
        )}
        {err.general && <Aviso tipo={bloqueada ? "aviso" : "error"}><span data-error-general>{err.general}</span></Aviso>}
      </form>
    </Modal>
  );
}


// ---------------------------------------------------------------------------------------------
// Ficha de la moto: venta registrada
// ---------------------------------------------------------------------------------------------
// HU-021: Â«Cancelar ventaÂ» (onCancelar) para el gerente, la administradora o el vendedor responsable vigente
export function VentaCard({ unidad, puedeEditar = true, onCambio, onCancelar, onCorregir, onEntrega, onRetorno, version = 0 }) {
  const toast = useToast();
  const { user } = useAuth();
  const activo = unidad?.comercial === "Vendida";
  const consulta = useConsultaCentral(() => V.ventaDeUnidadApi(unidad.coduni), [unidad?.coduni, version], { activo, intervalo: 20000, clave: `venta:${unidad?.coduni}` });
  const [eligiendo, setEligiendo] = useState(false);
  const [comprobante, setComprobante] = useState(false);
  const vta = consulta.data;
  // HU-032: entrega efectiva de esta venta (la preparaciÃ³n y la ubicaciÃ³n se revisan en el servidor). Al vendedor que
  // no es su responsable el servidor no se la muestra: no se consulta.
  const verEntrega = Boolean(vta && E.puedeVerEntrega(user, vta));
  const prepClave = `${unidad?.preparacion?.estado || ""}|${unidad?.preparacion?.armado || ""}|${unidad?.ubicacion?.codubi || ""}|${unidad?.movimiento_activo?.estado || ""}|${vta?.techo?.decision || ""}`;
  const entrega = useConsultaCentral(() => E.entregaDeVentaApi(vta.codven), [vta?.codven, version, prepClave], { activo: Boolean(activo && vta?.codven && verEntrega), intervalo: 20000, clave: `entrega:${vta?.codven}` });
  // Vendida sin venta vigente: su venta se cancelÃ³ despuÃ©s de entregarla (la moto espera el retorno; PO 16/11)
  const sinVigente = activo && !vta && !consulta.cargando && !consulta.error && consulta.data === null;
  const cancelada = useConsultaCentral(() => E.ventaCanceladaEntregadaApi(unidad, user), [unidad?.coduni, unidad?.nummotuni, version], { activo: sinVigente, intervalo: 30000, clave: `venta-cancelada-entregada:${unidad?.coduni}` });
  const estadoEntrega = entrega.data?.estado || "";
  const entregaFicha = vta ? entrega.data || null : sinVigente ? cancelada.data?.entrega || null : null;
  useEffect(() => { onEntrega?.(entregaFicha); }, [entregaFicha]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!activo) return null;
  if (sinVigente) return <VentaCanceladaEntregadaCard unidad={unidad} consulta={cancelada} onRetorno={onRetorno} onCambio={() => { cancelada.refrescar(true); onCambio?.(); }} />;
  const entregada = estadoEntrega === E.ENTREGADA;
  const entregaSabida = verEntrega && Boolean(entrega.data) && !entrega.error;
  async function verEvidencia(ruta) {
    const ventana = window.open("", "_blank");
    try { const url = await V.urlEvidenciaVentaApi(ruta); if (ventana) ventana.location.href = url; else window.open(url, "_blank"); }
    catch (e) { ventana?.close(); toast(mensajeError(e), "error"); }
  }
  const listo = () => { consulta.refrescar(true); onCambio?.(); };
  const t = vta?.techo || {};
  const a = vta?.adelantoSeparacion;
  const x = ubicacionDe(unidad);
  const obs = V.partirObservacion(vta?.observacion);
  const base = vta?.precioBaseAcordado;
  const acordado = Number(vta?.adicionalTechoAcordado);
  const referencial = Number(vta?.adicionalTechoReferencial);
  const prep = entregada ? etapaConTechoComercial(unidad) : etapaConEntrega(etapaConTechoComercial(unidad), entrega.data); // HU-032 (EMT-163)
  // Escenarios 13 y 22 (PO 15/11): techo fÃ­sico de la moto y lo acordado en la venta, por separado
  const fisico = S.techoConfiguradoDe(unidad);
  const adecuacion = vta ? S.adecuacionPendiente(fisico, t.decision, t.codtte ? { codtte: t.codtte, nombre: vta.techoNombre } : null) : "";
  return (
    <Card data-venta={vta?.codven || ""}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-marino dark:text-white">Venta registrada</h2>
          <p className="text-[13px] text-slate-500" data-venta-subtitulo>{entregada ? `Entregada al comprador${entrega.data?.entrega?.fecha ? ` el ${fechaLarga(entrega.data.entrega.fecha)}` : ""}.` : "Vendida, pendiente de entrega. La venta no confirma llegada, preparaciÃ³n ni entrega."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {vta && puedeEditar && !vta.comprobanteExterno && <button className="btn btn-secondary !py-2 text-[13px]" onClick={() => setComprobante(true)} data-registrar-comprobante>Registrar comprobante</button>}
          {/* HU-022 (QA 19/11, CP-022-09): Â«CorregirÂ» solo cuando ya se sabe que la venta no se entregÃ³, no mientras se consulta */}
          {vta && entregaSabida && !entregada && <BotonCorregir venta={vta} onCorregir={onCorregir} />}
          {vta && <BotonCancelar tipo={VENTA} operacion={vta} onCancelar={onCancelar} />}
        </div>
      </div>
      {consulta.error && !vta && <div className="mt-3"><Aviso tipo="error">{S.faltaInstalar(consulta.error) ? "La API conectada todavÃ­a no muestra la venta: falta desplegar su versiÃ³n nueva." : `No se pudo cargar la venta: ${mensajeError(consulta.error)}`}</Aviso></div>}
      {!vta && !consulta.error && <p className="mt-3 text-[13px] text-slate-500">{consulta.cargando ? "Cargando la ventaâ€¦" : "La moto figura vendida, pero no se encontrÃ³ su registro de venta."}</p>}
      {vta && (
        <dl className="mt-3 divide-y divide-slate-100 text-[13.5px] dark:divide-white/10">
          <Fila k="Comprador">{S.textoComprador(vta.comprador) || "Sin dato"}</Fila>
          <Fila k="Modalidad">{vta.modalidad}</Fila>
          {base !== null && base !== undefined && <Fila k="Precio base" data="base"><span className="cifra">{S.soles(base)}</span></Fila>}
          <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr]" data-techo-venta={t.decision || ""}>
            <dt className="text-slate-500">Techo</dt>
            <dd>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className={`font-semibold ${t.decision === S.POR_DEFINIR ? "text-amber-700 dark:text-amber-300" : "text-marino dark:text-white"}`}>{S.textoDecision({ ...t, nombre: vta.techoNombre })}{t.decision === S.CON_TECHO && Number.isFinite(acordado) ? <> Â· <span className="cifra" data-adicional-venta={acordado}>+ {S.soles(acordado)}</span></> : t.decision === S.SIN_TECHO ? <> Â· <span className="cifra" data-adicional-venta="0">+ {S.soles(0)}</span></> : null}</span>
                {puedeEditar && t.decision === S.POR_DEFINIR && <button type="button" className="text-[13px] font-semibold text-marino-700 hover:underline dark:text-white" onClick={() => setEligiendo(true)} data-elegir-techo-venta>Elegir techo</button>}
              </div>
              {t.decision === S.CON_TECHO && Number.isFinite(acordado) && Number.isFinite(referencial) && V.redondear(acordado) !== V.redondear(referencial) && <p className="mt-0.5 text-[12px] text-slate-500" data-adicional-acordado>Adicional acordado con el comprador. Referencial del catÃ¡logo: {S.soles(referencial)}.</p>}
              {t.decision === S.POR_DEFINIR && <p className="mt-0.5 text-[12px] text-slate-500">No suma al total hasta que el comprador lo elija; entonces se recalculan el total y el saldo de esta venta.</p>}
              {t.decision !== S.POR_DEFINIR && <p className="mt-0.5 text-[12px] text-slate-500">La decisiÃ³n ya no se cambia.</p>}
            </dd>
          </div>
          {fisico && <Fila k="Techo de la moto" data="techo-fisico">{`Â«${fisico.nombre}Â» ${S.estadoTechoMoto(fisico)}. La venta no lo cambia.`}{adecuacion && <span className="mt-0.5 block text-[12px] font-normal text-amber-700 dark:text-amber-300" data-adecuacion-pendiente>{adecuacion}</span>}</Fila>}
          {Number(vta.descuento) > 0 && <Fila k="Importe antes del descuento" data="antes"><span className="cifra">{S.soles(vta.importeAntesDescuento)}</span></Fila>}
          {Number(vta.descuento) > 0 && <Fila k="Descuento autorizado" data="descuento"><span className="cifra" data-descuento-venta={vta.descuento}>âˆ’ {S.soles(vta.descuento)}</span>{vta.motivoDescuento ? `. Motivo: ${vta.motivoDescuento}` : ""}<span className="mt-0.5 block text-[12px] font-normal text-slate-500" data-autorizacion-descuento>{V.textoAutorizacion(vta)}</span></Fila>}
          <Fila k="Total de la venta" data="total"><span className="cifra" data-total-venta={vta.importe}>{S.soles(vta.importe)}</span></Fila>
          {a && <Fila k={a.medioPago === "Adelanto de pedido" ? "Adelanto original del pedido" : "Adelanto de la separaciÃ³n"}><span className="cifra">{S.soles(a.monto)}</span>{a.medioPago === "Adelanto de pedido" ? ". Recibos y confirmaciones originales en Pedidos sin unidad; no es un nuevo cobro." : ` en ${String(a.medioPago).toLowerCase()}${a.fechaPago ? `, del ${fechaLarga(a.fechaPago)}` : ""}. Se cuenta una sola vez.`}</Fila>}
          <Fila k="Pagos">
            {vta.pagos?.length ? (
              <ul className="space-y-1">
                {vta.pagos.map((p) => (
                  <li key={p.codpagven} data-pago-venta={p.numero}>
                    <span className="cifra">{S.soles(p.monto)}</span>{` en ${String(p.medioPago).toLowerCase()}${p.referencia ? `, operaciÃ³n ${p.referencia}` : ""}, del ${fechaLarga(p.fecha)}`}
                    {p.rutaEvidencia && <button type="button" className="ml-2 text-[12.5px] font-semibold text-marino-700 hover:underline dark:text-white" onClick={() => verEvidencia(p.rutaEvidencia)} data-ver-evidencia>Ver evidencia</button>}
                    {p.observacion && <span className="block text-[12px] font-normal text-slate-500">{p.observacion}</span>}
                  </li>
                ))}
              </ul>
            ) : "Ninguno"}
          </Fila>
          <Fila k="Total recibido"><span className="cifra">{S.soles(vta.totalRecibido)}</span></Fila>
          <Fila k={vta.modalidad === "CrÃ©dito" ? "Saldo a crÃ©dito" : "Saldo pendiente"} data="saldo"><span className="cifra" data-saldo-venta={vta.saldo}>{S.soles(vta.saldo)}</span></Fila>
          <Fila k="Sede de atenciÃ³n">{vta.sedeAtencion?.nombre}</Fila>
          <Fila k="UbicaciÃ³n de la moto">{x.texto}</Fila>
          <Fila k={entregada ? "Entrega acordada" : "Entrega pactada"} data="entrega">{obs.entrega ? `Se entregarÃ¡ ${obs.entrega}${vta.sedeEntregaPrevista && !/\ben\b/.test(obs.entrega) ? ` en ${vta.sedeEntregaPrevista.nombre}` : ""}` : vta.sedeEntregaPrevista ? `En ${vta.sedeEntregaPrevista.nombre}` : "Por acordar"}{!entregada && <span className="block text-[12px] font-normal text-slate-500">Acuerdo pendiente: la moto no estÃ¡ armada ni entregada por registrar la venta.</span>}</Fila>
          <Fila k="PreparaciÃ³n actual" data="preparacion"><span data-etapa-preparacion={prep.etapa}>{entregada ? `Ya entregada al comprador (preparaciÃ³n: ${prep.etapa.toLowerCase()})` : prep.etapa}</span>{prep.nota && !entregada && <span className="block text-[12px] font-normal text-slate-500">{prep.nota}</span>}</Fila>
          <Fila k="Comprobante">{vta.comprobanteExterno ? `${vta.comprobanteExterno.referencia}, emitido el ${fechaLarga(vta.comprobanteExterno.fecha)}` : <span className="text-amber-700 dark:text-amber-300">Sin comprobante registrado</span>}<span className="block text-[12px] font-normal text-slate-500">La boleta o factura la emite EPSA en SUNAT; aquÃ­ solo se guarda su serie, nÃºmero y fecha.</span></Fila>
          <Fila k="Responsable">{vta.responsable?.nombre || "Sin responsable asignado"}</Fila>
          <Fila k="Fecha de la venta">{`${fechaLarga(V.soloFecha(vta.fechaVenta))}, registrada por ${vta.autor?.nombre || ""}`}</Fila>
          {obs.resto && <Fila k="ObservaciÃ³n">{obs.resto}</Fila>}
        </dl>
      )}
      {vta && (verEntrega ? <EntregaVenta venta={vta} unidad={unidad} consulta={entrega} puedeEditar={puedeEditar} onCambio={listo} /> : <EntregaVenta venta={vta} unidad={unidad} consulta={{ error: { status: 403 } }} puedeEditar={false} />)}
      {vta && entregada && onCorregir && <p className="mt-3 text-[12px] text-slate-500" data-nota-corregir-entregada>CorrecciÃ³n: con la entrega registrada ya no se corrige el comprador ni la moto. Si hay que revertirla, se cancela la venta con la decisiÃ³n del gerente.</p>}
      {vta && onCancelar && <NotaPermisoCancelar operacion={vta} />}
      {eligiendo && vta && <ElegirTechoModal unidad={unidad} comprador={vta.comprador} que="venta" venta={vta} guardar={(d, tipo, adicional) => V.guardarTechoVentaApi(vta.codven, d, tipo, adicional)} onClose={() => setEligiendo(false)} onGuardado={() => { setEligiendo(false); listo(); }} />}
      {comprobante && vta && <ComprobanteModal venta={vta} onClose={() => setComprobante(false)} onGuardado={() => { setComprobante(false); listo(); }} />}
    </Card>
  );
}

// Referencia y fecha reales del comprobante emitido fuera de la plataforma
function ComprobanteModal({ venta, onClose, onGuardado }) {
  const toast = useToast();
  const [referencia, setReferencia] = useState(""); const [fecha, setFecha] = useState("");
  const [intentado, setIntentado] = useState(false); const [guardando, setGuardando] = useState(false); const [error, setError] = useState("");
  const fechaVenta = V.soloFecha(venta.fechaVenta);
  const e = V.errorComprobante(referencia, fecha, fechaVenta);
  async function enviar(ev) {
    ev.preventDefault();
    setIntentado(true);
    if (e.referencia || e.fecha || guardando) return;
    setGuardando(true); setError("");
    try { await V.guardarComprobanteVentaApi(venta.codven, referencia, fecha); toast("Comprobante registrado"); onGuardado(); }
    catch (er) { setError(sinRespuesta(er) ? "No se pudo confirmar si el comprobante se guardÃ³ porque fallÃ³ la conexiÃ³n. Vuelve a pulsar Â«Guardar comprobanteÂ»: no se duplica." : `No se pudo guardar el comprobante: ${mensajeError(er)}`); }
    finally { setGuardando(false); }
  }
  return (
    <Modal abierto onClose={onClose} titulo="Registrar comprobante" ancho="max-w-md" sinAvisoCambios={guardando}
      confirmarGuardar={{ titulo: "Â¿Registrar este comprobante?", texto: `Se registra ${referencia || "el comprobante"} del ${fecha ? fechaLarga(fecha) : ""} como emitido fuera de la plataforma. No se emite ni modifica ningÃºn documento y despuÃ©s no se puede cambiar.`, boton: "SÃ­, registrar", validar: () => { setIntentado(true); return !e.referencia && !e.fecha; } }}
      pie={<><button type="button" className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button><button form="f-comprobante" className="btn btn-primary !py-2" disabled={guardando} data-guardar-comprobante>{guardando ? "Guardandoâ€¦" : "Guardar comprobante"}</button></>}>
      <form id="f-comprobante" onSubmit={enviar} className="space-y-4" noValidate data-comprobante-modal={venta.codven}>
        <p className="text-[13.5px] text-slate-600 dark:text-slate-300">Registra la boleta o factura que ya se emitiÃ³ fuera de la plataforma, tal como figura en el documento.</p>
        <Campo etiqueta="Serie y nÃºmero" error={intentado ? e.referencia : undefined} ayuda="Ej.: B001-00012345 o F001-123">
          <input id="comp-referencia" className="field-input cifra" value={referencia} autoComplete="off" placeholder="B001-00012345" onChange={(x) => setReferencia(V.filtrarComprobante(x.target.value))} />
        </Campo>
        <Campo etiqueta="Fecha de emisiÃ³n" error={intentado ? e.fecha : undefined} ayuda={`Desde la fecha de la venta (${fechaLarga(fechaVenta)}) hasta hoy.`}>
          <input id="comp-fecha" type="date" className="field-input" value={fecha} min={fechaVenta} max={S.hoyLima()} onChange={(x) => setFecha(x.target.value)} />
        </Campo>
        {error && <Aviso tipo="error"><span data-error-comprobante>{error}</span></Aviso>}
      </form>
    </Modal>
  );
}
