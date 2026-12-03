// Resumen del panel operativo (HU-028 / EMT-33 · HU-029 / EMT-34)
// Con la base conectada muestra solo cifras reales de Supabase/API con filtro de periodo (mes actual, últimos 30 días, histórico o rango).
import { useEffect, useMemo, useState } from "react";
import { Link } from "../../components/dashboard/LinkPanel";
import { useApp } from "../../store/appStore.jsx";
import { useAuth } from "../../context/AuthContext";
import { formatoSoles, SEDES_ATENCION } from "../../data/mockData";
import { AyudaTooltip, Card, Stat } from "../../components/ui";
import { BarChart, LineChart, Donut, RankingBarras } from "../../components/charts";
import { estadoVisible } from "../../servicios/separaciones";
import MotoIllustration from "../../components/MotoIllustration";
import { MODO_REAL } from "../../lib/config";
import * as api from "../../lib/api";
import * as V from "../../servicios/ventaCentral";
import { inventarioApi, leadsCentralApi, useConsultaCentral } from "../../servicios/central";
import { BarraActualizacion, sinApi } from "../../components/dashboard/Central";
import AnalisisOrigenLeads from "../../components/dashboard/AnalisisOrigenLeads";
import { analizarLeadsPorOrigen } from "../../lib/origenLeads";
import { ZONA_LIMA, diaLima, formatoDia, hoyLocal, mesLocal } from "../../lib/validar";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const PERIODOS = [
  { id: "mes", label: "Mes actual" },
  { id: "30d", label: "Últimos 30 días" },
  { id: "historico", label: "Histórico" },
  { id: "rango", label: "Personalizado" },
];

function ultimosMeses(n) {
  const [y, m] = mesLocal().split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return { clave: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, etiqueta: MESES[d.getUTCMonth()] };
  });
}

function haceDias(n) {
  const [y, m, d] = hoyLocal().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - n));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function fechaDesdePeriodo(periodo) {
  if (periodo === "mes") return `${mesLocal()}-01`;
  if (periodo === "30d") return haceDias(29);
  return "";
}

async function ventasTodasApi() {
  const primera = await V.ventasApi({ limite: 100, offset: 0 });
  const items = [...(primera.items || [])];
  const total = Number(primera.total || items.length);
  for (let off = items.length; off < total && off < 1000; off += 100) {
    const sig = await V.ventasApi({ limite: 100, offset: off });
    if (!sig.items?.length) break;
    items.push(...sig.items);
  }
  return { items, total };
}

// ---------------------------------------------------------------------------------------------
// Bienvenida con fecha y accesos rápidos según rol
// ---------------------------------------------------------------------------------------------
function Bienvenida({ children }) {
  const { user, puedeVer } = useAuth();
  const accesos = [
    ["leads", "/admin/leads", "Leads"],
    ["ventas", "/admin/ventas", "Ventas"],
    ["ventas", "/admin/pedidos", "Pedidos"],
    ["disponibilidad", "/admin/disponibilidad", "Disponibilidad"],
    ["compras", "/admin/compras", "Compras"],
  ].filter(([sec]) => puedeVer(sec));

  return (
    <section className="relative mb-6 overflow-hidden rounded-2xl bg-marino px-6 py-6 text-white shadow-card sm:px-8" data-bienvenida>
      <div className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-acento/25 blur-3xl" aria-hidden="true" />
      <MotoIllustration className="pointer-events-none absolute -bottom-5 right-8 hidden h-36 w-auto text-white/[0.12] md:block" />
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-[13px] text-white/60 first-letter:uppercase">{formatoDia(hoyLocal(), { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="mt-1 font-display text-[2.2rem] font-bold leading-none tracking-tight sm:text-[2.6rem]">{`Hola, ${String(user.nombre).split(" ")[0]}`}</h1>
          
        </div>
        <div className="flex flex-wrap gap-2">
          {accesos.map(([, to, t]) => (
            <Link key={to} to={to} className="rounded-lg bg-white/10 px-3.5 py-2 text-[13.5px] font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20">{t}</Link>
          ))}
          {children}
        </div>
      </div>
    </section>
  );
}

