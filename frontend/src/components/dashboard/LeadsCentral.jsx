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
import { Aviso, Campo, FilterBar, FilterSelect, Modal, SearchInput, Stat, Tabla, Vacio, btnMini, useToast } from "../ui";
import { Pill } from "./Sprint2";
import { ETIQUETA_ESTADO, ModalContacto } from "./SeguimientoCentral";
import { compromisoDe, textoDia } from "../../lib/proximo";
import * as H from "../../lib/hu017";
import { ModalColorLead, ModalEtapaLead } from "./EtapaLead";
import { AvisoConexion, BarraActualizacion, Paginador, capital, fechaCompleta } from "./Central";
import { ModalHistorialLead, UltimaActualizacion, useActualizaciones } from "./HistorialLead";
import RepartoAusencia from "./RepartoAusencia";
import { pendientesRepartoApi } from "../../servicios/reparto";
import { ayudaMotivo, textoMotivo } from "../../lib/reparto";
import { ORIGENES_CANONICOS, etiquetaCanalOrigen, origenHomologadoLead } from "../../lib/origenLeads";

const ESTADOS = ["Nuevo", "Contactado", "En seguimiento", "Cerrado", "Convertido"];
const TONO = { Nuevo: "celeste", Contactado: "marino", "En seguimiento": "ambar", Cerrado: "gris", Convertido: "verde" };
const ABIERTOS = ["Nuevo", "Contactado", "En seguimiento"];
const LIMITE = 50;
const limpio = (t) => String(t || "").trim().replace(/\s+/g, " ");

