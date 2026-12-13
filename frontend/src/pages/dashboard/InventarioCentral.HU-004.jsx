// HU-004 · Inventario moderno · 1 sola foto, filtros en cabeceras, selector de columnas, equipamiento, ficha técnica, costos (solo Gerencia/Admin) y panel rápido de 3 pestañas
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Link } from "../../components/dashboard/LinkPanel";
import { useAuth } from "../../context/AuthContext";
import { inventarioApi, useConsultaCentral } from "../../servicios/central";
import { techoDe } from "../../servicios/inventarioCentral";
import { eliminarFotoUnidad, listarFotosUnidades } from "../../servicios/fotosUnidad";
import { PageHeader, SearchInput, Vacio, btnMini, useConfirm, useToast } from "../../components/ui";
import { AbrirPorNumero, AvisoConexion, BarraActualizacion, ColorUnidad, PillComercial, TextoUbicacion, capital, sinApi } from "../../components/dashboard/Central";
import { ModalTrasladoCentral, ModalUbicacionInicial } from "../../components/dashboard/ModalesCentral";
import { FotoPrincipalUnidad, FotosUnidadModal, GaleriaTarjetaUnidad } from "../../components/dashboard/FotosUnidad";
import DrawerEditarUnidad from "../../components/dashboard/DrawerEditarUnidad";

const POR_PAGINA = 20;
const CLAVE_VISTA = "epsa-vista-inventario-v3";
const CLAVE_COLUMNAS = "epsa-cols-inventario-v2";

const COLUMNAS_BASE = [
  { id: "foto", label: "Imagen", def: true },
  { id: "series", label: "Motor y chasis", def: true },
  { id: "color", label: "Color vehículo", def: true },
  { id: "ubicacion", label: "Ubicación", def: true },
  { id: "tipoTecho", label: "Tipo de techo", def: true },
  { id: "marcaTecho", label: "Marca techo", def: true },
  { id: "colorTecho", label: "Color techo", def: true },
  { id: "equipamiento", label: "Equipamiento (resumen)", def: true },
  { id: "anios", label: "Año fab. / modelo", def: false },
  { id: "fechaCompra", label: "Fecha compra / días", def: false },
  { id: "aro", label: "Aro (tamaño y tipo)", def: false },
  { id: "ventana", label: "Tipo de ventana", def: false },
  { id: "condicion", label: "Condición física", def: false },
  { id: "placa", label: "Trámite / Placa", def: false },
  { id: "sku", label: "SKU Crosland", def: false },
  { id: "estado", label: "Estado", def: true },
  { id: "precio", label: "Precio", def: true },
  { id: "margen", label: "Costo / Margen", def: false, soloFinanzas: true },
];

const COLUMNAS_DEFAULT = Object.fromEntries(COLUMNAS_BASE.map((c) => [c.id, c.def]));

const FILTROS_VACIOS = {
  q: "",
  modelo: "",
  color: "",
  ubicacion: "",
  tipoTecho: "",
  marcaTecho: "",
  colorTecho: "",
  equipamiento: "",
  anios: "",
  aro: "",
  ventana: "",
  condicion: "",
  placa: "",
  estado: "",
  precioFiltro: "",
  ordenPrecio: "",
};

function leerVista() {
  try {
    const v = localStorage.getItem(CLAVE_VISTA);
    return v === "tabla" || v === "tarjetas" || v === "resumen" ? v : "tabla";
  } catch { return "tabla"; }
}

function leerColumnas() {
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_COLUMNAS) || "null");
    return raw && typeof raw === "object" ? { ...COLUMNAS_DEFAULT, ...raw } : { ...COLUMNAS_DEFAULT };
  } catch { return { ...COLUMNAS_DEFAULT }; }
}

function diasStockDe(iso) {
  if (!iso) return null;
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

const formatoPrecio = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? `S/ ${Number(v).toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}` : "—");

const IconFlecha = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const IconEditar = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const IconTraslado = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 17H4V6h11v11h-3M15 9h4l2 3v5h-2M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0" />
  </svg>
);

const IconPin = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11Z" /><circle cx="12" cy="10" r="2.2" />
  </svg>
);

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

const IconLista = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </svg>
);

const IconGrid = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const IconResumen = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 19h16M7 15V9M12 15V5M17 15v-3" />
  </svg>
);

