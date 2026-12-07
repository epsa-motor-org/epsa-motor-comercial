// EMT-185 · Comparador visual lado a lado A vs B (en móvil: ambos vehículos en 1 sola fila y especificaciones con íconos debajo mismo; en escritorio: tarjetas + tabla)
import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { useCotizar } from "./CotizarModal";
import ModeloImg from "./ModeloImg";
import { numero } from "./FichaTecnica";
import { formatoSoles } from "../data/mockData";
import {
  IconChasis,
  IconCheck,
  IconEtiqueta,
  IconFlecha,
  IconMedidor,
  IconMotor,
  IconPiston,
  IconRayo,
  IconTanque,
} from "./Icons";

const FILAS = [
  { key: "precio", etiqueta: "Precio referencial", corta: "Precio", Icono: IconEtiqueta, preferencia: "menor" },
  { key: "motor", etiqueta: "Motor", corta: "Motor", Icono: IconMotor },
  { key: "cilindrada", etiqueta: "Cilindrada", corta: "Cilindr.", Icono: IconPiston, preferencia: "mayor" },
  { key: "potencia", etiqueta: "Potencia", corta: "Potencia", Icono: IconRayo, preferencia: "mayor" },
  { key: "torque", etiqueta: "Torque", corta: "Torque", Icono: IconMedidor, preferencia: "mayor" },
  { key: "combustible", etiqueta: "Combustible", corta: "Combust.", Icono: IconTanque },
  { key: "uso", etiqueta: "Uso", corta: "Uso", Icono: IconChasis },
];

const valorTexto = (key, m) => {
  if (key === "precio") return m.precioDesde ? formatoSoles(m.precioDesde) : "Por confirmar";
  if (key === "motor") return m.resumen?.Motor || m.tipoMotor || "Por confirmar";
  if (key === "cilindrada") return m.resumen?.Cilindrada || "Por confirmar";
  if (key === "potencia") return m.resumen?.Potencia || "Por confirmar";
  if (key === "torque") return m.resumen?.Torque || "Por confirmar";
  if (key === "combustible") return m.combustible || "Por confirmar";
  return m.uso || "Pasajeros";
};

const valorNumerico = (key, m) => {
  if (key === "precio") return Number(m.precioDesde) > 0 ? Number(m.precioDesde) : null;
  if (key === "cilindrada") return numero(m.resumen?.Cilindrada);
  if (key === "potencia") return numero(m.resumen?.Potencia);
  if (key === "torque") return numero(m.resumen?.Torque);
  return null;
};

const ganadorFila = (fila, a, b) => {
  if (!fila.preferencia) return null;
  const va = valorNumerico(fila.key, a);
  const vb = valorNumerico(fila.key, b);
  if (va == null || vb == null || va === vb) return null;
  if (fila.preferencia === "menor") return va < vb ? "a" : "b";
  return va > vb ? "a" : "b";
};

