// HU-008 · Catálogo de modelos (arriba: «Encuentra tu unidad ideal»; abajo: catálogo oficial completo desde torito.pe / Supabase)
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { FILTROS_CATALOGO, FAMILIAS, COLOR_HEX, formatoSoles } from "../data/mockData";
import { useApp } from "../store/appStore.jsx";
import { BloqueCatalogo } from "../components/EstadoCatalogo";
import { useCotizar } from "../components/CotizarModal";
import EncuentraTuUnidad, { pesoNuevoIngreso } from "../components/EncuentraTuUnidad";
import ModeloImg from "../components/ModeloImg";
import MotoIllustration from "../components/MotoIllustration";
import { numero } from "../components/FichaTecnica";
import { IconBuscar, IconClose, IconFiltros } from "../components/Icons";

// Tarjeta minimalista de modelo (limpia, despejada y con selector discreto de colores)
export function TarjetaModelo({ m, colores = true, colorInicial }) {
  const cotizar = useCotizar();
  const [color, setColor] = useState(colorInicial || m.colorPortada || m.colores?.[0]);
  const [elegido, setElegido] = useState(Boolean(colorInicial));
  const elegir = (c) => { setColor(c); setElegido(true); };
  const esNuevo = (m.badges || []).some((b) => /^nuevo/i.test(b));
  const potenciaCorta = m.resumen?.Potencia && !/ver/i.test(m.resumen.Potencia)
    ? m.resumen.Potencia.replace(/\s*a\s+[\d,.\s±+-]+RPM/i, "").trim()
    : null;
  const metaLinea = [m.combustible, m.tipoMotor, potenciaCorta].filter(Boolean).join(" · ");

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition duration-300 hover:-translate-y-1 hover:border-marino/30 hover:shadow-cardHover dark:border-[#21466f] dark:bg-[#0c2344] dark:hover:border-[#3b82f6]/50">
      <Link
        to={`/modelos/${m.id}`}
        className="relative block aspect-[16/10] overflow-hidden bg-gradient-to-b from-slate-100/90 to-slate-50/40 dark:from-[#081a36] dark:to-[#0c2344]"
        aria-label={`Ver ${m.nombre}`}
      >
        {esNuevo && (
          <span className="absolute left-3.5 top-3.5 z-10 rounded-full bg-[#d40f1a] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white shadow-sm">
            Nuevo
          </span>
        )}
        <ModeloImg
          modelo={m}
          color={elegido || !m.sinTinte ? color : undefined}
          className="h-full w-full object-contain p-5 transition duration-500 group-hover:scale-[1.04]"
        />
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-[1.6rem] font-bold uppercase leading-[1.02] tracking-tight text-marino dark:text-white">
            <Link to={`/modelos/${m.id}`} className="transition hover:text-acento dark:hover:text-[#ff737a]">
              {m.nombre}
            </Link>
          </h3>
          {colores && (m.colores || []).length > 1 && (
            <div className="mt-1 flex shrink-0 gap-1.5" aria-label="Colores disponibles">
              {m.colores.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={c}
                  aria-label={`Ver en color ${c}`}
                  aria-pressed={color === c}
                  onClick={() => elegir(c)}
                  onMouseEnter={() => elegir(c)}
                  className={`h-3.5 w-3.5 rounded-full border transition ${
                    color === c
                      ? "scale-110 ring-2 ring-marino/45 ring-offset-1 dark:ring-white/70 dark:ring-offset-[#0c2344]"
                      : "border-slate-300/90 opacity-80 hover:opacity-100 dark:border-white/25"
                  }`}
                  style={{ background: COLOR_HEX[c] || "#94a3b8" }}
                />
              ))}
            </div>
          )}
        </div>

        <p className="mt-1.5 truncate text-[13px] font-medium text-slate-500 dark:text-[#9cb1ca]">
          {metaLinea}
        </p>

        <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {m.precioDesde ? "Desde" : "Precio"}
            </span>
            <span className="cifra font-display text-[1.65rem] font-bold leading-none text-marino dark:text-white">
              {formatoSoles(m.precioDesde)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to={`/modelos/${m.id}`}
              className="rounded-lg bg-marino px-3.5 py-2 text-[12.5px] font-bold uppercase tracking-wider text-white transition hover:bg-marino-700 dark:bg-white/12 dark:hover:bg-white/20"
            >
              Ver ficha
            </Link>
            <button
              type="button"
              onClick={() => cotizar({ modeloId: m.id, color })}
              className="rounded-lg border border-slate-200 px-3 py-2 text-[12.5px] font-bold uppercase tracking-wider text-marino transition hover:border-acento hover:text-acento dark:border-white/20 dark:text-white/90 dark:hover:border-[#ed111d] dark:hover:text-white"
            >
              Cotizar
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

// Filtro del catálogo
const sinTildes = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const corto = (familia) => familia.replace(/^Motores\s+/i, "");
const potenciaDe = (m) => numero(m.resumen?.Potencia) ?? 0;

const GRUPOS = [
  { k: "familia", titulo: "Motor", orden: FAMILIAS, etiqueta: corto },
  { k: "combustible", titulo: "Combustible", orden: FILTROS_CATALOGO.combustible },
  { k: "uso", titulo: "Uso", orden: FILTROS_CATALOGO.uso },
];
const ORDENES = [
  ["nuevos", "Nuevos ingresos"],
  ["precio-asc", "Menor precio"],
  ["precio-desc", "Mayor precio"],
  ["potencia", "Más potencia"],
  ["nombre", "Nombre (A-Z)"],
];
const VACIO = { familia: [], combustible: [], uso: [] };

// Casilla del filtro
function Casilla({ etiqueta, n, activo, onChange }) {
  const deshabilitado = !activo && n === 0;
  return (
    <label className={`-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-[14.5px] transition ${deshabilitado ? "cursor-not-allowed opacity-40" : "cursor-pointer hover:bg-slate-100/70 dark:hover:bg-white/5"}`}>
      <input type="checkbox" className="peer sr-only" checked={activo} disabled={deshabilitado} onChange={onChange} />
      <span aria-hidden="true" className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border transition peer-focus-visible:ring-2 peer-focus-visible:ring-acento peer-focus-visible:ring-offset-2 ${activo ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino" : "border-slate-300 bg-white dark:border-white/25 dark:bg-transparent"}`}>
        {activo && <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6.2 2.3 2.3 4.7-5" /></svg>}
      </span>
      <span className="flex-1 text-slate-700 dark:text-slate-200">{etiqueta}</span>
      <span className="cifra text-[13px] text-slate-400">{n}</span>
    </label>
  );
}

// Panel de filtros
function PanelFiltros({ grupos, sel, alternar, conteo, precio, setPrecio, rango }) {
  return (
    <div className="divide-y divide-slate-200 dark:divide-white/10">
      {grupos.map((g) => (
        <div key={g.k} role="group" aria-label={g.titulo} className="py-5 first:pt-0">
          <p className="mb-2 text-[12.5px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">{g.titulo}</p>
          {g.opciones.map((v) => (
            <Casilla key={v} etiqueta={g.etiqueta ? g.etiqueta(v) : v} n={conteo(g.k, v)} activo={sel[g.k].includes(v)} onChange={() => alternar(g.k, v)} />
          ))}
        </div>
      ))}
      {rango.max > rango.min && (
        <div role="group" aria-label="Precio" className="py-5">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">Precio</p>
            <p className="cifra text-[14px] font-semibold text-marino dark:text-white">{precio == null ? "Todos" : `Hasta ${formatoSoles(precio)}`}</p>
          </div>
          <input type="range" min={rango.min} max={rango.max} step={100} value={precio ?? rango.max} aria-label="Precio máximo"
            onChange={(e) => { const v = Number(e.target.value); setPrecio(v >= rango.max ? null : v); }}
            className="w-full cursor-pointer accent-marino-700 dark:accent-white" />
          <div className="cifra mt-1 flex justify-between text-[12.5px] text-slate-400"><span>{formatoSoles(rango.min)}</span><span>{formatoSoles(rango.max)}</span></div>
        </div>
      )}
    </div>
  );
}

// Página /modelos: arriba «Encuentra tu unidad ideal», abajo catálogo oficial de todos los modelos
export default function Modelos() {
  const { publicos, catalogo } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [sel, setSel] = useState(() => ({ ...VACIO, combustible: params.get("combustible") ? [params.get("combustible")] : [] }));
  const [q, setQ] = useState("");
  const [precio, setPrecio] = useState(null);
  const [orden, setOrden] = useState("nuevos");
  const [panel, setPanel] = useState(false);

  const rango = useMemo(() => {
    const precios = publicos.map((m) => m.precioDesde).filter(Boolean);
    return precios.length ? { min: Math.floor(Math.min(...precios) / 100) * 100, max: Math.ceil(Math.max(...precios) / 100) * 100 } : { min: 0, max: 0 };
  }, [publicos]);

  const grupos = useMemo(() => GRUPOS.map((g) => {
    const presentes = [...new Set(publicos.map((m) => m[g.k]).filter(Boolean))];
    const opciones = [...g.orden.filter((v) => presentes.includes(v)), ...presentes.filter((v) => !g.orden.includes(v)).sort()];
    return { ...g, opciones };
  }).filter((g) => g.opciones.length > 1), [publicos]);

  const qn = sinTildes(q.trim());
  const pasa = (m, excepto) => (!qn || sinTildes(`${m.nombre} ${m.familia} ${m.combustible} ${m.tipoMotor}`).includes(qn))
    && (precio == null || !m.precioDesde || m.precioDesde <= precio)
    && GRUPOS.every(({ k }) => k === excepto || !sel[k].length || sel[k].includes(m[k]));

  const lista = publicos.filter((m) => pasa(m)).sort((a, b) => {
    if (orden === "nuevos") {
      const d = pesoNuevoIngreso(a) - pesoNuevoIngreso(b);
      if (d !== 0) return d;
      return (a.precioDesde || Number.MAX_SAFE_INTEGER) - (b.precioDesde || Number.MAX_SAFE_INTEGER);
    }
    if (orden === "precio-asc") return (a.precioDesde || Number.MAX_SAFE_INTEGER) - (b.precioDesde || Number.MAX_SAFE_INTEGER);
    if (orden === "precio-desc") return (b.precioDesde || 0) - (a.precioDesde || 0);
    if (orden === "potencia") return potenciaDe(b) - potenciaDe(a);
    return a.nombre.localeCompare(b.nombre);
  });

  const conteo = (k, v) => publicos.filter((m) => pasa(m, k) && m[k] === v).length;
  const alternar = (k, v) => setSel((s) => ({ ...s, [k]: s[k].includes(v) ? s[k].filter((x) => x !== v) : [...s[k], v] }));
  const activos = [
    ...GRUPOS.flatMap((g) => sel[g.k].map((v) => ({ id: `${g.k}-${v}`, texto: g.etiqueta ? g.etiqueta(v) : v, quitar: () => alternar(g.k, v) }))),
    ...(precio != null ? [{ id: "precio", texto: `Hasta ${formatoSoles(precio)}`, quitar: () => setPrecio(null) }] : []),
    ...(q.trim() ? [{ id: "q", texto: `“${q.trim()}”`, quitar: () => setQ("") }] : []),
  ];
  const nFiltros = activos.filter((a) => a.id !== "q").length;
  const limpiar = () => { setSel(VACIO); setPrecio(null); setQ(""); };

  useEffect(() => {
    if (!panel) return;
    const esc = (e) => e.key === "Escape" && setPanel(false);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = antes; window.removeEventListener("keydown", esc); };
  }, [panel]);

  const panelProps = { grupos, sel, alternar, conteo, precio, setPrecio, rango };
  const nModelos = (n) => `${n} ${n === 1 ? "modelo" : "modelos"}`;

  return (
    <div className="fade-in">
      {/* 1. Encuentra tu unidad ideal (al inicio de /modelos) */}
      <EncuentraTuUnidad />

      {/* 2. Catálogo completo de todos los modelos oficiales abajo */}
      <section id="catalogo-modelos" className="scroll-mt-24 border-t border-slate-200/80 pt-10 dark:border-white/10 lg:pt-14" aria-labelledby="titulo-catalogo-modelos">
        <div className="wrap mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento dark:text-red-300">Catálogo oficial Torito Bajaj</p>
            <h2 id="titulo-catalogo-modelos" className="titulo mt-1">Todos los modelos disponibles</h2>
          </div>
          <ul className="flex flex-wrap gap-2 text-[12.5px] font-semibold text-marino dark:text-white/85">
            {[publicos.length ? nModelos(publicos.length) : "Línea oficial", "Crédito directo", "Placa y tarjeta gratis"].map((t) => (
              <li key={t} className="rounded-full border border-slate-200 bg-white px-3.5 py-1 dark:border-white/15 dark:bg-white/5">{t}</li>
            ))}
          </ul>
        </div>

        <div className="wrap grid gap-10 pb-16 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-14 lg:pb-24">
          {/* Filtros (escritorio) */}
          <aside className="hidden lg:block" aria-label="Filtros del catálogo">
            <div className="sticky top-24">
              <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-4 dark:border-white/10">
                <p className="flex items-center gap-2 text-[15px] font-semibold text-marino dark:text-white"><IconFiltros className="h-[18px] w-[18px]" /> Filtrar</p>
                {nFiltros > 0 && <button type="button" onClick={limpiar} className="text-[13.5px] font-semibold text-acento hover:underline">Limpiar</button>}
              </div>
              <PanelFiltros {...panelProps} />
            </div>
          </aside>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-0 flex-[1_1_100%] sm:flex-[1_1_280px] sm:max-w-md">
                <IconBuscar className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400" />
                <input type="search" aria-label="Buscar modelo" className="field-input !pl-10 !pr-10" placeholder="Buscar: 4V, Crom Plus, GNV, 250…" value={q} onChange={(e) => setQ(e.target.value)} />
                {q && <button type="button" onClick={() => setQ("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-marino dark:hover:bg-white/10"><IconClose className="h-4 w-4" /></button>}
              </div>
              <button type="button" onClick={() => setPanel(true)} className="btn btn-secondary !px-4 !py-2.5 !text-[14px] lg:hidden" aria-haspopup="dialog">
                <IconFiltros className="h-[18px] w-[18px]" /> Filtros{nFiltros > 0 && <span className="cifra grid h-5 min-w-5 place-items-center rounded-full bg-marino px-1.5 text-[11.5px] text-white dark:bg-white dark:text-marino">{nFiltros}</span>}
              </button>
              <label className="ml-auto flex items-center gap-2 text-[14px]">
                <span className="hidden text-slate-500 sm:inline">Ordenar por</span>
                <select aria-label="Ordenar modelos" className="field-input !w-auto !py-2.5 !pr-9" value={orden} onChange={(e) => setOrden(e.target.value)}>
                  {ORDENES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </label>
            </div>

            {/* Filtros rápidos por combustible y uso + guía 2T vs 4T */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-slate-500">Combustible:</span>
              <button type="button" onClick={() => setSel((p) => ({ ...p, combustible: [] }))} aria-pressed={sel.combustible.length === 0}
                className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold transition ${sel.combustible.length === 0 ? "border-acento bg-acento text-white" : "border-slate-200 bg-white text-slate-600 hover:border-marino/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"}`}>Todos</button>
              {FILTROS_CATALOGO.combustible.map((c) => {
                const on = sel.combustible.includes(c);
                return (
                  <button key={c} type="button" onClick={() => alternar("combustible", c)} aria-pressed={on}
                    className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold transition ${on ? "border-acento bg-acento text-white" : "border-slate-200 bg-white text-slate-600 hover:border-marino/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"}`}>{c}</button>
                );
              })}
              <span className="ml-1 text-[12px] font-bold uppercase tracking-wider text-slate-500 sm:ml-2">Uso:</span>
              {FILTROS_CATALOGO.uso.map((u) => {
                const on = sel.uso.includes(u);
                return (
                  <button key={u} type="button" onClick={() => alternar("uso", u)} aria-pressed={on}
                    className={`rounded-full border px-3 py-1 text-[12.5px] font-semibold transition ${on ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino" : "border-slate-200 bg-white text-slate-600 hover:border-marino/40 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"}`}>{u}</button>
                );
              })}
              <button type="button" onClick={() => navigate("/", { state: { scrollTo: "comparer-section" } })} className="ml-auto text-[12.5px] font-semibold text-acento hover:underline">
                Comparar 2 modelos →
              </button>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <p className="rounded-xl border border-slate-200 bg-escenario/70 px-3.5 py-2.5 text-[12.5px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"><strong className="text-marino dark:text-white">2T:</strong> menor precio de entrada y mantenimiento sencillo.</p>
              <p className="rounded-xl border border-slate-200 bg-escenario/70 px-3.5 py-2.5 text-[12.5px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"><strong className="text-marino dark:text-white">4T / 4V:</strong> más potencia, suavidad y ahorro diario en GLP/GNV.</p>
            </div>

            {/* Filtros activos */}
            <div className="mt-5 flex min-h-[32px] flex-wrap items-center gap-2" aria-live="polite">
              <p className="mr-2 text-[14.5px] font-semibold text-marino dark:text-white">{catalogo?.estado === "cargando" ? "Cargando modelos…" : catalogo?.estado === "error" ? "" : nModelos(lista.length)}</p>
              {activos.map((a) => (
                <button key={a.id} type="button" onClick={a.quitar} aria-label={`Quitar filtro ${a.texto}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-marino-50 py-1 pl-3 pr-2 text-[13px] font-medium text-marino transition hover:bg-slate-200 dark:bg-white/10 dark:text-white dark:hover:bg-white/15">
                  {a.texto}<IconClose className="h-3.5 w-3.5 opacity-60" />
                </button>
              ))}
              {activos.length > 1 && <button type="button" onClick={limpiar} className="ml-1 text-[13px] font-semibold text-acento hover:underline">Limpiar todo</button>}
            </div>

            {/* Resultados */}
            {catalogo?.estado !== "listo" ? (
              <BloqueCatalogo n={3} className="mt-6 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">{null}</BloqueCatalogo>
            ) : lista.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-300 px-6 py-16 text-center dark:border-white/15">
                <MotoIllustration className="mx-auto w-28 opacity-40" />
                <h3 className="mt-4 text-lg font-semibold">{publicos.length === 0 ? "Por ahora no hay modelos publicados" : "Ningún modelo coincide con estos filtros"}</h3>
                <p className="mt-1 text-slate-500">{publicos.length === 0 ? "Vuelve pronto o escríbenos por WhatsApp." : "Quita algún filtro o prueba con otra búsqueda."}</p>
                {activos.length > 0 && <button type="button" onClick={limpiar} className="btn btn-secondary mt-5">Limpiar filtros</button>}
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 xl:grid-cols-3">
                {lista.map((m) => <TarjetaModelo key={m.id} m={m} />)}
              </div>
            )}
            <p className="mt-14 text-[12.5px] text-slate-400">Precios de la moto sin techo: el techo de fibra es un adicional que eliges en la ficha o al cotizar. No incluyen matrícula ni SOAT. Fotos referenciales.</p>
          </div>
        </div>
      </section>

      {/* Filtros (móvil) */}
      {panel && (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="Filtros">
          <div className="absolute inset-0 bg-marino/60 backdrop-blur-sm" onClick={() => setPanel(false)} />
          <div className="fade-in absolute inset-x-0 bottom-0 flex max-h-[88vh] flex-col rounded-t-3xl bg-white shadow-2xl dark:bg-[#0f1830]">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
              <p className="text-[16px] font-semibold text-marino dark:text-white">Filtrar modelos</p>
              <button type="button" onClick={() => setPanel(false)} aria-label="Cerrar filtros" className="grid h-9 w-9 place-items-center rounded-full hover:bg-slate-100 dark:hover:bg-white/10"><IconClose /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pt-5"><PanelFiltros {...panelProps} /></div>
            <div className="flex gap-3 border-t border-slate-200 px-5 py-4 dark:border-white/10">
              <button type="button" onClick={limpiar} className="btn btn-secondary !py-3" disabled={nFiltros === 0 && !q}>Limpiar</button>
              <button type="button" onClick={() => setPanel(false)} className="btn btn-primary flex-1 !py-3 dark:bg-white dark:text-marino">Ver {nModelos(lista.length)}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
