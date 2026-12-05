// HU-004 · Inventario de unidades (base central) · Vista Tabla (1 sola foto + Techo), Resumen por modelo y Cuadrícula
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Link } from "../../components/dashboard/LinkPanel";
import { useAuth } from "../../context/AuthContext";
import { inventarioApi, useConsultaCentral } from "../../servicios/central";
import { ETAPAS_FILTRO_CENTRAL, FILTRO_INICIAL, GRUPOS_LUGAR_API, filtrarUnidades, techoDe } from "../../servicios/inventarioCentral";
import { listarFotosUnidades } from "../../servicios/fotosUnidad";
import { FilterBar, FilterSelect, PageHeader, SearchInput, StatusStrip, Tabla, Vacio, btnMini } from "../../components/ui";
import { AbrirPorNumero, AvisoConexion, BarraActualizacion, ColorUnidad, PillComercial, PillPreparacion, TextoTecho, TextoUbicacion, capital, sinApi } from "../../components/dashboard/Central";
import { ModalTrasladoCentral, ModalUbicacionInicial } from "../../components/dashboard/ModalesCentral";
import { FotoPrincipalUnidad, FotosUnidadModal, GaleriaTarjetaUnidad } from "../../components/dashboard/FotosUnidad";

const POR_PAGINA = 18;
const CLAVE_FILTROS = "epsa-filtros-inventario";
const CLAVE_VISTA = "epsa-vista-inventario-v2";

function leerFiltros() {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_FILTROS) || "null") || {}; } catch { return {}; }
}
function leerVista() {
  try {
    const v = localStorage.getItem(CLAVE_VISTA);
    return v === "tabla" || v === "resumen" || v === "cuadricula" ? v : "tabla";
  } catch { return "tabla"; }
}

const IconFlecha = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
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

const IconGrid = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const IconLista = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </svg>
);

const IconResumen = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 19h16M7 15V9M12 15V5M17 15v-3" />
  </svg>
);

