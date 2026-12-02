// HU-023 · Consultar compras pendientes de identificación o recepción (base central)
import { useEffect, useMemo, useState } from "react";
import { Link } from "./LinkPanel";
import { comprasPendientesApi, useConsultaCentral } from "../../servicios/central";
import { comprasPendientesSqlApi } from "../../lib/api";
import { FilterBar, FilterSelect, Tabla, Vacio, btnMini } from "../ui";
import { Pill } from "./Sprint2";
import { AvisoConexion, BarraActualizacion, ColorUnidad, fechaCompleta } from "./Central";

const SITUACIONES = [
  { id: "Pendiente de factura", corto: "Sin factura", tono: "rojo", nota: "Manuales" },
  { id: "Pendiente de identificación", corto: "Por identificar", tono: "ambar", nota: "Sin series" },
  { id: "Pendiente de recepción", corto: "Por recibir", tono: "celeste", nota: "En Ancón" },
  { id: "Incidencia documental", corto: "Incidencia", tono: "rojo", nota: "Por revisar" },
];
const TONO = Object.fromEntries(SITUACIONES.map((s) => [s.id, s.tono]));

const esAutomatico = (o) => /^autom/i.test(String(o || ""));
async function leerPendientes(origen) {
  let d;
  try { d = await comprasPendientesSqlApi({ origen: origen || null }); }
  catch (e) { if (!e?.detalle?.faltaSql) throw e; d = await comprasPendientesApi({ origen: origen || undefined }); }
  return { ...d, compras: (d?.compras || []).map((c) => ({ ...c, situaciones: c.situaciones || [], origen: esAutomatico(c.origen) ? "Automático" : c.origen })) };
}

