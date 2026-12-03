// HU-029 / EMT-34 · Análisis de leads registrados por canal de origen homologado y conversión a venta vigente
import { Link } from "./LinkPanel";
import { Card } from "../ui";
import { Donut, paleta } from "../charts";

const fmtPct = (n) => `${Number.isInteger(n) ? n : Number(n || 0).toFixed(1)}%`;

export default function AnalisisOrigenLeads({
  analisis,
  etiquetaPeriodo = "Mes actual",
  mostrarConversion = true,
  className = "",
}) {
  const filas = analisis?.filas || [];
  const totalLeads = analisis?.totalLeads || 0;
  const totalConvertidos = analisis?.totalConvertidos || 0;
  const totalAbiertos = analisis?.totalAbiertos || 0;
  const tasaGlobal = analisis?.tasaConversionGlobal || 0;
  const lider = analisis?.canalPrincipal;

  return (
    <Card className={className} data-analisis-origen>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-bold text-marino dark:text-white">Leads por origen</h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {etiquetaPeriodo}
          </span>
        </div>
        <Link to="/admin/leads" className="text-[12.5px] font-semibold text-marino-700 hover:underline dark:text-white/70">
          Ver en Leads
        </Link>
      </div>

      {totalLeads === 0 ? (
        <p className="py-8 text-center text-[13.5px] text-slate-400">
          Sin leads registrados en este periodo.
        </p>
      ) : (
        <>
          {mostrarConversion && (
            <div className="mb-4 grid grid-cols-3 gap-2.5 rounded-xl bg-slate-50/90 p-3 text-[12.5px] dark:bg-white/[0.04]">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Total periodo</p>
                <p className="cifra text-[18px] font-bold text-marino dark:text-white">{totalLeads}</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Origen principal</p>
                <p className="truncate text-[15px] font-bold text-marino dark:text-white" title={lider?.etiqueta || "—"}>
                  {lider ? `${lider.etiqueta} (${fmtPct(lider.porcentaje)})` : "—"}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Conversión a venta</p>
                <p className="cifra text-[18px] font-bold text-emerald-700 dark:text-emerald-400">
                  {fmtPct(tasaGlobal)}
                  <span className="ml-1 text-[12px] font-medium text-slate-500 dark:text-slate-400">
                    ({totalConvertidos})
                  </span>
                </p>
              </div>
            </div>
          )}

          <div className={`grid items-center gap-5 ${mostrarConversion ? "lg:grid-cols-[200px_1fr]" : ""}`}>
            <div className="flex justify-center">
              <Donut datos={analisis.donutDatos} tam={160} centro={totalLeads} />
            </div>

            {mostrarConversion && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[360px] text-left text-[13px]" data-tabla-origen>
                  <thead>
                    <tr className="border-b border-slate-200 text-[11.5px] font-semibold uppercase tracking-wide text-slate-400 dark:border-white/10">
                      <th className="py-2 pr-3">Origen</th>
                      <th className="px-2 py-2 text-right">Leads</th>
                      <th className="px-2 py-2 text-right">% Total</th>
                      <th className="px-2 py-2 text-right">Ventas</th>
                      <th className="px-2 py-2 text-right">Conv.</th>
                      <th className="py-2 pl-2 text-right">Abiertos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {filas.map((f, i) => (
                      <tr
                        key={f.id}
                        data-origen-fila={f.id}
                        className="transition hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                      >
                        <td className="py-2 pr-3">
                          <Link
                            to={`/admin/leads?origen=${encodeURIComponent(f.id)}`}
                            className="inline-flex items-center gap-2 font-semibold text-marino hover:underline dark:text-white"
                          >
                            <i className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: paleta(i) }} />
                            <span>{f.etiqueta}</span>
                          </Link>
                        </td>
                        <td className="cifra px-2 py-2 text-right font-semibold text-marino dark:text-white">{f.cantidad}</td>
                        <td className="cifra px-2 py-2 text-right text-slate-600 dark:text-slate-300">{fmtPct(f.porcentaje)}</td>
                        <td className="cifra px-2 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">{f.convertidos}</td>
                        <td className="cifra px-2 py-2 text-right text-slate-600 dark:text-slate-300">{fmtPct(f.tasaConversion)}</td>
                        <td className="cifra py-2 pl-2 text-right text-slate-500 dark:text-slate-400">{f.abiertos}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 font-bold text-marino dark:border-white/15 dark:text-white">
                      <td className="pt-2.5 pr-3">Total</td>
                      <td className="cifra px-2 pt-2.5 text-right">{totalLeads}</td>
                      <td className="cifra px-2 pt-2.5 text-right">100%</td>
                      <td className="cifra px-2 pt-2.5 text-right text-emerald-700 dark:text-emerald-400">{totalConvertidos}</td>
                      <td className="cifra px-2 pt-2.5 text-right">{fmtPct(tasaGlobal)}</td>
                      <td className="cifra pt-2.5 pl-2 text-right text-slate-500 dark:text-slate-400">{totalAbiertos}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