export default function Resumen() {
  return MODO_REAL ? <ResumenCentral /> : <ResumenEjemplo />;
}

// ---------------------------------------------------------------------------------------------
// Vista de ejemplo (sin base): indicadores comerciales locales
// ---------------------------------------------------------------------------------------------
function ResumenEjemplo() {
  const { puedeVer } = useAuth();
  const { ventas, leads, unidades, seguimientos, modelos, ubicaciones, equipo, metas, actividad, publicos = [], movimientos = [], separaciones = [] } = useApp();
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [sede, setSede] = useState("Todas");
  const [metrica, setMetrica] = useState("cantidad");

  const en = (f) => (!desde || f >= desde) && (!hasta || f <= hasta);
  const Vlist = useMemo(() => ventas.filter((v) => v.estado !== "Cancelada" && en(v.fecha) && (sede === "Todas" || v.sede === sede)), [ventas, desde, hasta, sede]); // eslint-disable-line react-hooks/exhaustive-deps
  const L = useMemo(() => leads.filter((l) => en(l.fecha) && (sede === "Todas" || l.sede === sede)), [leads, desde, hasta, sede]); // eslint-disable-line react-hooks/exhaustive-deps

  const mes = mesLocal();
  const ventasMes = ventas.filter((v) => v.estado !== "Cancelada" && v.fecha.startsWith(mes) && (sede === "Todas" || v.sede === sede));
  const metaMes = metas.filter((m) => m.mes === mes && (sede === "Todas" || m.sede === sede)).reduce((a, b) => a + b.metaUnidades, 0);
  const monto = Vlist.reduce((a, b) => a + b.monto, 0);
  const sinAtender = L.filter((l) => l.estado === "Nuevo").length;
  const hoy = hoyLocal();
  const hoySeg = seguimientos.filter((s) => !s.hecho && s.proximo && s.proximo <= hoy).length;
  const movTransito = movimientos.filter((m) => m.estado === "En tránsito").length;
  const sepActivas = separaciones.filter((s) => estadoVisible(s, hoy) === "Activa").length;
  const sepVencidas = separaciones.filter((s) => estadoVisible(s, hoy) === "Vencida").length;

  const porMes = useMemo(() => ultimosMeses(6).map((m) => {
    const vm = ventas.filter((v) => v.estado !== "Cancelada" && v.fecha.startsWith(m.clave) && (sede === "Todas" || v.sede === sede));
    const lm = leads.filter((l) => l.fecha.startsWith(m.clave) && (sede === "Todas" || l.sede === sede));
    return { etiqueta: m.etiqueta, cantidad: vm.length, monto: vm.reduce((a, b) => a + b.monto, 0), leads: lm.length };
  }), [ventas, leads, sede]);

  const ventasModelo = useMemo(() => {
    const map = {};
    Vlist.forEach((v) => { const n = modelos.find((m) => m.id === v.modelo)?.nombre || v.modelo; map[n] = (map[n] || 0) + 1; });
    return Object.entries(map).map(([k, v]) => ({ id: k, etiqueta: k, v })).sort((a, b) => b.v - a.v);
  }, [Vlist, modelos]);

  const embudo = ["Nuevo", "Contactado", "En seguimiento", "Cotizado", "Convertido"].map((e) => ({ etiqueta: e, v: L.filter((l) => l.estado === e).length }));
  const analisisOrigen = useMemo(() => analizarLeadsPorOrigen(L, { ventas: Vlist }), [L, Vlist]);
  const consultados = Object.entries(L.reduce((a, l) => { const n = modelos.find((m) => m.id === l.modelo)?.nombre || l.modelo; return { ...a, [n]: (a[n] || 0) + 1 }; }, {})).map(([etiqueta, v]) => ({ etiqueta, v })).sort((a, b) => b.v - a.v).slice(0, 6);
  const disponibles = unidades.filter((u) => u.disponibilidad === "Disponible").length;
  const inventarioPorUbic = Object.entries(unidades.filter((u) => u.disponibilidad !== "Vendida").reduce((a, u) => ({ ...a, [u.ubicacion]: (a[u.ubicacion] || 0) + 1 }), {})).map(([k, v]) => ({ id: k, etiqueta: k, v }));

  const lista = [
    ["Modelos publicados en la web", publicos.length > 0, "/admin/modelos"],
    ["Sedes y teléfonos completos", ubicaciones.filter((u) => u.tipo === "Sede" && u.activo).length >= 3, "/admin/ubicaciones"],
    ["Equipo comercial activo", equipo.filter((e) => e.activo).length >= 3, "/admin/equipo"],
    ["Meta del mes definida", metaMes > 0, "/admin/metas"],
  ];

  return (
    <div>
      <Bienvenida>
        {import.meta.env.VITE_ROUTER !== "memory" && <button className="rounded-lg px-3.5 py-2 text-[13.5px] font-semibold text-white/80 ring-1 ring-white/25 transition hover:bg-white/10" onClick={() => window.print()}>Imprimir</button>}
      </Bienvenida>

      <Card className="mb-6">
        <div className="flex flex-wrap items-end gap-3">
          <div><label className="field-label" htmlFor="f-desde">Desde</label><input id="f-desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="field-input" /></div>
          <div><label className="field-label" htmlFor="f-hasta">Hasta</label><input id="f-hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="field-input" /></div>
          <div><label className="field-label" htmlFor="f-sede">Sede</label><select id="f-sede" value={sede} onChange={(e) => setSede(e.target.value)} className="field-input"><option>Todas</option>{SEDES_ATENCION.map((s) => <option key={s}>{s}</option>)}</select></div>
          {(desde || hasta || sede !== "Todas") && <button className="btn btn-secondary !py-2.5" onClick={() => { setDesde(""); setHasta(""); setSede("Todas"); }}>Limpiar</button>}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat etiqueta="Ventas del periodo" valor={Vlist.length} nota={formatoSoles(monto)} />
        <Stat etiqueta="Cumplimiento mes" valor={metaMes ? `${Math.round((ventasMes.length / metaMes) * 100)}%` : "—"} nota={`${ventasMes.length} de ${metaMes} uds.`} tono="verde" />
        <Stat etiqueta="Leads recibidos" valor={L.length} nota={`${L.filter((l) => l.estado === "Convertido").length} convertidos`} />
        <Stat etiqueta="Leads sin atender" valor={sinAtender} tono={sinAtender > 2 ? "rojo" : "ambar"} nota={`${hoySeg} seguimientos hoy`} />
        <Stat etiqueta="Disponibles" valor={disponibles} nota={sepActivas ? `${sepActivas} separadas${sepVencidas ? ` · ${sepVencidas} vencidas` : ""}` : `De ${unidades.length} en stock`} />
        <Stat etiqueta={movTransito ? "En tránsito" : "Modelos en web"} valor={movTransito || publicos.length} tono={movTransito ? "ambar" : "marino"} nota={movTransito ? "Por confirmar llegada" : "Publicados"} />
      </div>

      {puedeVer("metas") && (
        <div className="mt-6 grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-marino dark:text-white">Ventas por mes</h2>
              <div className="flex rounded-lg bg-slate-100 p-0.5 text-[12.5px] dark:bg-white/10">
                {[["cantidad", "Unidades"], ["monto", "Monto"]].map(([k, l]) => (
                  <button key={k} onClick={() => setMetrica(k)} className={`rounded-md px-3 py-1 font-semibold ${metrica === k ? "bg-white text-marino shadow dark:bg-marino-700 dark:text-white" : "text-slate-500"}`}>{l}</button>
                ))}
              </div>
            </div>
            <BarChart datos={porMes} series={[{ clave: metrica, nombre: metrica === "monto" ? "Monto" : "Unidades" }]} formato={metrica === "monto" ? formatoSoles : (v) => v} />
          </Card>
          <Card>
            <h2 className="mb-3 font-bold text-marino dark:text-white">Ventas por modelo</h2>
            {ventasModelo.length ? <Donut datos={ventasModelo} tam={170} /> : <p className="py-8 text-center text-slate-400">Sin ventas en este periodo.</p>}
          </Card>
          <Card>
            <h2 className="mb-3 font-bold text-marino dark:text-white">Leads por mes</h2>
            <LineChart ancho={380} alto={230} datos={porMes.map((m) => ({ etiqueta: m.etiqueta, v: m.leads }))} />
          </Card>
          <Card>
            <h2 className="mb-3 font-bold text-marino dark:text-white">Embudo de leads</h2>
            <BarChart datos={embudo.map((e) => ({ etiqueta: e.etiqueta.slice(0, 9), v: e.v }))} series={[{ clave: "v", nombre: "Leads" }]} ancho={380} alto={230} />
          </Card>
          <Card>
            <div className="mb-3 flex items-center justify-between"><h2 className="font-bold text-marino dark:text-white">Modelos más consultados</h2><Link to="/admin/leads" className="text-[12.5px] font-semibold text-marino-700 hover:underline dark:text-white/70">Ver leads →</Link></div>
            <RankingBarras datos={consultados} />
          </Card>
          <AnalisisOrigenLeads
            analisis={analisisOrigen}
            etiquetaPeriodo={desde || hasta ? `${desde || "Inicio"} a ${hasta || "Hoy"}` : "Periodo seleccionado"}
            className="xl:col-span-2"
          />
          <Card>
            <h2 className="mb-3 font-bold text-marino dark:text-white">Inventario por ubicación</h2>
            <Donut datos={inventarioPorUbic} tam={160} />
          </Card>
          <Card>
            <h2 className="mb-3 font-bold text-marino dark:text-white">Puesta en marcha comercial</h2>
            <ul className="space-y-2.5">
              {lista.map(([t, ok, to]) => (
                <li key={t}><Link to={to} className="flex items-center gap-3 rounded-lg p-1.5 text-[14px] hover:bg-slate-50 dark:hover:bg-white/5">
                  <span className={`grid h-6 w-6 place-items-center rounded-full text-[12px] font-bold ${ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{ok ? "✓" : "!"}</span>{t}
                </Link></li>
              ))}
            </ul>
          </Card>
          <Card className="xl:col-span-3">
            <h2 className="mb-3 font-bold text-marino dark:text-white">Actividad reciente</h2>
            {actividad.length === 0 ? <p className="text-[13.5px] text-slate-400">Aún no hay movimientos registrados.</p> : (
              <ul className="divide-y divide-slate-100 text-[13.5px] dark:divide-white/10">
                {actividad.slice(0, 8).map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{a.detalle}</span><span className="text-slate-400">{new Date(a.fecha).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: ZONA_LIMA })} · {a.quien}</span></li>)}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Vista conectada a Supabase / API real (HU-028 / EMT-33)
// ---------------------------------------------------------------------------------------------
const ABIERTOS = ["Nuevo", "Contactado", "En seguimiento"];
const cuentaPor = (lista, fn) => Object.entries(lista.reduce((o, x) => { const k = fn(x) || "Sin dato"; o[k] = (o[k] || 0) + 1; return o; }, {}))
  .map(([k, v]) => ({ id: k, etiqueta: k, v })).sort((a, b) => b.v - a.v);
const SinDatos = ({ texto = "Sin datos en este periodo." }) => <p className="py-8 text-center text-[13.5px] text-slate-400">{texto}</p>;

function ResumenCentral() {
  const { puedeVer, puede } = useAuth();
  const { publicos = [], catalogo } = useApp();
  const [periodo, setPeriodo] = useState("mes");
  const [rangoDesde, setRangoDesde] = useState(() => `${mesLocal()}-01`);
  const [rangoHasta, setRangoHasta] = useState(() => hoyLocal());

  const verMotos = puedeVer("inventario") || puedeVer("disponibilidad");
  const verLeads = puedeVer("leads");
  const verVentas = puedeVer("ventas");
  const verCompras = puede("compras.registrar") && puedeVer("compras");
  const analizaOrigen = verLeads && puede("leads.asignar");

  const inventario = useConsultaCentral(() => inventarioApi(), [], { activo: verMotos, clave: "inventario::" });
  const leadsC = useConsultaCentral(() => leadsCentralApi({ limite: 200 }), [], { activo: verLeads, clave: "leads" });
  const ventasC = useConsultaCentral(() => ventasTodasApi(), [], { activo: verVentas, clave: "ventas-resumen" });

  const [compras, setCompras] = useState(null);
  useEffect(() => {
    if (!verCompras) return;
    api.listarCompras(100, 0).then((r) => setCompras(r.data || [])).catch(() => setCompras(null));
  }, [verCompras]);

  const desde = useMemo(() => (periodo === "rango" ? rangoDesde : fechaDesdePeriodo(periodo)), [periodo, rangoDesde]);
  const hasta = useMemo(() => (periodo === "rango" ? rangoHasta : ""), [periodo, rangoHasta]);
  const etiquetaPeriodo = useMemo(() => {
    if (periodo === "rango") {
      if (rangoDesde && rangoHasta) return `${rangoDesde} a ${rangoHasta}`;
      if (rangoDesde) return `Desde ${rangoDesde}`;
      if (rangoHasta) return `Hasta ${rangoHasta}`;
      return "Rango personalizado";
    }
    return PERIODOS.find((p) => p.id === periodo)?.label || "Mes actual";
  }, [periodo, rangoDesde, rangoHasta]);

  // Inventario (estado vigente en tiempo real)
  const unidades = inventario.data?.unidades || [];
  const libres = unidades.filter((u) => u.comercial === "Libre");
  const transito = unidades.filter((u) => u.movimiento_activo?.estado === "En transito");
  const listas = unidades.filter((u) => u.preparacion?.lista_para_entrega);
  const sinUbicacion = unidades.filter((u) => !u.ubicacion);
  const porUbicacion = cuentaPor(unidades, (u) => (u.movimiento_activo?.estado === "En transito" ? "En tránsito" : u.ubicacion?.nomubi || "Sin ubicación"));
  const libresPorModelo = cuentaPor(libres, (u) => u.nommod).slice(0, 6);

  // Leads filtrados por periodo (fecha de registro en zona horaria Lima)
  const todosLeads = leadsC.data?.leads || [];
  const leadsPeriodo = useMemo(
    () => todosLeads.filter((l) => {
      if (!desde && !hasta) return true;
      const d = diaLima(l.fecreglea);
      if (!d) return false;
      if (desde && d < desde) return false;
      if (hasta && d > hasta) return false;
      return true;
    }),
    [todosLeads, desde, hasta],
  );
  const leadsAbiertos = leadsPeriodo.filter((l) => ABIERTOS.includes(l.estlea));
  const leadsSinAsignar = leadsAbiertos.filter((l) => !l.responsable);
  const leadsPorEstado = ["Nuevo", "Contactado", "En seguimiento", "Cerrado", "Convertido"].map((e) => ({
    etiqueta: e.replace("En seguimiento", "Seguim."),
    v: leadsPeriodo.filter((l) => l.estlea === e).length,
  }));

  // Ventas vigentes (excluyendo canceladas) filtradas por periodo
  const todasVentas = ventasC.data?.items || [];
  const ventasVigentesTodas = useMemo(() => todasVentas.filter((v) => v.estado !== "Cancelada"), [todasVentas]);
  const ventasPeriodo = useMemo(() => {
    return ventasVigentesTodas.filter((v) => {
      if (!desde && !hasta) return true;
      const d = String(v.fecha || "").slice(0, 10) || diaLima(v.creado);
      if (!d) return false;
      if (desde && d < desde) return false;
      if (hasta && d > hasta) return false;
      return true;
    });
  }, [ventasVigentesTodas, desde, hasta]);
  const montoVentasPeriodo = useMemo(() => ventasPeriodo.reduce((acc, v) => acc + Number(v.total || 0), 0), [ventasPeriodo]);
  const ventasPorModelo = useMemo(
    () => cuentaPor(ventasPeriodo, (v) => v.modelo?.nombre || v.unidad?.nommod || (typeof v.modelo === "string" ? v.modelo : "") || "Sin modelo").slice(0, 6),
    [ventasPeriodo],
  );

  // HU-029: Análisis consolidado por origen homologado (Web unificado, distribución y conversión a venta vigente)
  const analisisOrigen = useMemo(
    () => analizarLeadsPorOrigen(leadsPeriodo, { ventas: ventasVigentesTodas, diaDe: diaLima }),
    [leadsPeriodo, ventasVigentesTodas],
  );

  // Compras pendientes (filtrables si tienen fecha, excluyendo canceladas)
  const comprasPendientes = useMemo(() => {
    if (!Array.isArray(compras)) return null;
    return compras.filter((c) => c.estcom !== "Cancelada");
  }, [compras]);

  const hayInventario = Boolean(inventario.data);
  const hayLeads = Boolean(leadsC.data);
  const hayVentas = Boolean(ventasC.data);

  const motosOk = verMotos && !sinApi(inventario);
  const leadsOk = verLeads && !sinApi(leadsC);
  const ventasOk = verVentas && !sinApi(ventasC);
  const valor = (hay, n) => (hay ? n : "—");
  const consultaActiva = inventario.data ? inventario : leadsC.data ? leadsC : ventasC;

  const pendientesHoy = [
    motosOk && ["En tránsito por confirmar", transito.length, "/admin/movimientos"],
    motosOk && ["Sin ubicación registrada", sinUbicacion.length, "/admin/movimientos"],
    motosOk && ["Listas para entregar", listas.length, "/admin/preparacion"],
    leadsOk && ["Leads sin asignar", leadsSinAsignar.length, "/admin/leads"],
    verCompras && comprasPendientes && ["Compras sin factura", comprasPendientes.length, "/admin/compras"],
  ].filter(Boolean);

  return (
    <div data-resumen-central>
      <Bienvenida />

      {/* Barra de filtro de periodo + actualización */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-white/10 dark:bg-[#121a2b]" role="group" aria-label="Filtro de periodo" data-filtro-periodo>
            {PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={periodo === p.id}
                onClick={() => setPeriodo(p.id)}
                className={`rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition ${
                  periodo === p.id
                    ? "bg-marino text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {periodo === "rango" && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[12.5px] shadow-sm dark:border-white/10 dark:bg-[#121a2b]" data-rango-periodo>
              <label className="text-slate-500 dark:text-slate-400" htmlFor="resumen-desde">Desde</label>
              <input id="resumen-desde" type="date" value={rangoDesde} max={rangoHasta || hoyLocal()} onChange={(e) => setRangoDesde(e.target.value)} className="rounded-md border border-slate-200 bg-transparent px-2 py-1 text-[12.5px] text-marino dark:border-white/15 dark:text-white" />
              <label className="text-slate-500 dark:text-slate-400" htmlFor="resumen-hasta">Hasta</label>
              <input id="resumen-hasta" type="date" value={rangoHasta} min={rangoDesde || undefined} max={hoyLocal()} onChange={(e) => setRangoHasta(e.target.value)} className="rounded-md border border-slate-200 bg-transparent px-2 py-1 text-[12.5px] text-marino dark:border-white/15 dark:text-white" />
            </div>
          )}
          <AyudaTooltip texto="El filtro de periodo aplica a Ventas y Leads (incluyendo el análisis homologado por origen). El inventario y compras pendientes muestran el estado operativo vigente." />
        </div>
        {(inventario.data || leadsC.data || ventasC.data) && <BarraActualizacion consulta={consultaActiva} />}
      </div>

      {/* Indicadores reales consolidados */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6" data-resumen-real>
        {motosOk && (
          <Stat
            etiqueta="Inventario"
            valor={valor(hayInventario, unidades.length)}
            nota={hayInventario ? `${libres.length} libres para venta` : "Cargando…"}
          />
        )}
        {motosOk && (
          <Stat
            etiqueta="En tránsito"
            valor={valor(hayInventario, transito.length)}
            tono={transito.length ? "ambar" : "marino"}
            nota="En traslado"
          />
        )}
        {motosOk && (
          <Stat
            etiqueta="Listas entrega"
            valor={valor(hayInventario, listas.length)}
            tono="verde"
            nota="Armadas"
          />
        )}
        {ventasOk && (
          <Stat
            etiqueta="Ventas vigentes"
            valor={valor(hayVentas, ventasPeriodo.length)}
            tono="verde"
            nota={hayVentas ? `${formatoSoles(montoVentasPeriodo)} · ${etiquetaPeriodo}` : "Cargando…"}
          />
        )}
        {leadsOk && (
          <Stat
            etiqueta="Leads abiertos"
            valor={valor(hayLeads, leadsAbiertos.length)}
            tono={leadsSinAsignar.length ? "ambar" : "marino"}
            nota={hayLeads ? `${leadsSinAsignar.length} sin asignar · ${leadsPeriodo.length} en periodo` : "Cargando…"}
          />
        )}
        {comprasPendientes && (
          <Stat
            etiqueta="Compras pendientes"
            valor={comprasPendientes.length}
            tono={comprasPendientes.length ? "ambar" : "marino"}
            nota="Sin factura"
          />
        )}
        {!ventasOk && (
          <Stat
            etiqueta="Modelos web"
            valor={valor(catalogo?.estado === "listo", publicos.length)}
            nota={catalogo?.estado === "error" ? "Error de catálogo" : "Publicados"}
          />
        )}
        {motosOk && hayInventario && sinUbicacion.length > 0 && (
          <Stat
            etiqueta="Sin ubicación"
            valor={sinUbicacion.length}
            tono="rojo"
            nota="Con observación"
          />
        )}
      </div>

      {/* Gráficos con datos reales */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        {ventasOk && (
          <Card>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-bold text-marino dark:text-white">Ventas por modelo</h2>
              <Link to="/admin/ventas" className="text-[12.5px] font-semibold text-marino-700 hover:underline dark:text-white/70">Ver ventas</Link>
            </div>
            {ventasPorModelo.length ? <Donut datos={ventasPorModelo} tam={165} /> : <SinDatos texto={`Sin ventas vigentes (${etiquetaPeriodo.toLowerCase()}).`} />}
          </Card>
        )}
        {motosOk && (
          <Card>
            <h2 className="mb-3 font-bold text-marino dark:text-white">Motos por ubicación</h2>
            {unidades.length ? <Donut datos={porUbicacion} tam={165} /> : <SinDatos />}
          </Card>
        )}
        {motosOk && (
          <Card>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-bold text-marino dark:text-white">Libres por modelo</h2>
              {puedeVer("disponibilidad") && <Link to="/admin/disponibilidad" className="text-[12.5px] font-semibold text-marino-700 hover:underline dark:text-white/70">Ver stock</Link>}
            </div>
            {libresPorModelo.length ? <RankingBarras datos={libresPorModelo} /> : <SinDatos />}
          </Card>
        )}
        {leadsOk && (
          <Card>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-bold text-marino dark:text-white">Leads por estado</h2>
              <span className="text-[12px] text-slate-400">{etiquetaPeriodo}</span>
            </div>
            {leadsPeriodo.length ? <BarChart datos={leadsPorEstado} series={[{ clave: "v", nombre: "Leads" }]} ancho={380} alto={220} /> : <SinDatos />}
          </Card>
        )}
        {leadsOk && (
          <AnalisisOrigenLeads
            analisis={analisisOrigen}
            etiquetaPeriodo={etiquetaPeriodo}
            mostrarConversion={analizaOrigen}
            className={analizaOrigen ? "lg:col-span-2" : ""}
          />
        )}
        {pendientesHoy.length > 0 && (
          <Card>
            <h2 className="mb-3 font-bold text-marino dark:text-white">Pendientes operativos</h2>
            <ul className="space-y-2 text-[14px]">
              {pendientesHoy.map(([t, n, to]) => (
                <li key={t}>
                  <Link to={to} className="flex items-center justify-between gap-3 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-white/5">
                    <span>{t}</span>
                    <b className={`cifra ${n ? "text-marino dark:text-white" : "text-slate-400"}`}>{n}</b>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
