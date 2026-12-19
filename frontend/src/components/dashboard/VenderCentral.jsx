// HU-006 · Registrar una venta con cliente y unidad (base central)
// Asistente en 5 pasos claros (sin scroll interminable):
//   1) Comprador (combobox Leads + Clientes con vínculo real codlea, detector de celular duplicado y DNI/correo/dirección)
//   2) Techo (preseleccionado «Con techo»: tipo, marca/fabricante y color desplegables, o «Sin techo» / «Por definir»)
//   3) Precio y detalles (modalidad, fecha, sede, responsable, precio base editable, precio del techo editable y descuento)
//   4) Pagos (Efectivo, Yape / Plin, Transferencia, Depósito, vouchers y cuentas en vivo)
//   5) Cierre (resumen final, entrega pactada y observación opcional; sin comprobante SUNAT)
// HU-017 (docs/HU-017.md): desde Seguimiento («Venta concretada») el interesado llega elegido. Con un interesado se
// precargan su sede y la modalidad que pidió en la web (Financiamiento → Crédito, Pago al contado → Contado); si la
// moto no es del modelo o color que pidió, se confirma el cambio y su motivo queda en la observación. El efectivo de
// toda la operación no pasa de S/ 2,000.00 y una venta al contado sin pagos pide confirmación antes de registrarse.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { proveedoresTechoApi, seguimientoListarApi } from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import * as H from "../../lib/hu017";
import { fechaLarga } from "../../lib/validar";
import { sinRespuesta, useConsultaCentral, useIntento } from "../../servicios/central";
import { ubicacionDe } from "../../servicios/inventarioCentral";
import * as S from "../../servicios/separacionCentral";
import * as V from "../../servicios/ventaCentral";
import { Aviso, Campo, Card, Modal, useToast } from "../ui";
import { IconCheck } from "../Icons";
import { CabeceraMoto, ElegirTechoModal, VistaCaptura } from "./SepararCentral";
import BuscarCompradorCombobox, { detectarCoincidenciaCelular } from "./BuscarCompradorCombobox";
import SelectorUbigeoPeru from "./SelectorUbigeoPeru";
import { ModalAgregarPagoVenta, ModalEditarVentaPendiente } from "./OperacionVentaModales";
import { BotonCancelar, NotaPermisoCancelar } from "./CancelarCentral";
import { BotonCorregir } from "./CorregirCentral";
import { EntregaVenta, VentaCanceladaEntregadaCard } from "./EntregaCentral";
import BotonResumenComercial from "./BotonResumenComercial";
import { useAuth } from "../../context/AuthContext";
import * as E from "../../servicios/entregaCentral";
import { VENTA } from "../../servicios/cancelacionCentral";

const NO_CONFIRMADO = "No se pudo confirmar si la venta se guardó porque falló la conexión. Vuelve a pulsar «Registrar venta»: este mismo envío no se registrará dos veces.";
const COMPRADOR_VACIO = {
  nombres: "", apellidoPaterno: "", apellidoMaterno: "", telefono: "",
  codtdo: "1", numeroDocumento: "", correo: "", direccion: "",
  departamento: "", provincia: "", distrito: "",
};
const TIPOS_DOC = [
  { codtdo: "1", label: "DNI", placeholder: "8 dígitos", max: 8, numerico: true },
  { codtdo: "2", label: "RUC", placeholder: "11 dígitos", max: 11, numerico: true },
  { codtdo: "3", label: "Carné de extranjería", placeholder: "Ej. 001234567", max: 20, numerico: false },
  { codtdo: "4", label: "Pasaporte", placeholder: "Ej. AB1234567", max: 20, numerico: false },
];

function filtrarDocumento(codtdo, valor) {
  const limpio = String(valor || "").toUpperCase();
  if (codtdo === "1") return limpio.replace(/\D/g, "").slice(0, 8);
  if (codtdo === "2") return limpio.replace(/\D/g, "").slice(0, 11);
  return limpio.replace(/[^A-Z0-9-]/g, "").slice(0, 20);
}

function errorDocumento(codtdo, valor) {
  const num = String(valor || "").trim().toUpperCase();
  if (!num) return "Ingresa el número de documento.";
  if (codtdo === "1" && !/^\d{8}$/.test(num)) return "El DNI debe tener exactamente 8 dígitos.";
  if (codtdo === "2" && !/^\d{11}$/.test(num)) return "El RUC debe tener exactamente 11 dígitos.";
  if ((codtdo === "3" || codtdo === "4") && !/^[A-Z0-9-]{6,20}$/.test(num)) {
    return "Ingresa entre 6 y 20 caracteres alfanuméricos.";
  }
  return "";
}
const PASOS = [
  { num: 1, label: "Comprador" },
  { num: 2, label: "Techo" },
  { num: 3, label: "Precio" },
  { num: 4, label: "Pagos" },
  { num: 5, label: "Cierre" },
];
const VALOR_OTRO_COLOR = "__otro__";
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
const esMedioElectronico = (m) => m === "Transferencia" || m === "Depósito" || m === "Yape / Plin";

function Fila({ k, children, tono = "", data }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr]" data-fila={data || k}>
      <dt className="text-slate-500">{k}</dt>
      <dd className={`font-semibold ${tono || "text-marino dark:text-white"}`}>{children}</dd>
    </div>
  );
}

// Cuentas de la venta: base + techo − descuento = total; total − recibido = saldo
export function Cuentas({ precio, decision, techoNombre, techoMarca, techoColor, adicional, antes, descuento = 0, total, adelanto, pagos, saldo, modalidad }) {
  const detalleTecho = [S.rotuloTecho(techoNombre), techoMarca, techoColor ? `Color ${techoColor}` : ""].filter(Boolean).join(" · ");
  const techo = decision === S.CON_TECHO
    ? [detalleTecho, Number.isFinite(adicional) ? `+ ${S.soles(adicional)}` : "—"]
    : decision === S.SIN_TECHO ? ["Sin techo", `+ ${S.soles(0)}`] : ["Techo por definir", "Se suma al elegirlo"];
  const filas = [
    ["Precio base de la moto", typeof precio === "number" ? S.soles(precio) : "Sin precio base", "base"],
    [...techo, "adicional"],
  ];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-[13.5px] dark:border-white/10 dark:bg-white/5" data-cuentas>
      <dl className="space-y-1.5">
        {filas.map(([k, v, d]) => (
          <div key={d} className="flex items-baseline justify-between gap-3" data-cuenta={d}>
            <dt className="text-slate-500">{k}</dt>
            <dd className="cifra font-semibold text-marino dark:text-white">{v}</dd>
          </div>
        ))}
        {descuento > 0 && (
          <>
            <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2 dark:border-white/10" data-cuenta="antes" data-antes={antes ?? ""}>
              <dt className="text-slate-500">Subtotal</dt>
              <dd className="cifra font-semibold text-marino dark:text-white">{typeof antes === "number" ? S.soles(antes) : "—"}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3" data-cuenta="descuento" data-descuento={descuento}>
              <dt className="text-slate-500">Descuento</dt>
              <dd className="cifra font-semibold text-acento">− {S.soles(descuento)}</dd>
            </div>
          </>
        )}
        <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2 dark:border-white/10" data-cuenta="total" data-total={total ?? ""}>
          <dt className="font-semibold text-marino dark:text-white">Total de la venta</dt>
          <dd className="cifra text-[16px] font-bold text-marino dark:text-white">{total !== null && total !== undefined ? S.soles(total) : "—"}</dd>
        </div>
        {adelanto > 0 && (
          <div className="flex items-baseline justify-between gap-3" data-cuenta="adelanto">
            <dt className="text-slate-500">Adelanto de separación</dt>
            <dd className="cifra font-semibold text-marino dark:text-white">− {S.soles(adelanto)}</dd>
          </div>
        )}
        {pagos > 0 && (
          <div className="flex items-baseline justify-between gap-3" data-cuenta="pagos">
            <dt className="text-slate-500">Pagos registrados</dt>
            <dd className="cifra font-semibold text-emerald-700 dark:text-emerald-300">− {S.soles(pagos)}</dd>
          </div>
        )}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-slate-200 pt-2 dark:border-white/10" data-cuenta="saldo" data-saldo={saldo ?? ""}>
          <dt className="font-semibold text-marino dark:text-white">{modalidad === "Crédito" ? "Saldo a crédito" : "Saldo pendiente"}</dt>
          <dd className={`cifra text-[17px] font-bold ${saldo === null || saldo === undefined ? "text-slate-400" : saldo < 0 ? "text-acento" : saldo === 0 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`}>
            {saldo === null || saldo === undefined ? "—" : S.soles(saldo)}
          </dd>
        </div>
      </dl>
      {modalidad === "Contado" && saldo > 0 && (
        <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-300" data-aviso-saldo-contado>
          Venta al contado con saldo pendiente: agrega pagos recibidos arriba o déjalo registrado como saldo por cobrar.
        </p>
      )}
    </div>
  );
}

