// Panel gerencial "Motos vendidas" — Exclusivo Gerente y Administradora
// Directorio ejecutivo de motos vendidas y clientes: nombres, apellidos, celular (WhatsApp 1-clic),
// modelo, color, motor/chasis, placa, techo, equipamiento, montos/saldo, margen, entrega, filtros en cabecera,
// selector de columnas, exportación Excel/CSV y drawer de edición de datos de cliente y placa.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "../../components/dashboard/LinkPanel";
import { inventarioApi, useConsultaCentral } from "../../servicios/central";
import { ubicacionDe } from "../../servicios/inventarioCentral";
import * as S from "../../servicios/separacionCentral";
import * as V from "../../servicios/ventaCentral";
import { mensajeError } from "../../lib/errores";
import { formatoDia } from "../../lib/validar";
import { Aviso, Campo, Modal, PageHeader, SearchInput, Vacio, btnMini, useToast } from "../../components/ui";
import { AvisoConexion, BarraActualizacion, ColorUnidad, PillComercial, sinApi } from "../../components/dashboard/Central";
import SeccionPendiente from "../../components/dashboard/SeccionPendiente";
import VenderMotoCentral from "../../components/dashboard/VenderCentral";
import DrawerMotoVendida from "../../components/dashboard/DrawerMotoVendida";

const POR_PAGINA = 25;
const CLAVE_COLUMNAS = "epsa-cols-motos-vendidas-v1";

const COLUMNAS_BASE = [
  { id: "foto", label: "Foto y modelo", def: true },
  { id: "fecha", label: "Fecha venta", def: true },
  { id: "nombres", label: "Nombres", def: true },
  { id: "apellidos", label: "Apellidos", def: true },
  { id: "celular", label: "Celular / WhatsApp", def: true },
  { id: "documento", label: "Documento (DNI/RUC)", def: false },
  { id: "correo", label: "Correo", def: false },
  { id: "direccion", label: "Dirección", def: false },
  { id: "color", label: "Color moto", def: true },
  { id: "series", label: "Motor / Chasis", def: true },
  { id: "placa", label: "Trámite / Placa", def: true },
  { id: "techo", label: "Techo (tipo/marca/color)", def: false },
  { id: "equipamiento", label: "Equipamiento", def: false },
  { id: "montos", label: "Total y saldo", def: true },
  { id: "margen", label: "Costo / Margen", def: false },
  { id: "entrega", label: "Entrega", def: true },
  { id: "comprobante", label: "Comprobante", def: false },
  { id: "vendedor", label: "Vendedor", def: false },
  { id: "sede", label: "Sede", def: false },
];
const COLUMNAS_DEFAULT = Object.fromEntries(COLUMNAS_BASE.map((c) => [c.id, c.def]));

const FILTROS_VACIOS = {
  q: "",
  segmento: "vigentes",
  modelo: "",
  color: "",
  placa: "",
  pago: "",
  entrega: "",
  vendedor: "",
  sede: "",
};

function leerColumnas() {
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_COLUMNAS) || "null");
    return raw && typeof raw === "object" ? { ...COLUMNAS_DEFAULT, ...raw } : { ...COLUMNAS_DEFAULT };
  } catch { return { ...COLUMNAS_DEFAULT }; }
}

const soles = (v) =>
  v !== null && v !== undefined && Number.isFinite(Number(v))
    ? `S/ ${Number(v).toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
    : "—";

const fechaCorta = (f) => (f ? formatoDia(f, { day: "numeric", month: "short", year: "numeric" }).replace(".", "") : "—");

function whatsappHref(tel, nombre, modelo) {
  const dig = String(tel || "").replace(/\D/g, "");
  if (!dig) return "";
  const num = dig.length === 9 ? `51${dig}` : dig;
  return `https://wa.me/${num}?text=${encodeURIComponent(`Hola ${nombre || ""}, te escribimos de EPSA Motor sobre tu ${modelo || "Torito Bajaj"}.`)}`;
}

function resumenEquip(u) {
  const list = [];
  if (u?.tamanoAro) list.push(`Aro ${u.tamanoAro}`);
  if (u?.tipoAro) list.push(u.tipoAro);
  if (u?.equipamiento?.camaraRetroceso) list.push("Cám.");
  if (u?.equipamiento?.pantallaAndroid) list.push("Android");
  else if (u?.equipamiento?.autoradio) list.push("Radio");
  if (u?.equipamiento?.consola) list.push("Consola");
  return list;
}

