// HU-006 · Ventas a clientes con la base central (GET /api/ventas de Michelle, PR #47)
// Lista las mismas ventas que muestra la ficha de cada moto (mismos identificadores e importes): comprador, moto,
// desglose (precio base + techo = total), lo recibido y el saldo, el techo y el responsable. Se busca por comprador,
// celular, motor, chasis o comprobante, por páginas. Gerencia, administración y vendedores ven todas las ventas.
// «Registrar venta» abre el registro de la HU-006: se elige la moto por su motor o chasis (solo motos libres o
// separadas) y se completa la venta. Ya no se registra marcando un interesado como convertido (CP-006-18 y CP-006-19).
// HU-021: las ventas canceladas siguen en la lista (no se borran), marcadas «Cancelada», con lo recibido que se conserva y
// el detalle de su cancelación. Ya no tienen saldo por cobrar ni cuentan como venta vigente de la moto.
// HU-017: cada venta muestra el interesado vinculado y su etapa. Desde Seguimiento, «Venta concretada» abre este mismo
// registro (elegir moto y asistente) con el interesado ya elegido.
import { useEffect, useState } from "react";
import { Link } from "./LinkPanel";
import { useAuth } from "../../context/AuthContext";
import { mensajeError } from "../../lib/errores";
import { useConsultaCentral } from "../../servicios/central";
import * as S from "../../servicios/separacionCentral";
import * as V from "../../servicios/ventaCentral";
import { formatoDia } from "../../lib/validar";
import { Aviso, FilterBar, PageHeader, SearchInput, Tabla, Vacio, btnMini } from "../ui";
import { AvisoConexion, BarraActualizacion, Paginador, sinApi } from "./Central";
import SeccionPendiente from "./SeccionPendiente";
import VenderMotoCentral from "./VenderCentral";
import ElegirMotoVentaModal from "./ElegirMotoVentaModal";
import { DetalleCancelacionModal } from "./CancelarCentral";

// Fecha corta de la venta (12 nov 2026): la fecha se guarda como el día indicado
const fechaCorta = (f) => formatoDia(f, { day: "numeric", month: "short", year: "numeric" }).replace(".", "");
const ETAPA_LEAD = { Convertido: "Venta concretada", "En seguimiento": "En seguimiento", Cerrado: "Cerrado sin venta", Nuevo: "Nuevo", Contactado: "Contactado" };
const textoTecho = (t) => (!t?.decision ? "Sin dato" : t.decision === S.CON_TECHO ? t.nombre || "Con techo" : t.decision === S.SIN_TECHO ? "Sin techo" : "Por definir");

// HU-017 · «Venta concretada» desde Seguimiento: se elige la moto y se abre el registro con el interesado elegido
export function VenderDesdeLead({ lead, onClose, onHecho }) {
  const [unidad, setUnidad] = useState(null);
  if (!lead) return null;
  return unidad
    ? <VenderMotoCentral unidad={unidad} lead={lead} onClose={onClose} onCambiarMoto={() => setUnidad(null)} onHecho={onHecho} onConflicto={onHecho} />
    : <ElegirMotoVentaModal onClose={onClose} onElegir={setUnidad} />;
}