export default function InventarioCentral() {
  const { puede } = useAuth();
  const gestiona = puede("unidades.gestionar");
  const { state } = useLocation();
  const guardado = useMemo(leerFiltros, []);
  const [vista, setVista] = useState(leerVista);
  const [servidor, setServidor] = useState({ codubi: state?.codubi || guardado.servidor?.codubi || "", codmod: state?.codubi ? "" : guardado.servidor?.codmod || "" });
  const [f, setF] = useState({ ...FILTRO_INICIAL, comercial: "", ...(state?.codubi ? {} : guardado.f) });
  const [estadoRapido, setEstadoRapido] = useState(state?.codubi ? "todas" : guardado.estadoRapido || (guardado.sinUbicacion ? "sinUbicacion" : "todas"));
  const [pag, setPag] = useState(state?.codubi ? 1 : Number(guardado.pag) || 1);

  useEffect(() => { try { sessionStorage.setItem(CLAVE_FILTROS, JSON.stringify({ servidor, f, estadoRapido, pag })); } catch { /* sin almacenamiento */ } }, [servidor, f, estadoRapido, pag]);
  const cambiarVista = (v) => { setVista(v); try { localStorage.setItem(CLAVE_VISTA, v); } catch { /* sin almacenamiento */ } };

  const [modal, setModal] = useState(null);
  const [unidadFotos, setUnidadFotos] = useState(null);
  const [fotosMapa, setFotosMapa] = useState({});
  const [faltaSqlFotos, setFaltaSqlFotos] = useState(false);

  const consulta = useConsultaCentral(() => inventarioApi({ codubi: servidor.codubi }), [servidor.codubi], { clave: `inventario:${servidor.codubi || ""}:` });
  const datos = consulta.data;
  const todas = datos?.unidades || [];
  const unidades = useMemo(() => (servidor.codmod ? todas.filter((u) => u.codmod === servidor.codmod) : todas), [todas, servidor.codmod]);
  const ubicaciones = datos?.ubicaciones || [];

  const modelos = useMemo(() => {
    const m = new Map();
    todas.forEach((u) => { if (u.codmod) m.set(u.codmod, { codmod: u.codmod, nommod: u.nommod, n: (m.get(u.codmod)?.n || 0) + 1 }); });
    return [...m.values()].sort((a, b) => a.nommod.localeCompare(b.nommod, "es"));
  }, [todas]);

  const lista = useMemo(() => {
    const base = filtrarUnidades(unidades, { ...f, comercial: ["Libre", "Separada", "Vendida"].includes(estadoRapido) ? estadoRapido : "" });
    if (estadoRapido === "transito") return base.filter((u) => Boolean(u.movimiento_activo));
    if (estadoRapido === "sinUbicacion") return base.filter((u) => !u.ubicacion);
    return base;
  }, [unidades, f, estadoRapido]);

  const firmaFiltros = JSON.stringify([servidor, f, estadoRapido]);
  const filtrosAntes = useRef(firmaFiltros);
  useEffect(() => { if (filtrosAntes.current !== firmaFiltros) { filtrosAntes.current = firmaFiltros; setPag(1); } }, [firmaFiltros]);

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

  const cambiar = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const hayFiltro = Boolean(servidor.codubi || servidor.codmod || f.q || f.prep || f.techo || estadoRapido !== "todas");
  const limpiar = () => { setServidor({ codubi: "", codmod: "" }); setF({ ...FILTRO_INICIAL, comercial: "" }); setEstadoRapido("todas"); };
  const cuenta = (fn) => unidades.filter(fn).length;
  const recargar = () => { consulta.refrescar(true); cargarFotos(); };

  const resumenModelos = useMemo(() => {
    const mapa = new Map();
    lista.forEach((u) => {
      const clave = String(u.codmod || u.nommod || "sin-modelo");
      const item = mapa.get(clave) || {
        codmod: u.codmod || "",
        nommod: u.nommod || "Modelo",
        total: 0,
        libres: 0,
        colores: {},
        ubicaciones: {},
        techos: {},
      };
      item.total += 1;
      const esLibre = u.comercial === "Libre";
      if (esLibre) item.libres += 1;
      const color = capital(u.coluni) || "Sin color";
      item.colores[color] = (item.colores[color] || 0) + 1;
      const ubi = u.movimiento_activo ? "En tránsito" : (u.ubicacion?.nomubi || "Sin ubicación");
      item.ubicaciones[ubi] = (item.ubicaciones[ubi] || 0) + 1;
      const t = techoDe(u.preparacion).config || "Sin techo";
      item.techos[t] = (item.techos[t] || 0) + 1;
      mapa.set(clave, item);
    });
    return [...mapa.values()].sort((a, b) => b.libres - a.libres || a.nommod.localeCompare(b.nommod, "es"));
  }, [lista]);

  if (sinApi(consulta)) return (
    <div>
      <PageHeader titulo="Inventario" ayuda="Unidades identificadas, ubicación, fotos y estado operativo." />
      <AvisoConexion consulta={consulta} que="el inventario central" />
      <div className="mt-5"><AbrirPorNumero texto="Abre una unidad por su número para consultar su ficha." /></div>
    </div>
  );

  const tabsEstado = [
    { id: "todas", label: "Todas", count: unidades.length },
    { id: "Libre", label: "Libres", count: cuenta((u) => u.comercial === "Libre"), tono: "verde" },
    { id: "Separada", label: "Separadas", count: cuenta((u) => u.comercial === "Separada"), tono: "ambar" },
    { id: "Vendida", label: "Vendidas", count: cuenta((u) => u.comercial === "Vendida") },
    { id: "transito", label: "En tránsito", count: cuenta((u) => u.movimiento_activo), tono: "azul" },
    ...(cuenta((u) => !u.ubicacion) > 0 || estadoRapido === "sinUbicacion" ? [{ id: "sinUbicacion", label: "Sin ubicación", count: cuenta((u) => !u.ubicacion), tono: "rojo" }] : []),
  ];

  return (
    <div>
      <PageHeader titulo="Inventario" ayuda="Cambia entre vista Cuadrícula (fotos grandes) y Tabla. Adjunta hasta 5 fotos por unidad.">
        <BarraActualizacion consulta={consulta} />
        {puede("compras.registrar") && <Link className="btn btn-primary !py-2 !px-4 text-[13.5px]" to="/admin/compras">Compras</Link>}
      </PageHeader>
      <AvisoConexion consulta={consulta} que="el inventario central" />

      {/* Pestañas rápidas con conteo en vivo */}
      <StatusStrip items={tabsEstado} valor={estadoRapido} onCambio={setEstadoRapido} />

      {/* Barra de filtros compacta + selector Cuadrícula / Tabla */}
      <FilterBar hayFiltro={hayFiltro} onLimpiar={limpiar}>
        <SearchInput
          id="inv-buscar"
          value={f.q}
          maxLength={40}
          onChange={(v) => cambiar("q", v)}
          placeholder="Buscar por motor, chasis o modelo…"
          className="min-w-[200px] flex-1"
        />
        <FilterSelect id="inv-lugar" ariaLabel="Ubicación" value={servidor.codubi} onChange={(v) => setServidor((s) => ({ ...s, codubi: v }))}>
          <option value="">Todas las sedes / almacenes</option>
          {GRUPOS_LUGAR_API.map((g) => {
            const ls = ubicaciones.filter((l) => l.tipubi === g.tipo);
            return ls.length ? <optgroup key={g.tipo} label={g.titulo}>{ls.map((l) => <option key={l.codubi} value={l.codubi}>{l.nomubi}</option>)}</optgroup> : null;
          })}
        </FilterSelect>
        <FilterSelect id="inv-modelo" ariaLabel="Modelo" value={servidor.codmod} onChange={(v) => setServidor((s) => ({ ...s, codmod: v }))}>
          <option value="">Todos los modelos ({todas.length})</option>
          {modelos.map((m) => <option key={m.codmod} value={m.codmod}>{m.nommod} ({m.n})</option>)}
        </FilterSelect>
        <FilterSelect id="inv-techo" ariaLabel="Techo" value={f.techo} onChange={(v) => cambiar("techo", v)}>
          <option value="">Todo techo</option>
          <option value="con">Con techo</option>
          <option value="sin">Sin techo</option>
          <option value="definir">Por definir</option>
        </FilterSelect>
        <FilterSelect id="inv-prep" ariaLabel="Preparación" value={f.prep} onChange={(v) => cambiar("prep", v)}>
          <option value="">Toda preparación</option>
          {ETAPAS_FILTRO_CENTRAL.map((e) => <option key={e}>{e}</option>)}
        </FilterSelect>

        {/* Selector de vista Tabla / Resumen por modelo / Cuadrícula */}
        <div className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/10 dark:bg-white/[0.04]" role="group" aria-label="Cambiar vista">
          <button
            type="button"
            onClick={() => cambiarVista("tabla")}
            aria-pressed={vista === "tabla"}
            title="Vista tabla compacta (1 foto por unidad)"
            data-vista-tabla
            className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold transition ${
              vista === "tabla"
                ? "bg-marino text-white shadow-sm dark:bg-white dark:text-marino"
                : "text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <IconLista />
            <span className="hidden sm:inline">Tabla</span>
          </button>
          <button
            type="button"
            onClick={() => cambiarVista("resumen")}
            aria-pressed={vista === "resumen"}
            title="Resumen agrupado por modelo, color y sede"
            data-vista-resumen
            className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold transition ${
              vista === "resumen"
                ? "bg-marino text-white shadow-sm dark:bg-white dark:text-marino"
                : "text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <IconResumen />
            <span className="hidden sm:inline">Resumen</span>
          </button>
          <button
            type="button"
            onClick={() => cambiarVista("cuadricula")}
            aria-pressed={vista === "cuadricula"}
            title="Vista cuadrícula (1 foto grande por tarjeta)"
            data-vista-cuadricula
            className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold transition ${
              vista === "cuadricula"
                ? "bg-marino text-white shadow-sm dark:bg-white dark:text-marino"
                : "text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <IconGrid />
            <span className="hidden sm:inline">Cuadrícula</span>
          </button>
        </div>
      </FilterBar>

      {datos && lista.length === 0 ? (
        <Vacio
          titulo={hayFiltro ? "Sin resultados" : "Sin unidades en inventario"}
          texto={hayFiltro ? "Prueba ajustando o limpiando los filtros." : "Las unidades aparecen aquí al ingresar compras o facturas."}
        />
      ) : vista === "resumen" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-inventario-resumen>
          {resumenModelos.map((m) => (
            <article key={m.codmod || m.nommod} className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/85 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#121a2b]">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate text-[15.5px] font-bold text-marino dark:text-white">{m.nommod}</h2>
                    <p className="text-[12.5px] text-slate-500 dark:text-slate-400">{m.total} {m.total === 1 ? "unidad" : "unidades"} en filtro</p>
                  </div>
                  <span className="cifra shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[12px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    {m.libres} {m.libres === 1 ? "libre" : "libres"}
                  </span>
                </div>

                <div>
                  <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-slate-400">Colores</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(m.colores).map(([col, cant]) => (
                      <span key={col} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[12px] text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200">
                        <ColorUnidad color={col} />
                        <b className="cifra font-bold">{cant}</b>
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-slate-400">Dónde están</p>
                  <div className="space-y-1 text-[12.5px]">
                    {Object.entries(m.ubicaciones).map(([ubi, cant]) => (
                      <div key={ubi} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                        <span className="truncate">{ubi}</span>
                        <b className="cifra ml-2 font-semibold text-marino dark:text-white">{cant}</b>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.08]">
                  {Object.entries(m.techos).map(([techo, cant]) => (
                    <span key={techo} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      {techo}: <b className="cifra">{cant}</b>
                    </span>
                  ))}
                </div>
              </div>

              {m.codmod && (
                <button
                  type="button"
                  onClick={() => { setServidor((s) => ({ ...s, codmod: m.codmod })); cambiarVista("tabla"); }}
                  className={`${btnMini} w-full justify-center`}
                >
                  Ver unidades en tabla <IconFlecha />
                </button>
              )}
            </article>
          ))}
        </div>
      ) : vista === "cuadricula" ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" data-inventario-cuadricula>
            {visibles.map((u) => {
              const t = techoDe(u.preparacion);
              const fotos = fotosMapa[String(u.coduni)] || [];
              return (
                <article
                  key={u.coduni}
                  data-unidad={u.coduni}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200/85 bg-white shadow-sm transition hover:border-marino/30 hover:shadow-md dark:border-white/10 dark:bg-[#121a2b]"
                >
                  <GaleriaTarjetaUnidad
                    fotos={fotos}
                    gestiona={gestiona}
                    onAbrir={() => setUnidadFotos(u)}
                    badges={<PillComercial comercial={u.comercial} />}
                  />

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to={`/admin/inventario/${u.coduni}`} className="block truncate text-[15.5px] font-bold text-marino hover:underline dark:text-white">
                          {u.nommod}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-slate-500 dark:text-slate-400">
                          <ColorUnidad color={u.coluni} />
                          <span>·</span>
                          <span className="font-medium text-marino/80 dark:text-slate-200">
                            {u.movimiento_activo ? `En traslado → ${u.movimiento_activo.destino?.nomubi || ""}` : (u.ubicacion?.nomubi || "Sin ubicación")}
                          </span>
                        </div>
                      </div>
                      <PillPreparacion preparacion={u.preparacion} />
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11.5px] text-slate-400">
                      <span>Motor: <b className="font-semibold text-slate-600 dark:text-slate-300">{u.nummotuni || `#${u.coduni}`}</b></span>
                      {u.chauni && <span>Chasis: <b className="font-semibold text-slate-600 dark:text-slate-300">{u.chauni}</b></span>}
                    </div>

                    {t.config && t.config !== "Sin techo" && (
                      <div className="mt-2">
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                          Techo: {t.config}
                        </span>
                      </div>
                    )}

                    <div className="mt-auto flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.08]">
                      <Link className={`${btnMini} flex-1 justify-center`} to={`/admin/inventario/${u.coduni}`}>
                        Ficha <IconFlecha />
                      </Link>
                      {gestiona && !u.ubicacion && (
                        <button type="button" className={btnMini} onClick={() => setModal({ tipo: "inicial", u })}>
                          <IconPin /> Ubicar
                        </button>
                      )}
                      {gestiona && u.ubicacion && !u.movimiento_activo && (
                        <button type="button" className={btnMini} onClick={() => setModal({ tipo: "traslado", u })}>
                          <IconTraslado /> Trasladar
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {lista.length > POR_PAGINA && (
            <div className="mt-5 flex items-center justify-between text-[13px] text-slate-500">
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
          <Tabla columnas={["Vehículo", "Ubicación", "Techo y preparación", "Estado", "Acciones"]}>
            {visibles.map((u) => {
              const fotos = fotosMapa[String(u.coduni)] || [];
              return (
                <tr key={u.coduni} className="align-middle" data-unidad={u.coduni}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <FotoPrincipalUnidad
                        fotos={fotos}
                        gestiona={gestiona}
                        onAbrir={() => setUnidadFotos(u)}
                      />
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link to={`/admin/inventario/${u.coduni}`} className="font-semibold text-marino hover:underline dark:text-white">
                            {u.nommod}
                          </Link>
                          <span className="text-[12px] text-slate-500 dark:text-slate-400"><ColorUnidad color={u.coluni} /></span>
                        </div>
                        <span className="font-mono text-[11.5px] text-slate-400">
                          {u.nummotuni || `N° ${u.coduni}`}{u.chauni ? ` · ${u.chauni}` : ""}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <TextoUbicacion unidad={u} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      <TextoTecho preparacion={u.preparacion} />
                      <div className="w-fit"><PillPreparacion preparacion={u.preparacion} /></div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <PillComercial comercial={u.comercial} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <Link className={btnMini} to={`/admin/inventario/${u.coduni}`} title="Abrir ficha">
                        Ficha <IconFlecha />
                      </Link>
                      {gestiona && !u.ubicacion && (
                        <button type="button" className={btnMini} onClick={() => setModal({ tipo: "inicial", u })} title="Asignar ubicación">
                          <IconPin /> Ubicar
                        </button>
                      )}
                      {gestiona && u.ubicacion && !u.movimiento_activo && (
                        <button type="button" className={btnMini} onClick={() => setModal({ tipo: "traslado", u })} title="Trasladar unidad">
                          <IconTraslado /> Trasladar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Tabla>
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
      )}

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
