// HU-015 · Asignar o transferir un interesado (base central)
// Gerente y administradora asignan o transfieren (API de Michelle: GET /api/leads, GET /api/leads/responsables y
// PATCH /api/leads/:codlea/responsable); el vendedor ve solo los suyos. Cambiar el responsable no cambia la etapa,
// el canal, el número de WhatsApp que lo recibió ni sus seguimientos. Los filtros se aplican en la pantalla.
// HU-035: gerencia y administración ven arriba el reparto automático por ausencia y los pendientes que no se
// pudieron asignar (con su motivo también en la fila del interesado).
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { mensajeError } from "../../lib/errores";
import { asignarLeadApi, leadsCentralApi, responsablesApi, sinRespuesta, useConsultaCentral } from "../../servicios/central";
import { Aviso, Campo, FilterBar, FilterSelect, Modal, SearchInput, Tabla, Vacio, useToast } from "../ui";
import { IconPhone, IconPin, IconWhatsapp } from "../Icons";
import { Pill } from "./Sprint2";
import { ETIQUETA_ESTADO, ModalContacto } from "./SeguimientoCentral";
import { compromisoDe, textoDia } from "../../lib/proximo";
import * as H from "../../lib/hu017";
import { ModalEtapaLead, ModalInteresLead } from "./EtapaLead";
import { AvisoConexion, BarraActualizacion, Paginador, capital, fechaCompleta } from "./Central";
import { ModalHistorialLead, UltimaActualizacion, useActualizaciones } from "./HistorialLead";
import RepartoAusencia from "./RepartoAusencia";
import { pendientesRepartoApi } from "../../servicios/reparto";
import { ayudaMotivo, textoMotivo } from "../../lib/reparto";
import { ORIGENES_CANONICOS, etiquetaCanalOrigen, origenHomologadoLead } from "../../lib/origenLeads";
import {
  AvatarIniciales,
  BadgeOrigen,
  ChipColor,
  ChipTecho,
  IcoActividad,
  IcoAvance,
  IcoCalendario,
  IcoCalendarioHoy,
  IcoConsultaWeb,
  IcoEditar,
  IcoSinResponsable,
  IcoTransferir,
  IcoUsuarioMas,
  IcoUsuarios,
  KpiTarjeta,
  MiniaturaMoto,
  useCatalogoModelosIndex,
} from "./LeadsVisuales";

const ESTADOS = ["Nuevo", "Contactado", "En seguimiento", "Cerrado", "Convertido"];
const TONO = { Nuevo: "celeste", Contactado: "marino", "En seguimiento": "ambar", Cerrado: "gris", Convertido: "verde" };
const ABIERTOS = ["Nuevo", "Contactado", "En seguimiento"];
const LIMITE = 50;
const limpio = (t) => String(t || "").trim().replace(/\s+/g, " ");
const GRID_LEADS = "xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1.45fr)_minmax(0,0.9fr)_minmax(0,0.85fr)_minmax(0,1.35fr)_auto]";

