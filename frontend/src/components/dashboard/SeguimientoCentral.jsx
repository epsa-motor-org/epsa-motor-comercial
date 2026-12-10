// Seguimiento de interesados con la base central (docs/supabase-sprint2-conexiones.sql y supabase-sprint2-mejoras.sql)
// El vendedor ve los interesados que tiene asignados (HU-015) y registra cada contacto: qué pasó, el nuevo
// estado (contactado, en seguimiento, venta concretada o cerrado) y el próximo contacto. El gerente y la
// administradora ven a todo el equipo. Cada registro queda en seguimientolead, cambia lead.estlea y deja su
// huella en el historial (historiallead) y en la última actualización del interesado.
// La lista va en filas: interesado, próximo contacto, última actualización (abre el historial), estado con color y acciones.
// HU-019: la bandeja la entrega la base (hu019_seguimientos_pendientes): pendientes por urgencia en el día de Lima
// (vencidos, para hoy, sin fecha y próximos), con sus conteos y el filtro por responsable. Se completa con
// seguimiento_listar para la etapa, el color y la pestaña Cerrados. Semáforo rojo/ámbar/verde (lib/seguimiento.js).
// HU-018: el próximo contacto es un día de Lima. Se programa o reprograma con «Programar»/«Reprogramar» en la fila
// (hu018_programar_proximo_contacto, con versión) o al registrar un avance. En el avance, la fecha vacía mantiene el
// compromiso; al cerrar, la base lo quita (lib/proximo.js y ProximoContacto.jsx).
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useApp } from "../../store/appStore.jsx";
import { seguimientoListarApi, seguimientoRegistrarApi, seguimientosPendientesApi, ventasListarApi } from "../../lib/api";
import { DETALLE_MAX, TIPOS_AVANCE, TIPO_INICIAL, avanceGuardadoEn, datosAvance, errorDetalle, interesadoDesactualizado, largo, largoDetalle } from "../../lib/avances";
import { mensajeError } from "../../lib/errores";
import { hoyLocal as hoyLima, limpiarTexto } from "../../lib/validar";
import { ESTADOS_VISUALES, VISTAS, contar, conteosDesdeResumen, diaProximo, enVista, esAbierto, estadoVisual, ordenarComoBandeja, ordenarPorActividad, situacion, unirConDetalle } from "../../lib/seguimiento";
import { sinRespuesta, useConsultaCentral } from "../../servicios/central";
import { Aviso, Campo, Card, Modal, PageHeader, Stat, Vacio, btnMini, useToast } from "../ui";
import { ModalHistorialLead, UltimaActualizacion, useActualizaciones } from "./HistorialLead";
import { Pestanas, Pill } from "./Sprint2";
import { AvisoConexion, BarraActualizacion, capital, sinApi } from "./Central";
import SeccionPendiente from "./SeccionPendiente";
import { compromisoDe, errorProximo, instanteDeDia, mensajeProximo, proximoDesactualizado, textoCompromiso, textoDia } from "../../lib/proximo";
import { ModalProximoContacto } from "./ProximoContacto";

// ---------------------------------------------------------------------------------------------
// Estados y tipos de contacto (los mismos que acepta la base)
// ---------------------------------------------------------------------------------------------
export const ETIQUETA_ESTADO = { Nuevo: "Nuevo", Contactado: "Contactado", "En seguimiento": "En seguimiento", Convertido: "Venta concretada", Cerrado: "Cerrado sin venta" };
export const ABIERTO = esAbierto;
export { ESTADOS_VISUALES, estadoVisual, situacion };
const ETAPAS = ["Nuevo", "Contactado", "En seguimiento", "Convertido", "Cerrado"];
// Acción principal de cada fila (HU-019: una acción directa por fila; las demás quedan como secundarias)
const btnPrincipal = "inline-flex items-center gap-1.5 rounded-lg bg-marino-700 px-2.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-marino-800 dark:bg-white dark:text-marino dark:hover:bg-slate-100";
const PAGOS = ["Contado", "Financiamiento", "Crédito directo"];
const celular9 = (t) => String(t || "").replace(/\D/g, "").slice(-9);

