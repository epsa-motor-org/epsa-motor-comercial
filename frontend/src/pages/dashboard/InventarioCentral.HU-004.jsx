// HU-004 · Inventario de unidades (base central) · HU-001 lectura compartida, HU-003 movimientos
// Lista operativa de unidades identificadas con galería de hasta 5 fotos por vehículo.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Link } from "../../components/dashboard/LinkPanel";
import { useAuth } from "../../context/AuthContext";
import { inventarioApi, useConsultaCentral } from "../../servicios/central";
import { ETAPAS_FILTRO_CENTRAL, FILTRO_INICIAL, GRUPOS_LUGAR_API, filtrarUnidades, techoDe } from "../../servicios/inventarioCentral";
import { listarFotosUnidades } from "../../servicios/fotosUnidad";
import { FilterBar, FilterSelect, PageHeader, SearchInput, StatusStrip, Tabla, Vacio, btnMini } from "../../components/ui";
import { AbrirPorNumero, AvisoConexion, BarraActualizacion, ColorUnidad, PillComercial, PillPreparacion, TextoUbicacion, sinApi } from "../../components/dashboard/Central";
import { ModalTrasladoCentral, ModalUbicacionInicial } from "../../components/dashboard/ModalesCentral";
import { CeldaFotosUnidad, FotosUnidadModal } from "../../components/dashboard/FotosUnidad";

const POR_PAGINA = 20;
const CLAVE_FILTROS = "epsa-filtros-inventario";
function leerFiltros() {
  try { return JSON.parse(sessionStorage.getItem(CLAVE_FILTROS) || "null") || {}; } catch { return {}; }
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

export default function InventarioCentral() {
  const { puede } = useAuth();
  const gestiona = puede("unidades.gestionar");
  const { state } = useLocation();
  const guardado = useMemo(leerFiltros, []);
  const [servidor, setServidor] = useState({ codubi: state?.codubi || guardado.servidor?.codubi || "", codmod: state?.codubi ? "" : guardado.servidor?.codmod || "" });
  const [f, setF] = useState({ ...FILTRO_INICIAL, comercial: "", ...(state?.codubi ? {} : guardado.f) });
  const [estadoRapido, setEstadoRapido] = useState(state?.codubi ? "todas" : guardado.estadoRapido || (guardado.sinUbicacion ? "sinUbicacion" : "todas"));
  const [pag, setPag] = useState(state?.codubi ? 1 : Number(guardado.pag) || 1);
  useEffect(() => { try { sessionStorage.setItem(CLAVE_FILTROS, JSON.stringify({ servidor, f, estadoRapido, pag })); } catch { /* sin almacenamiento */ } }, [servidor, f, estadoRapido, pag]);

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
  const hayFiltro = Boolean(servidor.codubi || servidor.codmod || f.q || f.prep || estadoRapido !== "todas");
  const limpiar = () => { setServidor({ codubi: "", codmod: "" }); setF({ ...FILTRO_INICIAL, comercial: "" }); setEstadoRapido("todas"); };
  const cuenta = (fn) => unidades.filter(fn).length;
  const recargar = () => { consulta.refrescar(true); cargarFotos(); };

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
      <PageHeader titulo="Inventario" ayuda="Consulta cada unidad identificada, adjunta hasta 5 fotos y gestiona traslados.">
        <BarraActualizacion consulta={consulta} />
        {puede("compras.registrar") && <Link className="btn btn-primary !py-2 !px-4 text-[13.5px]" to="/admin/compras">Compras</Link>}
      </PageHeader>
      <AvisoConexion consulta={consulta} que="el inventario central" />

      {/* Pestañas rápidas con conteo en vivo */}
      <StatusStrip items={tabsEstado} valor={estadoRapido} onCambio={setEstadoRapido} />

      {/* Barra de filtros compacta */}
      <FilterBar hayFiltro={hayFiltro} onLimpiar={limpiar}>
        <SearchInput
          id="inv-buscar"
          value={f.q}
          maxLength={40}
          onChange={(v) => cambiar("q", v)}
          placeholder="Buscar por motor, chasis o modelo…"
          className="min-w-[220px] flex-1"
        />
        <FilterSelect
          id="inv-lugar"
          ariaLabel="Ubicación"
          value={servidor.codubi}
          onChange={(v) => setServidor((s) => ({ ...s, codubi: v }))}
        >
          <option value="">Todas las sedes / almacenes</option>
          {GRUPOS_LUGAR_API.map((g) => {
            const ls = ubicaciones.filter((l) => l.tipubi === g.tipo);
            return ls.length ? <optgroup key={g.tipo} label={g.titulo}>{ls.map((l) => <option key={l.codubi} value={l.codubi}>{l.nomubi}</option>)}</optgroup> : null;
          })}
        </FilterSelect>
        <FilterSelect
          id="inv-modelo"
          ariaLabel="Modelo"
          value={servidor.codmod}
          onChange={(v) => setServidor((s) => ({ ...s, codmod: v }))}
        >
          <option value="">Todos los modelos ({todas.length})</option>
          {modelos.map((m) => <option key={m.codmod} value={m.codmod}>{m.nommod} ({m.n})</option>)}
        </FilterSelect>
        <FilterSelect
          id="inv-prep"
          ariaLabel="Preparación"
          value={f.prep}
          onChange={(v) => cambiar("prep", v)}
        >
          <option value="">Toda preparación</option>
          {ETAPAS_FILTRO_CENTRAL.map((e) => <option key={e}>{e}</option>)}
        </FilterSelect>
      </FilterBar>

      {datos && lista.length === 0 ? (
        <Vacio
          titulo={hayFiltro ? "Sin resultados" : "Sin unidades en inventario"}
          texto={hayFiltro ? "Prueba ajustando o limpiando los filtros." : "Las unidades aparecen aquí al ingresar compras o facturas."}
        />
      ) : (
        <>
          <Tabla columnas={["Vehículo", "Ubicación", "Estado", "Fotos", "Acciones"]}>
            {visibles.map((u) => {
              const t = techoDe(u.preparacion);
              const fotos = fotosMapa[String(u.coduni)] || [];
              return (
                <tr key={u.coduni} className="align-middle" data-unidad={u.coduni}>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-0.5">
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
                  </td>
                  <td className="px-4 py-3">
                    <TextoUbicacion unidad={u} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <PillComercial comercial={u.comercial} />
                      <PillPreparacion preparacion={u.preparacion} />
                      {t.config && t.config !== "Sin techo" && (
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                          {t.config}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <CeldaFotosUnidad
                      fotos={fotos}
                      gestiona={gestiona}
                      onAbrir={() => setUnidadFotos(u)}
                    />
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