const IconFiltro = ({ activo }) => (
  <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 shrink-0 ${activo ? "text-marino dark:text-sky-300" : "text-slate-400"}`} fill={activo ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 5h16l-6.5 7.5V19l-3 1.5v-8L4 5Z" />
  </svg>
);

const IconColumnas = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16" />
  </svg>
);

const IconDescarga = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </svg>
);

function CabeceraFiltro({ titulo, id, abierto, setAbierto, valor, opciones, onCambiar }) {
  const ref = useRef(null);
  const activo = Boolean(valor);
  const estaAbierto = abierto === id;

  useEffect(() => {
    if (!estaAbierto) return undefined;
    const cerrar = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(""); };
    const esc = (e) => { if (e.key === "Escape") setAbierto(""); };
    document.addEventListener("mousedown", cerrar);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", cerrar); document.removeEventListener("keydown", esc); };
  }, [estaAbierto, setAbierto]);

  return (
    <div className="relative inline-flex items-center" ref={ref}>
      <button
        type="button"
        onClick={() => setAbierto(estaAbierto ? "" : id)}
        className={`inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-left text-[11.5px] font-bold uppercase tracking-wide transition ${
          activo ? "bg-marino/10 text-marino dark:bg-sky-400/15 dark:text-sky-200" : "text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
        }`}
      >
        <span>{titulo}</span>
        <IconFiltro activo={activo} />
      </button>
      {estaAbierto && (
        <div className="absolute left-0 top-full z-40 mt-1.5 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-white/15 dark:bg-[#121c35]">
          <div className="max-h-56 space-y-0.5 overflow-y-auto">
            <button
              type="button"
              onClick={() => { onCambiar(""); setAbierto(""); }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] ${!valor ? "bg-marino text-white font-semibold" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"}`}
            >
              <span>Todos</span>
            </button>
            {opciones.map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => { onCambiar(op); setAbierto(""); }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] ${valor === op ? "bg-marino text-white font-semibold" : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"}`}
              >
                <span className="truncate">{op}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function exportarCsv(filas) {
  const esc = (val) => {
    const s = String(val ?? "").replace(/\r?\n/g, " ");
    return /[",;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const cabeceras = [
    "N° Venta", "Fecha venta", "Estado", "Nombres", "Apellido paterno", "Apellido materno",
    "Tipo doc.", "N° documento", "Celular", "Correo", "Dirección",
    "Modelo", "Color moto", "Motor", "Chasis", "Año fab.", "Año mod.", "Estado placa", "Placa",
    "Tipo techo", "Marca techo", "Color techo", "Equipamiento",
    "Modalidad", "Comprobante", "Total (S/)", "Recibido (S/)", "Saldo (S/)",
    "Costo total (S/)", "Margen estimado (S/)", "Entrega", "Fecha entrega", "Vendedor", "Sede", "Observación",
  ];
  const lineas = [cabeceras.map(esc).join(",")];
  for (const v of filas) {
    const m = v.montos || {};
    const u = v.unidad || {};
    const c = v.cliente || {};
    const e = v.entrega || {};
    const tieneCostos = (m.costoCompra !== null && m.costoCompra !== undefined) || (m.costoEquipamiento !== null && m.costoEquipamiento !== undefined);
    const costoTotal = tieneCostos ? Number(m.costoCompra || 0) + Number(m.costoEquipamiento || 0) : "";
    const margen = tieneCostos && v.estadoVenta !== "Cancelada" ? (Number(m.totalVenta || 0) - Number(costoTotal)).toFixed(2) : "";
    lineas.push([
      v.codven, v.fechaVenta, v.estadoVenta, c.nombres, c.apellidoPaterno, c.apellidoMaterno,
      c.tipoDocumento, c.numeroDocumento, c.celular, c.correo, c.direccion,
      u.modelo, u.colorMoto, u.motor, u.chasis, u.anioFabricacion, u.anioModelo, u.estadoPlaca, u.placa,
      u.tipoTecho, u.marcaTecho, u.colorTecho, resumenEquip(u).join(" / "),
      v.modalidad, v.comprobante, m.totalVenta, m.totalRecibido, m.saldo,
      costoTotal, margen, e.estado, e.fechaEntrega, v.vendedor, v.sede, v.observacion,
    ].map(esc).join(","));
  }
  const blob = new Blob(["\uFEFF" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `epsa-motos-vendidas-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function ElegirMotoModal({ onClose, onElegir }) {
  const [unidades, setUnidades] = useState(null);
  const [error, setError] = useState(null);
  const [texto, setTexto] = useState("");
  const [coduni, setCoduni] = useState("");

  useEffect(() => {
    let vivo = true;
    inventarioApi().then(({ unidades: u }) => vivo && setUnidades(u)).catch((er) => vivo && setError(er));
    return () => { vivo = false; };
  }, []);

  const vendibles = useMemo(() => (unidades || []).filter(V.sePuedeVender), [unidades]);
  const t = S.limpio(texto).toLowerCase();
  const lista = vendibles.filter((u) => !t || `${u.nummotuni} ${u.chauni} ${u.nommod} ${u.coluni}`.toLowerCase().includes(t)).slice(0, 50);
  const elegida = vendibles.find((u) => u.coduni === coduni) || null;

  return (
    <Modal
      abierto
      onClose={onClose}
      titulo="Registrar venta de moto"
      ancho="max-w-xl"
      sinAvisoCambios
      confirmarGuardar={false}
      pie={
        <>
          <button className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary !py-2" disabled={!elegida} onClick={() => onElegir(elegida)}>Continuar</button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-slate-500 dark:text-slate-400">Elige una unidad libre o separada para registrar la venta y su cliente.</p>
        <Campo etiqueta="Buscar moto" ayuda="Motor, chasis, modelo o color">
          <input className="field-input" value={texto} maxLength={100} onChange={(e) => setTexto(e.target.value)} placeholder="Ej. Torito 4V, chasis o motor" />
        </Campo>
        {error && <Aviso tipo="error">No se pudo cargar el inventario: {mensajeError(error)}</Aviso>}
        {!unidades && !error && <p className="text-[13px] text-slate-500">Cargando unidades…</p>}
        {unidades && (lista.length === 0 ? (
          <p className="text-[13px] text-slate-500">No hay unidades libres o separadas que coincidan.</p>
        ) : (
          <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {lista.map((u) => (
              <li key={u.coduni}>
                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 text-[13px] transition ${coduni === u.coduni ? "border-marino bg-marino-50 dark:border-white/50 dark:bg-white/10" : "border-slate-200 hover:border-slate-300 dark:border-white/10"}`}>
                  <input type="radio" name="mv-moto" className="mt-1 h-4 w-4 accent-marino" checked={coduni === u.coduni} onChange={() => setCoduni(u.coduni)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-marino dark:text-white">{u.nommod}</span>
                      <PillComercial comercial={u.comercial} />
                    </span>
                    <span className="block text-slate-500">Motor <span className="font-mono">{u.nummotuni}</span> · Chasis <span className="font-mono">{u.chauni}</span></span>
                    <span className="block text-[12px] text-slate-400"><ColorUnidad color={u.coluni} /> · {ubicacionDe(u).texto}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </Modal>
  );
}

export default function MotosVendidas() {
  const toast = useToast();
  const consulta = useConsultaCentral(() => V.motosVendidasApi(), [], { intervalo: 20000, clave: "motos-vendidas-gerencial" });
  const raw = useMemo(() => (Array.isArray(consulta.data) ? consulta.data : []), [consulta.data]);

  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [cols, setCols] = useState(leerColumnas);
  const [menuCols, setMenuCols] = useState(false);
  const [filtroAbierto, setFiltroAbierto] = useState("");
  const [pagina, setPagina] = useState(1);
  const [activo, setActivo] = useState(null);
  const [eligiendo, setEligiendo] = useState(false);
  const [vender, setVender] = useState(null);
  const menuColsRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem(CLAVE_COLUMNAS, JSON.stringify(cols)); } catch {}
  }, [cols]);

  useEffect(() => {
    if (!menuCols) return undefined;
    const cerrar = (e) => { if (menuColsRef.current && !menuColsRef.current.contains(e.target)) setMenuCols(false); };
    document.addEventListener("mousedown", cerrar);
    return () => document.removeEventListener("mousedown", cerrar);
  }, [menuCols]);

  const setF = (campo, valor) => {
    setFiltros((p) => ({ ...p, [campo]: valor }));
    setPagina(1);
  };

  // Opciones dinámicas para filtros de cabecera
  const opciones = useMemo(() => {
    const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    return {
      modelos: uniq(raw.map((r) => r.unidad?.modelo)),
      colores: uniq(raw.map((r) => r.unidad?.colorMoto)),
      vendedores: uniq(raw.map((r) => r.vendedor)),
      sedes: uniq(raw.map((r) => r.sede)),
    };
  }, [raw]);

  // Filtrado
  const filtradas = useMemo(() => {
    const q = filtros.q.trim().toLowerCase();
    return raw.filter((v) => {
      const cancelada = v.estadoVenta === "Cancelada";
      if (filtros.segmento === "vigentes" && cancelada) return false;
      if (filtros.segmento === "saldo" && (cancelada || Number(v.montos?.saldo || 0) <= 0)) return false;
      if (filtros.segmento === "pendienteEntrega" && (cancelada || v.entrega?.entregada)) return false;
      if (filtros.segmento === "sinPlaca" && (cancelada || v.unidad?.placa)) return false;

      if (filtros.modelo && v.unidad?.modelo !== filtros.modelo) return false;
      if (filtros.color && v.unidad?.colorMoto !== filtros.color) return false;
      if (filtros.placa === "Con placa" && !v.unidad?.placa) return false;
      if (filtros.placa === "Sin placa" && Boolean(v.unidad?.placa)) return false;
      if (filtros.pago === "Pagada" && (cancelada || Number(v.montos?.saldo || 0) > 0)) return false;
      if (filtros.pago === "Con saldo" && (cancelada || Number(v.montos?.saldo || 0) <= 0)) return false;
      if (filtros.pago === "Cancelada" && !cancelada) return false;
      if (filtros.entrega === "Entregada" && !v.entrega?.entregada) return false;
      if (filtros.entrega === "Pendiente" && v.entrega?.entregada) return false;
      if (filtros.vendedor && v.vendedor !== filtros.vendedor) return false;
      if (filtros.sede && v.sede !== filtros.sede) return false;

      if (q) {
        const bolsa = [
          v.codven, v.comprobante, v.vendedor, v.sede,
          v.cliente?.nombres, v.cliente?.apellidoPaterno, v.cliente?.apellidoMaterno,
          v.cliente?.numeroDocumento, v.cliente?.celular, v.cliente?.correo, v.cliente?.direccion,
          v.unidad?.modelo, v.unidad?.colorMoto, v.unidad?.motor, v.unidad?.chasis, v.unidad?.placa,
          v.unidad?.tipoTecho, v.unidad?.marcaTecho, v.unidad?.colorTecho,
        ].filter(Boolean).join(" ").toLowerCase();
        if (!bolsa.includes(q)) return false;
      }
      return true;
    });
  }, [raw, filtros]);

  // KPIs ejecutivos sobre ventas vigentes del conjunto filtrado
  const kpis = useMemo(() => {
    const vigentes = filtradas.filter((v) => v.estadoVenta !== "Cancelada");
    const totalMonto = vigentes.reduce((a, v) => a + Number(v.montos?.totalVenta || 0), 0);
    const totalCobrado = vigentes.reduce((a, v) => a + Number(v.montos?.totalRecibido || 0), 0);
    const totalSaldo = vigentes.reduce((a, v) => a + Number(v.montos?.saldo || 0), 0);
    const entregadas = vigentes.filter((v) => v.entrega?.entregada).length;
    const conPlaca = vigentes.filter((v) => Boolean(v.unidad?.placa)).length;
    let conCosto = 0;
    let margenSum = 0;
    for (const v of vigentes) {
      const cc = v.montos?.costoCompra;
      const ce = v.montos?.costoEquipamiento;
      if ((cc !== null && cc !== undefined) || (ce !== null && ce !== undefined)) {
        conCosto += 1;
        margenSum += Number(v.montos?.totalVenta || 0) - (Number(cc || 0) + Number(ce || 0));
      }
    }
    return {
      cantidad: vigentes.length,
      canceladas: filtradas.length - vigentes.length,
      totalMonto,
      totalCobrado,
      totalSaldo,
      entregadas,
      pendientesEntrega: vigentes.length - entregadas,
      conPlaca,
      conCosto,
      margenSum,
    };
  }, [filtradas]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const pagActual = Math.min(pagina, totalPaginas);
  const visibles = filtradas.slice((pagActual - 1) * POR_PAGINA, pagActual * POR_PAGINA);

  const hayFiltros = Boolean(
    filtros.q || filtros.modelo || filtros.color || filtros.placa || filtros.pago || filtros.entrega || filtros.vendedor || filtros.sede || filtros.segmento !== "vigentes"
  );

  if (sinApi(consulta)) return <SeccionPendiente titulo="Motos vendidas" />;

  return (
    <div className="space-y-5" data-motos-vendidas>
      <PageHeader
        titulo="Motos vendidas"
        ayuda="Directorio ejecutivo de ventas y clientes (exclusivo Gerencia y Administración)."
      >
        <button
          type="button"
          disabled={!filtradas.length}
          onClick={() => { exportarCsv(filtradas); toast(`Exportadas ${filtradas.length} ventas a CSV`); }}
          className="btn btn-secondary inline-flex items-center gap-1.5 !py-2 text-[13px]"
        >
          <IconDescarga />
          <span>Exportar Excel</span>
        </button>

        {/* Selector de columnas */}
        <div className="relative" ref={menuColsRef}>
          <button
            type="button"
            onClick={() => setMenuCols((o) => !o)}
            className="btn btn-secondary inline-flex items-center gap-1.5 !py-2 text-[13px]"
          >
            <IconColumnas />
            <span>Columnas ▾</span>
          </button>
          {menuCols && (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-white/15 dark:bg-[#121c35]">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Mostrar columnas</span>
                <button
                  type="button"
                  onClick={() => setCols({ ...COLUMNAS_DEFAULT })}
                  className="text-[11.5px] font-semibold text-marino hover:underline dark:text-sky-300"
                >
                  Restablecer
                </button>
              </div>
              <div className="max-h-72 space-y-0.5 overflow-y-auto">
                {COLUMNAS_BASE.map((c) => (
                  <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5">
                    <input
                      type="checkbox"
                      checked={Boolean(cols[c.id])}
                      onChange={() => setCols((p) => ({ ...p, [c.id]: !p[c.id] }))}
                      className="h-3.5 w-3.5 accent-marino"
                    />
                    <span>{c.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <button type="button" onClick={() => setEligiendo(true)} className="btn btn-primary !py-2 text-[13px]">
          + Registrar venta
        </button>
      </PageHeader>

      <AvisoConexion consulta={consulta} que="las motos vendidas" />

      {/* KPIs ejecutivos */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0f1830]">
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Motos vendidas</p>
          <p className="cifra mt-1 text-[24px] font-extrabold text-marino dark:text-white">{kpis.cantidad}</p>
          <p className="mt-0.5 text-[11.5px] text-slate-400">
            {kpis.canceladas > 0 ? `${kpis.canceladas} cancelada${kpis.canceladas === 1 ? "" : "s"} en vista` : `${kpis.conPlaca} con placa registrada`}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0f1830]">
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Total vendido</p>
          <p className="cifra mt-1 text-[22px] font-extrabold text-marino dark:text-white">{soles(kpis.totalMonto)}</p>
          <p className="mt-0.5 text-[11.5px] text-emerald-700 dark:text-emerald-300">Cobrado: <span className="cifra font-semibold">{soles(kpis.totalCobrado)}</span></p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0f1830]">
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Saldo por cobrar</p>
          <p className={`cifra mt-1 text-[22px] font-extrabold ${kpis.totalSaldo > 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}>
            {soles(kpis.totalSaldo)}
          </p>
          <p className="mt-0.5 text-[11.5px] text-slate-400">
            Entregas: {kpis.entregadas} ok · {kpis.pendientesEntrega} pend.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#0f1830]">
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Margen estimado</p>
          <p className={`cifra mt-1 text-[22px] font-extrabold ${kpis.conCosto ? (kpis.margenSum >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-acento") : "text-slate-400"}`}>
            {kpis.conCosto ? soles(kpis.margenSum) : "—"}
          </p>
          <p className="mt-0.5 text-[11.5px] text-slate-400">
            {kpis.conCosto ? `Sobre ${kpis.conCosto} unidad${kpis.conCosto === 1 ? "" : "es"} con costo` : "Registra costos en Inventario"}
          </p>
        </div>
      </div>

      {/* Segmentos rápidos + buscador */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#0f1830]">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            ["vigentes", "Vigentes"],
            ["saldo", "Con saldo"],
            ["pendienteEntrega", "Pendiente entrega"],
            ["sinPlaca", "Sin placa"],
            ["todas", "Todas (incl. canceladas)"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setF("segmento", id)}
              className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${
                filtros.segmento === id
                  ? "bg-marino text-white dark:bg-white dark:text-marino"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
          <SearchInput
            id="mv-buscar"
            value={filtros.q}
            onChange={(val) => setF("q", val)}
            placeholder="Buscar cliente, apellidos, DNI, celular, modelo, color, motor, chasis o placa…"
            className="min-w-[240px] flex-1 sm:max-w-md"
          />
          {hayFiltros && (
            <button
              type="button"
              onClick={() => { setFiltros(FILTROS_VACIOS); setPagina(1); }}
              className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-acento hover:bg-red-50 dark:hover:bg-red-500/10"
            >
              Limpiar
            </button>
          )}
          <BarraActualizacion consulta={consulta} />
        </div>
      </div>

      {consulta.error && !consulta.data && (
        <Aviso tipo="error">No se pudieron cargar las motos vendidas: {mensajeError(consulta.error)}</Aviso>
      )}
      {!consulta.data && !consulta.error && (
        <p className="py-8 text-center text-[13.5px] text-slate-500">Cargando directorio de motos vendidas…</p>
      )}

      {consulta.data && (filtradas.length === 0 ? (
        <Vacio
          titulo={raw.length === 0 ? "Aún no hay motos vendidas registradas" : "Sin coincidencias con los filtros"}
          texto={raw.length === 0
            ? "Cuando se registre una venta (desde aquí o desde Ventas a clientes), aparecerá automáticamente con los datos completos del cliente y la moto."
            : "Prueba limpiando los filtros o cambiando el segmento superior."}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-white/10 dark:bg-[#0f1830]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-slate-200 bg-slate-50/90 dark:border-white/10 dark:bg-white/[0.03]">
                <tr>
                  {cols.foto && (
                    <th className="px-3.5 py-3">
                      <CabeceraFiltro titulo="Moto" id="modelo" abierto={filtroAbierto} setAbierto={setFiltroAbierto} valor={filtros.modelo} opciones={opciones.modelos} onCambiar={(v) => setF("modelo", v)} />
                    </th>
                  )}
                  {cols.fecha && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Fecha</th>}
                  {cols.nombres && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Nombres</th>}
                  {cols.apellidos && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Apellidos</th>}
                  {cols.celular && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Celular</th>}
                  {cols.documento && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Documento</th>}
                  {cols.correo && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Correo</th>}
                  {cols.direccion && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Dirección</th>}
                  {cols.color && (
                    <th className="px-3 py-3">
                      <CabeceraFiltro titulo="Color" id="color" abierto={filtroAbierto} setAbierto={setFiltroAbierto} valor={filtros.color} opciones={opciones.colores} onCambiar={(v) => setF("color", v)} />
                    </th>
                  )}
                  {cols.series && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Motor / Chasis</th>}
                  {cols.placa && (
                    <th className="px-3 py-3">
                      <CabeceraFiltro titulo="Placa" id="placa" abierto={filtroAbierto} setAbierto={setFiltroAbierto} valor={filtros.placa} opciones={["Con placa", "Sin placa"]} onCambiar={(v) => setF("placa", v)} />
                    </th>
                  )}
                  {cols.techo && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Techo</th>}
                  {cols.equipamiento && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Equipamiento</th>}
                  {cols.montos && (
                    <th className="px-3 py-3">
                      <CabeceraFiltro titulo="Total / Saldo" id="pago" abierto={filtroAbierto} setAbierto={setFiltroAbierto} valor={filtros.pago} opciones={["Pagada", "Con saldo", "Cancelada"]} onCambiar={(v) => setF("pago", v)} />
                    </th>
                  )}
                  {cols.margen && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Costo / Margen</th>}
                  {cols.entrega && (
                    <th className="px-3 py-3">
                      <CabeceraFiltro titulo="Entrega" id="entrega" abierto={filtroAbierto} setAbierto={setFiltroAbierto} valor={filtros.entrega} opciones={["Entregada", "Pendiente"]} onCambiar={(v) => setF("entrega", v)} />
                    </th>
                  )}
                  {cols.comprobante && <th className="px-3 py-3 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Comprobante</th>}
                  {cols.vendedor && (
                    <th className="px-3 py-3">
                      <CabeceraFiltro titulo="Vendedor" id="vendedor" abierto={filtroAbierto} setAbierto={setFiltroAbierto} valor={filtros.vendedor} opciones={opciones.vendedores} onCambiar={(v) => setF("vendedor", v)} />
                    </th>
                  )}
                  {cols.sede && (
                    <th className="px-3 py-3">
                      <CabeceraFiltro titulo="Sede" id="sede" abierto={filtroAbierto} setAbierto={setFiltroAbierto} valor={filtros.sede} opciones={opciones.sedes} onCambiar={(v) => setF("sede", v)} />
                    </th>
                  )}
                  <th className="px-3 py-3 text-right text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {visibles.map((v) => {
                  const cancelada = v.estadoVenta === "Cancelada";
                  const c = v.cliente || {};
                  const u = v.unidad || {};
                  const m = v.montos || {};
                  const e = v.entrega || {};
                  const wa = whatsappHref(c.celular, c.nombres, u.modelo);
                  const equip = resumenEquip(u);
                  const tieneCostos = (m.costoCompra !== null && m.costoCompra !== undefined) || (m.costoEquipamiento !== null && m.costoEquipamiento !== undefined);
                  const costoTotal = tieneCostos ? Number(m.costoCompra || 0) + Number(m.costoEquipamiento || 0) : null;
                  const margen = costoTotal !== null && !cancelada ? Number(m.totalVenta || 0) - costoTotal : null;

                  return (
                    <tr key={v.codven} className={`transition hover:bg-slate-50/70 dark:hover:bg-white/[0.03] ${cancelada ? "opacity-65" : ""}`}>
                      {cols.foto && (
                        <td className="px-3.5 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="h-11 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5">
                              {u.fotoUrl ? <img src={u.fotoUrl} alt={u.modelo} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-[10px] text-slate-400">Sin foto</div>}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-marino dark:text-white">{u.modelo}</p>
                              {(u.anioFabricacion || u.anioModelo) && (
                                <p className="text-[11.5px] text-slate-400">Fab. {u.anioFabricacion || "—"} · Mod. {u.anioModelo || "—"}</p>
                              )}
                            </div>
                          </div>
                        </td>
                      )}
                      {cols.fecha && (
                        <td className="whitespace-nowrap px-3 py-3 text-slate-600 dark:text-slate-300">
                          <span className="font-medium">{fechaCorta(v.fechaVenta)}</span>
                          <span className="block text-[11.5px] text-slate-400">{v.modalidad}</span>
                          {cancelada && <span className="mt-0.5 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[10.5px] font-semibold text-acento">Cancelada</span>}
                        </td>
                      )}
                      {cols.nombres && (
                        <td className="px-3 py-3 font-semibold text-marino dark:text-white">
                          {c.nombres || "—"}
                        </td>
                      )}
                      {cols.apellidos && (
                        <td className="px-3 py-3 font-medium text-slate-700 dark:text-slate-200">
                          {c.apellidos || "—"}
                        </td>
                      )}
                      {cols.celular && (
                        <td className="whitespace-nowrap px-3 py-3">
                          {c.celular ? (
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[12.5px] font-semibold text-marino dark:text-white">{c.celular}</span>
                              {wa && (
                                <a
                                  href={wa}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Escribir por WhatsApp"
                                  className="inline-flex rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300"
                                >
                                  WA
                                </a>
                              )}
                            </div>
                          ) : <span className="text-slate-400">—</span>}
                        </td>
                      )}
                      {cols.documento && (
                        <td className="whitespace-nowrap px-3 py-3 text-[12.5px]">
                          {c.numeroDocumento ? (
                            <><span className="text-[11px] text-slate-400">{c.tipoDocumento || "Doc."} </span><span className="font-mono font-semibold">{c.numeroDocumento}</span></>
                          ) : <span className="text-slate-400">—</span>}
                        </td>
                      )}
                      {cols.correo && (
                        <td className="max-w-[180px] truncate px-3 py-3 text-[12.5px] text-slate-600 dark:text-slate-300" title={c.correo || ""}>
                          {c.correo || <span className="text-slate-400">—</span>}
                        </td>
                      )}
                      {cols.direccion && (
                        <td className="max-w-[200px] truncate px-3 py-3 text-[12.5px] text-slate-600 dark:text-slate-300" title={c.direccion || ""}>
                          {c.direccion || <span className="text-slate-400">—</span>}
                        </td>
                      )}
                      {cols.color && (
                        <td className="whitespace-nowrap px-3 py-3">
                          <ColorUnidad color={u.colorMoto} />
                        </td>
                      )}
                      {cols.series && (
                        <td className="px-3 py-3 font-mono text-[11.5px] text-slate-600 dark:text-slate-300">
                          <div className="truncate max-w-[175px]" title={`Motor: ${u.motor || ""}`}>M: {u.motor || "—"}</div>
                          <div className="truncate max-w-[175px] text-slate-400" title={`Chasis: ${u.chasis || ""}`}>C: {u.chasis || "—"}</div>
                        </td>
                      )}
                      {cols.placa && (
                        <td className="whitespace-nowrap px-3 py-3 text-[12px]">
                          {u.placa ? (
                            <span className="rounded-md bg-marino/10 px-2 py-0.5 font-mono font-bold text-marino dark:bg-white/15 dark:text-white">{u.placa}</span>
                          ) : (
                            <span className="text-slate-400">{u.estadoPlaca || "Sin iniciar"}</span>
                          )}
                        </td>
                      )}
                      {cols.techo && (
                        <td className="px-3 py-3 text-[12px]">
                          <p className="font-medium text-marino dark:text-white">{u.tipoTecho}</p>
                          {(u.marcaTecho || u.colorTecho) && (
                            <p className="text-[11px] text-slate-400">{[u.marcaTecho, u.colorTecho].filter(Boolean).join(" · ")}</p>
                          )}
                        </td>
                      )}
                      {cols.equipamiento && (
                        <td className="px-3 py-3">
                          {equip.length ? (
                            <div className="flex max-w-[180px] flex-wrap gap-1">
                              {equip.map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200">{t}</span>)}
                            </div>
                          ) : <span className="text-slate-400">—</span>}
                        </td>
                      )}
                      {cols.montos && (
                        <td className="whitespace-nowrap px-3 py-3">
                          <p className={`cifra font-bold ${cancelada ? "line-through text-slate-400" : "text-marino dark:text-white"}`}>{soles(m.totalVenta)}</p>
                          {cancelada ? (
                            <p className="text-[11px] text-slate-400">Recibido: {soles(m.totalRecibido)}</p>
                          ) : Number(m.saldo) > 0 ? (
                            <p className="cifra text-[11.5px] font-semibold text-amber-700 dark:text-amber-300">Saldo {soles(m.saldo)}</p>
                          ) : (
                            <p className="text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">Pagada</p>
                          )}
                        </td>
                      )}
                      {cols.margen && (
                        <td className="whitespace-nowrap px-3 py-3 text-[12px]">
                          {costoTotal !== null ? (
                            <>
                              <p className="cifra text-slate-500">Costo {soles(costoTotal)}</p>
                              {margen !== null && <p className={`cifra font-bold ${margen >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-acento"}`}>Margen {soles(margen)}</p>}
                            </>
                          ) : <span className="text-slate-400">—</span>}
                        </td>
                      )}
                      {cols.entrega && (
                        <td className="whitespace-nowrap px-3 py-3">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            e.entregada ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                          }`}>
                            {e.estado || "Pendiente"}
                          </span>
                          {e.fechaEntrega && <span className="mt-0.5 block text-[11px] text-slate-400">{fechaCorta(e.fechaEntrega)}</span>}
                        </td>
                      )}
                      {cols.comprobante && (
                        <td className="whitespace-nowrap px-3 py-3 text-[12px] text-slate-600 dark:text-slate-300">
                          {v.comprobante || <span className="text-slate-400">Sin comprobante</span>}
                        </td>
                      )}
                      {cols.vendedor && (
                        <td className="px-3 py-3 text-[12px]">
                          <p className="font-medium text-marino dark:text-white">{v.vendedor || "—"}</p>
                        </td>
                      )}
                      {cols.sede && (
                        <td className="whitespace-nowrap px-3 py-3 text-[12px] text-slate-600 dark:text-slate-300">
                          {v.sede || "—"}
                        </td>
                      )}
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button type="button" onClick={() => setActivo(v)} className={btnMini}>
                            Cliente / Editar
                          </button>
                          <Link to={`/admin/inventario/${u.coduni}`} className={btnMini}>
                            Ficha
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Paginación */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-[12.5px] text-slate-500 dark:border-white/10">
            <span>
              Mostrando {visibles.length} de {filtradas.length} venta{filtradas.length === 1 ? "" : "s"}
            </span>
            {totalPaginas > 1 && (
              <div className="flex items-center gap-1.5">
                <button type="button" disabled={pagActual <= 1} onClick={() => setPagina((p) => Math.max(1, p - 1))} className={btnMini}>← Anterior</button>
                <span className="px-2 font-semibold text-marino dark:text-white">{pagActual} / {totalPaginas}</span>
                <button type="button" disabled={pagActual >= totalPaginas} onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))} className={btnMini}>Siguiente →</button>
              </div>
            )}
          </div>
        </div>
      ))}

      {activo && (
        <DrawerMotoVendida
          item={activo}
          onClose={() => setActivo(null)}
          onGuardado={() => consulta.refrescar(true)}
        />
      )}
      {eligiendo && (
        <ElegirMotoModal
          onClose={() => setEligiendo(false)}
          onElegir={(u) => { setEligiendo(false); setVender(u); }}
        />
      )}
      {vender && (
        <VenderMotoCentral
          unidad={vender}
          onClose={() => setVender(null)}
          onHecho={() => consulta.refrescar(true)}
          onConflicto={() => consulta.refrescar(true)}
        />
      )}
    </div>
  );
}