// Lista de interesados y su historial (vendedor: los suyos; gerencia: todos)
export function useSeguimiento() {
  return useConsultaCentral(() => seguimientoListarApi().then((r) => (Array.isArray(r) ? r : [])), [], { clave: "seguimiento" });
}
// HU-019 · Bandeja de pendientes de la base. Con un responsable elegido (gerencia), la base filtra por él.
export function usePendientes(responsable = null) {
  return useConsultaCentral(() => seguimientosPendientesApi(responsable), [responsable], { clave: `pendientes:${responsable || "todos"}` });
}
// Ventas concretadas con quien las concretó (vendedor: las suyas; gerencia: todas)
export function useVentas() {
  return useConsultaCentral(() => ventasListarApi().then((r) => (Array.isArray(r) ? r : [])), [], { clave: "ventas" });
}

// Última actualización a partir del seguimiento (si el SQL de mejoras aún no está)
export function respaldoActualizacion(l) {
  const h = l.historial?.[0];
  if (h) return { fecha: h.fecha, detalle: `${h.tipo === "Venta" ? "Venta concretada" : h.tipo}${h.detalle && h.tipo !== "Venta" ? `: ${h.detalle}` : ""}`, usuario: h.usuario };
  return { fecha: l.fecreglea, detalle: l.tipreglea === "Web" ? "Registrado desde la web" : "Registrado", usuario: "" };
}