export default function VenderMotoCentral({ unidad, lead = null, onClose, onCambiarMoto, onHecho, onConflicto }) {
  const toast = useToast();
  const intento = useIntento();
  const conversion = unidad.comercial === "Separada";
  const [form, setForm] = useState(null);
  const [sedes, setSedes] = useState(null);
  const [sep, setSep] = useState(null);
  const [errCarga, setErrCarga] = useState(null);

  // Asistente de 5 pasos
  const [paso, setPaso] = useState(1);

  // Paso 1: Comprador
  const [nuevo, setNuevo] = useState(COMPRADOR_VACIO);
  const [registrado, setRegistrado] = useState(null);
  const [compradorElegido, setCompradorElegido] = useState(null);
  const [compradoresLista, setCompradoresLista] = useState(null);
  const [consultaDni, setConsultaDni] = useState({});
  const consultaDniRef = useRef(0);
  // HU-017 · Datos del interesado elegido (Seguimiento), lo que se precargó de él y la confirmación de un cambio de opción
  const [detalleLead, setDetalleLead] = useState(null);
  const [precarga, setPrecarga] = useState({ modalidad: "", sede: "", techo: "" });
  const [cambioPref, setCambioPref] = useState({ confirmado: false, motivo: "" });
  const [sinPagosOk, setSinPagosOk] = useState(false);

  // Paso 2: Techo (preseleccionado «Con techo» por defecto)
  const [proveedoresTecho, setProveedoresTecho] = useState([]);
  const [decision, setDecision] = useState(S.CON_TECHO);
  const [codtteCon, setCodtteCon] = useState("");
  const [codproTecho, setCodproTecho] = useState("");
  const [colorTechoSel, setColorTechoSel] = useState("");
  const [colorTechoOtro, setColorTechoOtro] = useState("");
  const [cambiaTecho, setCambiaTecho] = useState(false);
  const [editandoTechoArmado, setEditandoTechoArmado] = useState(false);

  // Paso 3: Precio y detalles
  const [v, setV] = useState({
    responsable: "", sedeAtencion: "", fecha: S.hoyLima(), modalidad: "Contado",
    precioBase: "", adicional: "", sedeEntrega: "", entrega: "", observacion: "",
  });
  const [desc, setDesc] = useState(V.DESCUENTO_VACIO);

  // Paso 4 y 5: Pagos y cierre
  const [pagos, setPagos] = useState([]);
  const [evidencias, setEvidencias] = useState({});

  const [err, setErr] = useState({});
  const [tocados, setTocados] = useState({});
  const [pasoIntentado, setPasoIntentado] = useState({ 1: false, 2: false, 3: false, 4: false, 5: false });
  const [enviando, setEnviando] = useState("");
  const [bloqueada, setBloqueada] = useState(false);
  const [hecho, setHecho] = useState(null);
  const [eligiendoTecho, setEligiendoTecho] = useState(false);
  const formRef = useRef(null);

  const verError = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    formRef.current?.querySelector("p.text-acento, [data-error-general], .bg-red-50")?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }));

  const cargar = useCallback(() => {
    setErrCarga(null);
    Promise.all([
      S.formularioSeparacionApi(),
      V.sedesVentaApi(),
      proveedoresTechoApi().then((r) => r?.data || []).catch(() => []),
      conversion ? S.separacionActivaApi(unidad.coduni) : Promise.resolve(null),
      conversion ? V.compradoresVentaApi().catch(() => null) : Promise.resolve(null),
    ]).then(([f, ss, provs, s, comp]) => {
      if (conversion && !s) throw Object.assign(new Error("La moto figura separada, pero no se encontró su separación activa. Actualiza la página."), { status: 409 });
      setForm(f); setSedes(ss); setProveedoresTecho(Array.isArray(provs) ? provs : []); setSep(s);
      if (conversion && s?.comprador?.codcli && comp?.clientes) {
        const cli = comp.clientes.find((c) => String(c.codcli) === String(s.comprador.codcli));
        if (cli) {
          setNuevo((p) => ({
            ...p,
            codtdo: cli.codtdo ? String(cli.codtdo) : p.codtdo || "1",
            numeroDocumento: cli.numeroDocumento || "",
            correo: cli.correo || "",
            direccion: cli.direccion || "",
            departamento: cli.departamento || "",
            provincia: cli.provincia || "",
            distrito: cli.distrito || "",
          }));
        }
      }
      const lugar = unidad.ubicacion?.tipubi === "Sede" ? ss.find((x) => x.nombre === unidad.ubicacion.nomubi) : null;
      const tipos = f.tiposTecho || [];
      let tipoIni = null;
      if (s) {
        tipoIni = s.decisionTecho?.decision === S.CON_TECHO ? tipos.find((t) => t.codtte === String(s.decisionTecho.codtte)) || null : null;
        setDecision(s.decisionTecho?.decision || S.CON_TECHO);
        setCodtteCon(tipoIni?.codtte || "");
      } else {
        const fijo = S.techoDeLaMoto(unidad, tipos);
        const tipoFijo = fijo ? S.tiposConTecho(tipos).find((t) => t.codtte === fijo.codtte) : null;
        if (tipoFijo) {
          setDecision(S.CON_TECHO);
          setCodtteCon(tipoFijo.codtte);
          tipoIni = tipoFijo;
        } else {
          // Por defecto en ventas directas queda preseleccionado «Con techo»
          const ini = S.decisionInicial(tipos, unidad?.preparacion?.techo?.configuracion || "");
          setDecision(S.CON_TECHO);
          setCodtteCon(ini.decision === S.CON_TECHO ? ini.codtte : "");
          if (ini.decision === S.CON_TECHO) tipoIni = tipos.find((t) => t.codtte === ini.codtte) || null;
        }
      }
      // Precargar marca y color de techo si la unidad ya los tiene configurados en inventario
      if (unidad.codpro) setCodproTecho(String(unidad.codpro));
      if (unidad.colorTecho) {
        const matchColor = V.COLORES_TECHO_OPCIONES.find((c) => c.toLowerCase() === String(unidad.colorTecho).trim().toLowerCase());
        if (matchColor) {
          setColorTechoSel(matchColor);
          setColorTechoOtro("");
        } else {
          setColorTechoSel(VALOR_OTRO_COLOR);
          setColorTechoOtro(String(unidad.colorTecho).trim());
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
        sedeEntrega: x.sedeEntrega || lugar?.codsed || (ss.length === 1 ? ss[0].codsed : ""),
        entrega: x.entrega || "armada",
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
  const muestraTechoArmadoResumen = !conversion && instalado && !editandoTechoArmado && decision === S.CON_TECHO && String(codtteCon) === String(instalado.codtte);
  const nombreTechoFinal = tipoFinal?.nombre || (conversion ? sep?.decisionTecho?.nombre : "") || "";
  const marcaTechoObj = proveedoresTecho.find((p) => String(p.codpro) === String(codproTecho)) || null;
  const marcaTechoFinal = decisionFinal === S.CON_TECHO ? (marcaTechoObj?.nompro || (muestraTechoArmadoResumen ? unidad.marcaTecho : "") || "") : "";
  const colorTechoFinal = decisionFinal === S.CON_TECHO
    ? (colorTechoSel === VALOR_OTRO_COLOR ? S.limpio(colorTechoOtro) : colorTechoSel)
    : "";
  const requiereMarcaTecho = decisionFinal === S.CON_TECHO
    && Boolean(tipoFinal)
    && proveedoresTecho.length > 0
    && Boolean(tipoFinal?.requiereProveedor ?? tipoFinal?.reqprotte ?? !/^lona$/i.test(tipoFinal?.nombre || ""));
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
    limpiarConsultaDni();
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
      departamento: cli?.departamento || "",
      provincia: cli?.provincia || "",
      distrito: cli?.distrito || "",
    };
    setNuevo(next);
    if (it.tipo === "lead" && it.responsableCodusu && form && esGerencia) {
      const permitidos = S.responsablesPermitidos(form, null);
      if (permitidos.some((r) => r.codusu === String(it.responsableCodusu))) {
        setV((p) => ({ ...p, responsable: String(it.responsableCodusu) }));
      }
    }
    setErr((e) => ({
      ...e,
      comprador: undefined,
      c_nombres: undefined,
      c_apellidoPaterno: undefined,
      c_telefono: undefined,
      c_codtdo: undefined,
      c_numeroDocumento: undefined,
      c_departamento: undefined,
      c_provincia: undefined,
      c_distrito: undefined,
    }));
    setTocados((p) => ({
      ...p,
      c_nombres: true,
      c_apellidoPaterno: true,
      c_telefono: true,
      ...(next.numeroDocumento ? { c_numeroDocumento: true } : {}),
      ...(next.departamento ? { c_departamento: true } : {}),
      ...(next.provincia ? { c_provincia: true } : {}),
      ...(next.distrito ? { c_distrito: true } : {}),
    }));
  }

  function limpiarConsultaDni() {
    consultaDniRef.current += 1;
    setConsultaDni({});
  }

  function cambiarDocumento(codtdo, numeroDocumento) {
    const precargado = consultaDni.aplicado;
    limpiarConsultaDni();
    setNuevo((p) => {
      if (!precargado) return { ...p, codtdo, numeroDocumento };
      const campos = Object.fromEntries(Object.entries(precargado).map(([k, valor]) => [k, p[k] === valor ? "" : p[k]]));
      return { ...p, ...campos, codtdo, numeroDocumento };
    });
  }

  async function consultarDni() {
    const dni = nuevo.numeroDocumento;
    if (consultaDni.cargando || !/^\d{8}$/.test(dni) || nuevo.codtdo !== "1") return;
    const solicitud = ++consultaDniRef.current;
    setConsultaDni({ cargando: true });
    try {
      const datos = await V.consultarDniVentaApi(dni);
      if (consultaDniRef.current === solicitud) setConsultaDni({ datos, dni });
    } catch (error) {
      if (consultaDniRef.current === solicitud) {
        setConsultaDni({ error: mensajeError(error) });
      }
    }
  }

  function usarDatosDni() {
    const { datos, dni } = consultaDni;
    if (!datos || dni !== nuevo.numeroDocumento || nuevo.codtdo !== "1") return;
    if (datos.fuente === "epsa") {
      const completo = compradoresLista?.clientes?.find((c) => String(c.codcli) === String(datos.cliente.codcli));
      aplicarComprador({ ...completo, ...datos.cliente, porDni: true });
      return;
    }
    const campos = {
      nombres: datos.nombres,
      apellidoPaterno: datos.apellidoPaterno,
      apellidoMaterno: datos.apellidoMaterno,
    };
    if (Object.values(campos).some((nombre) => S.soloNombre(nombre) !== nombre)) {
      setConsultaDni({ error: "El formato de los nombres devueltos requiere revisión. Completa los datos manualmente." });
      return;
    }
    setNuevo((p) => ({ ...p, ...campos }));
    setErr((e) => ({ ...e, comprador: undefined, c_nombres: undefined, c_apellidoPaterno: undefined, c_apellidoMaterno: undefined }));
    setConsultaDni({ aplicado: campos });
  }

  // HU-017 · Desde Seguimiento el interesado llega elegido (con sus datos de la lista de compradores si están)
  const leadInicial = useRef(false);
  useEffect(() => {
    if (!lead || conversion || !form || leadInicial.current) return;
    leadInicial.current = true;
    V.compradoresVentaApi().catch(() => null).then((c) => {
      const it = c?.leads?.find((x) => String(x.codlead) === String(lead.codlea));
      aplicarComprador(it || { tipo: "lead", codlead: String(lead.codlea), nombre: lead.nomlea, celular: lead.tellea, etapa: lead.estlea, codmod: lead.codmod || null, modeloInteres: lead.nommod || "", responsableCodusu: lead.codusu || lead.responsable?.codusu || null, cliente: null });
    });
  }, [lead, conversion, form]); // eslint-disable-line react-hooks/exhaustive-deps
  // Datos completos del interesado elegido (modelo, color, sede y su consulta web), los mismos que ve Seguimiento
  const codleaElegido = !conversion && compradorElegido?.tipo === "lead" ? String(compradorElegido.codlead || "") : "";
  useEffect(() => {
    setCambioPref({ confirmado: false, motivo: "" });
    if (!codleaElegido) { setDetalleLead(null); setPrecarga({ modalidad: "", sede: "" }); return undefined; }
    if (lead && String(lead.codlea) === codleaElegido) { setDetalleLead(lead); return undefined; }
    let vivo = true;
    const basico = { codlea: codleaElegido, codmod: compradorElegido?.codmod || "", nommod: compradorElegido?.modeloInteres || "" };
    seguimientoListarApi().then((l) => { if (vivo) setDetalleLead((l || []).find((x) => String(x.codlea) === codleaElegido) || basico); })
      .catch(() => { if (vivo) setDetalleLead(basico); });
    return () => { vivo = false; };
  }, [codleaElegido]); // eslint-disable-line react-hooks/exhaustive-deps
  // Precarga una vez por interesado, sin pisar lo que el vendedor ya eligió: sede, modalidad y techo pedidos en la web.
  // El techo solo se propone si la moto no tiene uno instalado y no viene de una separación (que trae su propia decisión).
  const precargadoDe = useRef("");
  useEffect(() => {
    if (!detalleLead?.estlea || !sedes || !form || precargadoDe.current === String(detalleLead.codlea)) return;
    precargadoDe.current = String(detalleLead.codlea);
    const modalidad = H.modalidadDeConsulta(detalleLead.obslea);
    const sede = detalleLead.nomsed ? sedes.find((x) => H.mismoTexto(x.nombre, detalleLead.nomsed)) : null;
    const ponerMod = Boolean(modalidad) && !tocados.modalidad;
    const ponerSede = Boolean(sede) && !tocados.sedeAtencion;
    setV((x) => ({ ...x, ...(ponerMod ? { modalidad } : {}), ...(ponerSede ? { sedeAtencion: sede.codsed } : {}) }));
    const pedido = !conversion && !instalado && !tocados.techo && !tocados.decisionTecho ? H.techoEfectivoLead(detalleLead) : null;
    let techo = "";
    if (pedido?.decision === "Sin techo" && tipoSin) { setDecision(S.SIN_TECHO); techo = "Sin techo"; }
    else if (pedido?.decision === "Por definir") { setDecision(S.POR_DEFINIR); techo = "Techo por definir"; }
    else if (pedido?.decision === "Con techo") {
      const t = (pedido.codtte && tiposCon.find((x) => String(x.codtte) === String(pedido.codtte)))
        || (pedido.nombre && tiposCon.find((x) => H.mismoTexto(x.nombre, pedido.nombre)))
        || null;
      setDecision(S.CON_TECHO);
      if (t) elegirTipo(t.codtte);
      const colTecho = String(pedido.color || "").trim();
      if (colTecho && !tocados.colorTecho) {
        const std = V.COLORES_TECHO_OPCIONES.find((c) => H.mismoTexto(c, colTecho));
        if (std) { setColorTechoSel(std); setColorTechoOtro(""); }
        else { setColorTechoSel(VALOR_OTRO_COLOR); setColorTechoOtro(colTecho); }
      }
      const baseTecho = t ? `Techo ${t.nombre}` : pedido.nombre ? `Techo ${pedido.nombre} (elige el tipo)` : "Con techo";
      techo = colTecho ? `${baseTecho} (${colTecho})` : baseTecho;
    }
    setPrecarga({ modalidad: ponerMod ? modalidad : "", sede: ponerSede ? sede.nombre : "", techo });
  }, [detalleLead, sedes, form]); // eslint-disable-line react-hooks/exhaustive-deps
  // La moto puede no ser la que pidió: el cliente puede cambiar, con confirmación y motivo (escenario 5)
  const diferencias = codleaElegido ? H.diferenciasPreferencia(detalleLead || { codmod: compradorElegido?.codmod, nommod: compradorElegido?.modeloInteres }, unidad) : [];
  const textoCambio = diferencias.length ? `Cambio de preferencia del interesado: ${diferencias.map((d) => `pidió ${d.campo} ${d.pidio}, compra ${d.moto}`).join("; ")}. Motivo: ${S.limpio(cambioPref.motivo)}.` : "";
  // Bancarización (escenario 18): el efectivo de toda la operación, con el adelanto en efectivo de la separación
  const efectivoHeredado = conversion && sep?.medioPago === "Efectivo" ? V.redondear(Number(sep.monto) || 0) : 0;
  const efectivoTotal = V.redondear(efectivoHeredado + pagos.filter((p) => p.medio === "Efectivo").reduce((a, p) => a + valor(p.monto), 0));
  // Al contado, sin pagos y con saldo: confirmación expresa antes de registrar (escenario 19)
  const contadoSinPagos = v.modalidad === "Contado" && pagos.length === 0 && (saldoVista ?? 0) > 0;

  const tocar = (k) => setTocados((p) => (p[k] ? p : { ...p, [k]: true }));
  const cambiarV = (k, val) => { setV((p) => ({ ...p, [k]: val })); tocar(k); setErr((e) => ({ ...e, [k]: undefined, general: undefined })); };
  const cambiarDesc = (k, val, campo) => { setDesc((p) => ({ ...p, [k]: val })); if (campo) tocar(campo); setErr((e) => ({ ...e, [campo]: undefined, descuento: undefined, general: undefined })); };
  const cambiarNuevo = (k, val) => {
    setNuevo((p) => ({ ...p, [k]: val }));
    tocar(`c_${k}`);
    setErr((e) => ({ ...e, [`c_${k}`]: undefined, comprador: undefined }));
  };
  const cambiarPago = (id, k, val) => {
    setPagos((ps) => ps.map((p) => (p.id === id ? { ...p, [k]: val } : p))); tocar(`p${id}_${k}`);
    setErr((e) => (k === "medio"
      ? Object.fromEntries(Object.entries(e).filter(([x]) => !x.startsWith(`p${id}_`) && x !== "pagos"))
      : { ...e, [`p${id}_${k}`]: undefined, pagos: undefined }));
  };
  const agregarPago = (medioInicial = "") => {
    const resto = saldoVista !== null && saldoVista > 0 ? montoTexto(saldoVista) : "";
    const p = PAGO_VACIO(resto, esGerencia);
    const confDefault = esGerencia ? (yo?.codusu || "") : (gerentes.length === 1 ? gerentes[0].codusu : "");
    setPagos((ps) => [...ps, { ...p, medio: typeof medioInicial === "string" ? medioInicial : "", confirmador: confDefault }]);
    setErr((e) => ({ ...e, pagos: undefined }));
  };
  const quitarPago = (id) => { setPagos((ps) => ps.filter((p) => p.id !== id)); setEvidencias((x) => { const y = { ...x }; delete y[id]; return y; }); };

  // Validación modular por paso
  function erroresPaso1() {
    const e = {};
    if (!conversion) {
      Object.assign(e, Object.fromEntries(Object.entries(S.erroresComprador(nuevo)).map(([k, x]) => [`c_${k}`, x])));
    }
    if (!TIPOS_DOC.some((t) => t.codtdo === String(nuevo.codtdo))) {
      e.c_codtdo = "Elige el tipo de documento.";
    }
    const eDoc = errorDocumento(String(nuevo.codtdo || "1"), nuevo.numeroDocumento);
    if (eDoc) e.c_numeroDocumento = eDoc;
    if (!nuevo.departamento) e.c_departamento = "Elige el departamento.";
    if (!nuevo.provincia) e.c_provincia = "Elige la provincia.";
    if (!nuevo.distrito) e.c_distrito = "Elige el distrito.";
    if (nuevo.correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevo.correo.trim())) {
      e.c_correo = "Escribe un correo electrónico válido.";
    }
    if (diferencias.length) {
      if (!cambioPref.confirmado) e.c_cambioPref = "Confirma que el cliente decidió esta moto, distinta de la que pidió.";
      const m = S.limpio(cambioPref.motivo);
      if (!m) e.c_cambioMotivo = "Escribe por qué el cliente cambió de opción.";
      else if ([...m].length > 150) e.c_cambioMotivo = "El motivo admite hasta 150 caracteres.";
    }
    return e;
  }

  function erroresPaso2() {
    const e = {};
    if (eligeTecho) {
      if (decision === S.CON_TECHO && !tipoTecho) e.techo = "Elige el tipo de techo.";
      if (decision === S.SIN_TECHO && !tipoTecho) e.techo = "No hay un tipo «Sin techo» activo.";
    }
    if (decisionFinal === S.CON_TECHO && tipoFinal && requiereMarcaTecho && !codproTecho) {
      e.marcaTecho = "Elige la marca de techo.";
    }
    if (decisionFinal === S.CON_TECHO && colorTechoSel === VALOR_OTRO_COLOR) {
      const c = S.limpio(colorTechoOtro);
      if (!c) e.colorTecho = "Escribe el color de techo o elige uno de la lista.";
      else if ([...c].length > 60) e.colorTecho = "El color de techo admite hasta 60 caracteres.";
    }
    return e;
  }

  function erroresPaso3() {
    const e = {};
    if (!S.responsablesPermitidos(form, sep?.responsable?.codusu).some((r) => r.codusu === v.responsable)) {
      e.responsable = S.esVendedor(form?.usuarioActual) ? "Como vendedor, la venta queda a tu nombre." : "Elige quién es responsable de esta venta.";
    }
    if (!sedes?.some((x) => x.codsed === v.sedeAtencion)) e.sedeAtencion = "Elige la sede donde se atendió la venta.";
    const eFecha = V.errorFechaVenta(v.fecha, conversion ? V.fechaLima(sep?.fechaRegistro) : "", esGerencia);
    if (eFecha) e.fecha = eFecha;
    if (!V.MODALIDADES.includes(v.modalidad)) e.modalidad = "Elige si la venta es al contado o a crédito.";
    if (!precioBaseValido) e.precioBase = "Indica un precio base válido mayor a 0.";
    if (decisionFinal === S.CON_TECHO && (!eligeTecho || tipoTecho) && !adicionalValido) {
      e.adicional = "Escribe un precio de techo válido (0 o mayor, máx. 2 decimales).";
    }
    if (desc.tiene) {
      if (esGerencia) {
        const eM = V.errorMontoDescuento(desc.monto, antesVista ?? undefined);
        if (eM) e.descMonto = eM;
        else if (typeof antesVista === "number" && nDesc > V.redondear(antesVista - (adelanto + totalPagos))) {
          e.descMonto = "El descuento dejaría el total por debajo de lo ya recibido.";
        }
      } else {
        Object.assign(e, V.erroresDescuento(desc, { antes: antesVista ?? undefined, recibido: adelanto + totalPagos, autorizadores }));
      }
    }
    return e;
  }

  function erroresPaso4() {
    const e = {};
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
          if (!gerentes.some((g) => g.codusu === p.confirmador)) e[k("confirmador")] = "Elige al gerente que confirmó el ingreso.";
          if (!p.confirmado) e[k("confirmado")] = "Marca la confirmación cuando el gerente haya verificado el ingreso.";
        } else if (p.archivo && evidencias[p.id]?.firma !== ARCHIVO_DE(p.archivo)) {
          const c = S.errorCaptura(p.archivo);
          if (c) e[k("archivo")] = c.replace("captura de la transferencia", "evidencia del pago");
        }
        const eO = S.errorObservacion(p.observacion, false); if (eO) e[k("observacion")] = eO;
      }
      if (p.medio === "Efectivo") {
        const eO = S.errorObservacion(p.observacion, !esGerencia); if (eO) e[k("observacion")] = eO;
        if (!esGerencia && !p.confirmado) e[k("confirmado")] = "Confirma que recibiste el dinero en efectivo.";
        if (!eM && H.superaTope(efectivoTotal)) e[k("monto")] = H.textoTope(efectivoTotal, { previo: efectivoHeredado });
      }
    });
    if (contadoSinPagos && !sinPagosOk) e.pSinPagos = "Confirma que la venta al contado se registra sin pagos o agrega el pago recibido.";
    return e;
  }

  function erroresPaso5() {
    const e = {};
    const eObs = V.errorTextoLibre(v.observacion, V.MAX_OBS_VENTA);
    if (eObs) e.observacion = eObs;
    return e;
  }

  const vivos = form && sedes ? { ...erroresPaso1(), ...erroresPaso2(), ...erroresPaso3(), ...erroresPaso4(), ...erroresPaso5() } : {};
  const pasoDeCampo = (k) => {
    if (k.startsWith("c_")) return 1;
    if (k === "techo" || k === "marcaTecho" || k === "colorTecho") return 2;
    if (k === "observacion") return 5;
    if (k.startsWith("p") && k !== "precioBase") return 4;
    return 3;
  };
  const ver = (k) => err[k] || ((pasoIntentado[pasoDeCampo(k)] || tocados[k]) ? vivos[k] : undefined);

  const validadoresPorPaso = {
    1: erroresPaso1,
    2: erroresPaso2,
    3: erroresPaso3,
    4: erroresPaso4,
    5: erroresPaso5,
  };

  function avanzarPaso() {
    const validar = validadoresPorPaso[paso];
    if (!validar || paso >= 5) return;
    const e = validar();
    setPasoIntentado((p) => ({ ...p, [paso]: true }));
    setErr((prev) => ({ ...prev, ...e }));
    if (Object.keys(e).length) { verError(); return; }
    setPaso(paso + 1);
  }

  function irAPaso(destino) {
    if (destino === paso || enviando) return;
    if (destino < paso) { setPaso(destino); return; }
    for (let n = 1; n < destino; n += 1) {
      const e = validadoresPorPaso[n]();
      setPasoIntentado((p) => ({ ...p, [n]: true }));
      if (Object.keys(e).length) {
        setErr((prev) => ({ ...prev, ...e }));
        setPaso(n);
        verError();
        return;
      }
    }
    setPaso(destino);
  }

  const obsCompuesta = [V.textoEntrega(v.entrega, nombreSede(v.sedeEntrega)), textoCambio, S.limpio(v.observacion)].filter(Boolean).join(" ");

  async function guardar(ev) {
    ev?.preventDefault?.();
    if (enviando || bloqueada || hecho) return;
    // Solo se registra desde el paso 5: un Enter en los pasos 1–4 solo avanza
    if (paso < 5) { avanzarPaso(); return; }
    const e1 = erroresPaso1();
    const e2 = erroresPaso2();
    const e3 = erroresPaso3();
    const e4 = erroresPaso4();
    const e5 = erroresPaso5();
    setPasoIntentado({ 1: true, 2: true, 3: true, 4: true, 5: true });
    const todos = { ...e1, ...e2, ...e3, ...e4, ...e5 };
    setErr(todos);
    if (Object.keys(e1).length) { setPaso(1); verError(); return; }
    if (Object.keys(e2).length) { setPaso(2); verError(); return; }
    if (Object.keys(e3).length) { setPaso(3); verError(); return; }
    if (Object.keys(e4).length) { setPaso(4); verError(); return; }
    if (Object.keys(e5).length) { setPaso(5); verError(); return; }

    const clientePorDni = compradorElegido?.porDni ? compradorElegido : null;
    let codcli = conversion ? sep?.comprador?.codcli : clientePorDni?.codcli;
    try {
      if (!conversion && !codcli) {
        const firma = FIRMA_COMPRADOR(nuevo);
        let elegido = registrado?.firma === firma ? registrado.comprador : null;
        if (!elegido) {
          setEnviando("Registrando al comprador…");
          try {
            elegido = await S.registrarCompradorApi({
              nombres: S.limpio(nuevo.nombres),
              apellidoPaterno: S.limpio(nuevo.apellidoPaterno),
              apellidoMaterno: S.limpio(nuevo.apellidoMaterno) || null,
              telefono: nuevo.telefono,
            });
          } catch (er) {
            setPaso(1);
            setErr({ comprador: sinRespuesta(er) ? "No se pudo confirmar si el comprador se registró porque falló la conexión. Vuelve a intentarlo." : `No se pudo registrar al comprador: ${mensajeError(er)}` });
            return;
          }
          setRegistrado({ firma, comprador: elegido });
          if (!elegido.activo) { setPaso(1); setErr({ comprador: "Este comprador está inactivo: no se puede vender a su nombre." }); return; }
        }
        codcli = elegido.codcli;
      }

      if (codcli) {
        setEnviando("Guardando documento y ubicación del cliente…");
        try {
          await V.completarClienteVentaApi(codcli, {
            codtdo: nuevo.codtdo || "1",
            numeroDocumento: nuevo.numeroDocumento.trim().toUpperCase(),
            ...(!clientePorDni || nuevo.correo.trim() ? { correo: nuevo.correo.trim() || null } : {}),
            ...(!clientePorDni || nuevo.direccion.trim() ? { direccion: nuevo.direccion.trim() || null } : {}),
            departamento: nuevo.departamento || null,
            provincia: nuevo.provincia || null,
            distrito: nuevo.distrito || null,
          });
        } catch (er) {
          setPaso(1);
          setErr({ comprador: `No se pudo guardar el documento o ubicación del cliente: ${mensajeError(er)}` });
          return;
        }
      }

      const rutas = {};
      for (const p of pagos.filter((x) => esMedioElectronico(x.medio) && x.archivo)) {
        const firma = ARCHIVO_DE(p.archivo);
        if (evidencias[p.id]?.firma === firma) { rutas[p.id] = evidencias[p.id].ruta; continue; }
        setEnviando("Guardando la evidencia del pago…");
        try {
          const d = await V.subirEvidenciaVentaApi(unidad.coduni, p.archivo);
          rutas[p.id] = d.rutaEvidencia;
          setEvidencias((x) => ({ ...x, [p.id]: { firma, ruta: d.rutaEvidencia } }));
        } catch (er) {
          setErr({ [`p${p.id}_archivo`]: sinRespuesta(er) ? "No se pudo guardar la evidencia porque falló la conexión." : mensajeError(er) });
          return;
        }
      }

      let descPayload = {};
      if (desc.tiene && nDesc > 0) {
        if (esGerencia) {
          descPayload = {
            descuento: V.redondear(nDesc),
            motivoDescuento: S.limpio(desc.motivo) || "Descuento directo autorizado por Gerencia/Administración",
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
        ...(decisionFinal === S.CON_TECHO && codproTecho ? { codproTecho: Number(codproTecho) } : {}),
        ...(decisionFinal === S.CON_TECHO && colorTechoFinal ? { colorTecho: colorTechoFinal } : {}),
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
        observacion: obsCompuesta || null,
      };

      setEnviando("Registrando la venta…");
      const r = await V.crearVentaApi(unidad.coduni, cuerpo, intento(JSON.stringify({ u: unidad.coduni, ...cuerpo })));
      const venta = r.data || {};
      setHecho({ ...venta, reutilizada: r.status === 200 || venta.reutilizada === true, comprador });
      toast(r.status === 200 ? "La venta ya estaba guardada" : (codleaVincular ? "Venta registrada y lead convertido" : "Venta registrada"));
      onHecho?.(venta);
    } catch (er) {
      const campo = V.campoDelError(er);
      if (sinRespuesta(er)) {
        setEnviando("Revisando si la venta se guardó…");
        const ahora = await V.ventaDeUnidadApi(unidad.coduni).catch(() => undefined);
        const motivo = er.status >= 500 ? `El servidor respondió con un error (${er.status})` : "Se perdió la conexión con el servidor";
        if (ahora && codcli && String(ahora.comprador?.codcli ?? "") === String(codcli) && ahora.estado !== "Cancelada") {
          setHecho({ ...ahora, reutilizada: true, comprador: ahora.comprador || null });
          toast("La venta sí quedó guardada");
          onHecho?.(ahora);
        } else if (ahora && ahora.estado !== "Cancelada") {
          setBloqueada(true); onConflicto?.();
          setErr({ general: V.OTRA_VENTA });
        } else if (ahora === null || ahora?.estado === "Cancelada") {
          setErr({ general: `${motivo} y la venta no se guardó: tus datos siguen aquí. Vuelve a pulsar «Registrar venta».` });
        } else setErr({ general: NO_CONFIRMADO });
      } else if (codleaElegido && (H.esErrorVinculo(er) || (er.status === 403 && /permisos para registrar ventas/i.test(er.message || "")))) {
        // HU-017: el interesado ya está vinculado a otro comprador o ya no está a cargo de esta cuenta
        setPaso(1); setErr({ comprador: H.mensajeVinculo(er) || "Ese interesado ya no está a tu cargo. Quita el interesado o pide que te lo asignen en Leads." });
      } else if (er.status === 409 && !["techo"].includes(campo)) {
        setBloqueada(true); onConflicto?.();
        const ahora = await V.ventaDeUnidadApi(unidad.coduni).catch(() => undefined);
        if (ahora && ahora.estado !== "Cancelada" && !(codcli && String(ahora.comprador?.codcli ?? "") === String(codcli))) setErr({ general: V.OTRA_VENTA });
        else setErr({ general: `${mensajeError(er)}. La moto cambió antes; revisa su ficha.` });
      } else if (campo === "adicional") { setPaso(3); setErr({ adicional: mensajeError(er) }); }
      else if (campo === "descuento") { setPaso(3); setErr({ descuento: mensajeError(er) }); }
      else if (campo === "techo") { setPaso(2); setErr({ techo: V.textoErrorTecho(er, { cambioSeparacion: techoDeSeparacionCambio, instalado }) }); }
      else if (campo === "responsable") { setPaso(3); setErr({ responsable: mensajeError(er) }); }
      else if (campo === "sede") { setPaso(3); setErr({ sedeAtencion: mensajeError(er) }); }
      else if (campo === "comprador") { setPaso(1); setErr({ comprador: mensajeError(er) }); }
      else if (campo === "pagos") { setPaso(4); if (/evidencia/i.test(er.message || "")) setEvidencias({}); setErr({ pagos: mensajeError(er) }); }
      else setErr({ general: mensajeError(er) });
    } finally { setEnviando(""); verError(); }
  }

  // Pantalla final de éxito
  if (hecho) {
    const t = hecho.techo || {};
    const techoNombreHecho = (form?.tiposTecho || []).find((x) => x.codtte === String(t.codtte))?.nombre || nombreTechoFinal;
    const techoTexto = S.textoDecision({ ...t, nombre: techoNombreHecho }, form?.tiposTecho);
    const entrega = hecho.sedeEntregaPrevista?.nombre || "";
    return (
      <Modal abierto onClose={onClose} titulo="Venta registrada" ancho="max-w-xl" sinAvisoCambios pie={<>
        <BotonResumenComercial tipo="venta" operacion={hecho} unidad={unidad} />
        {t.decision === S.POR_DEFINIR && <button className="btn btn-secondary !py-2" onClick={() => setEligiendoTecho(true)} data-elegir-techo-venta>Elegir techo ahora</button>}
        <button className="btn btn-primary !py-2" onClick={onClose} autoFocus>Listo</button>
      </>}>
        <div className="space-y-4" data-venta-guardada={hecho.codven} data-reutilizada={hecho.reutilizada ? "si" : "no"}>
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><IconCheck className="h-5 w-5" /></span>
            <div>
              <p className="text-[17px] font-bold text-marino dark:text-white">{hecho.reutilizada ? "Esta venta ya estaba guardada" : "Venta registrada con éxito"}</p>
              <p className="text-[13.5px] text-slate-500">
                La moto ya figura en <b>Motos vendidas</b> y queda pendiente de entrega.
                {hecho.lead?.codlea ? " El lead vinculado pasó automáticamente a Convertido." : ""}
              </p>
            </div>
          </div>
          <CabeceraMoto unidad={unidad} precio={precio} />
          <dl className="divide-y divide-slate-100 text-[13.5px] dark:divide-white/10">
            <Fila k="Comprador">{S.textoComprador(hecho.comprador) || "Sin dato"}</Fila>
            <Fila k="Modalidad">{hecho.modalidad}</Fila>
            <Fila k="Precio base" data="base"><span className="cifra">{S.soles(hecho.precioBaseAcordado ?? precio)}</span></Fila>
            <Fila k="Techo" data="adicional">
              {`${techoTexto}${t.decision === S.CON_TECHO && (hecho.techoMarca || t.marca) ? ` · ${hecho.techoMarca || t.marca}` : ""}${t.decision === S.CON_TECHO && (hecho.techoColor || t.color) ? ` · Color ${hecho.techoColor || t.color}` : ""}${t.decision === S.CON_TECHO ? ` · + ${S.soles(hecho.adicionalTechoAcordado)}` : ""}`}
            </Fila>
            {Number(hecho.descuento) > 0 && <Fila k="Descuento" data="descuento"><span className="cifra text-acento" data-descuento-guardado={hecho.descuento}>− {S.soles(hecho.descuento)}</span></Fila>}
            <Fila k="Total de la venta" data="total"><span className="cifra" data-total-guardado={hecho.importe}>{S.soles(hecho.importe)}</span></Fila>
            <Fila k="Total recibido"><span className="cifra text-emerald-700 dark:text-emerald-300">{S.soles(hecho.totalRecibido)}</span></Fila>
            <Fila k={hecho.modalidad === "Crédito" ? "Saldo a crédito" : "Saldo pendiente"} data="saldo"><span className="cifra" data-saldo-guardado={hecho.saldo}>{S.soles(hecho.saldo)}</span></Fila>
            <Fila k="Sede / Responsable">{[hecho.sedeAtencion?.nombre, hecho.responsable?.nombre].filter(Boolean).join(" · ")}</Fila>
            {(v.entrega || entrega) && <Fila k="Entrega pactada">{[v.entrega, entrega ? `en ${entrega}` : ""].filter(Boolean).join(" ")}</Fila>}
          </dl>
        </div>
        {eligiendoTecho && (
          <ElegirTechoModal
            unidad={unidad}
            comprador={hecho.comprador}
            que="venta"
            venta={{ precioBaseAcordado: hecho.precioBaseAcordado ?? precio, totalRecibido: hecho.totalRecibido, descuento: hecho.descuento }}
            guardar={(d, tipo, adicional, extras) => V.guardarTechoVentaApi(hecho.codven, d, tipo, adicional, extras)}
            onClose={() => setEligiendoTecho(false)}
            onGuardado={() => { setEligiendoTecho(false); onHecho?.(); onClose(); }}
          />
        )}
      </Modal>
    );
  }

  const fechaMin = esGerencia ? V.FECHA_MINIMA_GERENCIA : V.fechaMinimaVenta();

  const siguienteEtiqueta = {
    1: "Siguiente: Techo →",
    2: "Siguiente: Precio y detalles →",
    3: "Siguiente: Pagos →",
    4: "Siguiente: Cierre →",
  };

  const pie = (
    <div className="flex w-full items-center justify-between gap-2">
      <div>
        {paso > 1 ? (
          <button type="button" className="btn btn-secondary !py-2" onClick={() => setPaso((p) => p - 1)} disabled={Boolean(enviando)}>
            ← Atrás
          </button>
        ) : (
          <button type="button" className="btn btn-secondary !py-2" onClick={onClose} disabled={Boolean(enviando)}>
            Cancelar
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        {/* Claves distintas: evita que React reutilice el botón y envíe el formulario al avanzar al paso 5 */}
        {paso < 5 ? (
          <button
            key="siguiente"
            type="button"
            className="btn btn-primary !py-2"
            disabled={!form || !sedes || Boolean(enviando)}
            onClick={avanzarPaso}
          >
            {siguienteEtiqueta[paso]}
          </button>
        ) : (
          <button
            key="registrar"
            form="f-vender"
            type="submit"
            className="btn btn-primary !py-2"
            disabled={Boolean(enviando) || bloqueada || !form || !sedes}
            data-vender-enviar
            data-confirmar-venta
          >
            {enviando || "Confirmar y registrar venta"}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <Modal abierto onClose={onClose} titulo={conversion ? "Registrar venta de separación" : "Registrar venta"} ancho="max-w-2xl" sinAvisoCambios={Boolean(enviando)} confirmarGuardar={false} pie={pie}>
      <form id="f-vender" ref={formRef} onSubmit={guardar} className="space-y-4" noValidate data-vender-modal={unidad.coduni} data-conversion={conversion ? "si" : "no"}>
        {/* Cabecera compacta de la moto + Cambiar moto */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[12.5px] dark:border-white/10 dark:bg-white/[0.04]">
          <div className="min-w-0">
            <p className="truncate font-bold text-marino dark:text-white">
              {unidad.nommod} · {unidad.coluni || "Sin color"}
              {totalVista !== null && <span className="cifra ml-2 font-extrabold text-emerald-700 dark:text-emerald-300">{S.soles(totalVista)}</span>}
            </p>
            <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Motor {unidad.nummotuni} · Chasis {unidad.chauni} · {ubicacionDe(unidad).texto}
            </p>
          </div>
          {onCambiarMoto && (
            <button type="button" onClick={onCambiarMoto} className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-marino hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white">
              Cambiar moto
            </button>
          )}
        </div>

        {/* Stepper visual de 5 pasos */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" role="tablist" aria-label="Pasos del registro de venta">
          {PASOS.map((st) => {
            const actual = paso === st.num;
            const completado = paso > st.num;
            return (
              <button
                key={st.num}
                type="button"
                role="tab"
                aria-selected={actual}
                onClick={() => irAPaso(st.num)}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-[12px] transition ${
                  actual
                    ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
                    : completado
                      ? "border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                      : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-400"
                }`}
              >
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                  actual
                    ? "bg-white/20 text-white dark:bg-marino/15 dark:text-marino"
                    : completado
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-500 dark:bg-white/10"
                }`}>
                  {completado ? "✓" : st.num}
                </span>
                <span className="truncate font-semibold">{st.label}</span>
              </button>
            );
          })}
        </div>

        {errCarga && (
          <Aviso tipo="error">
            No se pudo preparar el formulario: {mensajeError(errCarga)}{" "}
            <button type="button" className="font-semibold underline" onClick={cargar}>Reintentar</button>
          </Aviso>
        )}
        {(!form || !sedes) && !errCarga && <p className="py-6 text-center text-[13.5px] text-slate-500">Cargando formulario…</p>}

        {form && sedes && (
          <>
            {/* PASO 1: COMPRADOR */}
            {paso === 1 && (
              <section aria-labelledby="ven-comprador" className="space-y-3.5 pt-1">
                {/* Documento obligatorio */}
                {(() => {
                  const cfgDoc = TIPOS_DOC.find((d) => d.codtdo === String(nuevo.codtdo)) || TIPOS_DOC[0];
                  return (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Campo etiqueta="Tipo de documento *" error={ver("c_codtdo")}>
                        <select
                          id="ven-tdoc"
                          className="field-input"
                          value={nuevo.codtdo}
                          disabled={Boolean(compradorElegido?.porDni)}
                          onChange={(e) => {
                            const nextTipo = e.target.value;
                            cambiarDocumento(nextTipo, filtrarDocumento(nextTipo, nuevo.numeroDocumento));
                            tocar("c_codtdo");
                            setErr((er) => ({ ...er, c_codtdo: undefined, c_numeroDocumento: undefined, comprador: undefined }));
                          }}
                          onBlur={() => tocar("c_codtdo")}
                        >
                          {TIPOS_DOC.map((d) => <option key={d.codtdo} value={d.codtdo}>{d.label}</option>)}
                        </select>
                      </Campo>
                      <Campo etiqueta="N° de documento *" error={ver("c_numeroDocumento")}>
                        <div className="flex flex-wrap gap-2">
                          <input
                            id="ven-ndoc"
                            className="field-input min-w-24 flex-1 font-mono uppercase"
                            inputMode={cfgDoc.numerico ? "numeric" : "text"}
                            maxLength={cfgDoc.max}
                            autoComplete="off"
                            placeholder={cfgDoc.placeholder}
                            value={nuevo.numeroDocumento}
                            readOnly={Boolean(compradorElegido?.porDni)}
                            onChange={(e) => {
                              cambiarDocumento(nuevo.codtdo, filtrarDocumento(nuevo.codtdo, e.target.value));
                              setErr((er) => ({ ...er, c_numeroDocumento: undefined, comprador: undefined }));
                            }}
                            onBlur={() => tocar("c_numeroDocumento")}
                          />
                          {!conversion && !compradorElegido && cfgDoc.codtdo === "1" && (
                            <button
                              type="button"
                              className="btn btn-secondary !py-2 text-[12.5px]"
                              disabled={Boolean(enviando) || consultaDni.cargando || !/^\d{8}$/.test(nuevo.numeroDocumento)}
                              onClick={consultarDni}
                            >
                              {consultaDni.cargando ? "Consultando…" : "Completar datos"}
                            </button>
                          )}
                        </div>
                      </Campo>
                      <div className="sm:col-span-2" aria-live="polite">
                        {consultaDni.error && <Aviso tipo="aviso">{consultaDni.error}</Aviso>}
                        {consultaDni.aplicado && <Aviso tipo="info">Nombres y apellidos cargados. Confírmalos con el comprador.</Aviso>}
                        {consultaDni.datos && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sky-50 px-3 py-2 text-[13px] dark:bg-sky-500/10">
                            <div>
                              <p className="font-semibold text-marino dark:text-white">
                                {consultaDni.datos.fuente === "epsa" ? consultaDni.datos.cliente.nombre : S.nombreComprador(consultaDni.datos)}
                              </p>
                              <p className="text-slate-600 dark:text-slate-300">
                                {consultaDni.datos.fuente === "epsa" ? "Cliente registrado en EPSA." : "Resultado de APIs Perú. Confirma los datos con el comprador."}
                              </p>
                            </div>
                            <button type="button" className="btn btn-secondary !py-2 text-[12.5px]" onClick={usarDatosDni} disabled={Boolean(enviando)}>
                              Usar estos datos
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {conversion ? (
                  <div className="rounded-xl bg-amber-50 px-4 py-3 text-[13px] dark:bg-amber-500/10" data-comprador-separacion={sep?.comprador?.codcli || ""}>
                    <p className="font-semibold text-marino dark:text-white">{S.textoComprador(sep?.comprador)}</p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                      Comprador de la separación · Adelanto conservado: <span className="cifra font-semibold">{S.soles(adelanto)}</span>
                    </p>
                  </div>
                ) : (
                  <>
                    <BuscarCompradorCombobox
                      codmodActual={unidad.codmod}
                      seleccionado={compradorElegido}
                      disabled={Boolean(enviando)}
                      onSeleccionar={aplicarComprador}
                      onQuitar={() => { limpiarConsultaDni(); setCompradorElegido(null); }}
                      onDatosCargados={setCompradoresLista}
                    />
                    {diferencias.length > 0 && (
                      <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-[13px] dark:border-amber-500/30 dark:bg-amber-500/10" data-cambio-preferencia={diferencias.map((d) => d.campo).join(",")}>
                        <p className="text-slate-700 dark:text-slate-200"><span className="font-semibold text-marino dark:text-white">Esta moto no es la que pidió.</span> {diferencias.map((d) => `Pidió ${d.campo} ${d.pidio}; esta moto es ${d.moto}.`).join(" ")} Si el cliente decidió cambiar, confírmalo: su pedido original se conserva.</p>
                        <label className="flex items-start gap-2.5"><input id="ven-cambio-confirmado" type="checkbox" className="mt-0.5 h-4 w-4 accent-marino-700" checked={cambioPref.confirmado} onChange={(e) => { setCambioPref((c) => ({ ...c, confirmado: e.target.checked })); setErr((x) => ({ ...x, c_cambioPref: undefined })); }} /><span>El cliente decidió comprar esta moto.</span></label>
                        {ver("c_cambioPref") && <p className="text-[12px] font-medium text-acento">{ver("c_cambioPref")}</p>}
                        <Campo etiqueta="Motivo del cambio *" error={ver("c_cambioMotivo")} ayuda="Queda en la observación de la venta.">
                          <input id="ven-cambio-motivo" className="field-input" maxLength={170} value={cambioPref.motivo} placeholder="Ej.: prefirió el color azul que había en stock" onChange={(e) => { setCambioPref((c) => ({ ...c, motivo: e.target.value })); tocar("c_cambioMotivo"); setErr((x) => ({ ...x, c_cambioMotivo: undefined })); }} />
                        </Campo>
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2" data-comprador-datos>
                      <Campo etiqueta="Nombres *" error={ver("c_nombres")}>
                        <input id="ven-nombres" className="field-input" value={nuevo.nombres} readOnly={Boolean(compradorElegido?.porDni)} maxLength={100} autoComplete="off" placeholder="Ej. Rosa María" onChange={(e) => cambiarNuevo("nombres", S.soloNombre(e.target.value))} onBlur={() => tocar("c_nombres")} />
                      </Campo>
                      <Campo etiqueta="Apellido paterno *" error={ver("c_apellidoPaterno")}>
                        <input id="ven-paterno" className="field-input" value={nuevo.apellidoPaterno} readOnly={Boolean(compradorElegido?.porDni)} maxLength={100} autoComplete="off" placeholder="Ej. Quispe" onChange={(e) => cambiarNuevo("apellidoPaterno", S.soloNombre(e.target.value))} onBlur={() => tocar("c_apellidoPaterno")} />
                      </Campo>
                      <Campo etiqueta="Apellido materno" error={ver("c_apellidoMaterno")}>
                        <input id="ven-materno" className="field-input" value={nuevo.apellidoMaterno} readOnly={Boolean(compradorElegido?.porDni)} maxLength={100} autoComplete="off" placeholder="Opcional" onChange={(e) => cambiarNuevo("apellidoMaterno", S.soloNombre(e.target.value))} />
                      </Campo>
                      <Campo etiqueta="Celular *" error={ver("c_telefono")}>
                        <input id="ven-telefono" className="field-input cifra" inputMode="numeric" autoComplete="off" placeholder="9XXXXXXXX" value={nuevo.telefono} readOnly={Boolean(compradorElegido?.porDni)} onChange={(e) => cambiarNuevo("telefono", S.filtrarTelefono(e.target.value))} onPaste={(e) => { e.preventDefault(); if (!compradorElegido?.porDni) cambiarNuevo("telefono", S.filtrarTelefono(e.clipboardData.getData("text"))); }} onBlur={() => tocar("c_telefono")} />
                      </Campo>
                    </div>

                    {coincidenciaCel && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/80 px-3 py-2 text-[12.5px] dark:border-sky-500/30 dark:bg-sky-500/10">
                        <span className="text-sky-900 dark:text-sky-200">
                          Encontramos a <b>{coincidenciaCel.nombre}</b> en {coincidenciaCel.tipo === "lead" ? "Leads" : "Clientes"} con este celular.
                        </span>
                        <button type="button" onClick={() => aplicarComprador(coincidenciaCel)} className="rounded-lg bg-marino px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-marino-700">
                          Autocompletar datos
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* Ubicación Perú: Departamento / Provincia / Distrito */}
                <div className="space-y-3 rounded-xl bg-slate-50/80 p-3 dark:bg-white/[0.03]">
                  <SelectorUbigeoPeru
                    idPrefijo="ven-ubigeo"
                    obligatorio
                    disabled={Boolean(enviando)}
                    departamento={nuevo.departamento}
                    provincia={nuevo.provincia}
                    distrito={nuevo.distrito}
                    errores={{
                      departamento: ver("c_departamento"),
                      provincia: ver("c_provincia"),
                      distrito: ver("c_distrito"),
                    }}
                    onBlurCampo={(campo) => tocar(`c_${campo}`)}
                    onChange={({ departamento, provincia, distrito }) => {
                      setNuevo((p) => ({ ...p, departamento, provincia, distrito }));
                      setErr((er) => ({
                        ...er,
                        c_departamento: undefined,
                        c_provincia: undefined,
                        c_distrito: undefined,
                        comprador: undefined,
                      }));
                    }}
                  />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo etiqueta="Dirección (opcional)">
                      <input
                        id="ven-direccion"
                        className="field-input"
                        maxLength={200}
                        placeholder="Ej. Av. Túpac Amaru 1240"
                        value={nuevo.direccion}
                        onChange={(e) => cambiarNuevo("direccion", e.target.value)}
                      />
                    </Campo>
                    <Campo etiqueta="Correo electrónico (opcional)" error={ver("c_correo")}>
                      <input
                        id="ven-correo"
                        type="email"
                        className="field-input"
                        maxLength={120}
                        placeholder="cliente@correo.com"
                        value={nuevo.correo}
                        onChange={(e) => cambiarNuevo("correo", e.target.value)}
                        onBlur={() => tocar("c_correo")}
                      />
                    </Campo>
                  </div>
                </div>

                {err.comprador && <Aviso tipo="error">{err.comprador}</Aviso>}
              </section>
            )}

            {/* PASO 2: TECHO (sección exclusiva: Con techo preseleccionado, tipo, marca y color desplegables) */}
            {paso === 2 && (
              <section aria-labelledby="ven-techo-titulo" className="space-y-4 pt-1">
                <div className="space-y-3.5 rounded-xl bg-slate-50/80 p-4 dark:bg-white/[0.03]">
                  {muestraTechoArmadoResumen ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p id="ven-techo-titulo" className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Moto armada con techo</p>
                          <p className="mt-0.5 text-[14px] font-bold text-marino dark:text-white">
                            {instalado.nombre}
                            {marcaTechoFinal ? ` · ${marcaTechoFinal}` : ""}
                            {colorTechoFinal ? ` · Color ${colorTechoFinal}` : ""}
                          </p>
                        </div>
                        <button type="button" onClick={() => setEditandoTechoArmado(true)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-marino hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-white">
                          Cambiar techo
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Campo etiqueta={`Marca de techo ${requiereMarcaTecho ? "*" : "(opcional)"}`} error={ver("marcaTecho")}>
                          <select
                            id="ven-marca-techo-armado"
                            className="field-input"
                            value={codproTecho}
                            onChange={(e) => { setCodproTecho(e.target.value); tocar("marcaTecho"); setErr((p) => ({ ...p, marcaTecho: undefined })); }}
                          >
                            <option value="">{requiereMarcaTecho ? "Elige la marca de techo" : "Sin especificar"}</option>
                            {proveedoresTecho.map((pr) => <option key={pr.codpro} value={pr.codpro}>{pr.nompro}</option>)}
                          </select>
                        </Campo>
                        <Campo etiqueta="Color de techo" error={ver("colorTecho")}>
                          <select
                            id="ven-color-techo-armado"
                            className="field-input"
                            value={colorTechoSel}
                            onChange={(e) => {
                              const val = e.target.value;
                              setColorTechoSel(val);
                              if (val !== VALOR_OTRO_COLOR) setColorTechoOtro("");
                              tocar("colorTecho");
                              setErr((p) => ({ ...p, colorTecho: undefined }));
                            }}
                          >
                            <option value="">Por definir / sin especificar</option>
                            {V.COLORES_TECHO_OPCIONES.map((c) => <option key={c} value={c}>{c}</option>)}
                            <option value={VALOR_OTRO_COLOR}>Otro color…</option>
                          </select>
                        </Campo>
                      </div>
                      {colorTechoSel === VALOR_OTRO_COLOR && (
                        <Campo etiqueta="Especifica el color de techo *" error={ver("colorTecho")}>
                          <input
                            id="ven-color-techo-otro"
                            className="field-input"
                            maxLength={60}
                            placeholder="Ej. Azul eléctrico / Blanco"
                            value={colorTechoOtro}
                            onChange={(e) => { setColorTechoOtro(e.target.value); tocar("colorTecho"); setErr((p) => ({ ...p, colorTecho: undefined })); }}
                          />
                        </Campo>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {conversion && (
                        <div className="space-y-1.5" data-techo-de-separacion={sep?.decisionTecho?.decision || ""}>
                          <p className="text-[12.5px] text-slate-600 dark:text-slate-300">
                            Techo de la separación: <b className="text-marino dark:text-white">{S.textoDecision(sep?.decisionTecho)}</b>
                          </p>
                          <label className="flex items-center gap-2 text-[12.5px]">
                            <input id="ven-cambia-techo" type="checkbox" className="h-4 w-4 accent-marino" checked={cambiaTecho} data-cambiar-techo-separacion onChange={(e) => {
                              const si = e.target.checked; setCambiaTecho(si);
                              const t = sep?.decisionTecho?.decision === S.CON_TECHO ? tiposCon.find((x) => x.codtte === String(sep.decisionTecho.codtte)) : null;
                              if (!si) { setDecision(sep?.decisionTecho?.decision || S.POR_DEFINIR); setCodtteCon(t?.codtte || ""); setV((x) => ({ ...x, adicional: S.adicionalDe(t) !== null ? montoTexto(S.adicionalDe(t)) : "" })); }
                            }} />
                            <span>Cambiar elección de techo de la separación</span>
                          </label>
                        </div>
                      )}

                      {eligeTecho && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span id="ven-techo-titulo" className="field-label !mb-0">Techo elegido por el comprador</span>
                            {instalado && editandoTechoArmado && (
                              <button type="button" onClick={() => { setDecision(S.CON_TECHO); elegirTipo(instalado.codtte); if (unidad.codpro) setCodproTecho(String(unidad.codpro)); setEditandoTechoArmado(false); }} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">
                                Conservar techo armado ({instalado.nombre})
                              </button>
                            )}
                          </div>
                          {precarga.techo && !tocados.decisionTecho && !tocados.techo && <p className="text-[11.5px] text-slate-500" data-techo-propuesto={precarga.techo}>Propuesto por la consulta del interesado: {precarga.techo}. Confírmalo con el cliente.</p>}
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
                                  tocar("decisionTecho");
                                  if (val === S.CON_TECHO && instalado && !codtteCon) elegirTipo(instalado.codtte);
                                  setErr((p) => ({ ...p, techo: undefined, marcaTecho: undefined, colorTecho: undefined, adicional: undefined }));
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
                            <div className="space-y-3">
                              <Campo etiqueta="Tipo de techo *" error={ver("techo")}>
                                <select id="ven-tipo-techo" className="field-input" value={codtteCon} onChange={(e) => { elegirTipo(e.target.value); tocar("techo"); }}>
                                  <option value="">Elige el tipo de techo</option>
                                  {tiposCon.map((t) => <option key={t.codtte} value={t.codtte}>{S.etiquetaTipoTecho(t)}{instalado?.codtte === t.codtte ? " · instalado" : ""}</option>)}
                                </select>
                              </Campo>

                              <div className="grid gap-3 sm:grid-cols-2">
                                <Campo etiqueta={`Marca de techo ${requiereMarcaTecho ? "*" : "(opcional)"}`} error={ver("marcaTecho")}>
                                  <select
                                    id="ven-marca-techo"
                                    className="field-input"
                                    value={codproTecho}
                                    onChange={(e) => { setCodproTecho(e.target.value); tocar("marcaTecho"); setErr((p) => ({ ...p, marcaTecho: undefined })); }}
                                  >
                                    <option value="">{requiereMarcaTecho ? "Elige la marca de techo" : "Sin especificar"}</option>
                                    {proveedoresTecho.map((pr) => <option key={pr.codpro} value={pr.codpro}>{pr.nompro}</option>)}
                                  </select>
                                </Campo>

                                <Campo etiqueta="Color de techo" error={ver("colorTecho")}>
                                  <select
                                    id="ven-color-techo"
                                    className="field-input"
                                    value={colorTechoSel}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setColorTechoSel(val);
                                      if (val !== VALOR_OTRO_COLOR) setColorTechoOtro("");
                                      tocar("colorTecho");
                                      setErr((p) => ({ ...p, colorTecho: undefined }));
                                    }}
                                  >
                                    <option value="">Por definir / sin especificar</option>
                                    {V.COLORES_TECHO_OPCIONES.map((c) => <option key={c} value={c}>{c}</option>)}
                                    <option value={VALOR_OTRO_COLOR}>Otro color…</option>
                                  </select>
                                </Campo>
                              </div>

                              {colorTechoSel === VALOR_OTRO_COLOR && (
                                <Campo etiqueta="Especifica el color de techo *" error={ver("colorTecho")}>
                                  <input
                                    id="ven-color-techo-otro"
                                    className="field-input"
                                    maxLength={60}
                                    placeholder="Ej. Azul eléctrico / Blanco"
                                    value={colorTechoOtro}
                                    onChange={(e) => { setColorTechoOtro(e.target.value); tocar("colorTecho"); setErr((p) => ({ ...p, colorTecho: undefined })); }}
                                  />
                                </Campo>
                              )}
                            </div>
                          )}

                          {decision === S.SIN_TECHO && (
                            <p className="rounded-lg bg-white/80 px-3 py-2 text-[12.5px] text-slate-600 dark:bg-white/5 dark:text-slate-300">
                              El comprador lleva la unidad <b>sin techo</b> (adicional S/ 0.00).
                            </p>
                          )}

                          {decision === S.POR_DEFINIR && (
                            <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                              El techo queda <b>Por definir</b> (no suma al total por ahora). Luego podrás definir <b>Con techo</b> indicando <b>tipo, marca, color y precio</b> desde la ficha de la venta (o en «Editar venta») antes de la entrega, recalculando el total y saldo automáticamente.
                            </p>
                          )}
                        </>
                      )}
                      {difCfg && <p className="text-[12px] font-medium text-amber-700 dark:text-amber-300" data-techo-diferencia data-adecuacion-pendiente>{difCfg}</p>}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* PASO 3: PRECIO Y DETALLES */}
            {paso === 3 && (
              <section aria-labelledby="ven-datos" className="space-y-4 pt-1">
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
                    {precarga.modalidad && v.modalidad === precarga.modalidad && <p className="mt-1 text-[11.5px] text-slate-500" data-modalidad-propuesta={precarga.modalidad}>Propuesta por la consulta del interesado ({precarga.modalidad === "Crédito" ? "Financiamiento" : "Pago al contado"}). Confírmala con el cliente.</p>}
                  </Campo>

                  <Campo etiqueta="Fecha de venta *" error={ver("fecha")}>
                    <input id="ven-fecha" type="date" className="field-input" value={v.fecha} min={[fechaMin, conversion ? V.fechaLima(sep?.fechaRegistro) : ""].sort().pop()} max={S.hoyLima()} onChange={(e) => cambiarV("fecha", e.target.value)} />
                  </Campo>

                  <Campo etiqueta="Sede de atención *" error={ver("sedeAtencion")} ayuda={precarga.sede && nombreSede(v.sedeAtencion) === precarga.sede ? `Tomada del interesado (${precarga.sede}).` : undefined}>
                    <select id="ven-sede" className="field-input" value={v.sedeAtencion} onChange={(e) => cambiarV("sedeAtencion", e.target.value)}>
                      <option value="">Elige la sede</option>
                      {sedes.map((x) => <option key={x.codsed} value={x.codsed}>{x.nombre}</option>)}
                    </select>
                  </Campo>
                </div>

                <Campo etiqueta="Vendedor responsable *" error={ver("responsable")}>
                  {(() => {
                    const opciones = S.responsablesPermitidos(form, sep?.responsable?.codusu);
                    const fijo = S.esVendedor(yo) && opciones.length <= 1;
                    return (
                      <select id="ven-responsable" className="field-input" value={v.responsable} disabled={fijo} data-responsable-fijo={fijo ? "1" : undefined} onChange={(e) => cambiarV("responsable", e.target.value)}>
                        {!fijo && <option value="">Elige al responsable</option>}
                        {opciones.map((r) => <option key={r.codusu} value={r.codusu}>{r.nombre} ({r.rol}){r.codusu === yo?.codusu ? ", tú" : ""}</option>)}
                      </select>
                    );
                  })()}
                </Campo>

                {/* Precios base + techo elegido */}
                <div className="space-y-3 rounded-xl bg-slate-50/80 p-3.5 dark:bg-white/[0.03]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                    <span className="text-slate-500">
                      Techo elegido:{" "}
                      <b className="text-marino dark:text-white">
                        {decisionFinal === S.CON_TECHO
                          ? [nombreTechoFinal || "Con techo", marcaTechoFinal, colorTechoFinal ? `Color ${colorTechoFinal}` : ""].filter(Boolean).join(" · ")
                          : decisionFinal === S.SIN_TECHO
                            ? "Sin techo"
                            : "Por definir"}
                      </b>
                    </span>
                    <button type="button" onClick={() => setPaso(2)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">
                      Cambiar techo
                    </button>
                  </div>

                  <div className={`grid gap-3 ${decisionFinal === S.CON_TECHO ? "sm:grid-cols-2" : ""}`}>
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

                    {decisionFinal === S.CON_TECHO && (
                      <Campo
                        etiqueta="Precio del techo (S/) *"
                        error={ver("adicional")}
                        ayuda={referencial !== null ? `Ref. ${S.soles(referencial)} (editable)` : "Editable"}
                      >
                        <input
                          id="ven-adicional"
                          className="field-input cifra font-semibold"
                          inputMode="decimal"
                          autoComplete="off"
                          value={v.adicional}
                          onChange={(e) => cambiarV("adicional", S.filtrarMonto(e.target.value, V.MAX_ENTEROS_ADICIONAL, v.adicional))}
                        />
                      </Campo>
                    )}
                  </div>
                </div>

                {/* Descuento opcional */}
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
                          <Campo etiqueta="Autorizó por llamada *" error={ver("descAutorizador")}>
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
                            <span>{nombreDe(desc.autorizador) || "Gerencia / Administración"} me autorizó este descuento por llamada antes de registrar la venta.</span>
                          </label>
                          {ver("descConfirmado") && <p className="text-[12px] font-medium text-acento">{ver("descConfirmado")}</p>}
                        </>
                      )}
                    </div>
                  )}
                  {err.descuento && <Aviso tipo="error"><span data-error-descuento>{err.descuento}</span></Aviso>}
                </div>

                {/* Mini resumen de total en paso 3 */}
                <div className="flex items-center justify-between rounded-xl bg-marino/[0.05] px-4 py-2.5 text-[13.5px] dark:bg-white/[0.05]">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Total acordado de la venta</span>
                  <span className="cifra text-[16px] font-extrabold text-marino dark:text-white">
                    {totalVista !== null ? S.soles(totalVista) : "—"}
                  </span>
                </div>
              </section>
            )}

            {/* PASO 4: PAGOS */}
            {paso === 4 && (
              <section aria-labelledby="ven-pagos" className="space-y-4 pt-1">
                {/* Resumen rápido de pasos 1, 2 y 3 */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-[12.5px] dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="min-w-0">
                    <span className="font-bold text-marino dark:text-white">{S.textoComprador(comprador) || "Comprador"}</span>
                    {compradorElegido?.tipo === "lead" && (
                      <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                        Lead → Convertido
                      </span>
                    )}
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      {v.modalidad} · {fechaLarga(v.fecha)} · {nombreSede(v.sedeAtencion)} · {nombreDe(v.responsable)}
                    </p>
                  </div>
                  <button type="button" onClick={() => setPaso(3)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">
                    Editar precio/detalles
                  </button>
                </div>

                {/* Pagos recibidos */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id="ven-pagos" className="text-[14px] font-bold text-marino dark:text-white">Pagos y comprobantes</h3>
                    <button type="button" className="btn btn-secondary !py-1.5 text-[12.5px]" onClick={() => agregarPago("")} disabled={pagos.length >= 10 || (saldoVista !== null && saldoVista <= 0)} data-agregar-pago>
                      + Agregar pago
                    </button>
                  </div>

                  <p className="text-[12px] text-slate-500" data-nota-efectivo>En efectivo se reciben hasta S/ 2,000.00 en toda la operación{efectivoHeredado > 0 ? ` (el adelanto en efectivo de ${S.soles(efectivoHeredado)} ya cuenta)` : ""}. El resto va por Yape / Plin, transferencia o depósito.</p>
                  {contadoSinPagos && (
                    <div className="space-y-2 rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-[13px] dark:border-amber-500/40 dark:bg-amber-500/10" data-aviso-contado-sin-pagos>
                      <p className="font-semibold text-amber-800 dark:text-amber-200">Venta al contado sin ningún pago registrado</p>
                      <p className="text-slate-600 dark:text-slate-300">Queda un saldo de <span className="cifra font-semibold">{S.soles(saldoVista)}</span>. Si el cliente ya pagó, agrega el pago. Si pagará después, confírmalo.</p>
                      <label className="flex items-start gap-2.5"><input id="ven-confirma-sin-pagos" type="checkbox" className="mt-0.5 h-4 w-4 accent-marino-700" checked={sinPagosOk} onChange={(e) => { setSinPagosOk(e.target.checked); setErr((x) => ({ ...x, pSinPagos: undefined })); }} /><span>Confirmo que la venta al contado se registra sin pagos y con todo el saldo pendiente.</span></label>
                      {ver("pSinPagos") && <p className="text-[12px] font-medium text-acento" data-error-sin-pagos>{ver("pSinPagos")}</p>}
                    </div>
                  )}
                  {pagos.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 dark:border-white/15 dark:bg-white/[0.02]" data-sin-pagos>
                      <p className="text-[12.5px] font-medium text-slate-600 dark:text-slate-300">
                        ¿Ya recibiste un pago o adelanto? Regístralo aquí con su voucher o déjalo pendiente para regularizar después:
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {["Yape / Plin", "Transferencia", "Efectivo", "Depósito"].map((m) => (
                          <button
                            key={m}
                            type="button"
                            disabled={saldoVista !== null && saldoVista <= 0}
                            onClick={() => agregarPago(m)}
                            className="rounded-lg border border-marino/25 bg-white px-3 py-1.5 text-[12px] font-semibold text-marino transition hover:bg-marino hover:text-white dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white dark:hover:text-marino"
                          >
                            + {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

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
                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                            {["Yape / Plin", "Transferencia", "Efectivo", "Depósito"].map((medio) => (
                              <button
                                key={medio}
                                type="button"
                                onClick={() => cambiarPago(p.id, "medio", medio)}
                                className={`rounded-xl border px-2.5 py-2 text-[12px] font-semibold transition ${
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
                              <Campo etiqueta={`N° de operación ${esGerencia ? "(opcional)" : "*"}`} error={ver(k("referencia"))}>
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
                              <Campo etiqueta={`Comprobante / voucher ${esGerencia ? "(opcional)" : "*"}`} error={ver(k("archivo"))}>
                                {p.archivo
                                  ? <VistaCaptura archivo={p.archivo} guardada={evidencias[p.id]?.firma === ARCHIVO_DE(p.archivo)} onQuitar={() => cambiarPago(p.id, "archivo", null)} />
                                  : <input id={`ven-pago-evidencia-${i + 1}`} type="file" accept={S.TIPOS_CAPTURA.join(",")} className="field-input !py-1.5 text-[12px]" onChange={(e) => cambiarPago(p.id, "archivo", e.target.files?.[0] || null)} />}
                              </Campo>
                            </div>
                            {!esGerencia && (
                              <>
                                <label className="flex items-start gap-2 text-[12.5px]">
                                  <input id={`ven-pago-confirmado-${i + 1}`} type="checkbox" className="mt-0.5 h-4 w-4 accent-marino" checked={p.confirmado} onChange={(e) => cambiarPago(p.id, "confirmado", e.target.checked)} />
                                  <span>El gerente confirmó que el dinero ingresó a la cuenta de EPSA Motor.</span>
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
                              <span>Recibí el dinero en efectivo.</span>
                            </label>
                            {ver(k("confirmado")) && <p className="text-[12px] font-medium text-acento">{ver(k("confirmado"))}</p>}
                          </>
                        )}

                        {p.medio && (
                          <Campo etiqueta={p.medio === "Efectivo" && !esGerencia ? "Observación de recepción *" : "Nota del pago (opcional)"} error={ver(k("observacion"))}>
                            <input id={`ven-pago-observacion-${i + 1}`} className="field-input" maxLength={S.MAX_OBSERVACION} value={p.observacion} placeholder="Ej. Recibo caja Comas N° 0045" onChange={(e) => cambiarPago(p.id, "observacion", e.target.value)} />
                          </Campo>
                        )}
                      </div>
                    );
                  })}

                  {err.pagos && <Aviso tipo="error"><span data-error-pagos>{err.pagos}</span></Aviso>}
                </div>

                {/* Cuentas en vivo */}
                <Cuentas precio={precio} decision={decisionFinal} techoNombre={nombreTechoFinal} techoMarca={marcaTechoFinal} techoColor={colorTechoFinal} adicional={adicionalValido ? nAdicional : NaN} antes={antesVista} descuento={descVista} total={totalVista} adelanto={adelanto} pagos={totalPagos} saldo={saldoVista} modalidad={v.modalidad} />
              </section>
            )}

            {/* PASO 5: CIERRE (resumen ejecutivo + entrega pactada + observación final) */}
            {paso === 5 && (
              <section aria-labelledby="ven-cierre" className="space-y-4 pt-1">
                <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 text-[12.5px] dark:border-white/10 dark:bg-white/[0.02]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id="ven-cierre" className="text-[13.5px] font-bold text-marino dark:text-white">Resumen antes de registrar</h3>
                    <div className="flex gap-3">
                      <button type="button" onClick={() => setPaso(1)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">Comprador</button>
                      <button type="button" onClick={() => setPaso(2)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">Techo</button>
                      <button type="button" onClick={() => setPaso(4)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">Pagos</button>
                    </div>
                  </div>
                  <dl className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-slate-400">Comprador</dt>
                      <dd className="font-semibold text-marino dark:text-white">{S.textoComprador(comprador) || "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-slate-400">Operación</dt>
                      <dd className="font-semibold text-marino dark:text-white">{v.modalidad} · {fechaLarga(v.fecha)} · {nombreSede(v.sedeAtencion)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-slate-400">Techo</dt>
                      <dd className="font-semibold text-marino dark:text-white">
                        {decisionFinal === S.CON_TECHO
                          ? [nombreTechoFinal || "Con techo", marcaTechoFinal, colorTechoFinal ? `Color ${colorTechoFinal}` : ""].filter(Boolean).join(" · ")
                          : decisionFinal === S.SIN_TECHO
                            ? "Sin techo"
                            : "Por definir"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-slate-400">Responsable</dt>
                      <dd className="font-semibold text-marino dark:text-white">{nombreDe(v.responsable) || "—"}</dd>
                    </div>
                  </dl>
                </div>

                {/* Cuentas finales */}
                <Cuentas precio={precio} decision={decisionFinal} techoNombre={nombreTechoFinal} techoMarca={marcaTechoFinal} techoColor={colorTechoFinal} adicional={adicionalValido ? nAdicional : NaN} antes={antesVista} descuento={descVista} total={totalVista} adelanto={adelanto} pagos={totalPagos} saldo={saldoVista} modalidad={v.modalidad} />

                {/* Entrega pactada */}
                <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                  <p className="text-[12.5px] font-bold text-marino dark:text-white">Entrega pactada</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo etiqueta="Cómo se entregará">
                      <div className="grid grid-cols-2 gap-1.5">
                        {[["armada", "Armada"], ["embalada", "Embalada"]].map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => cambiarV("entrega", v.entrega === val ? "" : val)}
                            className={`rounded-xl border px-2.5 py-2 text-[12.5px] font-semibold transition ${
                              v.entrega === val
                                ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                : "border-slate-200 bg-white text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </Campo>
                    <Campo etiqueta="Sede de entrega">
                      <select id="ven-sede-entrega" className="field-input" value={v.sedeEntrega} onChange={(e) => cambiarV("sedeEntrega", e.target.value)}>
                        <option value="">Aún no se acuerda</option>
                        {sedes.map((x) => <option key={x.codsed} value={x.codsed}>{x.nombre}</option>)}
                      </select>
                    </Campo>
                  </div>
                </div>

                {/* Observación opcional */}
                <div className="rounded-xl bg-slate-50/80 p-3.5 dark:bg-white/[0.03]">
                  <Campo etiqueta="Observación de venta (opcional)" error={ver("observacion")} ayuda={`${largo(v.observacion)}/${V.MAX_OBS_VENTA}`}>
                    <textarea id="ven-observacion" className="field-input" rows={2} maxLength={V.MAX_OBS_VENTA + 20} value={v.observacion} placeholder="Condiciones comerciales, trámites, etc." onChange={(e) => cambiarV("observacion", e.target.value)} />
                  </Campo>
                </div>
              </section>
            )}
          </>
        )}
        {err.general && <Aviso tipo={bloqueada ? "aviso" : "error"}><span data-error-general>{err.general}</span></Aviso>}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------------------------
// Ficha de la moto: Operación de venta (vista moderna, limpia y editable antes de entregar)
// ---------------------------------------------------------------------------------------------
export function VentaCard({ unidad, puedeEditar = true, onCambio, onCancelar, onCorregir, onEntrega, onVentaCargada, onRetorno, version = 0 }) {
  const toast = useToast();
  const { user } = useAuth();
  const activo = unidad?.comercial === "Vendida";
  const consulta = useConsultaCentral(() => V.ventaDeUnidadApi(unidad.coduni), [unidad?.coduni, version], { activo, intervalo: 20000, clave: `venta:${unidad?.coduni}` });
  const [eligiendo, setEligiendo] = useState(false);
  const [agregandoPago, setAgregandoPago] = useState(false);
  const [editandoVenta, setEditandoVenta] = useState(false);
  const [sedesRapido, setSedesRapido] = useState([]);
  const [acuerdoModo, setAcuerdoModo] = useState("armada");
  const [acuerdoSede, setAcuerdoSede] = useState("");
  const [guardandoAcuerdo, setGuardandoAcuerdo] = useState(false);

  const vta = consulta.data;
  const verEntrega = Boolean(vta && E.puedeVerEntrega(user, vta));
  const prepClave = `${unidad?.preparacion?.estado || ""}|${unidad?.preparacion?.armado || ""}|${unidad?.ubicacion?.codubi || ""}|${unidad?.movimiento_activo?.estado || ""}|${vta?.techo?.decision || ""}`;
  const entrega = useConsultaCentral(() => E.entregaDeVentaApi(vta.codven), [vta?.codven, version, prepClave], { activo: Boolean(activo && vta?.codven && verEntrega), intervalo: 20000, clave: `entrega:${vta?.codven}` });
  const sinVigente = activo && !vta && !consulta.cargando && !consulta.error && consulta.data === null;
  const cancelada = useConsultaCentral(() => E.ventaCanceladaEntregadaApi(unidad, user), [unidad?.coduni, unidad?.nummotuni, version], { activo: sinVigente, intervalo: 30000, clave: `venta-cancelada-entregada:${unidad?.coduni}` });
  const estadoEntrega = entrega.data?.estado || "";
  const entregaFicha = vta ? entrega.data || null : sinVigente ? cancelada.data?.entrega || null : null;

  useEffect(() => { onEntrega?.(entregaFicha); }, [entregaFicha]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onVentaCargada?.(vta || null); }, [vta]); // eslint-disable-line react-hooks/exhaustive-deps

  const entregada = estadoEntrega === E.ENTREGADA;
  const faltaAcuerdoEntrega = Boolean(vta && !entregada && entrega.data && (!entrega.data.modalidadAcordada || !entrega.data.sedeAcordada));

  useEffect(() => {
    if (!faltaAcuerdoEntrega) return;
    let vivo = true;
    V.sedesVentaApi().then((ss) => {
      if (!vivo) return;
      setSedesRapido(ss || []);
      const sedeActual = unidad?.ubicacion?.tipubi === "Sede"
        ? (ss || []).find((x) => x.nombre === unidad.ubicacion.nomubi)
        : null;
      setAcuerdoSede((prev) => prev || vta?.sedeEntregaPrevista?.codsed || sedeActual?.codsed || ss?.[0]?.codsed || "");
      const obsP = V.partirObservacion(vta?.observacion);
      if (/embalada/i.test(obsP.entrega)) setAcuerdoModo("embalada");
    }).catch(() => {});
    return () => { vivo = false; };
  }, [faltaAcuerdoEntrega, unidad?.ubicacion?.nomubi, unidad?.ubicacion?.tipubi, vta?.observacion, vta?.sedeEntregaPrevista?.codsed]);

  if (!activo) return null;
  if (sinVigente) return <VentaCanceladaEntregadaCard unidad={unidad} consulta={cancelada} onRetorno={onRetorno} onCambio={() => { cancelada.refrescar(true); onCambio?.(); }} />;

  const entregaSabida = verEntrega && Boolean(entrega.data) && !entrega.error;
  const puedeModificar = Boolean(vta && puedeEditar && !entregada && vta.estado !== "Cancelada");

  async function verEvidencia(ruta) {
    const ventana = window.open("", "_blank");
    try { const url = await V.urlEvidenciaVentaApi(ruta); if (ventana) ventana.location.href = url; else window.open(url, "_blank"); }
    catch (e) { ventana?.close(); toast(mensajeError(e), "error"); }
  }

  const listo = () => { consulta.refrescar(true); entrega.refrescar?.(true); onCambio?.(); };

  async function guardarAcuerdoRapido() {
    if (!vta || !acuerdoSede || !acuerdoModo || guardandoAcuerdo) return;
    setGuardandoAcuerdo(true);
    try {
      const nomSede = sedesRapido.find((s) => s.codsed === acuerdoSede)?.nombre || "";
      const obsP = V.partirObservacion(vta.observacion);
      const obsNueva = [V.textoEntrega(acuerdoModo, nomSede), obsP.resto].filter(Boolean).join(" ");
      await V.editarVentaPendienteApi(vta.codven, {
        codsedEntregaPrevista: Number(acuerdoSede),
        observacion: obsNueva,
      });
      toast("Acuerdo de entrega guardado");
      listo();
    } catch (er) {
      toast(mensajeError(er), "error");
    } finally {
      setGuardandoAcuerdo(false);
    }
  }

  const t = vta?.techo || {};
  const a = vta?.adelantoSeparacion;
  const obs = V.partirObservacion(vta?.observacion);
  const base = vta?.precioBaseAcordado;
  const acordado = Number(vta?.adicionalTechoAcordado);
  const saldoNum = Number(vta?.saldo || 0);
  const fisico = S.techoConfiguradoDe(unidad);
  const adecuacion = vta ? S.adecuacionPendiente(fisico, t.decision, t.codtte ? { codtte: t.codtte, nombre: vta.techoNombre } : null) : "";
  const telDig = String(vta?.comprador?.celular || "").replace(/\D/g, "");
  const waHref = telDig ? `https://wa.me/${telDig.length === 9 ? `51${telDig}` : telDig}` : "";

  return (
    <div className="space-y-4" data-venta={vta?.codven || ""}>
      <Card>
        {/* Cabecera ejecutiva */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[18px] font-bold text-marino dark:text-white">
                {vta ? `Venta #${vta.codven}` : "Venta registrada"}
              </h2>
              {vta && (
                <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                  entregada
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                }`} data-venta-subtitulo>
                  {entregada ? `Entregada${entrega.data?.entrega?.fecha ? ` · ${fechaLarga(entrega.data.entrega.fecha)}` : ""}` : "Pendiente de entrega"}
                </span>
              )}
              {vta && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {vta.modalidad}
                </span>
              )}
            </div>
            {vta && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-marino dark:text-white">{S.textoComprador(vta.comprador) || "Sin comprador"}</span>
                {waHref && (
                  <a href={waHref} target="_blank" rel="noopener noreferrer" className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300">
                    WA
                  </a>
                )}
              </div>
            )}
            {vta && (
              <p className="mt-1 text-[12px] text-slate-400">
                {fechaLarga(V.soloFecha(vta.fechaVenta))} · Sede {vta.sedeAtencion?.nombre || "—"} · Responsable: {vta.responsable?.nombre || "—"}
              </p>
            )}
          </div>

          {/* Acciones principales */}
          <div className="flex flex-wrap items-center gap-2">
            {vta && <BotonResumenComercial tipo="venta" operacion={vta} unidad={unidad} entregada={entregada} />}
            {vta && puedeEditar && vta.estado !== "Cancelada" && saldoNum > 0 && (
              <button
                type="button"
                onClick={() => setAgregandoPago(true)}
                className="btn btn-primary !py-2 !px-3.5 text-[13px]"
                data-registrar-pago-venta
              >
                + Registrar pago
              </button>
            )}
            {puedeModificar && (
              <button
                type="button"
                onClick={() => setEditandoVenta(true)}
                className="btn btn-secondary !py-2 !px-3.5 text-[13px]"
                data-editar-venta
              >
                Editar venta
              </button>
            )}
            {vta && entregaSabida && !entregada && <BotonCorregir venta={vta} onCorregir={onCorregir} />}
            {vta && <BotonCancelar tipo={VENTA} operacion={vta} onCancelar={onCancelar} />}
          </div>
        </div>

        {consulta.error && !vta && <div className="mt-3"><Aviso tipo="error">No se pudo cargar la venta: {mensajeError(consulta.error)}</Aviso></div>}
        {!vta && !consulta.error && <p className="mt-3 text-[13px] text-slate-500">{consulta.cargando ? "Cargando la venta…" : "No se encontró el registro de venta."}</p>}

        {vta && (
          <>
            {/* 3 KPIs financieros claros */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]" data-total-venta={vta.importe}>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total de la venta</p>
                <p className="cifra mt-1 text-[20px] font-extrabold text-marino dark:text-white">{S.soles(vta.importe)}</p>
                <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                  {base !== null && base !== undefined ? `Base ${S.soles(base)}` : ""}
                  {t.decision === S.CON_TECHO && Number.isFinite(acordado) ? ` + Techo ${S.soles(acordado)}` : t.decision === S.SIN_TECHO ? " · Sin techo" : ""}
                  {Number(vta.descuento) > 0 ? ` − Desc. ${S.soles(vta.descuento)}` : ""}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total cobrado</p>
                <p className="cifra mt-1 text-[20px] font-extrabold text-emerald-700 dark:text-emerald-300">{S.soles(vta.totalRecibido)}</p>
                <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                  {vta.pagos?.length ? `${vta.pagos.length} pago${vta.pagos.length === 1 ? "" : "s"}` : "Sin pagos registrados"}
                  {a ? ` · Adelanto ${S.soles(a.monto)}` : ""}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]" data-saldo-venta={vta.saldo}>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {vta.modalidad === "Crédito" ? "Saldo a crédito" : "Saldo pendiente"}
                </p>
                <p className={`cifra mt-1 text-[20px] font-extrabold ${saldoNum > 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                  {saldoNum > 0 ? S.soles(saldoNum) : "Pagada"}
                </p>
                <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                  {saldoNum > 0 ? "Usa «+ Registrar pago» para regularizar" : "Cuenta saldada al 100%"}
                </p>
              </div>
            </div>

            {/* Grid moderno en 2 columnas: Pagos + Entrega */}
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {/* Columna izquierda: Pagos y techo */}
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-bold text-marino dark:text-white">Pagos y comprobantes</h3>
                    {puedeEditar && vta.estado !== "Cancelada" && saldoNum > 0 && (
                      <button type="button" onClick={() => setAgregandoPago(true)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">
                        + Agregar abono
                      </button>
                    )}
                  </div>

                  <div className="mt-3 space-y-2">
                    {a && (
                      <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] dark:bg-white/[0.04]">
                        <div>
                          <span className="font-semibold text-marino dark:text-white">Adelanto de separación</span>
                          <p className="text-[11.5px] text-slate-500">{a.medioPago}{a.fechaPago ? ` · ${fechaLarga(a.fechaPago)}` : ""}</p>
                        </div>
                        <span className="cifra font-bold text-marino dark:text-white">{S.soles(a.monto)}</span>
                      </div>
                    )}

                    {vta.pagos?.length ? (
                      vta.pagos.map((p) => (
                        <div key={p.codpagven} data-pago-venta={p.numero} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-white px-3 py-2.5 text-[12.5px] dark:border-white/10 dark:bg-white/[0.02]">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-marino/10 px-1.5 py-0.5 text-[10.5px] font-bold text-marino dark:bg-white/15 dark:text-white">{p.medioPago}</span>
                              <span className="text-slate-500">{fechaLarga(p.fecha)}</span>
                              {p.referencia && <span className="font-mono text-[11px] text-slate-400">Op. {p.referencia}</span>}
                            </div>
                            {p.observacion && <p className="mt-0.5 text-[11.5px] text-slate-500">{p.observacion}</p>}
                          </div>
                          <div className="flex items-center gap-2.5">
                            {p.rutaEvidencia && (
                              <button type="button" onClick={() => verEvidencia(p.rutaEvidencia)} className="rounded-md bg-sky-50 px-2 py-1 text-[11.5px] font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300" data-ver-evidencia>
                                Ver voucher
                              </button>
                            )}
                            <span className="cifra font-bold text-emerald-700 dark:text-emerald-300">{S.soles(p.monto)}</span>
                          </div>
                        </div>
                      ))
                    ) : !a ? (
                      <div className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center dark:border-white/15">
                        <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Aún no se registran pagos ni vouchers.</p>
                        {puedeEditar && vta.estado !== "Cancelada" && saldoNum > 0 && (
                          <button type="button" onClick={() => setAgregandoPago(true)} className="btn btn-secondary mt-2.5 !py-1.5 text-[12.5px]">
                            + Registrar pago / adjuntar comprobante
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Resumen compacto de techo y notas */}
                <div className="space-y-1.5 border-t border-slate-100 pt-3 text-[12.5px] dark:border-white/10" data-techo-venta={t.decision || ""}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-500">Techo acordado</span>
                    <div className="flex items-center gap-2">
                      <span className={`font-semibold ${t.decision === S.POR_DEFINIR ? "text-amber-700 dark:text-amber-300" : "text-marino dark:text-white"}`}>
                        {t.decision === S.CON_TECHO
                          ? `${[vta.techoNombre || "Con techo", vta.techoMarca || t.marca, (vta.techoColor || t.color) ? `Color ${vta.techoColor || t.color}` : ""].filter(Boolean).join(" · ")} (+ ${S.soles(acordado)})`
                          : S.textoDecision({ ...t, nombre: vta.techoNombre })}
                      </span>
                      {puedeEditar && t.decision === S.POR_DEFINIR && (
                        <button type="button" className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300" onClick={() => setEligiendo(true)} data-elegir-techo-venta>
                          Elegir
                        </button>
                      )}
                    </div>
                  </div>
                  {adecuacion && <p className="text-[11.5px] text-amber-700 dark:text-amber-300" data-adecuacion-pendiente>{adecuacion}</p>}
                  {obs.resto && (
                    <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-600 dark:bg-white/[0.04] dark:text-slate-300">
                      <span className="font-semibold">Nota:</span> {obs.resto}
                    </p>
                  )}
                </div>
              </div>

              {/* Columna derecha: Acuerdo de entrega rápido + Entrega efectiva */}
              <div className="space-y-3">
                {faltaAcuerdoEntrega && puedeModificar && (
                  <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 dark:border-sky-500/30 dark:bg-sky-500/10">
                    <div>
                      <p className="text-[13px] font-bold text-marino dark:text-white">Definir entrega pactada</p>
                      <p className="text-[11.5px] text-slate-600 dark:text-slate-300">Completa cómo y en qué sede se entregará para habilitar el registro de entrega.</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="grid grid-cols-2 gap-1">
                        {[["armada", "Armada"], ["embalada", "Embalada"]].map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setAcuerdoModo(val)}
                            className={`rounded-lg border px-2 py-1.5 text-[12px] font-semibold transition ${
                              acuerdoModo === val
                                ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                : "border-slate-200 bg-white text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                      <select
                        className="field-input !py-1.5 text-[12.5px]"
                        value={acuerdoSede}
                        onChange={(e) => setAcuerdoSede(e.target.value)}
                      >
                        <option value="">Elige sede…</option>
                        {sedesRapido.map((s) => <option key={s.codsed} value={s.codsed}>{s.nombre}</option>)}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={guardandoAcuerdo || !acuerdoSede || !acuerdoModo}
                      onClick={guardarAcuerdoRapido}
                      className="btn btn-primary w-full !py-1.5 text-[12.5px]"
                    >
                      {guardandoAcuerdo ? "Guardando…" : "Guardar acuerdo de entrega"}
                    </button>
                  </div>
                )}

                {verEntrega
                  ? <EntregaVenta venta={vta} unidad={unidad} consulta={entrega} puedeEditar={puedeEditar} compacto onCambio={listo} />
                  : <EntregaVenta venta={vta} unidad={unidad} consulta={{ error: { status: 403 } }} puedeEditar={false} compacto />}
              </div>
            </div>
          </>
        )}

        {vta && entregada && onCorregir && <p className="mt-3 text-[12px] text-slate-500" data-nota-corregir-entregada>Con la entrega registrada ya no se corrige el comprador ni la moto.</p>}
        {vta && onCancelar && <NotaPermisoCancelar operacion={vta} />}
      </Card>

      {eligiendo && vta && (
        <ElegirTechoModal
          unidad={unidad}
          comprador={vta.comprador}
          que="venta"
          venta={vta}
          guardar={(d, tipo, adicional, extras) => V.guardarTechoVentaApi(vta.codven, d, tipo, adicional, extras)}
          onClose={() => setEligiendo(false)}
          onGuardado={() => { setEligiendo(false); listo(); }}
        />
      )}
      {agregandoPago && vta && (
        <ModalAgregarPagoVenta
          venta={vta}
          unidad={unidad}
          onClose={() => setAgregandoPago(false)}
          onGuardado={listo}
        />
      )}
      {editandoVenta && vta && (
        <ModalEditarVentaPendiente
          venta={vta}
          unidad={unidad}
          onClose={() => setEditandoVenta(false)}
          onGuardado={listo}
        />
      )}
    </div>
  );
}
