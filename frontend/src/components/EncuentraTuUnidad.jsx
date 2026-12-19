// EMT-185 · Asesor guiado «Encuentra tu unidad ideal» (va al inicio de /modelos) conectado a la API real de torito.pe / Supabase
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { useCotizar } from "./CotizarModal";
import ModeloImg from "./ModeloImg";
import { numero } from "./FichaTecnica";
import { formatoSoles } from "../data/mockData";
import { IconCheck, IconFlecha } from "./Icons";

const OPCIONES_USO = [
  { id: "pasajeros", titulo: "Transportar pasajeros", desc: "Servicio urbano diario con comodidad y agilidad.", img: "/images/epsa/finder-pasajeros.webp" },
  { id: "carga", titulo: "Carga y reparto", desc: "Mayor torque y firmeza para llevar mercadería.", img: "/images/epsa/finder-carga-reparto.webp" },
  { id: "mixto", titulo: "Pasajeros y carga", desc: "Versatilidad para combinar turnos y pendientes.", img: "/images/epsa/finder-uso-mixto.webp" },
];

const OPCIONES_PRIORIDAD = [
  { id: "inversion", titulo: "Menor inversión inicial", desc: "Arrancar rápido con el precio de entrada más bajo.", img: "/images/epsa/finder-prioridad-inversion.webp" },
  { id: "ahorro", titulo: "Ahorrar en combustible", desc: "Bajar tu gasto diario con versiones GLP o GNV.", img: "/images/epsa/finder-prioridad-ahorro.webp" },
  { id: "potencia", titulo: "Potencia y exigencia", desc: "Más fuerza para subidas, turnos largos y estabilidad.", img: "/images/epsa/finder-prioridad-potencia.webp" },
];

const OPCIONES_COMBUSTIBLE = [
  { id: "cualquiera", titulo: "Quiero orientación", desc: "Muéstrame las 2 mejores opciones sin filtrar.", img: "/images/epsa/finder-combustible-orientacion-v2.webp" },
  { id: "GLP", titulo: "GLP", desc: "Ahorro diario (~40%) con grifos en toda la ciudad.", img: "/images/epsa/finder-combustible-glp-v2.webp?v=2" },
  { id: "GNV", titulo: "GNV", desc: "Máximo ahorro (~60%) si tienes grifos GNV en tu ruta.", img: "/images/epsa/finder-combustible-gnv.webp?v=2" },
  { id: "Gasolina", titulo: "Gasolina", desc: "Menor precio inicial y mantenimiento sencillo.", img: "/images/epsa/finder-combustible-gasolina.webp?v=2" },
];

const es2T = (m) => /2\s*tiempos|\b2t\b/i.test(`${m.tipoMotor || ""} ${m.familia || ""} ${m.nombre || ""}`);

// Prioriza los nuevos ingresos de la API (etiqueta NUEVO MODELO / línea 4V) primero
export function pesoNuevoIngreso(m) {
  if (m.id === "torito-250-4v-glp") return 0;
  if ((m.badges || []).some((b) => /nuevo/i.test(b))) return 1;
  if (/\b4v\b|4\s*v[aá]lvulas/i.test(`${m.nombre || ""} ${m.familia || ""}`)) return 2;
  return 3;
}

export function ordenarNuevosPrimero(lista = []) {
  return [...lista].sort((a, b) => {
    const diff = pesoNuevoIngreso(a) - pesoNuevoIngreso(b);
    if (diff !== 0) return diff;
    return (a.precioDesde || Number.MAX_SAFE_INTEGER) - (b.precioDesde || Number.MAX_SAFE_INTEGER);
  });
}

function puntajeModelo(m, uso, prioridad) {
  let score = (m.badges || []).length ? 0.4 : 0;
  const esCarga = /carga/i.test(m.uso || "");
  if (uso === "pasajeros") score += !esCarga ? 4 : 1;
  if (uso === "carga") score += esCarga ? 5 : (/250|4v/i.test(m.nombre) ? 3 : 0);
  if (uso === "mixto") score += /250|4v|crom/i.test(m.nombre) ? 4 : 2;

  if (prioridad === "inversion" && Number(m.precioDesde) > 0) {
    score += Math.max(0, (20000 - Number(m.precioDesde)) / 1400);
  }
  if (prioridad === "ahorro") {
    if (m.combustible === "GNV") score += 5;
    if (m.combustible === "GLP") score += 4.2;
  }
  if (prioridad === "potencia") {
    score += (numero(m.resumen?.Potencia) ?? 8) / 1.8;
    if (!es2T(m)) score += 2;
  }
  return score;
}