export default function LeadsCentral({ token = 0, recientes = [], modoReparto = null }) {
  const { puede } = useAuth();
  const gestiona = puede("leads.asignar");
  // HU-035: el estado del reparto lo consulta la página (también lo usa el formulario de registro)
  const gestionaReparto = Boolean(modoReparto) && puede("leads.ausencia");
  const [searchParams, setSearchParams] = useSearchParams();
  const origenInicial = searchParams.get("origen") || "";
  const [f, setF] = useState({ estado: "", responsable: "", origen: origenInicial, sin: false });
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
  const filtrados = useMemo(() => todos.filter((l) => {
    if (f.estado && l.estlea !== f.estado) return false;
    if (f.origen && origenHomologadoLead(l) !== f.origen) return false;
    if (f.sin && l.responsable) return false;
    if (f.responsable && l.responsable?.codusu !== f.responsable) return false;
    if (buscar && !`${l.nomlea} ${l.tellea}`.toLowerCase().includes(buscar)) return false;
    return true;
  }), [todos, f, buscar]);
  const leads = filtrados.slice(offset, offset + LIMITE);
  const abiertosDe = (codusu) => todos.filter((l) => l.responsable?.codusu === codusu && ABIERTOS.includes(l.estlea)).length;
  const hoy = new Date().toLocaleDateString("en-CA");
  const hayFiltro = Boolean(f.estado || f.origen || f.responsable || f.sin || buscar);
  const cambiarOrigen = (valor) => {
    setF((prev) => ({ ...prev, origen: valor }));
    const next = new URLSearchParams(searchParams);
    if (valor) next.set("origen", valor); else next.delete("origen");
    setSearchParams(next, { replace: true });
  };
  const limpiarFiltros = () => {
    setF({ estado: "", responsable: "", origen: "", sin: false });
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
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat etiqueta={gestiona ? "Interesados" : "Mis interesados"} valor={datos ? filtrados.length : "—"} nota={hayFiltro ? "Con estos filtros" : "Registrados en total"} />
        {gestiona ? <Stat etiqueta="Sin responsable" valor={datos ? todos.filter((l) => !l.responsable).length : "—"} tono={todos.some((l) => !l.responsable) ? "ambar" : "marino"} nota="Pendientes" />
          : <Stat etiqueta="Abiertos" valor={todos.filter((l) => ABIERTOS.includes(l.estlea)).length} />}
        <Stat etiqueta="Abiertos" valor={datos ? todos.filter((l) => ABIERTOS.includes(l.estlea)).length : "—"} nota="En proceso" />
        <Stat etiqueta="Registrados hoy" valor={todos.filter((l) => l.fecreglea && new Date(l.fecreglea).toLocaleDateString("en-CA") === hoy).length} />
      </div>

      <FilterBar hayFiltro={hayFiltro} onLimpiar={limpiarFiltros}>
        <SearchInput id="lc-buscar" value={texto} maxLength={100} onChange={setTexto} placeholder="Buscar nombre o celular…" className="min-w-[200px] flex-1" />
        <FilterSelect id="lc-estado" ariaLabel="Etapa" value={f.estado} onChange={(v) => setF({ ...f, estado: v })}>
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

      {datos && filtrados.length === 0 ? <Vacio titulo={hayFiltro ? "No hay interesados con esos filtros" : gestiona ? "Todavía no hay interesados registrados" : "No tienes interesados asignados"} texto={hayFiltro ? "Limpia los filtros o busca con otro dato." : "Regístralos con «Registrar interesado»."} /> : datos && (
        <>
          <Tabla columnas={["Registrado", "Interesado", "Moto de interés", "Llegó por", "Responsable", "Etapa", "Última actualización", "Acciones"]}>
            {leads.map((l) => {
              const compromiso = compromisoDe(l);
              return (
                <tr key={l.codlea} className="align-top" data-lead={l.codlea}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fechaCompleta(l.fecreglea)}<span className="block text-[12px] text-slate-400">N° {l.codlea}</span></td>
                  <td className="px-4 py-3"><p className="font-semibold text-marino dark:text-white">{l.nomlea}</p><p className="text-[12.5px] text-slate-400">{l.tellea || "Sin celular"}{l.sede ? ` · ${l.sede.nomsed}` : ""}</p>{l.orilea === "Web" && l.obslea && <button type="button" className="mt-1 text-left text-[12.5px] font-semibold text-marino dark:text-white" data-consulta-web onClick={() => setDetalleWeb(l)}>Ver consulta web</button>}</td>
                <td className="px-4 py-3">{l.modelo?.nommod || <span className="text-slate-400">Sin modelo</span>}{(l.colorPreferencia?.nombre || l.collea) && <span className="block text-[12px] text-slate-400" data-color-lead={l.colorPreferencia?.estado || ""}>{capital(H.textoColor(l.colorPreferencia, l.collea))}{H.esHistorico(l.colorPreferencia) && " (anterior)"}</span>}
                  {l.codmod && <button type="button" className="mt-0.5 block text-[12px] font-semibold text-marino-700 underline-offset-2 hover:underline dark:text-white/80" onClick={() => setColorDe(String(l.codlea))} data-cambiar-color>Cambiar color</button>}</td>
                  <td className="px-4 py-3">{(() => { const { origen, secundario } = etiquetaCanalOrigen(l); return (<><span className="font-medium text-marino dark:text-white">{origen}</span>{secundario && <span className="block text-[12px] text-slate-400">{secundario}</span>}{l.whatsapp && <span className="block text-[12px] text-slate-400">Recibido en {l.whatsapp.numcwa}</span>}</>); })()}</td>
                  <td className="px-4 py-3" data-responsable={l.responsable?.codusu || ""}>{l.responsable ? <><span className="font-semibold text-marino dark:text-white">{l.responsable.nombre}</span>{!l.responsable.activo && <span className="block text-[12px] font-semibold text-acento">Sin acceso activo</span>}{l.asignado_desde && <span className="block text-[12px] text-slate-400">Desde {fechaCompleta(l.asignado_desde)}</span>}</> : <><Pill tono="ambar">Sin responsable</Pill>{motivoPorLead.has(l.codlea) && <span className="mt-1 block text-[12px] font-medium text-amber-700 dark:text-amber-300" title={ayudaMotivo(motivoPorLead.get(l.codlea))} data-motivo-reparto>{textoMotivo(motivoPorLead.get(l.codlea))}</span>}</>}</td>
                  <td className="px-4 py-3"><Pill tono={TONO[l.estlea] || "gris"}>{ETIQUETA_ESTADO[l.estlea] || l.estlea}</Pill>
                    <button type="button" className="mt-0.5 block text-[12px] font-semibold text-marino-700 underline-offset-2 hover:underline dark:text-white/80" onClick={() => setEtapaDe(String(l.codlea))} data-cambiar-etapa>Cambiar etapa</button>
                    {compromiso && <span className={`mt-1 block whitespace-nowrap text-[12px] ${compromiso.vencido ? "font-semibold text-red-700 dark:text-red-300" : "text-slate-500"}`} data-proximo-lead={l.codlea}>Próximo: {compromiso.hoy ? "hoy" : textoDia(compromiso.fecha)}</span>}
                  </td>
                  <td className="min-w-[13rem] max-w-[16rem] px-4 py-3"><UltimaActualizacion act={porLead.get(String(l.codlea))} respaldo={{ fecha: l.fecreglea, detalle: "Registrado", usuario: "" }} onAbrir={() => setHistorial(l)} /></td>
                  <td className="px-4 py-3"><div className="flex flex-wrap gap-1.5">
                    {gestiona && <button className={btnMini} onClick={() => setAsignar(l)}>{l.responsable ? "Transferir" : "Asignar"}</button>}
                    <button className={btnMini} onClick={() => setAvance(l)} data-registrar-avance>Registrar avance</button>
                    {l.tellea && <a className={btnMini} target="_blank" rel="noopener noreferrer" href={`https://wa.me/51${String(l.tellea).replace(/\D/g, "").slice(-9)}`}>WhatsApp</a>}
                  </div></td>
                </tr>
              );
            })}
          </Tabla>
          <Paginador total={filtrados.length} limite={LIMITE} offset={offset} onCambio={setOffset} />
        </>
      )}

      </>}
      <Modal abierto={!!detalleWeb} onClose={() => setDetalleWeb(null)} titulo="Consulta recibida desde la web">
        {detalleWeb && <div data-detalle-consulta-web className="space-y-3 text-[14px]"><p className="font-semibold">{detalleWeb.nomlea}</p><p className="text-slate-500">{detalleWeb.tellea} · {detalleWeb.sede?.nomsed || "Sin sede"}</p><p className="whitespace-pre-wrap break-words">{detalleWeb.obslea}</p></div>}
      </Modal>
      <ModalAsignar lead={asignar} responsables={responsables} abiertosDe={abiertosDe} onClose={() => setAsignar(null)} onHecho={refrescarTodo} />
      <ModalHistorialLead lead={historial} onClose={() => setHistorial(null)} />
      <ModalEtapaLead lead={etapaDe ? todos.find((x) => String(x.codlea) === etapaDe) || null : null} onClose={() => setEtapaDe("")} onHecho={refrescarTodo} />
      <ModalColorLead lead={colorDe ? todos.find((x) => String(x.codlea) === colorDe) || null : null} onClose={() => setColorDe("")} onHecho={() => consulta.refrescar(true)} />
      <ModalContacto lead={avance && { codlea: avance.codlea, nomlea: avance.nomlea, tellea: avance.tellea, estlea: avance.estlea, codmod: avance.modelo?.codmod, nommod: avance.modelo?.nommod, proximoContacto: avance.proximoContacto ?? null }}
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