export default function ComparadorModelos() {
  const { publicos } = useApp();
  const cotizar = useCotizar();
  const [idA, setIdA] = useState("torito-250-4v-glp");
  const [idB, setIdB] = useState("torito-2t-ug-gsl");

  if (publicos.length < 2) return null;

  const modeloA = publicos.find((m) => m.id === idA) || publicos[0];
  const modeloB = publicos.find((m) => m.id === idB && m.id !== modeloA.id) || publicos.find((m) => m.id !== modeloA.id);
  if (!modeloA || !modeloB) return null;

  const mejorPrecio =
    Number(modeloA.precioDesde) > 0 && Number(modeloB.precioDesde) > 0
      ? Number(modeloA.precioDesde) <= Number(modeloB.precioDesde) ? modeloA : modeloB
      : null;
  const potA = valorNumerico("potencia", modeloA) ?? 0;
  const potB = valorNumerico("potencia", modeloB) ?? 0;
  const masPotente = potA !== potB ? (potA > potB ? modeloA : modeloB) : null;

  const pares = [
    { lado: "A", etiqueta: "Primera unidad", modelo: modeloA, otroId: modeloB.id, onChange: setIdA, labelId: "comparar-modelo-a" },
    { lado: "B", etiqueta: "Segunda unidad", modelo: modeloB, otroId: modeloA.id, onChange: setIdB, labelId: "comparar-modelo-b" },
  ];

  return (
    <section id="comparer-section" className="scroll-mt-20 border-y border-slate-200 bg-escenario/70 py-12 dark:border-white/10 dark:bg-white/[0.02] md:py-16 lg:py-20" aria-labelledby="home-comparador">
      <div className="wrap">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento dark:text-red-300">Decide con claridad</p>
            <h2 id="home-comparador" className="titulo mt-1">Compara nuestras unidades</h2>
            <p className="bajada mt-2">Elige dos Torito del catálogo oficial y revisa las diferencias que importan.</p>
          </div>
          {(mejorPrecio || masPotente) && (
            <div className="flex flex-wrap gap-2 text-[12px] font-semibold sm:text-[12.5px]">
              {mejorPrecio && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/30 sm:px-3 sm:py-1.5">
                  <IconCheck className="h-3.5 w-3.5" /> Menor inversión: {mejorPrecio.nombre}
                </span>
              )}
              {masPotente && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-marino-50 px-2.5 py-1 text-marino ring-1 ring-marino/15 dark:bg-white/10 dark:text-white dark:ring-white/15 sm:px-3 sm:py-1.5">
                  <IconCheck className="h-3.5 w-3.5 text-acento" /> Más potencia: {masPotente.nombre}
                </span>
              )}
            </div>
          )}
        </div>

        {/* ── VISTA MÓVIL (< md): 2 vehículos en una sola fila + comparación con íconos alineada debajo mismo ── */}
        <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card dark:border-white/10 dark:bg-[#101c33] md:hidden">
          <div className="relative grid grid-cols-2 divide-x divide-slate-200 dark:divide-white/10">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-[4.8rem] z-10 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-acento font-display text-[0.72rem] font-bold text-white shadow-md ring-2 ring-white dark:ring-[#101c33]"
            >
              VS
            </span>

            {pares.map(({ lado, modelo, otroId, onChange, labelId }) => (
              <div key={`mob-${lado}`} className="flex min-w-0 flex-col p-2.5">
                <label htmlFor={`${labelId}-mob`} className="sr-only">
                  Unidad {lado}
                </label>
                <select
                  id={`${labelId}-mob`}
                  value={modelo.id}
                  onChange={(e) => onChange(e.target.value)}
                  className="field-input !min-h-0 !rounded-lg !px-2 !py-1.5 !text-[12px] font-semibold"
                >
                  {publicos.map((m) => (
                    <option key={m.id} value={m.id} disabled={m.id === otroId}>
                      {m.nombre}
                    </option>
                  ))}
                </select>

                <div className="relative mt-2 overflow-hidden rounded-xl bg-gradient-to-br from-[#071e3d] via-[#0e2e5c] to-[#071e3d] p-2.5 text-white">
                  <span className="absolute right-2 top-1.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide">
                    {modelo.combustible}
                  </span>
                  <ModeloImg
                    modelo={modelo}
                    className="relative mx-auto mt-1 h-24 w-full object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,.45)]"
                  />
                  <h3 className="mt-1.5 truncate text-center font-display text-[1rem] font-bold uppercase leading-tight">
                    {modelo.nombre}
                  </h3>
                  <p className="cifra mt-0.5 text-center font-display text-[1.05rem] font-bold leading-none text-amber-300">
                    {modelo.precioDesde ? formatoSoles(modelo.precioDesde) : "Consultar"}
                  </p>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <Link
                    to={`/modelos/${modelo.id}`}
                    className="btn btn-secondary !min-h-0 !rounded-lg !px-1.5 !py-1.5 !text-[11px]"
                  >
                    Ver
                  </Link>
                  <button
                    type="button"
                    onClick={() => cotizar({ modeloId: modelo.id })}
                    className="btn btn-acento !min-h-0 !rounded-lg !px-1.5 !py-1.5 !text-[11px]"
                  >
                    Cotizar
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Especificaciones alineadas debajo de ambos vehículos con columna central de íconos + micro-texto */}
          <div className="divide-y divide-slate-100 border-t border-slate-200 dark:divide-white/10 dark:border-white/10" role="table" aria-label="Comparación de especificaciones">
            {FILAS.map((fila) => {
              const gana = ganadorFila(fila, modeloA, modeloB);
              const Icono = fila.Icono;
              return (
                <div
                  key={`mob-row-${fila.key}`}
                  role="row"
                  className="grid grid-cols-[minmax(0,1fr)_3.85rem_minmax(0,1fr)] items-center"
                >
                  <div
                    role="cell"
                    className={`flex min-h-[3.1rem] items-center justify-center px-2 py-2 text-center text-[12px] font-semibold leading-tight ${
                      gana === "a"
                        ? "bg-emerald-50/75 text-emerald-900 dark:bg-emerald-500/12 dark:text-emerald-200"
                        : "text-marino dark:text-white"
                    }`}
                  >
                    <span className="inline-flex flex-wrap items-center justify-center gap-1">
                      <span>{valorTexto(fila.key, modeloA)}</span>
                      {gana === "a" && (
                        <span className="inline-grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-emerald-600 text-white" title="Ventaja">
                          <IconCheck className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </span>
                  </div>

                  <div
                    role="rowheader"
                    title={fila.etiqueta}
                    className="flex min-h-[3.1rem] flex-col items-center justify-center gap-0.5 border-x border-slate-100 bg-slate-50/85 px-1 py-1.5 text-center dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <Icono className="h-4 w-4 text-acento dark:text-red-300" />
                    <span className="text-[9px] font-bold uppercase leading-none tracking-tight text-slate-500 dark:text-slate-400">
                      {fila.corta}
                    </span>
                  </div>

                  <div
                    role="cell"
                    className={`flex min-h-[3.1rem] items-center justify-center px-2 py-2 text-center text-[12px] font-semibold leading-tight ${
                      gana === "b"
                        ? "bg-emerald-50/75 text-emerald-900 dark:bg-emerald-500/12 dark:text-emerald-200"
                        : "text-marino dark:text-white"
                    }`}
                  >
                    <span className="inline-flex flex-wrap items-center justify-center gap-1">
                      <span>{valorTexto(fila.key, modeloB)}</span>
                      {gana === "b" && (
                        <span className="inline-grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full bg-emerald-600 text-white" title="Ventaja">
                          <IconCheck className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── VISTA TABLET / ESCRITORIO (>= md): Stage visual A vs B + tabla completa ── */}
        <div className="relative mt-8 hidden gap-8 md:grid md:grid-cols-2">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 z-10 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-acento font-display text-[1.1rem] font-bold text-white shadow-lg ring-4 ring-white dark:ring-[#0a1426]"
          >
            VS
          </span>

          {pares.map(({ lado, etiqueta, modelo, otroId, onChange, labelId }) => (
            <article key={lado} className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-card dark:border-white/10 dark:bg-[#101c33]">
              <label htmlFor={labelId} className="text-[12px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                {etiqueta}
              </label>
              <select
                id={labelId}
                value={modelo.id}
                onChange={(e) => onChange(e.target.value)}
                className="field-input mt-2 font-semibold"
              >
                {publicos.map((m) => (
                  <option key={m.id} value={m.id} disabled={m.id === otroId}>
                    {m.nombre}{m.precioDesde ? ` — ${formatoSoles(m.precioDesde)}` : ""}
                  </option>
                ))}
              </select>

              <div className="relative mt-4 overflow-hidden rounded-2xl bg-gradient-to-br from-[#071e3d] via-[#0e2e5c] to-[#071e3d] p-5 text-white">
                <span className="absolute left-4 top-3 font-display text-[2.2rem] font-bold leading-none text-white/15" aria-hidden="true">{lado}</span>
                <span className="absolute right-4 top-4 rounded-full bg-white/15 px-2.5 py-0.5 text-[11.5px] font-semibold backdrop-blur-sm">
                  {modelo.combustible}
                </span>
                <ModeloImg modelo={modelo} className="relative mx-auto h-44 w-full object-contain drop-shadow-[0_18px_24px_rgba(0,0,0,.45)]" />
                <div className="mt-3 flex items-end justify-between gap-3 border-t border-white/10 pt-3">
                  <div className="min-w-0">
                    <span className="block text-[11.5px] text-white/65">{modelo.tipoMotor} · {modelo.uso || "Pasajeros"}</span>
                    <h3 className="truncate font-display text-[1.45rem] font-bold uppercase leading-tight">{modelo.nombre}</h3>
                  </div>
                  <p className="cifra shrink-0 font-display text-[1.6rem] font-bold leading-none text-amber-300">
                    {modelo.precioDesde ? formatoSoles(modelo.precioDesde) : "Consultar"}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex gap-2">
                <Link to={`/modelos/${modelo.id}`} className="btn btn-secondary flex-1 !py-2.5 !text-[13.5px]">
                  Ver modelo <IconFlecha className="h-3.5 w-3.5" />
                </Link>
                <button type="button" onClick={() => cotizar({ modeloId: modelo.id })} className="btn btn-acento flex-1 !py-2.5 !text-[13.5px]">
                  Cotizar
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Tabla comparativa escritorio */}
        <div className="mt-6 hidden overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-card dark:border-white/10 dark:bg-[#101c33] md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[14px]">
              <thead className="border-b border-slate-200 bg-[#071e3d] text-white dark:border-white/10">
                <tr>
                  <th className="px-5 py-3.5 text-[12px] font-bold uppercase tracking-wider text-white/75">Especificación</th>
                  <th className="px-5 py-3.5 font-display text-[1.05rem] font-bold uppercase">{modeloA.nombre}</th>
                  <th className="px-5 py-3.5 font-display text-[1.05rem] font-bold uppercase">{modeloB.nombre}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                {FILAS.map((fila) => {
                  const gana = ganadorFila(fila, modeloA, modeloB);
                  const Icono = fila.Icono;
                  return (
                    <tr key={fila.key} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <th scope="row" className="px-5 py-3.5 font-medium text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-2">
                          <Icono className="h-4 w-4 text-acento dark:text-red-300" />
                          <span>{fila.etiqueta}</span>
                        </span>
                      </th>
                      <td className="px-5 py-3.5 font-semibold text-marino dark:text-white">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          <span>{valorTexto(fila.key, modeloA)}</span>
                          {gana === "a" && (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                              Ventaja
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-marino dark:text-white">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          <span>{valorTexto(fila.key, modeloB)}</span>
                          {gana === "b" && (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                              Ventaja
                            </span>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