// ---------------------------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------------------------
export default function SeguimientoCentral() {
  const { puede } = useAuth();
  const gestiona = puede("leads.asignar");
  const { state, pathname } = useLocation();
  const nav = useNavigate();
  const consulta = useSeguimiento();
  const { porLead, consulta: actualizaciones } = useActualizaciones();
  const [vista, setVista] = useState("pendientes");
  const [resp, setResp] = useState("");
  // HU-019: la bandeja de la base filtra por responsable; «Sin responsable» se filtra aquí (la base no lo distingue)
  const respServidor = gestiona && resp && resp !== "__sin" ? resp : null;
  const bandeja = usePendientes(respServidor);
  // Si la bandeja aún no existe en la base conectada, se usa la clasificación propia sobre seguimiento_listar
  const sinBandeja = Boolean(bandeja.error?.detalle?.faltaSql || bandeja.error?.status === 404);
  const [etapa, setEtapa] = useState("");
  const [texto, setTexto] = useState("");
  const [registrar, setRegistrar] = useState(null); // { lead, modo: "avance" | "venta" }
  const [programarDe, setProgramarDe] = useState("");
  const [historial, setHistorial] = useState(null);
  const todos = useMemo(() => consulta.data || [], [consulta.data]);
  // El día de referencia es el de la base (Lima); mientras llega, el de Lima calculado aquí
  const hoy = bandeja.data?.fechaReferencia || hoyLima();
  const refrescar = () => { consulta.refrescar(true); bandeja.refrescar(true); actualizaciones.refrescar(true); };

  // Llegó desde Leads con un interesado elegido: se abre su registro
  useEffect(() => {
    if (!state?.codlea || !consulta.data) return;
    const l = consulta.data.find((x) => x.codlea === String(state.codlea));
    if (l) setRegistrar({ lead: l, modo: "avance" });
    nav(pathname, { replace: true, state: null });
  }, [state?.codlea, consulta.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const responsablesTodos = useMemo(() => {
    const m = new Map();
    for (const l of todos) if (l.responsable) m.set(String(l.responsable.codusu), l.responsable.nombre);
    return m;
  }, [todos]);
  const responsables = useMemo(() => [...responsablesTodos].map(([codusu, nombre]) => ({ codusu, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre)), [responsablesTodos]);
  const filtra = (l) => {
    if (resp === "__sin" ? l.responsable : resp && String(l.responsable?.codusu || "") !== resp) return false;
    if (etapa && l.estlea !== etapa) return false;
    const q = limpiarTexto(texto).toLowerCase();
    return !q || `${l.nomlea} ${l.tellea} ${l.nommod || ""}`.toLowerCase().includes(q);
  };
  // Pendientes: filas y orden de la bandeja (base), con los datos completos de cada interesado
  const pendientes = useMemo(() => {
    if (bandeja.data?.items) return unirConDetalle(bandeja.data.items, todos);
    return sinBandeja ? ordenarComoBandeja(todos.filter(esAbierto), hoy) : [];
  }, [bandeja.data, todos, sinBandeja, hoy]); // eslint-disable-line react-hooks/exhaustive-deps
  const pendFiltrados = useMemo(() => pendientes.filter(filtra), [pendientes, resp, etapa, texto]); // eslint-disable-line react-hooks/exhaustive-deps
  const cerrados = useMemo(() => ordenarPorActividad(todos.filter((l) => !esAbierto(l) && filtra(l))), [todos, resp, etapa, texto]); // eslint-disable-line react-hooks/exhaustive-deps
  // Conteos: sin filtros propios son los de la base; con etapa, búsqueda o «sin responsable», se recalculan aquí
  const n = useMemo(() => {
    const propio = contar(pendFiltrados, hoy);
    const resumen = !etapa && !limpiarTexto(texto) && resp !== "__sin" ? conteosDesdeResumen(bandeja.data?.resumen) : null;
    return { ...propio, ...resumen, cerrado: cerrados.length };
  }, [pendFiltrados, cerrados, hoy, etapa, texto, resp, bandeja.data]);
  const lista = useMemo(() => (vista === "cerrado" ? cerrados : pendFiltrados.filter((l) => enVista(l, vista, hoy))), [vista, cerrados, pendFiltrados, hoy]);
  const listo = Boolean(consulta.data && (bandeja.data || sinBandeja));
  const cifra = (v) => (listo ? v : "—");
  const nombreDe = (codusu) => responsablesTodos.get(String(codusu)) || "";

  if (sinApi(consulta) || consulta.error?.detalle?.faltaSql) return <SeccionPendiente titulo="Seguimiento" />;

  return (
    <div data-seguimiento-central>
      <PageHeader titulo="Seguimiento" ayuda={gestiona ? "Próximos contactos del equipo, por urgencia." : "Tus próximos contactos, por urgencia."} />
      <AvisoConexion consulta={consulta} que="los interesados" />
      {!sinBandeja && <AvisoConexion consulta={bandeja} que="los pendientes" />}

      {/* Indicadores */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4" data-kpi-seguimiento>
        <Stat etiqueta="Vencidos" valor={cifra(n.vencido)} tono={n.vencido ? "rojo" : "marino"} />
        <Stat etiqueta="Para hoy" valor={cifra(n.hoy)} tono={n.hoy ? "ambar" : "marino"} />
        <Stat etiqueta="Próximos" valor={cifra(n.proximo)} tono={n.proximo ? "verde" : "marino"} />
        <Stat etiqueta="Sin fecha" valor={cifra(n.sinFecha)} tono={n.sinFecha ? "ambar" : "marino"} />
      </div>

      {/* Filtros */}
      <Card className="mb-5 space-y-3">
        <Pestanas valor={vista} onCambio={setVista} etiqueta="Interesados" opciones={VISTAS.map((v) => ({ id: v.id, label: v.texto, n: n[v.id], alerta: v.alerta }))} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="sm:col-span-2"><label className="field-label" htmlFor="seg-buscar">Buscar</label><input id="seg-buscar" className="field-input" value={texto} maxLength={100} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, celular o modelo" /></div>
          {gestiona && <div><label className="field-label" htmlFor="seg-resp">Responsable</label>
            <select id="seg-resp" className="field-input" value={resp} onChange={(e) => setResp(e.target.value)}>
              <option value="">Todos</option><option value="__sin">Sin responsable</option>
              {responsables.map((r) => <option key={r.codusu} value={r.codusu}>{r.nombre}</option>)}
            </select></div>}
          <div><label className="field-label" htmlFor="seg-etapa">Etapa</label>
            <select id="seg-etapa" className="field-input" value={etapa} onChange={(e) => setEtapa(e.target.value)}>
              <option value="">Todas</option>
              {ETAPAS.map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO[x]}</option>)}
            </select></div>
          <div className="flex items-end gap-3"><BarraActualizacion consulta={consulta} /></div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 dark:border-white/10" data-leyenda-estados>
          {ESTADOS_VISUALES.map((e) => <span key={e.id} className="flex items-center gap-1.5 text-[12px] text-slate-500" title={e.ayuda}><Pill tono={e.tono}>{e.texto}</Pill></span>)}
        </div>
      </Card>

      {listo && lista.length === 0 ? (
        <Vacio titulo={todos.length ? "No hay interesados en esta vista" : gestiona ? "Todavía no hay interesados" : "No tienes interesados asignados"} texto={todos.length ? "Prueba con otra pestaña o limpia la búsqueda." : gestiona ? "Llegan desde la web o se registran en Leads; ahí se asignan a un vendedor." : "Cuando la gerencia te asigne interesados en Leads, aparecerán aquí."} />
      ) : (
        <Card className="overflow-hidden !p-0">
          <div className={`hidden gap-4 border-b border-slate-100 px-5 py-2.5 text-[12px] font-semibold text-slate-400 dark:border-white/10 lg:grid ${COLUMNAS}`}>
            <span>Interesado</span><span>Próximo contacto</span><span>Última actualización</span><span>Estado</span><span className="text-right">Acciones</span>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-white/10" data-lista-seguimiento>
            {lista.map((l) => <FilaInteresado key={l.codlea} l={l} hoy={hoy} gestiona={gestiona} act={porLead.get(String(l.codlea))}
              onRegistrar={(modo) => setRegistrar({ lead: l, modo })} onHistorial={() => setHistorial(l)} onProgramar={() => setProgramarDe(String(l.codlea))} />)}
          </ul>
        </Card>
      )}

      <ModalContacto lead={registrar?.lead} venta={registrar?.modo === "venta"} onClose={() => setRegistrar(null)} onHecho={refrescar} />
      <ModalProximoContacto lead={programarDe ? (pendientes.find((x) => String(x.codlea) === programarDe) || todos.find((x) => String(x.codlea) === programarDe)) : null} nombreDe={nombreDe} onClose={() => setProgramarDe("")} onHecho={refrescar} />
      <ModalHistorialLead lead={historial} respaldo={historial?.historial || []} onClose={() => setHistorial(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Fila de un interesado: datos, próximo contacto, última actualización, estado y acciones
// ---------------------------------------------------------------------------------------------
const COLUMNAS = "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,0.8fr)_auto]";
function FilaInteresado({ l, hoy, gestiona, act, onRegistrar, onHistorial, onProgramar }) {
  const s = situacion(l, hoy);
  const e = estadoVisual(l, hoy);
  const cel = celular9(l.tellea);
  return (
    <li className={`grid gap-3 px-5 py-4 lg:items-center lg:gap-4 ${COLUMNAS}`} data-seguimiento={l.codlea} data-estado-visual={e.texto} data-situacion={s}>
      <div className="min-w-0">
        <p className="truncate font-bold text-marino dark:text-white">{l.nomlea}</p>
        <p className="text-[12.5px] text-slate-500">{l.tellea || "Sin celular"}{l.nommod && ` · ${l.nommod}`}{l.collea && ` · ${capital(l.collea)}`}</p>
        {gestiona && <p className="text-[12px] text-slate-400">{l.responsable ? `A cargo de ${l.responsable.nombre}` : "Sin responsable: asígnalo en Leads"}</p>}
      </div>
      <div className="text-[13px]">
        <span className="text-[12px] text-slate-400 lg:hidden">Próximo contacto: </span>
        {s === "cerrado" ? <span className="text-slate-400">—</span>
          : s === "sinFecha" ? <span className="font-semibold text-amber-700 dark:text-amber-300">Sin fecha</span>
          : <span className={`font-semibold ${s === "vencido" ? "text-red-700 dark:text-red-300" : s === "hoy" ? "text-amber-700 dark:text-amber-300" : "text-marino dark:text-white"}`} data-dia-proximo={diaProximo(l)}>{s === "hoy" ? "Hoy" : textoDia(diaProximo(l))}</span>}
        {esAbierto(l) && <button type="button" className="mt-0.5 block text-[12px] font-semibold text-marino-700 underline-offset-2 hover:underline dark:text-white/80" onClick={onProgramar} data-reprogramar>{diaProximo(l) ? "Reprogramar" : "Programar"}</button>}
      </div>
      <div className="min-w-0">
        <span className="text-[12px] text-slate-400 lg:hidden">Última actualización</span>
        <UltimaActualizacion act={act} respaldo={respaldoActualizacion(l)} onAbrir={onHistorial} />
      </div>
      <div><Pill tono={e.tono}>{e.texto}</Pill>{esAbierto(l) && <span className="mt-1 block text-[12px] text-slate-400" data-etapa>{ETIQUETA_ESTADO[l.estlea]}</span>}</div>
      <div className="flex flex-wrap gap-1.5 lg:justify-end">
        <button className={btnPrincipal} onClick={() => onRegistrar("avance")} data-registrar-contacto data-registrar-avance>Registrar avance</button>
        {ABIERTO(l) && <button className={btnMini} onClick={() => onRegistrar("venta")} data-venta-concretada>Venta concretada</button>}
        {cel.length === 9 && <a className={btnMini} target="_blank" rel="noopener noreferrer" href={`https://wa.me/51${cel}?text=${encodeURIComponent(`Hola ${l.nomlea.split(" ")[0]}, te saluda EPSA Motor.`)}`}>WhatsApp</a>}
        {cel.length === 9 && <a className={btnMini} href={`tel:+51${cel}`}>Llamar</a>}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// HU-016 · Registrar un avance comercial. Se usa en Seguimiento y en Leads.
// El autor y la fecha y hora los pone la base con la sesión; el vendedor solo registra en sus interesados.
// ---------------------------------------------------------------------------------------------
export function ModalContacto({ lead, venta = false, onClose, onHecho }) {
  const toast = useToast();
  const nav = useNavigate();
  const { publicos = [] } = useApp();
  const precio = publicos.find((m) => String(m.codmodApi) === String(lead?.codmod))?.precioDesde;
  const [f, setF] = useState({});
  const [err, setErr] = useState({});
  const [enviando, setEnviando] = useState(false);
  // Al abrirse para otro interesado se limpia el formulario antes de mostrarse (sin campos vacíos en un primer dibujo)
  const clave = lead ? `${lead.codlea}|${venta}` : "";
  const [abiertoPara, setAbiertoPara] = useState("");
  if (abiertoPara !== clave) {
    setAbiertoPara(clave);
    setF({ tipo: venta ? "Venta" : TIPO_INICIAL, detalle: "", estado: venta ? "Convertido" : "", fecha: "", pago: PAGOS[0], monto: precio ? String(precio) : "" });
    setErr({}); setEnviando(false);
  }
  if (!lead) return null;
  const hoy = hoyLima();
  const convertido = lead.estlea === "Convertido";
  const cierra = ["Convertido", "Cerrado"].includes(f.estado || lead.estlea);
  // HU-018: el compromiso actual se muestra; dejar la fecha vacía lo mantiene (la base no lo borra)
  const compromiso = compromisoDe(lead, hoy);
  const set = (k, v) => { setF((p) => ({ ...p, [k]: v, ...(k === "estado" && v === "Cerrado" ? { fecha: "" } : {}) })); setErr((x) => ({ ...x, [k]: undefined, general: undefined })); };

  const detalleVenta = () => ["Venta concretada", f.pago, f.monto ? `S/ ${Number(f.monto).toLocaleString("es-PE", { minimumFractionDigits: 2 })}` : "", limpiarTexto(f.detalle)].filter(Boolean).join(" · ");

  function validar() {
    const x = {};
    const errDet = errorDetalle(f.detalle, { opcional: venta });
    if (errDet) x.detalle = errDet;
    else if (venta && largo(detalleVenta()) > DETALLE_MAX) x.detalle = `Acórtalo: el detalle admite hasta ${DETALLE_MAX - (largo(detalleVenta()) - largoDetalle(f.detalle))} caracteres en una venta.`;
    if (venta && f.monto && !(Number(f.monto) > 0 && Number(f.monto) < 1000000)) x.monto = "Escribe un monto válido o déjalo vacío.";
    const eF = errorProximo({ fecha: f.fecha, cierra, hoy });
    if (eF) x.fecha = eF;
    setErr(x); return Object.keys(x).length === 0;
  }

  function listo(datos) {
    toast(venta ? `Venta concretada con ${lead.nomlea}` : datos.proximo ? `Avance guardado. Próximo contacto: ${textoDia(f.fecha)}` : "Avance guardado");
    onHecho?.(); onClose();
  }

  async function guardar(e) {
    e.preventDefault();
    if (enviando || !validar()) return;
    // El próximo contacto es un día de Lima: se envía su mediodía y la base guarda ese día (HU-018)
    const datos = datosAvance({ codlea: lead.codlea, tipo: f.tipo, detalle: venta ? detalleVenta() : f.detalle, estado: f.estado || null,
      proximo: f.fecha && !cierra ? instanteDeDia(f.fecha) : null });
    const desde = Date.now();
    setEnviando(true);
    try {
      await seguimientoRegistrarApi(datos);
      listo(datos);
    } catch (er) {
      // Sin respuesta del servidor: antes de permitir otro intento se revisa si el avance ya quedó guardado
      if (sinRespuesta(er) && await seguimientoListarApi().then((l) => avanceGuardadoEn(l, { ...datos, desde })).catch(() => false)) return listo(datos);
      // El interesado ya no está a cargo de esta cuenta, ya no existe, su etapa o su fecha cambió: se actualiza y se avisa
      if (interesadoDesactualizado(er) || proximoDesactualizado(er)) onHecho?.();
      const mFecha = mensajeProximo(er);
      setErr(mFecha && /PT750/.test(er?.detalle?.code || "") ? { fecha: mFecha } : { general: mFecha || mensajeError(er) }); setEnviando(false);
    }
  }

  return (
    <Modal abierto onClose={onClose} titulo={venta ? `Venta concretada · ${lead.nomlea}` : `Registrar avance · ${lead.nomlea}`} ancho="max-w-lg"
      confirmarGuardar={venta ? { titulo: "¿Registrar la venta?", texto: `${lead.nomlea} quedará como «Venta concretada»${lead.nommod ? ` por el ${lead.nommod}` : ""}.`, boton: "Registrar venta", validar } : false}
      pie={<><button className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button><button form="f-contacto" className="btn btn-primary !py-2" disabled={enviando}>{enviando ? "Guardando…" : venta ? "Registrar venta" : "Guardar avance"}</button></>}>
      <form id="f-contacto" onSubmit={guardar} className="grid gap-4 sm:grid-cols-2" noValidate data-modal-contacto data-modal-avance>
        <p className="text-[13px] text-slate-500 sm:col-span-2">{[lead.tellea, lead.nommod].filter(Boolean).join(" · ")}{lead.tellea || lead.nommod ? " · " : ""}Estado actual: <b>{ETIQUETA_ESTADO[lead.estlea] || lead.estlea}</b></p>
        {venta ? <>
          <Campo etiqueta="Forma de pago"><select id="ct-pago" className="field-input" value={f.pago} onChange={(e) => set("pago", e.target.value)}>{PAGOS.map((p) => <option key={p}>{p}</option>)}</select></Campo>
          <Campo etiqueta="Monto de la venta (S/)" error={err.monto} ayuda={precio ? "Precio del modelo en la web; cámbialo si acordaron otro." : "Escribe el monto acordado."}><input id="ct-monto" className="field-input" inputMode="decimal" value={f.monto} onChange={(e) => set("monto", e.target.value.replace(/[^\d.]/g, "").slice(0, 10))} placeholder="Ej: 17899" /></Campo>
          <Campo etiqueta="Detalle (opcional)" className="sm:col-span-2" error={err.detalle}><textarea id="ct-detalle" rows={3} maxLength={DETALLE_MAX + 100} className="field-input" value={f.detalle} onChange={(e) => set("detalle", e.target.value)} placeholder="Ej: recoge la moto el sábado en la sede Comas" /></Campo>
        </> : <>
        <Campo etiqueta="Tipo de avance"><select id="ct-tipo" className="field-input" value={f.tipo} onChange={(e) => set("tipo", e.target.value)}>{TIPOS_AVANCE.map((t) => <option key={t.valor} value={t.valor}>{t.texto}</option>)}</select></Campo>
        <Campo etiqueta="Estado del interesado" ayuda={convertido ? "Tiene una venta vigente: su etapa la mantiene la venta." : undefined}><select id="ct-estado" className="field-input" value={f.estado} disabled={convertido} onChange={(e) => set("estado", e.target.value)}>
          <option value="">{lead.estlea === "Nuevo" ? "Contactado (primer contacto)" : "Sin cambios"}</option>
          {!convertido && ["Contactado", "En seguimiento", "Cerrado"].filter((x) => x !== lead.estlea).map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO[x]}</option>)}
        </select></Campo>
        <Campo etiqueta="¿Qué pasó?" className="sm:col-span-2" error={err.detalle} ayuda={`${largoDetalle(f.detalle)}/${DETALLE_MAX}${f.estado === "Cerrado" ? ". Queda como motivo del cierre." : ""}`}><textarea id="ct-detalle" rows={3} maxLength={DETALLE_MAX + 100} className="field-input" value={f.detalle} onChange={(e) => set("detalle", e.target.value)} placeholder="Ej: le envié la cotización, decide el fin de semana" /></Campo>
        {compromiso && !cierra && <p className={`text-[13px] sm:col-span-2 ${compromiso.vencido ? "font-semibold text-red-700 dark:text-red-300" : "text-slate-600 dark:text-slate-300"}`} data-compromiso={compromiso.vencido ? "vencido" : "vigente"}>{textoCompromiso(compromiso)}</p>}
        <Campo etiqueta="Próximo contacto (opcional)" className="sm:col-span-2" error={err.fecha} ayuda={cierra ? "Al cerrar se quita el próximo contacto." : compromiso ? "Déjalo vacío para mantener el actual." : "Déjalo vacío si no hace falta."}><input id="ct-fecha" type="date" min={hoy} className="field-input" value={f.fecha} disabled={cierra} onChange={(e) => set("fecha", e.target.value)} /></Campo>
        </>}
        {err.general && <div className="sm:col-span-2"><Aviso tipo="error"><span data-error-avance>{err.general}</span></Aviso></div>}
        {venta && <p className="text-[12.5px] text-slate-400 sm:col-span-2">La venta queda en el historial del interesado y en Ventas a clientes. <button type="button" className="font-semibold underline" onClick={() => { onClose(); nav("/admin/ventas"); }}>Ver ventas</button></p>}
      </form>
    </Modal>
  );
}