function motivoRecomendacion(m, uso, prioridad, comb) {
  const razones = [];
  if (uso === "carga") razones.push("buen torque para trabajo exigente");
  else if (uso === "mixto") razones.push("equilibrio entre comodidad y fuerza");
  else razones.push("ideal para transporte urbano diario");

  if (prioridad === "inversion" && m.precioDesde) razones.push(`precio desde ${formatoSoles(m.precioDesde)}`);
  else if (prioridad === "ahorro") razones.push(`operación económica con ${m.combustible}`);
  else if (prioridad === "potencia" && m.resumen?.Potencia) razones.push(`${m.resumen.Potencia} de potencia`);

  if (comb !== "cualquiera" && m.combustible === comb) razones.push(`${comb} de fábrica`);
  return razones.slice(0, 2).join(" · ");
}

function OpcionCard({ opcion, ctaLabel, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-escenario/60 text-left transition hover:-translate-y-1 hover:border-acento hover:bg-white hover:shadow-cardHover dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-acento"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-marino">
        <img
          src={opcion.img}
          alt={opcion.titulo}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.06]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-marino/75 via-marino/15 to-transparent" aria-hidden="true" />
      </div>
      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          <strong className="block text-[16px] font-bold text-marino dark:text-white">{opcion.titulo}</strong>
          <p className="mt-1.5 text-[13.5px] leading-snug text-slate-600 dark:text-slate-300">{opcion.desc}</p>
        </div>
        <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-acento dark:text-red-300">
          {ctaLabel} <IconFlecha className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
        </span>
      </div>
    </button>
  );
}