function CabeceraFiltro({
  titulo,
  id,
  abierto,
  onToggle,
  valor,
  opciones = [],
  onElegir,
  alinear = "left",
  extra = null,
}) {
  const activo = Boolean(valor);
  return (
    <th className={`relative whitespace-nowrap px-3.5 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 ${alinear === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggle(abierto ? "" : id); }}
        data-filtro-col={id}
        className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 transition hover:bg-slate-200/70 dark:hover:bg-white/10 ${activo ? "bg-marino/10 text-marino dark:bg-sky-400/15 dark:text-sky-300" : ""}`}
      >
        <span>{titulo}</span>
        <IconFiltro activo={activo} />
      </button>

      {abierto && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full z-40 mt-1 w-60 rounded-xl border border-slate-200 bg-white p-1.5 text-left normal-case tracking-normal shadow-xl dark:border-white/15 dark:bg-[#121a2b] ${alinear === "right" ? "right-2" : "left-2"}`}
        >
          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            <button
              type="button"
              onClick={() => { onElegir(""); onToggle(""); }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] transition ${!valor ? "bg-marino font-semibold text-white dark:bg-white dark:text-marino" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"}`}
            >
              <span>Todos</span>
              {!valor && <span>✓</span>}
            </button>
            {opciones.map((op) => (
              <button
                key={op.valor}
                type="button"
                onClick={() => { onElegir(op.valor); onToggle(""); }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition ${valor === op.valor ? "bg-marino font-semibold text-white dark:bg-white dark:text-marino" : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"}`}
              >
                <span className="truncate">{op.label}</span>
                <span className={`cifra text-[11px] ${valor === op.valor ? "opacity-80" : "text-slate-400"}`}>{op.n}</span>
              </button>
            ))}
          </div>
          {extra && <div className="mt-1.5 border-t border-slate-100 pt-1.5 dark:border-white/10">{extra}</div>}
        </div>
      )}
    </th>
  );
}

export default function InventarioCentral() {
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const gestiona = puede("unidades.gestionar");
  const puedeEditarPrecio = puede("unidades.precio");
  const { state } = useLocation();

  const columnasDisponibles = useMemo(
    () => COLUMNAS_BASE.filter((c) => !c.soloFinanzas || puedeEditarPrecio),
    [puedeEditarPrecio]
  );

  const [vista, setVista] = useState(leerVista);
  const [cols, setCols] = useState(leerColumnas);
  const [f, setF] = useState(() => ({
    ...FILTROS_VACIOS,
    ubicacion: state?.codubi ? `id:${state.codubi}` : "",
  }));
  const [pag, setPag] = useState(1);
  const [popoverAbierto, setPopoverAbierto] = useState("");
  const [menuCols, setMenuCols] = useState(false);

  const [modal, setModal] = useState(null);
  const [unidadFotos, setUnidadFotos] = useState(null);
  const [drawerState, setDrawerState] = useState({ unidad: null, tab: "techo" });
  const [fotosMapa, setFotosMapa] = useState({});
  const [faltaSqlFotos, setFaltaSqlFotos] = useState(false);

  useEffect(() => {
    const cerrar = () => { setPopoverAbierto(""); setMenuCols(false); };
    const onKey = (e) => { if (e.key === "Escape") cerrar(); };
    window.addEventListener("click", cerrar);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("click", cerrar); window.removeEventListener("keydown", onKey); };
  }, []);

  const abrirDrawer = (u, tab = "techo") => setDrawerState({ unidad: u, tab });
  const cerrarDrawer = () => setDrawerState({ unidad: null, tab: "techo" });

  const cambiarVista = (v) => { setVista(v); try { localStorage.setItem(CLAVE_VISTA, v); } catch { /* sin almacenamiento */ } };
  const toggleCol = (id) => {
    setCols((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(CLAVE_COLUMNAS, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
      return next;
    });
  };
  const resetCols = () => {
    setCols({ ...COLUMNAS_DEFAULT });
    try { localStorage.setItem(CLAVE_COLUMNAS, JSON.stringify(COLUMNAS_DEFAULT)); } catch { /* sin almacenamiento */ }
  };

  const consulta = useConsultaCentral(() => inventarioApi({}), [], { clave: "inventario:all" });
  const datos = consulta.data;
  const todas = datos?.unidades || [];
  const ubicaciones = datos?.ubicaciones || [];

  const enriquecidas = useMemo(() => todas.map((u) => {
    const t = techoDe(u.preparacion);
    const tipoTecho = t.config || "Sin techo";
    const marcaTecho = u.marcaTecho || t.proveedor || "";
    const colorTecho = u.colorTecho || "";
    const ubiNombre = u.movimiento_activo ? "En tránsito" : (u.ubicacion?.nomubi || "Sin ubicación");
    const estado = u.movimiento_activo ? "En tránsito" : (u.comercial || "Sin dato");
    const eq = u.equipamiento || {};
    const tagsEquipo = [];
    if (u.tamanoAro) tagsEquipo.push(`Aro ${u.tamanoAro}${u.tipoAro ? ` ${u.tipoAro}` : ""}`);
    else if (u.tipoAro) tagsEquipo.push(`Aro ${u.tipoAro}`);
    if (eq.camaraRetroceso) tagsEquipo.push("Cámara");
    if (eq.pantallaAndroid) tagsEquipo.push("Android");
    if (eq.consola) tagsEquipo.push("Consola");
    if (eq.autoradio) tagsEquipo.push("Autoradio");

    const aniosTxt = u.anioFabricacion || u.anioModelo
      ? `${u.anioFabricacion || "—"} / ${u.anioModelo || "—"}`
      : "Sin año";
    const aroTxt = u.tamanoAro || u.tipoAro
      ? `${u.tamanoAro || "—"}${u.tipoAro ? ` · ${u.tipoAro}` : ""}`
      : "Sin dato";
    const precioNum = u.precio !== null && u.precio !== undefined ? Number(u.precio) : null;
    const cCompra = u.costoCompra !== null && u.costoCompra !== undefined ? Number(u.costoCompra) : null;
    const cEquip = u.costoEquipamiento !== null && u.costoEquipamiento !== undefined ? Number(u.costoEquipamiento) : null;
    const costoTotal = cCompra !== null || cEquip !== null ? (cCompra || 0) + (cEquip || 0) : null;
    const margen = precioNum !== null && costoTotal !== null ? precioNum - costoTotal : null;

    return {
      ...u,
      _tipoTecho: tipoTecho,
      _marcaTecho: marcaTecho || "Sin marca",
      _colorTecho: colorTecho || "Sin color",
      _colorVeh: capital(u.coluni) || "Sin color",
      _ubiNombre: ubiNombre,
      _ubiId: u.ubicacion?.codubi ? `id:${u.ubicacion.codubi}` : "",
      _estado: estado,
      _precioNum: precioNum,
      _precioEditado: u.precioUnidad !== null && u.precioUnidad !== undefined,
      _tagsEquipo: tagsEquipo,
      _aniosTxt: aniosTxt,
      _aroTxt: aroTxt,
      _ventanaTxt: u.tipoVentana || "Sin dato",
      _condTxt: u.condicionFisica || "Sin dato",
      _placaEstado: u.estadoPlaca || "Sin iniciar",
      _diasStock: diasStockDe(u.fechaCompra),
      _costoTotal: costoTotal,
      _margen: margen,
    };
  }), [todas]);

  const opcionesDe = useCallback((campo) => {
    const m = new Map();
    enriquecidas.forEach((u) => {
      const val = u[campo];
      if (!val) return;
      m.set(val, (m.get(val) || 0) + 1);
    });
    return [...m.entries()]
      .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "es"))
      .map(([valor, n]) => ({ valor, label: valor, n }));
  }, [enriquecidas]);

  const opcionesModelo = useMemo(() => opcionesDe("nommod"), [opcionesDe]);
  const opcionesColor = useMemo(() => opcionesDe("_colorVeh"), [opcionesDe]);
  const opcionesUbicacion = useMemo(() => opcionesDe("_ubiNombre"), [opcionesDe]);
  const opcionesTipoTecho = useMemo(() => opcionesDe("_tipoTecho"), [opcionesDe]);
  const opcionesMarcaTecho = useMemo(() => opcionesDe("_marcaTecho"), [opcionesDe]);
  const opcionesColorTecho = useMemo(() => opcionesDe("_colorTecho"), [opcionesDe]);
  const opcionesAnios = useMemo(() => opcionesDe("_aniosTxt"), [opcionesDe]);
  const opcionesAro = useMemo(() => opcionesDe("_aroTxt"), [opcionesDe]);
  const opcionesVentana = useMemo(() => opcionesDe("_ventanaTxt"), [opcionesDe]);
  const opcionesCond = useMemo(() => opcionesDe("_condTxt"), [opcionesDe]);
  const opcionesPlaca = useMemo(() => opcionesDe("_placaEstado"), [opcionesDe]);
  const opcionesEstado = useMemo(() => opcionesDe("_estado"), [opcionesDe]);

  const opcionesEquipo = useMemo(() => [
    { valor: "camaraRetroceso", label: "Con cámara de retroceso", n: enriquecidas.filter((u) => u.equipamiento?.camaraRetroceso).length },
    { valor: "pantallaAndroid", label: "Con Pantalla Android", n: enriquecidas.filter((u) => u.equipamiento?.pantallaAndroid).length },
    { valor: "consola", label: "Con Consola", n: enriquecidas.filter((u) => u.equipamiento?.consola).length },
    { valor: "autoradio", label: "Con Autoradio", n: enriquecidas.filter((u) => u.equipamiento?.autoradio).length },
    { valor: "conAlguno", label: "Con equipamiento", n: enriquecidas.filter((u) => u._tagsEquipo.length > 0).length },
    { valor: "sinEquipo", label: "Sin equipamiento", n: enriquecidas.filter((u) => u._tagsEquipo.length === 0).length },
  ], [enriquecidas]);

  const lista = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    const filtradas = enriquecidas.filter((u) => {
      if (f.modelo && u.nommod !== f.modelo) return false;
      if (f.color && u._colorVeh !== f.color) return false;
      if (f.ubicacion) {
        if (f.ubicacion.startsWith("id:")) {
          if (u._ubiId !== f.ubicacion) return false;
        } else if (u._ubiNombre !== f.ubicacion) return false;
      }
      if (f.tipoTecho && u._tipoTecho !== f.tipoTecho) return false;
      if (f.marcaTecho && u._marcaTecho !== f.marcaTecho) return false;
      if (f.colorTecho && u._colorTecho !== f.colorTecho) return false;
      if (f.anios && u._aniosTxt !== f.anios) return false;
      if (f.aro && u._aroTxt !== f.aro) return false;
      if (f.ventana && u._ventanaTxt !== f.ventana) return false;
      if (f.condicion && u._condTxt !== f.condicion) return false;
      if (f.placa && u._placaEstado !== f.placa) return false;
      if (f.estado && u._estado !== f.estado) return false;
      if (f.equipamiento) {
        if (f.equipamiento === "conAlguno" && u._tagsEquipo.length === 0) return false;
        else if (f.equipamiento === "sinEquipo" && u._tagsEquipo.length > 0) return false;
        else if (!["conAlguno", "sinEquipo"].includes(f.equipamiento) && !u.equipamiento?.[f.equipamiento]) return false;
      }
      if (f.precioFiltro === "editado" && !u._precioEditado) return false;
      if (f.precioFiltro === "modelo" && u._precioEditado) return false;
      if (q) {
        const texto = `${u.coduni} ${u.nommod} ${u.nummotuni} ${u.chauni} ${u._colorVeh} ${u._ubiNombre} ${u._tipoTecho} ${u._marcaTecho} ${u._colorTecho} ${u.sku || ""} ${u.placa || ""} ${u._tagsEquipo.join(" ")}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });

    if (f.ordenPrecio === "asc") {
      return [...filtradas].sort((a, b) => (a._precioNum ?? Number.MAX_SAFE_INTEGER) - (b._precioNum ?? Number.MAX_SAFE_INTEGER));
    }
    if (f.ordenPrecio === "desc") {
      return [...filtradas].sort((a, b) => (b._precioNum ?? -1) - (a._precioNum ?? -1));
    }
    return filtradas;
  }, [enriquecidas, f]);

  const firma = JSON.stringify(f);
  const firmaAntes = useRef(firma);
  useEffect(() => { if (firmaAntes.current !== firma) { firmaAntes.current = firma; setPag(1); } }, [firma]);

  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const pagina = Math.min(pag, paginas);
  const visibles = lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  const idsVisibles = useMemo(() => visibles.map((u) => u.coduni).join(","), [visibles]);
  const cargarFotos = useCallback(async () => {
    const ids = idsVisibles ? idsVisibles.split(",") : [];
    if (!ids.length) return;
    try {
      const { mapa, faltaSql } = await listarFotosUnidades(ids);
      setFaltaSqlFotos(faltaSql);
      if (!faltaSql) setFotosMapa((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [String(id), mapa[String(id)] || []])) }));
    } catch { /* no bloquea el listado */ }
  }, [idsVisibles]);

  useEffect(() => { cargarFotos(); }, [cargarFotos]);

  const unidadDrawerActual = useMemo(
    () => (drawerState.unidad ? enriquecidas.find((u) => u.coduni === drawerState.unidad.coduni) || drawerState.unidad : null),
    [drawerState.unidad, enriquecidas]
  );

  const recargar = () => { consulta.refrescar(true); cargarFotos(); };
  const eliminarFotoRapida = async (foto) => {
    if (!gestiona || !foto) return;
    if (!(await confirmar({ titulo: "Eliminar foto", texto: "¿Quitar la foto principal de esta unidad?", boton: "Eliminar" }))) return;
    try {
      await eliminarFotoUnidad(foto);
      toast("Foto eliminada");
      cargarFotos();
    } catch (e) {
      toast(e?.message || "No se pudo eliminar la foto", "error");
    }
  };
  const setCampo = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  const limpiarTodo = () => setF({ ...FILTROS_VACIOS });

  const copiar = (etiqueta, val) => {
    if (!val) return;
    try { navigator.clipboard?.writeText(val); } catch { /* sin clipboard */ }
    toast(`${etiqueta} copiado: ${val}`);
  };

  const filtrosActivos = useMemo(() => {
    const arr = [];
    if (f.modelo) arr.push({ k: "modelo", texto: `Modelo: ${f.modelo}` });
    if (f.color) arr.push({ k: "color", texto: `Color: ${f.color}` });
    if (f.ubicacion) {
      const nom = f.ubicacion.startsWith("id:")
        ? (ubicaciones.find((x) => `id:${x.codubi}` === f.ubicacion)?.nomubi || f.ubicacion)
        : f.ubicacion;
      arr.push({ k: "ubicacion", texto: `Ubicación: ${nom}` });
    }
    if (f.tipoTecho) arr.push({ k: "tipoTecho", texto: `Techo: ${f.tipoTecho}` });
    if (f.marcaTecho) arr.push({ k: "marcaTecho", texto: `Marca techo: ${f.marcaTecho}` });
    if (f.colorTecho) arr.push({ k: "colorTecho", texto: `Color techo: ${f.colorTecho}` });
    if (f.equipamiento) {
      const lb = opcionesEquipo.find((x) => x.valor === f.equipamiento)?.label || f.equipamiento;
      arr.push({ k: "equipamiento", texto: lb });
    }
    if (f.anios) arr.push({ k: "anios", texto: `Año: ${f.anios}` });
    if (f.aro) arr.push({ k: "aro", texto: `Aro: ${f.aro}` });
    if (f.ventana) arr.push({ k: "ventana", texto: `Ventana: ${f.ventana}` });
    if (f.condicion) arr.push({ k: "condicion", texto: `Condición: ${f.condicion}` });
    if (f.placa) arr.push({ k: "placa", texto: `Placa: ${f.placa}` });
    if (f.estado) arr.push({ k: "estado", texto: `Estado: ${f.estado}` });
    if (f.precioFiltro) arr.push({ k: "precioFiltro", texto: f.precioFiltro === "editado" ? "Precio editado" : "Precio catálogo" });
    if (f.ordenPrecio) arr.push({ k: "ordenPrecio", texto: f.ordenPrecio === "asc" ? "Precio: menor → mayor" : "Precio: mayor → menor" });
    return arr;
  }, [f, ubicaciones, opcionesEquipo]);

  const resumenModelos = useMemo(() => {
    const mapa = new Map();
    lista.forEach((u) => {
      const clave = String(u.codmod || u.nommod || "sin-modelo");
      const item = mapa.get(clave) || { nommod: u.nommod || "Modelo", total: 0, libres: 0, colores: {}, ubicaciones: {}, techos: {}, precios: [] };
      item.total += 1;
      if (u.comercial === "Libre") item.libres += 1;
      item.colores[u._colorVeh] = (item.colores[u._colorVeh] || 0) + 1;
      item.ubicaciones[u._ubiNombre] = (item.ubicaciones[u._ubiNombre] || 0) + 1;
      item.techos[u._tipoTecho] = (item.techos[u._tipoTecho] || 0) + 1;
      if (u._precioNum !== null) item.precios.push(u._precioNum);
      mapa.set(clave, item);
    });
    return [...mapa.values()].sort((a, b) => b.libres - a.libres || a.nommod.localeCompare(b.nommod, "es"));
  }, [lista]);

  if (sinApi(consulta)) return (
    <div>
      <PageHeader titulo="Inventario" ayuda="Unidades identificadas, ubicación, techo, equipamiento, ficha técnica y precio." />
      <AvisoConexion consulta={consulta} que="el inventario central" />
      <div className="mt-5"><AbrirPorNumero texto="Abre una unidad por su número para consultar su ficha." /></div>
    </div>
  );

  const nLibres = enriquecidas.filter((u) => u._estado === "Libre").length;
  const nConTecho = enriquecidas.filter((u) => u._tipoTecho !== "Sin techo").length;
  const nOper = enriquecidas.filter((u) => u._estado === "Separada" || u._estado === "En tránsito").length;
  const colsVisiblesCount = columnasDisponibles.filter((c) => cols[c.id]).length;

  return (
    <div className="space-y-4">
      <PageHeader titulo="Inventario" ayuda="Filtra en cabeceras, personaliza columnas y edita techo, equipamiento, fábrica o costos desde el panel rápido.">
        <BarraActualizacion consulta={consulta} />
        {puede("compras.registrar") && <Link className="btn btn-primary !py-2 !px-4 text-[13.5px]" to="/admin/compras">Compras</Link>}
      </PageHeader>
      <AvisoConexion consulta={consulta} que="el inventario central" />

      {/* 4 KPIs clicables */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setF((p) => ({ ...p, estado: "", tipoTecho: "" }))}
          className={`rounded-xl border bg-white p-3.5 text-left shadow-sm transition hover:border-marino/40 dark:bg-[#121a2b] ${!f.estado && !f.tipoTecho ? "border-marino ring-1 ring-marino/20 dark:border-white/50" : "border-slate-200/80 dark:border-white/10"}`}
        >
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Total unidades</p>
          <p className="cifra mt-1 text-[22px] font-bold text-marino dark:text-white">{enriquecidas.length}</p>
        </button>

        <button
          type="button"
          onClick={() => setCampo("estado", f.estado === "Libre" ? "" : "Libre")}
          className={`rounded-xl border bg-white p-3.5 text-left shadow-sm transition hover:border-emerald-400/60 dark:bg-[#121a2b] ${f.estado === "Libre" ? "border-emerald-500 ring-1 ring-emerald-500/25" : "border-slate-200/80 dark:border-white/10"}`}
        >
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Libres para vender</p>
          <p className="cifra mt-1 text-[22px] font-bold text-emerald-600 dark:text-emerald-400">{nLibres}</p>
        </button>

        <button
          type="button"
          onClick={() => setCampo("tipoTecho", f.tipoTecho === "Sin techo" ? "" : "Sin techo")}
          className={`rounded-xl border bg-white p-3.5 text-left shadow-sm transition hover:border-sky-400/60 dark:bg-[#121a2b] ${f.tipoTecho === "Sin techo" ? "border-sky-500 ring-1 ring-sky-500/25" : "border-slate-200/80 dark:border-white/10"}`}
        >
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Con techo configurado</p>
          <p className="cifra mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-bold text-marino dark:text-white">{nConTecho}</span>
            <span className="text-[11.5px] text-slate-400">{enriquecidas.length - nConTecho} sin techo</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => setCampo("estado", f.estado === "Separada" ? "" : "Separada")}
          className={`rounded-xl border bg-white p-3.5 text-left shadow-sm transition hover:border-amber-400/60 dark:bg-[#121a2b] ${f.estado === "Separada" ? "border-amber-500 ring-1 ring-amber-500/25" : "border-slate-200/80 dark:border-white/10"}`}
        >
          <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400">Separadas / En tránsito</p>
          <p className="cifra mt-1 text-[22px] font-bold text-amber-600 dark:text-amber-400">{nOper}</p>
        </button>
      </div>

      {/* Barra superior limpia: Buscador + Columnas + Selector 3 vistas */}
      <div className="rounded-xl border border-slate-200/85 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-[#121a2b]">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            id="inv-buscar"
            value={f.q}
            maxLength={60}
            onChange={(v) => setCampo("q", v)}
            placeholder="Buscar por motor, chasis, SKU, placa, modelo, techo o accesorio…"
            className="min-w-[220px] flex-1"
          />

          {vista === "tabla" && (
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => { setMenuCols((v) => !v); setPopoverAbierto(""); }}
                data-btn-columnas
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-slate-700 transition hover:border-marino/40 hover:text-marino dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
              >
                <IconColumnas />
                <span>Columnas</span>
                <span className="cifra rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500 dark:bg-white/10 dark:text-slate-300">{colsVisiblesCount}/{columnasDisponibles.length}</span>
              </button>

              {menuCols && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-white/15 dark:bg-[#121a2b]">
                  <div className="mb-1.5 flex items-center justify-between px-2 py-1">
                    <span className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Mostrar columnas</span>
                    <button type="button" onClick={resetCols} className="text-[11.5px] font-semibold text-marino hover:underline dark:text-sky-300">Restablecer</button>
                  </div>
                  <div className="max-h-72 space-y-0.5 overflow-y-auto">
                    {columnasDisponibles.map((c) => (
                      <label key={c.id} className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[12.5px] text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5">
                        <span>{c.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(cols[c.id])}
                          onChange={() => toggleCol(c.id)}
                          className="h-4 w-4 rounded accent-marino"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/10 dark:bg-white/[0.04]" role="group" aria-label="Cambiar vista">
            {[
              { id: "tabla", label: "Tabla", icon: <IconLista /> },
              { id: "tarjetas", label: "Tarjetas", icon: <IconGrid /> },
              { id: "resumen", label: "Resumen", icon: <IconResumen /> },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => cambiarVista(v.id)}
                aria-pressed={vista === v.id}
                data-vista={v.id}
                className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold transition ${
                  vista === v.id
                    ? "bg-marino text-white shadow-sm dark:bg-white dark:text-marino"
                    : "text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {v.icon}
                <span className="hidden sm:inline">{v.label}</span>
              </button>
            ))}
          </div>
        </div>

        {(filtrosActivos.length > 0 || f.q) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.08]">
            <span className="cifra mr-1 text-[12px] text-slate-400">{lista.length} de {enriquecidas.length}:</span>
            {filtrosActivos.map((chip) => (
              <button
                key={chip.k}
                type="button"
                onClick={() => setCampo(chip.k, "")}
                className="inline-flex items-center gap-1.5 rounded-full bg-marino/10 px-2.5 py-0.5 text-[12px] font-semibold text-marino transition hover:bg-marino/20 dark:bg-sky-400/15 dark:text-sky-200"
              >
                <span>{chip.texto}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            <button type="button" onClick={limpiarTodo} className="ml-auto text-[12px] font-semibold text-acento hover:underline">
              Limpiar todo
            </button>
          </div>
        )}
      </div>

      {datos && lista.length === 0 ? (
        <Vacio
          titulo={filtrosActivos.length || f.q ? "Sin resultados" : "Sin unidades en inventario"}
          texto={filtrosActivos.length || f.q ? "Quita alguno de los filtros de cabecera para ver más unidades." : "Las unidades aparecen aquí al ingresar compras o facturas."}
        />
      ) : vista === "resumen" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-inventario-resumen>
          {resumenModelos.map((m) => {
            const minP = m.precios.length ? Math.min(...m.precios) : null;
            const maxP = m.precios.length ? Math.max(...m.precios) : null;
            return (
              <article key={m.nommod} className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/85 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121a2b]">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-[15.5px] font-bold text-marino dark:text-white">{m.nommod}</h2>
                      <p className="cifra text-[12.5px] text-slate-500 dark:text-slate-400">
                        {m.total} {m.total === 1 ? "unidad" : "unidades"}
                        {minP !== null ? ` · ${minP === maxP ? formatoPrecio(minP) : `${formatoPrecio(minP)} – ${formatoPrecio(maxP)}`}` : ""}
                      </p>
                    </div>
                    <span className="cifra shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[12px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      {m.libres} {m.libres === 1 ? "libre" : "libres"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(m.colores).map(([col, cant]) => (
                      <span key={col} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[12px] text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200">
                        <ColorUnidad color={col} />
                        <b className="cifra font-bold">{cant}</b>
                      </span>
                    ))}
                  </div>

                  <div className="space-y-1 border-t border-slate-100 pt-2.5 text-[12.5px] dark:border-white/[0.08]">
                    {Object.entries(m.ubicaciones).map(([ubi, cant]) => (
                      <div key={ubi} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                        <span className="truncate">{ubi}</span>
                        <b className="cifra ml-2 font-semibold text-marino dark:text-white">{cant}</b>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.08]">
                    {Object.entries(m.techos).map(([techo, cant]) => (
                      <span key={techo} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                        {techo}: <b className="cifra">{cant}</b>
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => { setCampo("modelo", m.nommod); cambiarVista("tabla"); }}
                  className={`${btnMini} w-full justify-center`}
                >
                  Ver unidades en tabla <IconFlecha />
                </button>
              </article>
            );
          })}
        </div>
      ) : vista === "tarjetas" ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-inventario-tarjetas>
            {visibles.map((u) => {
              const fotos = fotosMapa[String(u.coduni)] || [];
              return (
                <article
                  key={u.coduni}
                  data-unidad={u.coduni}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-sm transition hover:border-marino/35 hover:shadow-md dark:border-white/10 dark:bg-[#121a2b]"
                >
                  <GaleriaTarjetaUnidad
                    unidad={u}
                    fotos={fotos}
                    gestiona={gestiona}
                    onAbrir={() => setUnidadFotos(u)}
                    badges={(
                      <>
                        <PillComercial comercial={u.comercial} />
                        {u._precioNum !== null && (
                          <span className="cifra rounded-full bg-white/95 px-2.5 py-0.5 text-[12px] font-bold text-marino shadow-sm dark:bg-[#0f1830]/95 dark:text-white">
                            {formatoPrecio(u._precioNum)}
                          </span>
                        )}
                      </>
                    )}
                  />

                  <div className="flex flex-1 flex-col space-y-3 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <Link to={`/admin/inventario/${u.coduni}`} className="truncate text-[15.5px] font-bold text-marino hover:underline dark:text-white">
                          {u.nommod}
                        </Link>
                        <span className="text-[12.5px] text-slate-500 dark:text-slate-300"><ColorUnidad color={u.coluni} /></span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11.5px] text-slate-400">
                        M: {u.nummotuni || `#${u.coduni}`}{u.chauni ? ` · C: ${u.chauni}` : ""}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-[12px] dark:border-white/[0.08] dark:bg-white/[0.03]">
                      <div>
                        <p className="text-[10.5px] uppercase text-slate-400">Ubicación</p>
                        <p className="truncate font-semibold text-marino dark:text-white">{u._ubiNombre}</p>
                      </div>
                      <div>
                        <p className="text-[10.5px] uppercase text-slate-400">Tipo de techo</p>
                        <p className="truncate font-semibold text-marino dark:text-white">{u._tipoTecho}</p>
                      </div>
                      <div>
                        <p className="text-[10.5px] uppercase text-slate-400">Marca techo</p>
                        <p className="truncate font-semibold text-slate-700 dark:text-slate-200">{u._marcaTecho === "Sin marca" ? "—" : u._marcaTecho}</p>
                      </div>
                      <div>
                        <p className="text-[10.5px] uppercase text-slate-400">Color techo</p>
                        <p className="truncate font-semibold text-slate-700 dark:text-slate-200">
                          {u.colorTecho ? <ColorUnidad color={u.colorTecho} /> : "—"}
                        </p>
                      </div>
                    </div>

                    {u._tagsEquipo.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {u._tagsEquipo.map((tag) => (
                          <span key={tag} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-200">{tag}</span>
                        ))}
                      </div>
                    )}

                    <div className="mt-auto flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.08]">
                      {gestiona && (
                        <button type="button" onClick={() => abrirDrawer(u, "techo")} className="btn btn-primary flex-1 !py-1.5 text-[12.5px]">
                          <IconEditar /> Editar
                        </button>
                      )}
                      {gestiona && !u.movimiento_activo && (
                        <button type="button" className={btnMini} onClick={() => setModal({ tipo: u.ubicacion ? "traslado" : "inicial", u })}>
                          {u.ubicacion ? <><IconTraslado /> Trasladar</> : <><IconPin /> Ubicar</>}
                        </button>
                      )}
                      <Link className={btnMini} to={`/admin/inventario/${u.coduni}`}>
                        Ficha <IconFlecha />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {lista.length > POR_PAGINA && (
            <div className="mt-4 flex items-center justify-between text-[13px] text-slate-500">
              <span className="cifra">{lista.length} unidades · página {pagina} de {paginas}</span>
              <div className="flex gap-2">
                <button disabled={pagina === 1} className={btnMini} onClick={() => setPag(pagina - 1)}>Anterior</button>
                <button disabled={pagina === paginas} className={btnMini} onClick={() => setPag(pagina + 1)}>Siguiente</button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="overflow-visible rounded-xl border border-slate-200/85 bg-white shadow-sm dark:border-white/10 dark:bg-[#121a2b]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left" data-tabla-inventario-moderno>
                <thead>
                  <tr className="border-b border-slate-200/85 bg-slate-50/90 dark:border-white/10 dark:bg-white/[0.03]">
                    {cols.foto && (
                      <th className="w-[76px] whitespace-nowrap px-3.5 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Foto
                      </th>
                    )}
                    <CabeceraFiltro titulo={cols.series ? "Vehículo / Series" : "Vehículo"} id="modelo" abierto={popoverAbierto === "modelo"} onToggle={setPopoverAbierto} valor={f.modelo} opciones={opcionesModelo} onElegir={(v) => setCampo("modelo", v)} />
                    {cols.color && <CabeceraFiltro titulo="Color" id="color" abierto={popoverAbierto === "color"} onToggle={setPopoverAbierto} valor={f.color} opciones={opcionesColor} onElegir={(v) => setCampo("color", v)} />}
                    {cols.ubicacion && <CabeceraFiltro titulo="Ubicación" id="ubicacion" abierto={popoverAbierto === "ubicacion"} onToggle={setPopoverAbierto} valor={f.ubicacion.startsWith("id:") ? "" : f.ubicacion} opciones={opcionesUbicacion} onElegir={(v) => setCampo("ubicacion", v)} />}
                    {cols.tipoTecho && <CabeceraFiltro titulo="Tipo techo" id="tipoTecho" abierto={popoverAbierto === "tipoTecho"} onToggle={setPopoverAbierto} valor={f.tipoTecho} opciones={opcionesTipoTecho} onElegir={(v) => setCampo("tipoTecho", v)} />}
                    {cols.marcaTecho && <CabeceraFiltro titulo="Marca techo" id="marcaTecho" abierto={popoverAbierto === "marcaTecho"} onToggle={setPopoverAbierto} valor={f.marcaTecho} opciones={opcionesMarcaTecho} onElegir={(v) => setCampo("marcaTecho", v)} />}
                    {cols.colorTecho && <CabeceraFiltro titulo="Color techo" id="colorTecho" abierto={popoverAbierto === "colorTecho"} onToggle={setPopoverAbierto} valor={f.colorTecho} opciones={opcionesColorTecho} onElegir={(v) => setCampo("colorTecho", v)} />}
                    {cols.equipamiento && <CabeceraFiltro titulo="Equipamiento" id="equipamiento" abierto={popoverAbierto === "equipamiento"} onToggle={setPopoverAbierto} valor={f.equipamiento} opciones={opcionesEquipo} onElegir={(v) => setCampo("equipamiento", v)} />}
                    {cols.anios && <CabeceraFiltro titulo="Fab. / Mod." id="anios" abierto={popoverAbierto === "anios"} onToggle={setPopoverAbierto} valor={f.anios} opciones={opcionesAnios} onElegir={(v) => setCampo("anios", v)} />}
                    {cols.fechaCompra && <th className="whitespace-nowrap px-3.5 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Compra / Días</th>}
                    {cols.aro && <CabeceraFiltro titulo="Aro" id="aro" abierto={popoverAbierto === "aro"} onToggle={setPopoverAbierto} valor={f.aro} opciones={opcionesAro} onElegir={(v) => setCampo("aro", v)} />}
                    {cols.ventana && <CabeceraFiltro titulo="Ventana" id="ventana" abierto={popoverAbierto === "ventana"} onToggle={setPopoverAbierto} valor={f.ventana} opciones={opcionesVentana} onElegir={(v) => setCampo("ventana", v)} />}
                    {cols.condicion && <CabeceraFiltro titulo="Condición" id="condicion" abierto={popoverAbierto === "condicion"} onToggle={setPopoverAbierto} valor={f.condicion} opciones={opcionesCond} onElegir={(v) => setCampo("condicion", v)} />}
                    {cols.placa && <CabeceraFiltro titulo="Placa" id="placa" abierto={popoverAbierto === "placa"} onToggle={setPopoverAbierto} valor={f.placa} opciones={opcionesPlaca} onElegir={(v) => setCampo("placa", v)} />}
                    {cols.sku && <th className="whitespace-nowrap px-3.5 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">SKU Crosland</th>}
                    {cols.estado && <CabeceraFiltro titulo="Estado" id="estado" abierto={popoverAbierto === "estado"} onToggle={setPopoverAbierto} valor={f.estado} opciones={opcionesEstado} onElegir={(v) => setCampo("estado", v)} />}
                    {cols.precio && (
                      <CabeceraFiltro
                        titulo="Precio"
                        id="precio"
                        alinear="right"
                        abierto={popoverAbierto === "precio"}
                        onToggle={setPopoverAbierto}
                        valor={f.precioFiltro || f.ordenPrecio}
                        opciones={[
                          { valor: "editado", label: "Precio editado", n: enriquecidas.filter((u) => u._precioEditado).length },
                          { valor: "modelo", label: "Precio del modelo", n: enriquecidas.filter((u) => !u._precioEditado && u._precioNum !== null).length },
                        ]}
                        onElegir={(v) => setCampo("precioFiltro", v)}
                        extra={(
                          <div className="space-y-0.5">
                            <p className="px-2 py-0.5 text-[10.5px] font-bold uppercase text-slate-400">Ordenar</p>
                            <button type="button" onClick={() => { setCampo("ordenPrecio", f.ordenPrecio === "asc" ? "" : "asc"); setPopoverAbierto(""); }} className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] ${f.ordenPrecio === "asc" ? "bg-marino font-semibold text-white dark:bg-white dark:text-marino" : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"}`}>
                              <span>Menor a mayor</span>{f.ordenPrecio === "asc" && <span>✓</span>}
                            </button>
                            <button type="button" onClick={() => { setCampo("ordenPrecio", f.ordenPrecio === "desc" ? "" : "desc"); setPopoverAbierto(""); }} className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] ${f.ordenPrecio === "desc" ? "bg-marino font-semibold text-white dark:bg-white dark:text-marino" : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10"}`}>
                              <span>Mayor a menor</span>{f.ordenPrecio === "desc" && <span>✓</span>}
                            </button>
                          </div>
                        )}
                      />
                    )}
                    {puedeEditarPrecio && cols.margen && (
                      <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Costo / Margen
                      </th>
                    )}
                    <th className="whitespace-nowrap px-3.5 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px] dark:divide-white/[0.07]">
                  {visibles.map((u) => {
                    const fotos = fotosMapa[String(u.coduni)] || [];
                    return (
                      <tr key={u.coduni} className="align-middle transition hover:bg-slate-50/80 dark:hover:bg-white/[0.025]" data-unidad={u.coduni}>
                        {cols.foto && (
                          <td className="px-3.5 py-2.5">
                            <FotoPrincipalUnidad unidad={u} fotos={fotos} gestiona={gestiona} onAbrir={() => setUnidadFotos(u)} onEliminar={eliminarFotoRapida} />
                          </td>
                        )}

                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-col gap-0.5">
                            <Link to={`/admin/inventario/${u.coduni}`} className="font-semibold text-marino hover:underline dark:text-white">
                              {u.nommod}
                            </Link>
                            {cols.series && (
                              <div className="flex flex-wrap items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {u.nummotuni && (
                                  <button type="button" onClick={() => copiar("Motor", u.nummotuni)} title="Copiar N° de motor" className="rounded border border-slate-200/80 bg-slate-50 px-1.5 py-0.2 hover:border-marino/40 hover:text-marino dark:border-white/10 dark:bg-white/[0.04] dark:hover:text-white">
                                    M: {u.nummotuni}
                                  </button>
                                )}
                                {u.chauni && (
                                  <button type="button" onClick={() => copiar("Chasis", u.chauni)} title="Copiar N° de chasis" className="rounded border border-slate-200/80 bg-slate-50 px-1.5 py-0.2 hover:border-marino/40 hover:text-marino dark:border-white/10 dark:bg-white/[0.04] dark:hover:text-white">
                                    C: {u.chauni}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {cols.color && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-[12.5px] text-slate-700 dark:text-slate-200">
                            <ColorUnidad color={u.coluni} />
                          </td>
                        )}

                        {cols.ubicacion && (
                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            <TextoUbicacion unidad={u} />
                          </td>
                        )}

                        {cols.tipoTecho && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-medium text-slate-700 dark:text-slate-200">
                            {gestiona ? (
                              <button type="button" onClick={() => abrirDrawer(u, "techo")} title="Editar techo" className={`text-left hover:underline ${u._tipoTecho === "Sin techo" ? "font-normal text-slate-400" : ""}`}>
                                {u._tipoTecho}
                              </button>
                            ) : (
                              <span className={u._tipoTecho === "Sin techo" ? "font-normal text-slate-400" : ""}>{u._tipoTecho}</span>
                            )}
                          </td>
                        )}

                        {cols.marcaTecho && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-[12.5px] text-slate-600 dark:text-slate-300">
                            {gestiona ? (
                              <button type="button" onClick={() => abrirDrawer(u, "techo")} title="Editar marca de techo" className="text-left hover:underline">
                                {u._marcaTecho === "Sin marca" ? <span className="text-slate-300 dark:text-white/25">—</span> : u._marcaTecho}
                              </button>
                            ) : (
                              u._marcaTecho === "Sin marca" ? <span className="text-slate-300 dark:text-white/25">—</span> : u._marcaTecho
                            )}
                          </td>
                        )}

                        {cols.colorTecho && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-[12.5px] text-slate-700 dark:text-slate-200">
                            {gestiona ? (
                              <button type="button" onClick={() => abrirDrawer(u, "techo")} title="Editar color de techo" className="text-left hover:underline">
                                {u.colorTecho ? <ColorUnidad color={u.colorTecho} /> : <span className="text-slate-300 dark:text-white/25">—</span>}
                              </button>
                            ) : (
                              u.colorTecho ? <ColorUnidad color={u.colorTecho} /> : <span className="text-slate-300 dark:text-white/25">—</span>
                            )}
                          </td>
                        )}

                        {cols.equipamiento && (
                          <td className="px-3.5 py-2.5">
                            {u._tagsEquipo.length > 0 ? (
                              <button type="button" onClick={() => gestiona && abrirDrawer(u, "equipo")} className="flex flex-wrap gap-1 text-left">
                                {u._tagsEquipo.map((tag) => (
                                  <span key={tag} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">{tag}</span>
                                ))}
                              </button>
                            ) : (
                              <button type="button" onClick={() => gestiona && abrirDrawer(u, "equipo")} className="text-[12px] text-slate-300 hover:text-marino dark:text-white/25 dark:hover:text-white">
                                —
                              </button>
                            )}
                          </td>
                        )}

                        {cols.anios && (
                          <td className="cifra whitespace-nowrap px-3.5 py-2.5 text-[12.5px] text-slate-700 dark:text-slate-200">
                            {u._aniosTxt === "Sin año" ? <span className="text-slate-300 dark:text-white/25">—</span> : u._aniosTxt}
                          </td>
                        )}

                        {cols.fechaCompra && (
                          <td className="cifra whitespace-nowrap px-3.5 py-2.5 text-[12px]">
                            {u.fechaCompra ? (
                              <div>
                                <div className="font-medium text-slate-700 dark:text-slate-200">{String(u.fechaCompra).slice(0, 10)}</div>
                                {u._diasStock !== null && <div className="text-[11px] text-slate-400">{u._diasStock} d en stock</div>}
                              </div>
                            ) : <span className="text-slate-300 dark:text-white/25">—</span>}
                          </td>
                        )}

                        {cols.aro && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-[12.5px] text-slate-700 dark:text-slate-200">
                            {u._aroTxt === "Sin dato" ? <span className="text-slate-300 dark:text-white/25">—</span> : u._aroTxt}
                          </td>
                        )}

                        {cols.ventana && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-[12px] text-slate-700 dark:text-slate-200">
                            {u.tipoVentana || <span className="text-slate-300 dark:text-white/25">—</span>}
                          </td>
                        )}

                        {cols.condicion && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-[12px] text-slate-700 dark:text-slate-200">
                            {u.condicionFisica || <span className="text-slate-300 dark:text-white/25">—</span>}
                          </td>
                        )}

                        {cols.placa && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-[12px]">
                            {u._placaEstado === "Con tarjeta/placa" ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                {u.placa || "Con tarjeta/placa"}
                              </span>
                            ) : (
                              <span className="text-slate-400">Sin iniciar</span>
                            )}
                          </td>
                        )}

                        {cols.sku && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11.5px] text-slate-600 dark:text-slate-300">
                            {u.sku || <span className="text-slate-300 dark:text-white/25">—</span>}
                          </td>
                        )}

                        {cols.estado && (
                          <td className="whitespace-nowrap px-3.5 py-2.5">
                            <PillComercial comercial={u.comercial} />
                          </td>
                        )}

                        {cols.precio && (
                          <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                            <div className="cifra font-bold text-marino dark:text-white">{formatoPrecio(u._precioNum)}</div>
                            {Number(u.precioTecho) > 0 ? (
                              <div className="cifra text-[10.5px] text-slate-400">
                                Base {formatoPrecio(u.precioBase)} + T. {formatoPrecio(u.precioTecho)}
                              </div>
                            ) : u._precioEditado ? (
                              <span className="inline-block rounded bg-sky-100 px-1.5 py-0.2 text-[10px] font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">Editado</span>
                            ) : null}
                          </td>
                        )}

                        {puedeEditarPrecio && cols.margen && (
                          <td className="cifra whitespace-nowrap px-3.5 py-2.5 text-right text-[12px]">
                            {u._costoTotal !== null ? (
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">C: {formatoPrecio(u._costoTotal)}</div>
                                {u._margen !== null && (
                                  <div className={`font-bold ${u._margen >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-acento"}`}>
                                    +{formatoPrecio(u._margen)}
                                  </div>
                                )}
                              </div>
                            ) : <span className="text-slate-300 dark:text-white/25">—</span>}
                          </td>
                        )}

                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {gestiona && (
                              <button
                                type="button"
                                onClick={() => abrirDrawer(u, "techo")}
                                title="Editar techo, equipamiento, fábrica o precio"
                                className="inline-flex items-center gap-1 rounded-lg bg-marino px-2.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-marino-700 dark:bg-white dark:text-marino dark:hover:bg-slate-200"
                              >
                                <IconEditar /> Editar
                              </button>
                            )}
                            {gestiona && !u.movimiento_activo && (
                              <button
                                type="button"
                                className={btnMini}
                                onClick={() => setModal({ tipo: u.ubicacion ? "traslado" : "inicial", u })}
                                title={u.ubicacion ? "Trasladar unidad" : "Asignar ubicación"}
                              >
                                {u.ubicacion ? <IconTraslado /> : <IconPin />}
                              </button>
                            )}
                            <Link className={btnMini} to={`/admin/inventario/${u.coduni}`} title="Abrir ficha completa">
                              <IconFlecha />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {lista.length > POR_PAGINA && (
            <div className="flex items-center justify-between text-[13px] text-slate-500">
              <span className="cifra">{lista.length} unidades · página {pagina} de {paginas}</span>
              <div className="flex gap-2">
                <button disabled={pagina === 1} className={btnMini} onClick={() => setPag(pagina - 1)}>Anterior</button>
                <button disabled={pagina === paginas} className={btnMini} onClick={() => setPag(pagina + 1)}>Siguiente</button>
              </div>
            </div>
          )}
        </>
      )}

      <DrawerEditarUnidad
        unidad={unidadDrawerActual}
        fotos={unidadDrawerActual ? (fotosMapa[String(unidadDrawerActual.coduni)] || []) : []}
        todasUnidades={enriquecidas}
        fotosMapa={fotosMapa}
        gestiona={gestiona}
        puedeEditarPrecio={puedeEditarPrecio}
        tabInicial={drawerState.tab}
        onClose={cerrarDrawer}
        onGuardado={recargar}
        onAbrirFotos={(u) => setUnidadFotos(u)}
        onAbrirTraslado={(u) => setModal({ tipo: u.ubicacion ? "traslado" : "inicial", u })}
      />

      <ModalTrasladoCentral abierto={modal?.tipo === "traslado"} unidad={modal?.u} ubicaciones={ubicaciones} onClose={() => setModal(null)} onHecho={recargar} onConflicto={recargar} />
      <ModalUbicacionInicial unidad={modal?.tipo === "inicial" ? modal.u : null} ubicaciones={ubicaciones} onClose={() => setModal(null)} onHecho={recargar} onConflicto={recargar} />
      <FotosUnidadModal
        unidad={unidadFotos}
        fotos={unidadFotos ? (fotosMapa[String(unidadFotos.coduni)] || []) : []}
        faltaSql={faltaSqlFotos}
        gestiona={gestiona}
        onClose={() => setUnidadFotos(null)}
        onCambio={cargarFotos}
      />
    </div>
  );
}
