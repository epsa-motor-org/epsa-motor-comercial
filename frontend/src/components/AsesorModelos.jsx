// EMT-185 · Catálogo directo en el Landing (3 modelos por fila, barra de filtros comercial, nuevos ingresos primero + acceso claro a /modelos)
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { BloqueCatalogo } from "./EstadoCatalogo";
import { ordenarNuevosPrimero } from "./EncuentraTuUnidad";
import { TarjetaModelo } from "../pages/Modelos.HU-008";
import { numero } from "./FichaTecnica";
import { IconBuscar, IconClose, IconFlecha } from "./Icons";

const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const es2T = (m) => /2\s*tiempos|\b2t\b/i.test(`${m.tipoMotor || ""} ${m.familia || ""} ${m.nombre || ""}`);
const potenciaDe = (m) => numero(m.resumen?.Potencia) ?? 0;

export default function AsesorModelos() {
  const { publicos } = useApp();

  const [busqueda, setBusqueda] = useState("");
  const [filtroComb, setFiltroComb] = useState("Todos");
  const [filtroMotor, setFiltroMotor] = useState("Todos"); // "Todos" | "4T" | "2T"
  const [filtroUso, setFiltroUso] = useState("Todos");
  const [orden, setOrden] = useState("nuevos"); // "nuevos" | "precio-asc" | "precio-desc" | "potencia"

  const ordenados = useMemo(() => ordenarNuevosPrimero(publicos), [publicos]);
  const qn = sinTildes(busqueda.trim());

  const pasaSinComb = (m) => {
    if (qn && !sinTildes(`${m.nombre} ${m.familia} ${m.combustible} ${m.tipoMotor} ${m.uso || ""}`).includes(qn)) return false;
    if (filtroMotor === "2T" && !es2T(m)) return false;
    if (filtroMotor === "4T" && es2T(m)) return false;
    if (filtroUso !== "Todos" && (filtroUso === "Carga" ? !/carga/i.test(m.uso || "") : /carga/i.test(m.uso || ""))) return false;
    return true;
  };

  const conteoComb = (c) => {
    if (c === "Todos") return ordenados.filter(pasaSinComb).length;
    return ordenados.filter((m) => pasaSinComb(m) && m.combustible === c).length;
  };

  const listaCatalogo = useMemo(() => {
    const filtrados = ordenados.filter((m) => {
      if (!pasaSinComb(m)) return false;
      if (filtroComb !== "Todos" && m.combustible !== filtroComb) return false;
      return true;
    });

    if (orden === "nuevos") return filtrados;
    return [...filtrados].sort((a, b) => {
      if (orden === "precio-asc") return (a.precioDesde || Number.MAX_SAFE_INTEGER) - (b.precioDesde || Number.MAX_SAFE_INTEGER);
      if (orden === "precio-desc") return (b.precioDesde || 0) - (a.precioDesde || 0);
      if (orden === "potencia") return potenciaDe(b) - potenciaDe(a);
      return 0;
    });
  }, [ordenados, qn, filtroComb, filtroMotor, filtroUso, orden]);

  const hayFiltros = Boolean(busqueda.trim() || filtroComb !== "Todos" || filtroMotor !== "Todos" || filtroUso !== "Todos" || orden !== "nuevos");
  const limpiar = () => {
    setBusqueda("");
    setFiltroComb("Todos");
    setFiltroMotor("Todos");
    setFiltroUso("Todos");
    setOrden("nuevos");
  };

  return (
    <section id="models-section" className="wrap scroll-mt-20 py-16 lg:py-20" aria-labelledby="titulo-modelos-home">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento dark:text-red-300">
            Catálogo oficial Bajaj · Nuevos ingresos
          </p>
          <h2 id="titulo-modelos-home" className="titulo mt-1">Modelos Torito disponibles</h2>
        </div>
        <Link
          to="/modelos"
          className="inline-flex items-center gap-2 rounded-lg bg-[#d40f1a] px-4 py-2.5 text-[13px] font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#ed111d]"
        >
          Encuentra tu unidad ideal <IconFlecha className="h-4 w-4" />
        </Link>
      </div>

      {/* Barra comercial de búsqueda, filtros estructurados con conteo en vivo y ordenamiento */}
      <div className="mt-7 rounded-2xl border border-slate-200/90 bg-slate-50/85 p-4 dark:border-[#21466f] dark:bg-[#0a1f3d] sm:p-5">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-center">
          {/* Búsqueda rápida */}
          <div className="relative min-w-0">
            <IconBuscar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Buscar modelo Torito"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar modelo (ej. 4V, 250, GNV, Maxima…)"
              className="field-input !py-2.5 !pl-10 !pr-9 text-[14px]"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda("")}
                aria-label="Borrar búsqueda"
                className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-marino dark:hover:bg-white/10"
              >
                <IconClose className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Segmentado de combustible con conteo en vivo */}
          <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-[#21466f] dark:bg-[#071e3d]" role="group" aria-label="Filtrar por combustible">
            {["Todos", "GLP", "GNV", "Gasolina"].map((c) => {
              const activo = filtroComb === c;
              const n = conteoComb(c);
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFiltroComb(c)}
                  aria-pressed={activo}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-bold transition ${
                    activo
                      ? "bg-marino text-white shadow-sm dark:bg-[#0b3b82]"
                      : "text-slate-600 hover:bg-slate-100 hover:text-marino dark:text-[#aebdce] dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  <span>{c}</span>
                  <span className={`cifra rounded-full px-1.5 py-0.5 text-[10.5px] leading-none ${activo ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-white/70"}`}>
                    {n}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selector de orden */}
          <select
            aria-label="Ordenar modelos"
            value={orden}
            onChange={(e) => setOrden(e.target.value)}
            className="field-input !w-auto !py-2.5 !pr-9 text-[13.5px] font-semibold"
          >
            <option value="nuevos">Orden: Nuevos ingresos</option>
            <option value="precio-asc">Precio: menor a mayor</option>
            <option value="precio-desc">Precio: mayor a menor</option>
            <option value="potencia">Mayor potencia</option>
          </select>
        </div>

        {/* Segunda fila: motor, uso, contador y limpiar */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3.5 dark:border-[#21466f]/70">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5" role="group" aria-label="Filtrar por motor">
              <span className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#91a8c2]">Motor:</span>
              {[["Todos", "Todos"], ["4T", "4V / 4T"], ["2T", "2T"]].map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setFiltroMotor(v)}
                  aria-pressed={filtroMotor === v}
                  className={`rounded-md px-2.5 py-1 text-[12px] font-bold transition ${
                    filtroMotor === v
                      ? "bg-[#d40f1a] text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-marino dark:bg-white/5 dark:text-[#dce5f2] dark:ring-white/15"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5" role="group" aria-label="Filtrar por uso">
              <span className="text-[11.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#91a8c2]">Uso:</span>
              {["Todos", "Pasajeros", "Carga"].map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setFiltroUso(u)}
                  aria-pressed={filtroUso === u}
                  className={`rounded-md px-2.5 py-1 text-[12px] font-bold transition ${
                    filtroUso === u
                      ? "bg-marino text-white dark:bg-white dark:text-marino"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-marino dark:bg-white/5 dark:text-[#dce5f2] dark:ring-white/15"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-[13px]">
            <span className="cifra font-semibold text-marino dark:text-white">
              {listaCatalogo.length} {listaCatalogo.length === 1 ? "modelo" : "modelos"}
            </span>
            {hayFiltros && (
              <button type="button" onClick={limpiar} className="font-semibold text-acento hover:underline dark:text-[#ff737a]">
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Grilla minimalista: 3 modelos por fila en escritorio */}
      <div className="mt-8">
        <BloqueCatalogo n={3}>
          {listaCatalogo.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-slate-500 dark:border-white/15">
              <p>Ningún modelo coincide con estos filtros.</p>
              <button type="button" onClick={limpiar} className="btn btn-secondary mt-4 !py-2 !text-[13.5px]">
                Ver todos los modelos
              </button>
            </div>
          ) : (
            <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">
              {listaCatalogo.map((m) => <TarjetaModelo key={m.id} m={m} />)}
            </div>
          )}
        </BloqueCatalogo>
      </div>

      <div className="mt-10 flex justify-center">
        <Link to="/modelos" className="btn btn-secondary">
          Ir a la página completa de Modelos y Recomendador <IconFlecha className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}
