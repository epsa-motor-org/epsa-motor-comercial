// EMT-185 · Catálogo directo en el Landing (3 modelos por fila, barra de filtros comercial, nuevos ingresos primero + acceso claro a /modelos)
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { BloqueCatalogo } from "./EstadoCatalogo";
import { ordenarNuevosPrimero } from "./EncuentraTuUnidad";
import { TarjetaModelo } from "../pages/Modelos.HU-008";
import { numero } from "./FichaTecnica";
import { IconBuscar, IconClose, IconFlecha } from "./Icons";
import { TITULO_4V_GENERAL } from "../lib/titulos4v";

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
          <div className="mb-2.5 inline-flex items-center rounded-xl bg-gradient-to-r from-[#071e3d] via-[#0c274f] to-[#071e3d] px-3.5 py-2 shadow-sm ring-1 ring-[#21466f]/50 dark:bg-none dark:p-0 dark:shadow-none dark:ring-0">
            <img
              src={TITULO_4V_GENERAL}
              alt="Nuevo Torito 4V"
              className="block h-12 w-auto object-contain sm:h-14"
            />
          </div>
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

      {/* Barra única de filtros sin redundancia */}
      <div className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/85 bg-white p-2.5 shadow-sm dark:border-[#21466f] dark:bg-[#0a1f3d]">
        {/* Pestañas de combustible */}
        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-[#071e3d]" role="group" aria-label="Combustible">
          {["Todos", "GLP", "GNV", "Gasolina"].map((c) => {
            const activo = filtroComb === c;
            const n = conteoComb(c);
            return (
              <button
                key={c}
                type="button"
                onClick={() => setFiltroComb(c)}
                aria-pressed={activo}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-bold transition ${
                  activo
                    ? "bg-marino text-white shadow-sm dark:bg-[#0b3b82]"
                    : "text-slate-600 hover:text-marino dark:text-[#aebdce] dark:hover:text-white"
                }`}
              >
                <span>{c}</span>
                <span className={`cifra rounded-full px-1.5 py-0.5 text-[10px] leading-none ${activo ? "bg-white/20 text-white" : "bg-white text-slate-500 dark:bg-white/10 dark:text-white/70"}`}>
                  {n}
                </span>
              </button>
            );
          })}
        </div>

        {/* Búsqueda rápida */}
        <div className="relative min-w-[180px] flex-1">
          <IconBuscar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Buscar modelo Torito"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar modelo…"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-[13px] text-marino outline-none transition placeholder:text-slate-400 focus:border-marino/50 focus:bg-white dark:border-[#21466f] dark:bg-[#071e3d] dark:text-white"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              aria-label="Borrar búsqueda"
              className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-marino dark:hover:bg-white/10"
            >
              <IconClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filtros secundarios compactos (sin repetir "Todos" como botones) */}
        <select
          aria-label="Motor"
          value={filtroMotor}
          onChange={(e) => setFiltroMotor(e.target.value)}
          className={`h-9 rounded-lg border px-2.5 text-[12.5px] font-semibold outline-none transition ${
            filtroMotor !== "Todos"
              ? "border-marino/40 bg-marino-50/70 text-marino dark:border-white/35 dark:bg-white/10 dark:text-white"
              : "border-slate-200 bg-white text-slate-600 dark:border-[#21466f] dark:bg-[#071e3d] dark:text-[#dce5f2]"
          }`}
        >
          <option value="Todos">Motor: Todos</option>
          <option value="4T">Motor 4V / 4T</option>
          <option value="2T">Motor 2T</option>
        </select>

        <select
          aria-label="Uso"
          value={filtroUso}
          onChange={(e) => setFiltroUso(e.target.value)}
          className={`h-9 rounded-lg border px-2.5 text-[12.5px] font-semibold outline-none transition ${
            filtroUso !== "Todos"
              ? "border-marino/40 bg-marino-50/70 text-marino dark:border-white/35 dark:bg-white/10 dark:text-white"
              : "border-slate-200 bg-white text-slate-600 dark:border-[#21466f] dark:bg-[#071e3d] dark:text-[#dce5f2]"
          }`}
        >
          <option value="Todos">Uso: Todos</option>
          <option value="Pasajeros">Pasajeros</option>
          <option value="Carga">Carga</option>
        </select>

        <select
          aria-label="Ordenar modelos"
          value={orden}
          onChange={(e) => setOrden(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] font-semibold text-slate-600 outline-none dark:border-[#21466f] dark:bg-[#071e3d] dark:text-[#dce5f2]"
        >
          <option value="nuevos">Nuevos ingresos</option>
          <option value="precio-asc">Menor precio</option>
          <option value="precio-desc">Mayor precio</option>
          <option value="potencia">Mayor potencia</option>
        </select>

        {hayFiltros && (
          <button
            type="button"
            onClick={limpiar}
            className="h-9 rounded-lg px-2.5 text-[12.5px] font-semibold text-acento transition hover:bg-acento/10 dark:text-[#ff737a]"
          >
            ✕ Limpiar
          </button>
        )}
      </div>

      {/* Grilla: 2 modelos por fila en móvil, 3 en escritorio */}
      <div className="mt-6 sm:mt-8">
        <BloqueCatalogo n={3}>
          {listaCatalogo.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-slate-500 dark:border-white/15">
              <p>Ningún modelo coincide con estos filtros.</p>
              <button type="button" onClick={limpiar} className="btn btn-secondary mt-4 !py-2 !text-[13.5px]">
                Ver todos los modelos
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 lg:gap-7">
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