export default function LeadsCentral({ token = 0, recientes = [], modoReparto = null }) {
  const { puede } = useAuth();
  const gestiona = puede("leads.asignar");
  // HU-035: el estado del reparto lo consulta la página (también lo usa el formulario de registro)
  const gestionaReparto = Boolean(modoReparto) && puede("leads.ausencia");
  const modelosIndex = useCatalogoModelosIndex();
  const [searchParams, setSearchParams] = useSearchParams();
  const origenInicial = searchParams.get("origen") || "";
  const [f, setF] = useState({ estado: "", responsable: "", origen: origenInicial, sin: false, soloAbiertos: false, soloHoy: false });
  useEffect(() => {
    const qOrigen = searchParams.get("origen") || "";
    setF((prev) => (prev.origen === qOrigen ? prev : { ...prev, origen: qOrigen }));
  }, [searchParams]);
  const [texto, setTexto] = useState(""); const [buscar, setBuscar] = useState("");
  const [offset, setOffset] = useState(0);
  const [asignar, setAsignar] = useState(null);
  const [historial, setHistorial] = useState(null);
  const [avance, setAvance] = useState(null); // HU-016: registrar un avance sin salir de Leads
  // HU-017: cambiar etapa (con motivo al cerrar o reabrir) y color de interés también desde Leads
  const [etapaDe, setEtapaDe] = useState(""); const [colorDe, setColorDe] = useState("");
  const [detalleWeb, setDetalleWeb] = useState(null);
  // Última actualización de cada interesado (se guarda en la base con cada cambio)
  const { porLead, consulta: actualizaciones } = useActualizaciones();
  useEffect(() => { const t = setTimeout(() => setBuscar(limpio(texto).slice(0, 100).toLowerCase()), 250); return () => clearTimeout(t); }, [texto]);
  useEffect(() => { setOffset(0); }, [f, buscar]);
  const consulta = useConsultaCentral(() => leadsCentralApi(), [token], { clave: "leads-lista" });
  const [responsables, setResponsables] = useState(null);
  useEffect(() => { if (gestiona) responsablesApi().then(setResponsables).catch(() => setResponsables([])); }, [gestiona, token]);
  const datos = consulta.data;
  const todos = useMemo(() => datos?.leads || [], [datos]);
  const pendientes = useConsultaCentral(() => pendientesRepartoApi(), [token], { activo: gestionaReparto, clave: "reparto-pendientes" });
  const motivoPorLead = useMemo(() => new Map((pendientes.data?.items || []).map((p) => [p.codlea, p.motivo])), [pendientes.data]);
  // Después de un cambio se pide de nuevo el estado del reparto sin esperar al refresco automático (una lectura
  // normal descarta cualquier consulta anterior que siga en camino y pudiera traer el estado viejo)
  const refrescarTodo = () => { consulta.refrescar(true); actualizaciones.refrescar(true); if (gestionaReparto) { pendientes.refrescar(); modoReparto.refrescar(); } };
  // Un pendiente del reparto se asigna con el mismo formulario de HU-015 (con los datos completos si ya cargaron)
  const asignarPendiente = (p) => setAsignar(todos.find((l) => l.codlea === p.codlea)
    || { codlea: p.codlea, nomlea: p.nomlea, tellea: p.tellea, estlea: p.estado, canlea: "", modelo: null, responsable: null, sede: p.nomsed ? { nomsed: p.nomsed } : null });
  // Filtros en pantalla: etapa, origen homologado, responsable y búsqueda por nombre o celular
  const origenesDisponibles = useMemo(() => {
    const set = new Set(ORIGENES_CANONICOS);
    todos.forEach((l) => set.add(origenHomologadoLead(l)));
    return Array.from(set);
  }, [todos]);
  const hoy = new Date().toLocaleDateString("en-CA");
  const filtrados = useMemo(() => todos.filter((l) => {
    if (f.estado && l.estlea !== f.estado) return false;
    if (f.soloAbiertos && !ABIERTOS.includes(l.estlea)) return false;
    if (f.soloHoy && !(l.fecreglea && new Date(l.fecreglea).toLocaleDateString("en-CA") === hoy)) return false;
    if (f.origen && origenHomologadoLead(l) !== f.origen) return false;
    if (f.sin && l.responsable) return false;
    if (f.responsable && l.responsable?.codusu !== f.responsable) return false;
    if (buscar && !`${l.nomlea} ${l.tellea} ${l.modelo?.nommod || ""}`.toLowerCase().includes(buscar)) return false;
    return true;
  }), [todos, f, buscar, hoy]);
  const leads = filtrados.slice(offset, offset + LIMITE);
  const abiertosDe = (codusu) => todos.filter((l) => l.responsable?.codusu === codusu && ABIERTOS.includes(l.estlea)).length;
  const hayFiltro = Boolean(f.estado || f.origen || f.responsable || f.sin || f.soloAbiertos || f.soloHoy || buscar);
  const totalSinResp = useMemo(() => todos.filter((l) => !l.responsable).length, [todos]);
  const totalAbiertos = useMemo(() => todos.filter((l) => ABIERTOS.includes(l.estlea)).length, [todos]);
  const totalNuevos = useMemo(() => todos.filter((l) => l.estlea === "Nuevo").length, [todos]);
  const totalHoy = useMemo(() => todos.filter((l) => l.fecreglea && new Date(l.fecreglea).toLocaleDateString("en-CA") === hoy).length, [todos, hoy]);

  const cambiarOrigen = (valor) => {
    setF((prev) => ({ ...prev, origen: valor }));
    const next = new URLSearchParams(searchParams);
    if (valor) next.set("origen", valor); else next.delete("origen");
    setSearchParams(next, { replace: true });
  };
  const limpiarFiltros = () => {
    setF({ estado: "", responsable: "", origen: "", sin: false, soloAbiertos: false, soloHoy: false });
    setTexto("");
    if (searchParams.has("origen")) {
      const next = new URLSearchParams(searchParams);
      next.delete("origen");
      setSearchParams(next, { replace: true });
    }
  };
  // Si el servidor aún no ofrece la lista, se muestran los interesados registrados desde este equipo
  const sinLista = Boolean(consulta.error?.detalle?.sinRuta) && !datos;

  return (
    <div data-hu015>
      {sinLista ? <RecienRegistrados recientes={recientes} endpoint={consulta.error.detalle.endpoint} /> : <AvisoConexion consulta={consulta} que="los interesados" />}
      {!sinLista && <>
      {gestionaReparto && <RepartoAusencia modo={modoReparto} pendientes={pendientes} leads={todos} responsables={responsables} onAsignar={asignarPendiente} onCambio={refrescarTodo} />}

      {/* Indicadores interactivos con íconos (clic para filtrar en 1 toque) */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTarjeta
          etiqueta={gestiona ? "Interesados" : "Mis interesados"}
          valor={datos ? filtrados.length : "—"}
          nota={hayFiltro ? `de ${todos.length}` : "total"}
          icono={IcoUsuarios}
          tono="marino"
          activo={!hayFiltro && Boolean(datos)}
          onClick={hayFiltro ? limpiarFiltros : undefined}
        />
        {gestiona ? (
          <KpiTarjeta
            etiqueta="Sin responsable"
            valor={datos ? totalSinResp : "—"}
            nota={totalSinResp > 0 ? "por asignar" : "al día"}
            icono={IcoSinResponsable}
            tono={totalSinResp > 0 ? "ambar" : "marino"}
            activo={f.sin}
            onClick={() => setF((prev) => ({ ...prev, sin: !prev.sin, responsable: "" }))}
          />
        ) : (
          <KpiTarjeta
            etiqueta="Nuevos"
            valor={datos ? totalNuevos : "—"}
            nota="sin contactar"
            icono={IcoUsuarioMas}
            tono={totalNuevos > 0 ? "celeste" : "marino"}
            activo={f.estado === "Nuevo"}
            onClick={() => setF((prev) => ({ ...prev, estado: prev.estado === "Nuevo" ? "" : "Nuevo", soloAbiertos: false }))}
          />
        )}
        <KpiTarjeta
          etiqueta="Abiertos"
          valor={datos ? totalAbiertos : "—"}
          nota="en proceso"
          icono={IcoActividad}
          tono="celeste"
          activo={f.soloAbiertos}
          onClick={() => setF((prev) => ({ ...prev, soloAbiertos: !prev.soloAbiertos, estado: "" }))}
        />
        <KpiTarjeta
          etiqueta="Hoy"
          valor={datos ? totalHoy : "—"}
          nota="registrados"
          icono={IcoCalendarioHoy}
          tono={totalHoy > 0 ? "verde" : "marino"}
          activo={f.soloHoy}
          onClick={() => setF((prev) => ({ ...prev, soloHoy: !prev.soloHoy }))}
        />
      </div>

      {/* Barra única compacta de filtros */}
      <FilterBar hayFiltro={hayFiltro} onLimpiar={limpiarFiltros}>
        <SearchInput id="lc-buscar" value={texto} maxLength={100} onChange={setTexto} placeholder="Buscar cliente, celular o modelo…" className="min-w-[200px] flex-1" />
        <FilterSelect id="lc-estado" ariaLabel="Etapa" value={f.estado} onChange={(v) => setF({ ...f, estado: v, soloAbiertos: false })}>
          <option value="">Todas las etapas</option>
          {ESTADOS.map((e) => <option key={e} value={e}>{ETIQUETA_ESTADO[e] || e}</option>)}
        </FilterSelect>
        <FilterSelect id="lc-origen" ariaLabel="Origen" value={f.origen} onChange={cambiarOrigen}>
          <option value="">Todos los orígenes</option>
          {origenesDisponibles.map((o) => <option key={o} value={o}>{o}</option>)}
        </FilterSelect>
        {gestiona && (
          <FilterSelect id="lc-resp" ariaLabel="Responsable" value={f.sin ? "__sin" : f.responsable} onChange={(v) => setF({ ...f, sin: v === "__sin", responsable: v === "__sin" ? "" : v })}>
            <option value="">Todos los responsables</option>
            <option value="__sin">Sin responsable</option>
            {(responsables || []).map((r) => <option key={r.codusu} value={r.codusu}>{r.nombre}{r.rol !== "Vendedor" ? ` (${r.rol})` : ""}</option>)}
          </FilterSelect>
        )}
        <BarraActualizacion consulta={consulta} />
      </FilterBar>

      {datos && filtrados.length === 0 ? (
        <Vacio
          titulo={hayFiltro ? "No hay interesados con esos filtros" : gestiona ? "Todavía no hay interesados registrados" : "No tienes interesados asignados"}
          texto={hayFiltro ? "Limpia los filtros o busca con otro dato." : "Regístralos con «Registrar interesado»."}
        />
      ) : datos && (
        <>
          <div className="overflow-hidden rounded-xl2 border border-slate-200/80 bg-white shadow-card dark:border-white/10 dark:bg-[#121a2b]">
            {/* Cabecera limpia de 6 columnas (escritorio) */}
            <div className={`hidden items-center gap-4 border-b border-slate-200/70 bg-slate-50/80 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-white/10 dark:bg-white/[0.03] xl:grid ${GRID_LEADS}`}>
              <span>Interesado</span>
              <span>Vehículo y origen</span>
              <span>Responsable</span>
              <span>Etapa</span>
              <span>Última actividad</span>
              <span className="text-right">Acciones</span>
            </div>

            <ul className="divide-y divide-slate-100 dark:divide-white/[0.07]">
              {leads.map((l) => {
                const compromiso = compromisoDe(l);
                const { origen, secundario } = etiquetaCanalOrigen(l);
                const modeloCatalogo = modelosIndex.buscar(l.codmod || l.modelo?.codmod, l.modelo?.nommod);
                const textoColor = (l.colorPreferencia?.nombre || l.collea) ? capital(H.textoColor(l.colorPreferencia, l.collea)) : "";
                const techoLead = H.techoEfectivoLead(l);
                const tel9 = String(l.tellea || "").replace(/\D/g, "").slice(-9);
                const sinResp = !l.responsable;
                return (
                  <li
                    key={l.codlea}
                    data-lead={l.codlea}
                    className={`grid grid-cols-1 gap-3.5 px-4 py-3.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.025] xl:items-center xl:gap-4 ${GRID_LEADS}`}
                  >
                    {/* 1. Interesado */}
                    <div className="flex min-w-0 items-start gap-3">
                      <AvatarIniciales nombre={l.nomlea} className="mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="min-w-0 truncate text-[14px] font-bold text-marino dark:text-white" title={l.nomlea}>{l.nomlea}</p>
                          <span className="cifra shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500 dark:bg-white/10 dark:text-slate-300">
                            N° {l.codlea}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-slate-500 dark:text-slate-400">
                          <span className="cifra inline-flex items-center gap-1">
                            <IconPhone className="h-3 w-3 opacity-70" />
                            {l.tellea || "Sin celular"}
                          </span>
                          {l.sede && (
                            <span className="inline-flex items-center gap-1">
                              <IconPin className="h-3 w-3 opacity-70" />
                              {l.sede.nomsed}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="cifra text-[11px] text-slate-400">{fechaCompleta(l.fecreglea)}</span>
                          {l.orilea === "Web" && l.obslea && (
                            <button
                              type="button"
                              data-consulta-web
                              onClick={() => setDetalleWeb(l)}
                              className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-200/80 transition hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/25"
                            >
                              <IcoConsultaWeb className="h-3 w-3" />
                              <span>Consulta web</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 2. Vehículo (foto real Torito + color) y origen */}
                    <div className="flex min-w-0 items-center gap-3">
                      <MiniaturaMoto
                        modelo={modeloCatalogo}
                        nommod={l.modelo?.nommod}
                        color={textoColor}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-[13.5px] font-semibold text-marino dark:text-white">
                          {l.modelo?.nommod || <span className="font-normal text-slate-400">Sin modelo</span>}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <ChipColor
                            texto={textoColor}
                            estado={l.colorPreferencia?.estado || ""}
                            historico={H.esHistorico(l.colorPreferencia)}
                            puedeEditar
                            onEditar={() => setColorDe(String(l.codlea))}
                          />
                        </div>
                        {techoLead && (
                          <div className="pt-0.5">
                            <ChipTecho techo={techoLead} onEditar={() => setColorDe(String(l.codlea))} />
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <BadgeOrigen origen={origen} secundario={secundario} receptor={l.whatsapp?.numcwa} />
                          {l.whatsapp?.numcwa && (
                            <span className="cifra text-[11px] text-slate-400" title={`WhatsApp corporativo ${l.whatsapp.numcwa}`}>
                              · {l.whatsapp.numcwa}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 3. Responsable */}
                    <div className="min-w-0" data-responsable={l.responsable?.codusu || ""}>
                      {l.responsable ? (
                        <div className="flex items-center gap-2">
                          <AvatarIniciales nombre={l.responsable.nombre} tamano="sm" neutro />
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-marino dark:text-white">{l.responsable.nombre}</p>
                            {!l.responsable.activo && (
                              <span className="block text-[11px] font-semibold text-acento">Sin acceso activo</span>
                            )}
                            {l.asignado_desde && (
                              <span className="cifra block truncate text-[11px] text-slate-400">{fechaCompleta(l.asignado_desde)}</span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <Pill tono="ambar">
                            <IcoSinResponsable className="h-3 w-3" />
                            Sin responsable
                          </Pill>
                          {motivoPorLead.has(l.codlea) && (
                            <span
                              className="block text-[11.5px] font-medium text-amber-700 dark:text-amber-300"
                              title={ayudaMotivo(motivoPorLead.get(l.codlea))}
                              data-motivo-reparto
                            >
                              {textoMotivo(motivoPorLead.get(l.codlea))}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 4. Etapa interactiva + próximo contacto */}
                    <div className="flex flex-wrap items-center gap-2 xl:flex-col xl:items-start xl:gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEtapaDe(String(l.codlea))}
                        data-cambiar-etapa
                        title="Cambiar etapa del interesado"
                        className="group/etapa inline-flex items-center gap-1 rounded-full transition hover:ring-2 hover:ring-marino/20 dark:hover:ring-white/25"
                      >
                        <Pill tono={TONO[l.estlea] || "gris"}>
                          <span>{ETIQUETA_ESTADO[l.estlea] || l.estlea}</span>
                          <IcoEditar className="h-3 w-3 opacity-55 transition group-hover/etapa:opacity-100" />
                        </Pill>
                      </button>
                      {compromiso && (
                        <span
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold ${
                            compromiso.vencido
                              ? "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300"
                              : compromiso.hoy
                                ? "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                                : "text-slate-500 dark:text-slate-400"
                          }`}
                          data-proximo-lead={l.codlea}
                        >
                          <IcoCalendario className="h-3 w-3 shrink-0" />
                          <span>{compromiso.hoy ? "Hoy" : textoDia(compromiso.fecha)}</span>
                        </span>
                      )}
                    </div>

                    {/* 5. Última actividad (abre historial completo) */}
                    <div className="min-w-0">
                      <UltimaActualizacion
                        act={porLead.get(String(l.codlea))}
                        respaldo={{ fecha: l.fecreglea, detalle: "Registrado", usuario: "" }}
                        onAbrir={() => setHistorial(l)}
                      />
                    </div>

                    {/* 6. Acciones con jerarquía visual e íconos */}
                    <div className="flex flex-wrap items-center gap-1.5 xl:justify-end">
                      <button
                        type="button"
                        onClick={() => setAvance(l)}
                        data-registrar-avance
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-marino-700 px-2.5 text-[12px] font-semibold text-white shadow-sm transition hover:bg-marino dark:bg-white dark:text-marino dark:hover:bg-slate-100"
                        title="Registrar un avance o contacto"
                      >
                        <IcoAvance className="h-3.5 w-3.5" />
                        <span>Avance</span>
                      </button>

                      {gestiona && (
                        <button
                          type="button"
                          onClick={() => setAsignar(l)}
                          title={sinResp ? "Asignar vendedor responsable" : "Transferir a otro responsable"}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition ${
                            sinResp
                              ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
                              : "border-slate-200/90 bg-white text-slate-700 hover:border-marino/35 hover:bg-marino-50/70 hover:text-marino dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/10"
                          }`}
                        >
                          {sinResp ? <IcoUsuarioMas className="h-3.5 w-3.5" /> : <IcoTransferir className="h-3.5 w-3.5" />}
                          <span>{sinResp ? "Asignar" : "Transferir"}</span>
                        </button>
                      )}

                      {tel9.length === 9 && (
                        <a
                          target="_blank"
                          rel="noopener noreferrer"
                          href={`https://wa.me/51${tel9}`}
                          aria-label={`Abrir WhatsApp de ${l.nomlea}`}
                          title="Abrir WhatsApp"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                        >
                          <IconWhatsapp className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <Paginador total={filtrados.length} limite={LIMITE} offset={offset} onCambio={setOffset} />
        </>
      )}

      </>}
      <Modal abierto={!!detalleWeb} onClose={() => setDetalleWeb(null)} titulo="Consulta recibida desde la web">
        {detalleWeb && (
          <div data-detalle-consulta-web className="space-y-3 text-[14px]">
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-white/5">
              <AvatarIniciales nombre={detalleWeb.nomlea} />
              <div>
                <p className="font-semibold text-marino dark:text-white">{detalleWeb.nomlea}</p>
                <p className="text-[12.5px] text-slate-500">{detalleWeb.tellea} · {detalleWeb.sede?.nomsed || "Sin sede"}</p>
              </div>
            </div>
            <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-700 dark:text-slate-200">{detalleWeb.obslea}</p>
          </div>
        )}
      </Modal>
      <ModalAsignar lead={asignar} responsables={responsables} abiertosDe={abiertosDe} onClose={() => setAsignar(null)} onHecho={refrescarTodo} />
      <ModalHistorialLead lead={historial} onClose={() => setHistorial(null)} />
      <ModalEtapaLead lead={etapaDe ? todos.find((x) => String(x.codlea) === etapaDe) || null : null} onClose={() => setEtapaDe("")} onHecho={refrescarTodo} />
      <ModalInteresLead lead={colorDe ? todos.find((x) => String(x.codlea) === colorDe) || null : null} onClose={() => setColorDe("")} onHecho={refrescarTodo} />
      <ModalContacto lead={avance && { codlea: avance.codlea, nomlea: avance.nomlea, tellea: avance.tellea, estlea: avance.estlea, codmod: avance.modelo?.codmod || avance.codmod, nommod: avance.modelo?.nommod || avance.nommod, colorPreferencia: avance.colorPreferencia, collea: avance.collea, techoPreferencia: avance.techoPreferencia, obslea: avance.obslea, proximoContacto: avance.proximoContacto ?? null }}
        onClose={() => setAvance(null)} onHecho={() => { consulta.refrescar(true); actualizaciones.refrescar(true); }} />
    </div>
  );
}

// Asignar (sin responsable) o transferir (con motivo breve)
function ModalAsignar({ lead: inicial, responsables, abiertosDe, onClose, onHecho }) {
  const toast = useToast();
  const [lead, setLead] = useState(null);
  const [codusu, setCodusu] = useState(""); const [motivo, setMotivo] = useState("");
  const [err, setErr] = useState({}); const [enviando, setEnviando] = useState(false); const [aviso, setAviso] = useState(null);
  useEffect(() => { setLead(inicial); setCodusu(""); setMotivo(""); setErr({}); setAviso(null); }, [inicial?.codlea]); // eslint-disable-line react-hooks/exhaustive-deps
  const opciones = useMemo(() => (responsables || []).filter((r) => r.activo && r.codusu !== lead?.responsable?.codusu), [responsables, lead]);
  if (!inicial || !lead) return null;
  const transferencia = Boolean(lead.responsable);
  const elegido = opciones.find((r) => r.codusu === codusu);
  const largo = [...limpio(motivo)].length;

  function validar() {
    const x = {};
    if (!codusu) x.codusu = "Elige quién atenderá a este interesado.";
    else if (!elegido) x.codusu = "Ese usuario no está activo o no tiene un rol comercial.";
    if (transferencia && largo < 5) x.motivo = "Indica un motivo breve de la transferencia (mínimo 5 caracteres).";
    if (largo > 250) x.motivo = "El motivo admite hasta 250 caracteres.";
    setErr(x);
    return Object.keys(x).length === 0;
  }
  async function guardar(e) {
    e.preventDefault();
    if (enviando || !validar()) return;
    setEnviando(true); setAviso(null);
    try {
      await asignarLeadApi(lead.codlea, { codusuNuevo: codusu, codusuEsperado: lead.responsable?.codusu ?? null, motivo: limpio(motivo) });
      toast(transferencia ? `Interesado transferido a ${elegido.nombre}` : `Interesado asignado a ${elegido.nombre}`);
      onHecho(); onClose();
    } catch (er) {
      if (er.status === 409) {
        // Otra persona cambió el responsable: no se sobrescribe; se actualiza la lista para ver el vigente
        setCodusu(""); onHecho();
        setAviso({ tipo: "error", t: "Otra persona cambió el responsable de este interesado mientras lo revisabas. Cierra y vuelve a abrirlo para ver el responsable vigente." });
      } else if (sinRespuesta(er)) {
        setAviso({ tipo: "aviso", t: "No se pudo confirmar si se guardó. Vuelve a intentarlo (no se duplicará) o usa Actualizar para ver el responsable vigente." });
      } else setAviso({ tipo: "error", t: mensajeError(er) });
    } finally { setEnviando(false); }
  }
  return (
    <Modal abierto onClose={onClose} titulo={transferencia ? `Transferir a ${lead.nomlea}` : `Asignar a ${lead.nomlea}`} ancho="max-w-lg"
      confirmarGuardar={{ titulo: transferencia ? "¿Transferir este interesado?" : "¿Asignar este interesado?", texto: `${lead.nomlea} quedará a cargo de ${elegido?.nombre || "—"}. Se conservan su etapa, canal, número de WhatsApp, moto de interés y seguimientos.`, boton: transferencia ? "Transferir" : "Asignar", validar }}
      pie={<><button className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button><button form="f-asignar-lead" className="btn btn-primary !py-2" disabled={enviando}>{enviando ? "Guardando…" : transferencia ? "Transferir" : "Asignar"}</button></>}>
      <form id="f-asignar-lead" onSubmit={guardar} className="space-y-4" noValidate>
        <div className="rounded-xl bg-slate-50 px-4 py-3 text-[13.5px] dark:bg-white/5">
          <p className="font-semibold text-marino dark:text-white">{lead.nomlea} · {lead.tellea || "sin celular"}</p>
          <p className="text-slate-500">{lead.modelo?.nommod || "Sin modelo"}, {lead.canlea}{lead.whatsapp ? ` (${lead.whatsapp.numcwa})` : ""}, {lead.estlea}</p>
          <p className="mt-1 text-slate-500">Responsable actual: <b className="text-marino dark:text-white">{lead.responsable?.nombre || "sin responsable"}</b></p>
        </div>
        <Campo etiqueta="Nuevo responsable" error={err.codusu}>
          <select id="asig-responsable" className="field-input" value={codusu} onChange={(e) => setCodusu(e.target.value)}>
            <option value="">{responsables === null ? "Cargando responsables…" : opciones.length ? "Elige el responsable" : "No hay otros usuarios comerciales activos"}</option>
            {opciones.map((r) => { const n = abiertosDe(r.codusu); return <option key={r.codusu} value={r.codusu}>{r.nombre} ({r.rol}), {n} abierto{n === 1 ? "" : "s"}</option>; })}
          </select>
        </Campo>
        <Campo etiqueta={transferencia ? "Motivo de la transferencia" : "Motivo (opcional)"} error={err.motivo} ayuda={`${largo}/250. Un texto breve; no transcribas conversaciones.`}>
          <input id="asig-motivo" className="field-input" maxLength={270} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={transferencia ? "Ej: vacaciones del vendedor" : ""} />
        </Campo>
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.t}</Aviso>}
      </form>
    </Modal>
  );
}


// ---------------------------------------------------------------------------------------------
// Interesados registrados desde este equipo (mientras la lista completa no esté disponible)
// ---------------------------------------------------------------------------------------------
function RecienRegistrados({ recientes, endpoint }) {
  return (
    <div className="space-y-4" data-sin-api={endpoint} data-recientes>
      <Aviso tipo="aviso">La lista completa de interesados todavía no está disponible. Puedes registrar interesados con normalidad: los que registres desde este equipo aparecen aquí.</Aviso>
      {recientes.length === 0 ? <Vacio titulo="Todavía no registraste interesados" texto="Regístralos con «Registrar interesado»." /> : (
        <Tabla columnas={["N°", "Interesado", "Modelo", "Canal", "Responsable", "Registrado"]}>
          {recientes.map((l) => (
            <tr key={l.codlea || l.id} data-reciente={l.codlea}>
              <td className="px-4 py-3 font-semibold">#{l.codlea}</td>
              <td className="px-4 py-3"><span className="font-semibold text-marino dark:text-white">{l.contacto}</span><span className="block text-[12px] text-slate-400">{l.telefono}</span></td>
              <td className="px-4 py-3">{l.nombreModelo || "—"}{l.color && <span className="block text-[12px] text-slate-400">{capital(l.color)}</span>}</td>
              <td className="px-4 py-3">{l.canal}{l.sede && <span className="block text-[12px] text-slate-400">Sede {l.sede}</span>}</td>
              <td className="px-4 py-3">{l.responsable || "—"}</td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">{l.registrado ? fechaCompleta(l.registrado) : l.fecha}</td>
            </tr>
          ))}
        </Tabla>
      )}
    </div>
  );
}