export default function ComprasPendientesCentral({ onSinApi }) {
  const [situacion, setSituacion] = useState("");
  const [origen, setOrigen] = useState("");
  const consulta = useConsultaCentral(() => leerPendientes(origen === "Automático" ? "Automatico" : origen), [origen], { clave: `hu023:${origen}` });
  const sinApi = Boolean(consulta.error?.detalle?.sinRuta);
  useEffect(() => { if (sinApi) onSinApi?.(); }, [sinApi]); // eslint-disable-line
  const datos = consulta.data;
  const compras = useMemo(() => (datos?.compras || []).filter((c) => !situacion || c.situaciones.includes(situacion)), [datos, situacion]);
  const sinCompra = situacion && situacion !== "Incidencia documental" ? [] : datos?.documentos_sin_compra || [];
  const conteo = datos?.conteo || {};
  const cuenta = (id) => Number(conteo[id] || 0) + (id === "Incidencia documental" ? (datos?.documentos_sin_compra || []).length : 0);

  return (
    <div data-hu023>
      <AvisoConexion consulta={consulta} que="las compras pendientes" />

      {/* 4 tarjetas KPI interactivas (hacen clic para filtrar, eliminando duplicidad) */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filtrar por situación">
        {SITUACIONES.map((s) => {
          const n = cuenta(s.id);
          const activo = situacion === s.id;
          const colorValor = s.tono === "rojo" ? "text-acento dark:text-red-400" : s.tono === "ambar" ? "text-amber-600 dark:text-amber-400" : "text-marino dark:text-white";
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={activo}
              data-situacion={s.id}
              onClick={() => setSituacion((prev) => (prev === s.id ? "" : s.id))}
              className={`rounded-xl border p-3.5 text-left transition ${
                activo
                  ? "border-marino bg-marino-50/60 ring-2 ring-marino/15 dark:border-white/50 dark:bg-white/10"
                  : "border-slate-200/80 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-[#121a2b] dark:hover:border-white/20"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold uppercase tracking-wider text-slate-400">{s.corto}</span>
                <span className="text-[11px] text-slate-400">{s.nota}</span>
              </div>
              <p className={`cifra mt-1 text-2xl font-bold ${n > 0 ? colorValor : "text-slate-300 dark:text-white/30"}`}>{n}</p>
            </button>
          );
        })}
      </div>

      {/* Barra compacta de filtro */}
      <FilterBar hayFiltro={Boolean(situacion || origen)} onLimpiar={() => { setSituacion(""); setOrigen(""); }}>
        <FilterSelect id="pend-origen" ariaLabel="Origen" value={origen} onChange={setOrigen}>
          <option value="">Todos los orígenes</option>
          <option value="Manual">Manual</option>
          <option value="Automático">Importada</option>
        </FilterSelect>
        <div className="ml-auto flex items-center gap-2">
          <BarraActualizacion consulta={consulta} />
        </div>
      </FilterBar>

      {datos && compras.length === 0 && sinCompra.length === 0 && (
        <Vacio
          titulo={situacion || origen ? "Sin coincidencias" : "Sin compras pendientes"}
          texto={situacion || origen ? "Prueba con otro filtro." : "Todo al día."}
        />
      )}

      {compras.length > 0 && (
        <Tabla columnas={["Compra", "Modelo", "Avance", "Referencia", "Estado", ""]}>
          {compras.map((c) => (
            <tr key={c.codcom} className="align-middle" data-compra-pendiente={c.codcom}>
              <td className="whitespace-nowrap px-4 py-3">
                <Link to={`/admin/compras/${c.codcom}`} className="font-semibold text-marino hover:underline dark:text-white">#{c.codcom}</Link>
                <span className="block text-[11.5px] text-slate-400">{c.feccom}</span>
              </td>
              <td className="px-4 py-3">
                <span className="font-medium text-marino dark:text-white">{c.nommod}</span>
                <span className="block text-[12px] text-slate-400"><ColorUnidad color={c.colcom} /></span>
              </td>
              <td className="px-4 py-3 text-[12.5px]" data-cantidades>
                <span className="font-semibold text-marino dark:text-white cifra">{c.cantidad_comprada} ud{c.cantidad_comprada === 1 ? "" : "s"}</span>
                <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11.5px]">
                  {c.cantidad_pendiente_identificacion > 0 && <span className="font-medium text-amber-700 dark:text-amber-300">{c.cantidad_pendiente_identificacion} sin serie</span>}
                  {c.cantidad_pendiente_recepcion > 0 && <span className="font-medium text-sky-700 dark:text-sky-300">{c.cantidad_pendiente_recepcion} en Ancón</span>}
                  {c.cantidad_en_traslado > 0 && <span className="text-slate-500">{c.cantidad_en_traslado} en tránsito</span>}
                  {c.cantidad_recibida > 0 && <span className="text-emerald-700 dark:text-emerald-400">{c.cantidad_recibida} en sede</span>}
                </div>
              </td>
              <td className="px-4 py-3 text-[12.5px]">
                {c.factura ? (
                  <>
                    <span className="block font-mono text-[12px] font-semibold text-marino dark:text-white">{c.factura.numero}</span>
                    <span className="block text-[11.5px] text-slate-400">{c.factura.tipo === "Importada" ? "Importada" : "Manual"} · {c.factura.fecha_emision}</span>
                  </>
                ) : <span className="text-slate-400">Sin factura</span>}
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-1">{c.situaciones.map((s) => <Pill key={s} tono={TONO[s]}>{s}</Pill>)}</div>
              </td>
              <td className="px-4 py-3 text-right">
                <div className="inline-flex items-center gap-1.5">
                  <Link className={btnMini} to={`/admin/compras/${c.codcom}`}>Ver →</Link>
                  {c.factura?.coddoc && <Link className={btnMini} to={`/admin/facturas-recibidas/${c.factura.coddoc}`}>XML</Link>}
                </div>
              </td>
            </tr>
          ))}
        </Tabla>
      )}

      {sinCompra.length > 0 && (
        <section className="mt-6" data-documentos-sin-compra>
          <h3 className="mb-2 text-[14.5px] font-bold text-marino dark:text-white">Facturas con incidencia</h3>
          <Tabla columnas={["Factura", "Emisor", "Recibida", "Estado", "Motivo", ""]}>
            {sinCompra.map((d) => (
              <tr key={d.coddoc} className="align-middle" data-documento={d.coddoc}>
                <td className="px-4 py-3 font-semibold text-marino dark:text-white">{d.numero || "Sin número"}<span className="block text-[11.5px] font-normal text-slate-400">{d.fecha_emision || ""}</span></td>
                <td className="px-4 py-3">{d.razon_emisor || "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fechaCompleta(d.recibido || d.fecha_registro)}</td>
                <td className="px-4 py-3"><Pill tono={d.estado === "Error" ? "rojo" : "ambar"}>{d.estado}</Pill></td>
                <td className="max-w-[300px] px-4 py-3 text-[12px] text-slate-500">{d.motivo || "—"}</td>
                <td className="px-4 py-3 text-right"><Link className={btnMini} to={`/admin/facturas-recibidas/${d.coddoc}`}>Revisar →</Link></td>
              </tr>
            ))}
          </Tabla>
        </section>
      )}
    </div>
  );
}