export default function VentasCentral() {
  const { puede, puedeVer } = useAuth();
  const registra = puede("separaciones.registrar");
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [eligiendo, setEligiendo] = useState(false);
  const [vender, setVender] = useState(null);
  const [detalle, setDetalle] = useState(null);
  // La búsqueda se pide al servidor un momento después de dejar de escribir
  useEffect(() => {
    const t = setTimeout(() => { const x = S.limpio(texto).slice(0, V.MAX_BUSQUEDA_VENTAS); setQ((p) => { if (p !== x) setOffset(0); return x; }); }, 350);
    return () => clearTimeout(t);
  }, [texto]);
  const consulta = useConsultaCentral(() => V.ventasApi({ q, limite: V.LIMITE_VENTAS, offset }), [q, offset], { intervalo: 15000, clave: `ventas-hu006:${q}:${offset}` });
  const d = consulta.data;
  const lista = d?.items || [];

  if (sinApi(consulta)) return <SeccionPendiente titulo="Ventas a clientes" />;

  return (
    <div data-ventas-central>
      <PageHeader titulo="Ventas a clientes" ayuda="Ventas registradas, pagos, saldos y trazabilidad de cancelaciones.">
        {puedeVer("motosVendidas") && <Link to="/admin/motos-vendidas" className="btn btn-secondary !py-2.5">Motos vendidas</Link>}
        <Link to="/admin/pedidos" className="btn btn-secondary !py-2.5">Pedidos sin unidad</Link>
        {registra && <button className="btn btn-primary !py-2.5" onClick={() => setEligiendo(true)} data-registrar-venta>+ Registrar venta</button>}
      </PageHeader>
      <AvisoConexion consulta={consulta} que="las ventas" />

      <FilterBar hayFiltro={Boolean(texto)} onLimpiar={() => setTexto("")}>
        <SearchInput id="ven-buscar" value={texto} maxLength={V.MAX_BUSQUEDA_VENTAS} onChange={setTexto} placeholder="Buscar comprador, celular, motor o chasis…" className="min-w-[240px] flex-1" data-buscar-ventas />
        {d && <span className="cifra px-2 text-[12.5px] font-medium text-slate-400" data-total-ventas={d.total}>{d.total} venta{d.total === 1 ? "" : "s"}</span>}
        <BarraActualizacion consulta={consulta} />
      </FilterBar>

      {consulta.error && !d && <Aviso tipo="error">No se pudieron cargar las ventas: {mensajeError(consulta.error)}</Aviso>}
      {!d && !consulta.error && <p className="text-[13.5px] text-slate-500">Cargando las ventas…</p>}
      {d && (lista.length === 0 ? (
        <Vacio titulo={q ? "No hay ventas con esa búsqueda" : "Todavía no hay ventas registradas"} texto={q ? "Busca por nombre o celular del comprador, motor o chasis." : "Registra una venta con «Registrar venta» o desde la ficha de una moto libre o separada."} />
      ) : (
        <>
          <Tabla columnas={["Fecha", "Comprador", "Moto", "Total", "Recibido y saldo", "Responsable", ""]}>
            {lista.map((v) => { const cancelada = v.estado === "Cancelada"; return (
              <tr key={v.codven} className={`align-top ${cancelada ? "bg-slate-50/70 text-slate-500 dark:bg-white/[0.03]" : ""}`} data-venta-fila={v.codven} data-coduni={v.unidad?.coduni} data-estado={v.estado}>
                <td className="px-4 py-3 text-slate-500"><span className="whitespace-nowrap">{fechaCorta(v.fecha)}</span><span className="block text-[12px]">{v.modalidad}</span></td>
                <td className="px-4 py-3"><p className="font-semibold text-marino dark:text-white">{v.comprador?.nombre || "Sin dato"}</p>{v.lead && <span className="block text-[12px] text-emerald-700 dark:text-emerald-300" data-venta-lead={v.lead.codlea} data-etapa-lead={v.lead.etapa}>Interesado N.º {v.lead.codlea}: {ETAPA_LEAD[v.lead.etapa] || v.lead.etapa}</span>}{v.estado && v.estado !== "Registrada" && <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${cancelada ? "bg-red-50 text-acento dark:bg-red-500/10 dark:text-red-300" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"}`} data-estado-venta={v.estado}>{cancelada ? "Venta cancelada" : v.estado}</span>}{v.comprador?.celular && <p className="cifra text-[12.5px] text-slate-400">{v.comprador.celular}</p>}</td>
                <td className="px-4 py-3">{v.modelo?.nombre}<span className="block text-[12px] text-slate-400 [overflow-wrap:anywhere]">Motor {v.unidad?.motor}</span><span className="block text-[12px] text-slate-400 [overflow-wrap:anywhere]">Chasis {v.unidad?.chasis}</span></td>
                <td className="px-4 py-3" data-total={v.total} data-techo={v.techo?.decision}>
                  <span className={`cifra whitespace-nowrap font-semibold ${cancelada ? "text-slate-500 line-through decoration-slate-400" : "text-marino dark:text-white"}`}>{S.soles(v.total)}</span>
                  <span className="block whitespace-nowrap text-[12px] text-slate-400">Moto <span className="cifra">{S.soles(v.precioBaseAcordado)}</span></span>
                  <span className={`block text-[12px] ${v.techo?.decision === S.POR_DEFINIR && !cancelada ? "font-semibold text-amber-700 dark:text-amber-300" : "text-slate-400"}`}>{v.techo?.decision === S.CON_TECHO ? <>{textoTecho(v.techo)} <span className="cifra whitespace-nowrap">+ {S.soles(v.adicionalTechoAcordado)}</span></> : v.techo?.decision === S.SIN_TECHO ? "Sin techo + S/ 0.00" : "Techo por definir"}</span>
                  {Number(v.descuento) > 0 && <span className="block whitespace-nowrap text-[12px] text-slate-400" data-descuento-lista={v.descuento}>Descuento <span className="cifra">− {S.soles(v.descuento)}</span></span>}
                </td>
                <td className="px-4 py-3" data-saldo={cancelada ? "" : v.saldo}>
                  <span className="cifra whitespace-nowrap">{S.soles(v.totalRecibido)}</span><span className="text-[12px] text-slate-400">{cancelada && Number(v.totalRecibido) > 0 ? " recibido, se conserva" : " recibido"}</span>
                  {cancelada
                    ? <span className="block text-[12px] font-semibold text-slate-500">Sin saldo por cobrar: cancelada</span>
                    : <span className={`block cifra whitespace-nowrap font-semibold ${v.saldo > 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}>{v.saldo > 0 ? `Saldo ${S.soles(v.saldo)}` : "Sin saldo"}</span>}
                  {v.adelanto > 0 && <span className="block text-[12px] text-slate-400">Incluye adelanto <span className="cifra">{S.soles(v.adelanto)}</span></span>}
                </td>
                <td className="px-4 py-3">{v.responsable?.nombre || "Sin responsable"}<span className="block text-[12px] text-slate-400">{v.sedeAtencion?.nombre}</span></td>
                <td className="px-4 py-3"><div className="flex flex-col items-start gap-1.5">
                  <Link className={btnMini} to={`/admin/inventario/${v.unidad?.coduni}`} data-ficha-venta={v.unidad?.coduni}>Ficha</Link>
                  {cancelada && <button type="button" className={btnMini} onClick={() => setDetalle(v)} data-ver-cancelacion={v.codven}>Cancelación</button>}
                </div></td>
              </tr>
            ); })}
          </Tabla>
          <Paginador total={d.total} limite={V.LIMITE_VENTAS} offset={offset} onCambio={setOffset} />
        </>
      ))}

      {eligiendo && <ElegirMotoVentaModal onClose={() => setEligiendo(false)} onElegir={(u) => { setEligiendo(false); setVender(u); }} />}
      {vender && <VenderMotoCentral unidad={vender} onClose={() => setVender(null)} onCambiarMoto={() => { setVender(null); setEligiendo(true); }} onHecho={() => consulta.refrescar(true)} onConflicto={() => consulta.refrescar(true)} />}
      {detalle && <DetalleCancelacionModal cod={detalle.codven} titulo={`Venta cancelada · ${detalle.comprador?.nombre || ""}`} onClose={() => setDetalle(null)} />}
    </div>
  );
}