export default function EncuentraTuUnidad() {
  const { publicos } = useApp();
  const cotizar = useCotizar();

  const [paso, setPaso] = useState(0);
  const [usoSel, setUsoSel] = useState(null);
  const [prioSel, setPrioSel] = useState(null);
  const [combSel, setCombSel] = useState(null);

  const recomendaciones = useMemo(() => {
    if (!usoSel || !prioSel || !combSel) return [];
    const candidatos = combSel === "cualquiera"
      ? publicos
      : publicos.filter((m) => m.combustible === combSel);
    const base = candidatos.length ? candidatos : publicos;
    return [...base]
      .sort((a, b) => puntajeModelo(b, usoSel, prioSel) - puntajeModelo(a, usoSel, prioSel))
      .slice(0, 2);
  }, [publicos, usoSel, prioSel, combSel]);

  const reiniciar = () => {
    setPaso(0);
    setUsoSel(null);
    setPrioSel(null);
    setCombSel(null);
  };

  return (
    <section id="encuentra-tu-unidad" className="wrap scroll-mt-20 pb-10 pt-10 lg:pb-12 lg:pt-14" aria-labelledby="titulo-descubrimiento">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento dark:text-red-300">Encuentra tu unidad ideal</p>
          <h1 id="titulo-descubrimiento" className="mt-1 font-display text-[2.6rem] font-bold uppercase leading-[0.92] tracking-tight text-marino sm:text-[3.5rem] dark:text-white">
            Catálogo de mototaxis Bajaj Torito
          </h1>
          <p className="bajada mt-3">Responde 3 preguntas rápidas para recibir tus 2 mejores opciones, o explora abajo el catálogo oficial completo actualizado desde Torito Bajaj.</p>
        </div>
        <a href="#catalogo-modelos" className="btn btn-secondary !py-2.5 !text-[13.5px]">
          Ir directo al catálogo ({publicos.length}) ↓
        </a>
      </div>

      <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-card dark:border-white/10 dark:bg-[#101c33] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5 dark:border-white/10">
          <div className="flex items-center gap-2 sm:gap-3" aria-label="Progreso del recomendador">
            {["1. Uso", "2. Prioridad", "3. Combustible"].map((et, idx) => (
              <span
                key={et}
                className={`rounded-full px-3 py-1 text-[12px] font-bold transition ${
                  idx <= Math.min(paso, 2)
                    ? "bg-marino text-white dark:bg-white dark:text-marino"
                    : "bg-slate-100 text-slate-400 dark:bg-white/5 dark:text-slate-500"
                }`}
              >
                {et}
              </span>
            ))}
          </div>
          {paso > 0 && (
            <div className="flex items-center gap-3">
              {paso < 3 && (
                <button type="button" onClick={() => setPaso((p) => Math.max(0, p - 1))} className="text-[13px] font-semibold text-slate-500 hover:text-marino dark:hover:text-white">
                  ← Atrás
                </button>
              )}
              <button type="button" onClick={reiniciar} className="text-[13px] font-semibold text-acento hover:underline">
                Volver a empezar
              </button>
            </div>
          )}
        </div>

        {paso === 0 && (
          <div className="mt-6">
            <h2 className="font-display text-[1.6rem] font-bold uppercase text-marino dark:text-white">¿Cómo vas a trabajar tu Torito?</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {OPCIONES_USO.map((o) => (
                <OpcionCard key={o.id} opcion={o} ctaLabel="Elegir" onSelect={() => { setUsoSel(o.id); setPaso(1); }} />
              ))}
            </div>
          </div>
        )}

        {paso === 1 && (
          <div className="mt-6">
            <h2 className="font-display text-[1.6rem] font-bold uppercase text-marino dark:text-white">¿Qué valoras más al invertir?</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              {OPCIONES_PRIORIDAD.map((o) => (
                <OpcionCard key={o.id} opcion={o} ctaLabel="Elegir" onSelect={() => { setPrioSel(o.id); setPaso(2); }} />
              ))}
            </div>
          </div>
        )}

        {paso === 2 && (
          <div className="mt-6">
            <h2 className="font-display text-[1.6rem] font-bold uppercase text-marino dark:text-white">¿Qué combustible prefieres en tu ruta?</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {OPCIONES_COMBUSTIBLE.map((o) => (
                <OpcionCard key={o.id} opcion={o} ctaLabel="Ver recomendación" onSelect={() => { setCombSel(o.id); setPaso(3); }} />
              ))}
            </div>
          </div>
        )}

        {paso === 3 && (
          <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[12px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Recomendación personalizada del catálogo oficial</p>
                <h2 className="font-display text-[1.7rem] font-bold uppercase text-marino dark:text-white">Tus 2 mejores opciones</h2>
              </div>
              <a href="#catalogo-modelos" className="btn btn-secondary !py-2 !text-[13.5px]">
                Ver todos los modelos ↓
              </a>
            </div>

            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {recomendaciones.map((m, i) => (
                <article key={m.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-escenario/40 p-5 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full px-3 py-0.5 text-[11.5px] font-bold uppercase ${i === 0 ? "bg-acento text-white" : "bg-marino text-white dark:bg-white dark:text-marino"}`}>
                      {i === 0 ? "Opción #1 para ti" : "Alternativa recomendada"}
                    </span>
                    <span className="text-[12.5px] font-semibold text-slate-500">{m.combustible} · {m.tipoMotor}</span>
                  </div>
                  <div className="mt-4 flex items-center gap-4">
                    <ModeloImg modelo={m} className="h-28 w-36 shrink-0 object-contain sm:h-32 sm:w-44" />
                    <div className="min-w-0">
                      <h3 className="font-display text-[1.55rem] font-bold uppercase leading-tight text-marino dark:text-white">{m.nombre}</h3>
                      <p className="mt-1 font-display text-[1.6rem] font-bold leading-none text-acento dark:text-red-300">
                        {m.precioDesde ? `Desde ${formatoSoles(m.precioDesde)}` : "Precio a consultar"}
                      </p>
                      <p className="mt-2 flex items-start gap-1.5 text-[13px] text-slate-600 dark:text-slate-300">
                        <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{motivoRecomendacion(m, usoSel, prioSel, combSel)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="mt-5 flex gap-2">
                    <Link to={`/modelos/${m.id}`} className="btn btn-primary flex-1 !py-2.5 !text-[13.5px] dark:bg-white/15">
                      Configurar color y techo
                    </Link>
                    <button type="button" onClick={() => cotizar({ modeloId: m.id })} className="btn btn-acento flex-1 !py-2.5 !text-[13.5px]">
                      Cotizar
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
