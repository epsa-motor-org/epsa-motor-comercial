// Seguimiento de interesados con la base central (docs/supabase-sprint2-conexiones.sql y supabase-sprint2-mejoras.sql)
// El vendedor ve los interesados que tiene asignados (HU-015) y registra cada contacto: qué pasó, el nuevo
// estado (contactado, en seguimiento, venta concretada o cerrado) y el próximo contacto. El gerente y la
// administradora ven a todo el equipo. Cada registro queda en seguimientolead, cambia lead.estlea y deja su
// huella en el historial (historiallead) y en la última actualización del interesado.
// HU-019: la bandeja la entrega la base (hu019_seguimientos_pendientes): pendientes por urgencia en el día de Lima
// (vencidos, para hoy, sin fecha y próximos), con sus conteos y el filtro por responsable. Se completa con
// seguimiento_listar para la etapa, el color y la pestaña Cerrados. Semáforo rojo/ámbar/verde (lib/seguimiento.js).
// HU-017: «Venta concretada» ya no es un avance: abre el registro de la venta (HU-006) con el interesado elegido, y la
// venta lo deja como venta concretada. «Etapa» cambia la etapa con motivo al cerrar o reabrir, y «Color» guarda el color
// de interés desde el catálogo del modelo (EtapaLead.jsx).
// HU-018: el próximo contacto es un día de Lima. Se programa o reprograma con «Programar»/«Reprogramar» en la fila
// (hu018_programar_proximo_contacto, con versión) o al registrar un avance. En el avance, la fecha vacía mantiene el
// compromiso; al cerrar, la base lo quita (lib/proximo.js y ProximoContacto.jsx).
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { actualizarInteresLeadApi, seguimientoListarApi, seguimientoRegistrarApi, seguimientosPendientesApi, ventasListarApi } from "../../lib/api";
import { DETALLE_MAX, TIPOS_AVANCE, TIPO_INICIAL, avanceGuardadoEn, datosAvance, errorDetalle, interesadoDesactualizado, largoDetalle } from "../../lib/avances";
import { mensajeError } from "../../lib/errores";
import { hoyLocal as hoyLima, limpiarTexto } from "../../lib/validar";
import { ESTADOS_VISUALES, VISTAS, contar, conteosDesdeResumen, diaProximo, enVista, esAbierto, estadoVisual, ordenarComoBandeja, ordenarPorActividad, situacion, unirConDetalle } from "../../lib/seguimiento";
import { sinRespuesta, useConsultaCentral } from "../../servicios/central";
import { formularioPedidoApi } from "../../servicios/pedidoCentral";
import { Aviso, Campo, Card, FilterSelect, Modal, PageHeader, SearchInput, Vacio, useToast } from "../ui";
import { IconPhone, IconWhatsapp } from "../Icons";
import { ModalHistorialLead, UltimaActualizacion, useActualizaciones } from "./HistorialLead";
import { Pill } from "./Sprint2";
import { AvisoConexion, BarraActualizacion, capital, sinApi } from "./Central";
import SeccionPendiente from "./SeccionPendiente";
import { CamposInteresLead, ModalEtapaLead, ModalInteresLead, datosInteresParaApi, estadoInicialInteres, validarInteresLead } from "./EtapaLead";
import { VenderDesdeLead } from "./VentasCentral";
import * as H from "../../lib/hu017";
import { compromisoDe, errorProximo, instanteDeDia, mensajeProximo, proximoDesactualizado, textoCompromiso, textoDia } from "../../lib/proximo";
import { ModalProximoContacto } from "./ProximoContacto";
import {
  AvatarIniciales,
  ChipColor,
  ChipTecho,
  IcoActividad,
  IcoAlertaCirculo,
  IcoArchivo,
  IcoAvance,
  IcoCalendario,
  IcoCalendarioCheck,
  IcoCalendarioHoy,
  IcoCalendarioX,
  IcoCheckCirculo,
  IcoChevron,
  IcoEditar,
  IcoRelojAlerta,
  KpiTarjeta,
  MiniaturaMoto,
  useCatalogoModelosIndex,
} from "./LeadsVisuales";

// ---------------------------------------------------------------------------------------------
// Estados y tipos de contacto (los mismos que acepta la base)
// ---------------------------------------------------------------------------------------------
export const ETIQUETA_ESTADO = { Nuevo: "Nuevo", Contactado: "Contactado", "En seguimiento": "En seguimiento", Convertido: "Venta concretada", Cerrado: "Cerrado sin venta" };
export const ABIERTO = esAbierto;
export { ESTADOS_VISUALES, estadoVisual, situacion };
const ETAPAS = ["Nuevo", "Contactado", "En seguimiento", "Convertido", "Cerrado"];
const celular9 = (t) => String(t || "").replace(/\D/g, "").slice(-9);

const ICONO_VISTA = {
  pendientes: IcoActividad,
  vencido: IcoAlertaCirculo,
  hoy: IcoCalendarioHoy,
  proximo: IcoCalendarioCheck,
  sinFecha: IcoCalendarioX,
  cerrado: IcoArchivo,
};

const DOT_TONO = {
  rojo: "bg-acento",
  ambar: "bg-amber-500",
  verde: "bg-emerald-500",
  gris: "bg-slate-400",
};

const BORDE_URGENCIA = {
  vencido: "border-l-acento",
  hoy: "border-l-amber-400",
  sinFecha: "border-l-amber-300/80",
  proximo: "border-l-emerald-500",
  Convertido: "border-l-emerald-500",
  Cerrado: "border-l-slate-300 dark:border-l-white/20",
};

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
  const vende = puede("separaciones.registrar");
  const modelosIndex = useCatalogoModelosIndex();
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
  // HU-017: se guarda el código y se busca en la lista vigente, así el cambio de etapa usa siempre la versión actual
  const [etapaDe, setEtapaDe] = useState(""); const [colorDe, setColorDe] = useState("");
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
  const hayFiltros = Boolean(resp || etapa || limpiarTexto(texto));
  const alternarVistaKpi = (id) => setVista((actual) => (actual === id ? "pendientes" : id));

  if (sinApi(consulta) || consulta.error?.detalle?.faltaSql) return <SeccionPendiente titulo="Seguimiento" />;

  return (
    <div data-seguimiento-central>
      <PageHeader
        titulo="Seguimiento"
        subtitulo={gestiona ? "Agenda de próximos contactos del equipo, priorizada por urgencia." : "Tu agenda de próximos contactos, priorizada por urgencia."}
        icono={<IcoRelojAlerta className="h-5 w-5" />}
        ayuda="Los interesados aparecen ordenados por urgencia según el día de Lima: vencidos, para hoy, sin fecha y próximos."
      >
        <BarraActualizacion consulta={consulta} />
      </PageHeader>
      <AvisoConexion consulta={consulta} que="los interesados" />
      {!sinBandeja && <AvisoConexion consulta={bandeja} que="los pendientes" />}

      {/* Indicadores interactivos de urgencia (1 clic filtra directo la agenda) */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-kpi-seguimiento>
        <KpiTarjeta
          etiqueta="Vencidos"
          valor={cifra(n.vencido)}
          nota={n.vencido ? "atención inmediata" : "al día"}
          icono={IcoAlertaCirculo}
          tono={n.vencido ? "rojo" : "marino"}
          activo={vista === "vencido"}
          onClick={() => alternarVistaKpi("vencido")}
        />
        <KpiTarjeta
          etiqueta="Para hoy"
          valor={cifra(n.hoy)}
          nota={n.hoy ? "contactar hoy" : "sin pendientes"}
          icono={IcoCalendarioHoy}
          tono={n.hoy ? "ambar" : "marino"}
          activo={vista === "hoy"}
          onClick={() => alternarVistaKpi("hoy")}
        />
        <KpiTarjeta
          etiqueta="Próximos"
          valor={cifra(n.proximo)}
          nota="agendados"
          icono={IcoCalendarioCheck}
          tono={n.proximo ? "verde" : "marino"}
          activo={vista === "proximo"}
          onClick={() => alternarVistaKpi("proximo")}
        />
        <KpiTarjeta
          etiqueta="Sin fecha"
          valor={cifra(n.sinFecha)}
          nota={n.sinFecha ? "por programar" : "todo agendado"}
          icono={IcoCalendarioX}
          tono={n.sinFecha ? "ambar" : "marino"}
          activo={vista === "sinFecha"}
          onClick={() => alternarVistaKpi("sinFecha")}
        />
      </div>

      {/* Barra única compacta de vistas y filtros (sin ruido de 3 filas duplicadas) */}
      <Card className="mb-4 space-y-3 !p-3.5">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Interesados">
          {VISTAS.map((v) => {
            const sel = vista === v.id;
            const Ico = ICONO_VISTA[v.id] || IcoActividad;
            const cantidad = n[v.id];
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={sel}
                onClick={() => setVista(v.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12.5px] font-semibold transition ${
                  sel
                    ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
                    : "border-slate-200/80 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-white hover:text-marino dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <Ico className={`h-3.5 w-3.5 shrink-0 ${sel ? "opacity-95" : "opacity-70"}`} />
                <span>{v.texto}</span>
                <span
                  className={`cifra min-w-[1.25rem] rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold leading-none ${
                    sel
                      ? "bg-white/20 text-white dark:bg-marino/15 dark:text-marino"
                      : v.alerta && cantidad
                        ? v.id === "vencido"
                          ? "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                        : "bg-white text-slate-500 dark:bg-white/10 dark:text-slate-300"
                  }`}
                >
                  {cifra(cantidad)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.07]">
          <SearchInput
            id="seg-buscar"
            value={texto}
            maxLength={100}
            onChange={setTexto}
            placeholder="Buscar cliente, celular o modelo…"
            className="min-w-[200px] flex-1"
          />
          {gestiona && (
            <FilterSelect id="seg-resp" ariaLabel="Responsable" value={resp} onChange={setResp}>
              <option value="">Todos los responsables</option>
              <option value="__sin">Sin responsable</option>
              {responsables.map((r) => <option key={r.codusu} value={r.codusu}>{r.nombre}</option>)}
            </FilterSelect>
          )}
          <FilterSelect id="seg-etapa" ariaLabel="Etapa" value={etapa} onChange={setEtapa}>
            <option value="">Todas las etapas</option>
            {ETAPAS.map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO[x]}</option>)}
          </FilterSelect>
          {hayFiltros && (
            <button
              type="button"
              onClick={() => { setResp(""); setEtapa(""); setTexto(""); }}
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-semibold text-acento transition hover:bg-acento/10"
            >
              ✕ Limpiar
            </button>
          )}
        </div>
      </Card>

      {listo && lista.length === 0 ? (
        <Vacio
          titulo={todos.length ? "No hay interesados en esta vista" : gestiona ? "Todavía no hay interesados" : "No tienes interesados asignados"}
          texto={todos.length ? "Prueba con otra pestaña o limpia la búsqueda." : gestiona ? "Llegan desde la web o se registran en Leads; ahí se asignan a un vendedor." : "Cuando la gerencia te asigne interesados en Leads, aparecerán aquí."}
        />
      ) : (
        <Card className="overflow-hidden !p-0">
          <div className={`hidden items-center gap-4 border-b border-slate-200/70 bg-slate-50/80 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:border-white/10 dark:bg-white/[0.03] xl:grid ${COLUMNAS}`}>
            <span>Interesado y vehículo</span>
            <span>Próximo contacto</span>
            <span>Última actividad</span>
            <span>Estado</span>
            <span className="text-right">Acciones</span>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.07]" data-lista-seguimiento>
            {lista.map((l) => (
              <FilaInteresado
                key={l.codlea}
                l={l}
                hoy={hoy}
                gestiona={gestiona}
                vende={vende}
                act={porLead.get(String(l.codlea))}
                modeloCatalogo={modelosIndex.buscar(l.codmod, l.nommod)}
                onRegistrar={(modo) => setRegistrar({ lead: l, modo })}
                onHistorial={() => setHistorial(l)}
                onProgramar={() => setProgramarDe(String(l.codlea))}
                onEtapa={() => setEtapaDe(String(l.codlea))}
                onColor={() => setColorDe(String(l.codlea))}
              />
            ))}
          </ul>

          {/* Referencia discreta de estados al pie (sin competir visualmente con los filtros) */}
          <div
            className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-[11.5px] text-slate-400 dark:border-white/[0.06] dark:bg-white/[0.02]"
            data-leyenda-estados
          >
            <span className="font-semibold text-slate-500 dark:text-slate-300">Estados:</span>
            {ESTADOS_VISUALES.map((e) => (
              <span key={e.id} className="inline-flex items-center gap-1.5" title={e.ayuda}>
                <span className={`h-2 w-2 rounded-full ${DOT_TONO[e.tono] || "bg-slate-400"}`} aria-hidden="true" />
                <span>{e.texto}</span>
              </span>
            ))}
          </div>
        </Card>
      )}

      <ModalContacto lead={registrar?.lead} venta={registrar?.modo === "venta"} onClose={() => setRegistrar(null)} onHecho={refrescar} />
      <ModalProximoContacto lead={programarDe ? (pendientes.find((x) => String(x.codlea) === programarDe) || todos.find((x) => String(x.codlea) === programarDe)) : null} nombreDe={nombreDe} onClose={() => setProgramarDe("")} onHecho={refrescar} />
      <ModalHistorialLead lead={historial} respaldo={historial?.historial || []} onClose={() => setHistorial(null)} />
      <ModalEtapaLead lead={etapaDe ? todos.find((x) => String(x.codlea) === etapaDe) : null} onClose={() => setEtapaDe("")} onHecho={refrescar} />
      <ModalInteresLead lead={colorDe ? todos.find((x) => String(x.codlea) === colorDe) : null} onClose={() => setColorDe("")} onHecho={refrescar} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Fila de un interesado: foto del modelo, datos, próximo contacto, actividad, estado y acciones
// ---------------------------------------------------------------------------------------------
const COLUMNAS = "xl:grid-cols-[minmax(0,1.75fr)_minmax(0,0.95fr)_minmax(0,1.35fr)_minmax(0,0.9fr)_auto]";
function FilaInteresado({ l, hoy, gestiona, vende, act, modeloCatalogo, onRegistrar, onHistorial, onProgramar, onEtapa, onColor }) {
  const s = situacion(l, hoy);
  const e = estadoVisual(l, hoy);
  const cel = celular9(l.tellea);
  const textoColor = (l.colorPreferencia || l.collea) ? capital(H.textoColor(l.colorPreferencia, l.collea)) : "";
  const techoLead = H.techoEfectivoLead(l);
  const bordeUrgencia = BORDE_URGENCIA[s === "cerrado" ? l.estlea : s] || BORDE_URGENCIA.Cerrado;

  const IcoFecha = s === "vencido" ? IcoAlertaCirculo : s === "hoy" ? IcoCalendarioHoy : s === "sinFecha" ? IcoCalendarioX : IcoCalendarioCheck;
  const estiloFechaBox =
    s === "vencido"
      ? "bg-red-50 text-acento dark:bg-red-500/15 dark:text-red-300"
      : s === "hoy" || s === "sinFecha"
        ? "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
        : s === "proximo"
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
          : "bg-slate-100 text-slate-400 dark:bg-white/10";

  return (
    <li
      className={`grid grid-cols-1 gap-3.5 border-l-4 px-4 py-3.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.025] sm:px-5 xl:items-center xl:gap-4 ${bordeUrgencia} ${COLUMNAS}`}
      data-seguimiento={l.codlea}
      data-estado-visual={e.texto}
      data-situacion={s}
    >
      {/* 1. Interesado + miniatura real Torito + responsable */}
      <div className="flex min-w-0 items-start gap-3">
        <MiniaturaMoto modelo={modeloCatalogo} nommod={l.nommod} color={textoColor} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-[14px] font-bold text-marino dark:text-white">{l.nomlea}</p>
            {l.tellea && (
              <span className="cifra inline-flex items-center gap-1 text-[12px] text-slate-500 dark:text-slate-400">
                <IconPhone className="h-3 w-3 opacity-70" />
                {l.tellea}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
            <span className="font-medium text-slate-700 dark:text-slate-200">{l.nommod || "Sin modelo"}</span>
            <ChipColor
              texto={textoColor}
              estado={l.colorPreferencia?.estado || ""}
              historico={H.esHistorico(l.colorPreferencia)}
              puedeEditar
              onEditar={onColor}
            />
          </div>
          {techoLead && (
            <div className="mt-1">
              <ChipTecho techo={techoLead} onEditar={onColor} />
            </div>
          )}

          {gestiona && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-slate-400">
              {l.responsable ? (
                <>
                  <AvatarIniciales nombre={l.responsable.nombre} tamano="sm" neutro className="!h-5 !w-5 !text-[9.5px]" />
                  <span className="truncate font-medium text-slate-500 dark:text-slate-300">{l.responsable.nombre}</span>
                </>
              ) : (
                <span className="font-medium text-amber-700 dark:text-amber-300">Sin responsable · asígnalo en Leads</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. Próximo contacto con ícono de calendario */}
      <div className="flex items-center gap-2.5">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${estiloFechaBox}`} aria-hidden="true">
          <IcoFecha className="h-4 w-4" />
        </span>
        <div className="min-w-0 leading-tight">
          {s === "cerrado" ? (
            <span className="text-[12.5px] text-slate-400">Sin pendiente</span>
          ) : s === "sinFecha" ? (
            <span className="block text-[13px] font-bold text-amber-700 dark:text-amber-300">Sin fecha</span>
          ) : (
            <span
              className={`block text-[13px] font-bold ${
                s === "vencido"
                  ? "text-acento dark:text-red-300"
                  : s === "hoy"
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-marino dark:text-white"
              }`}
              data-dia-proximo={diaProximo(l)}
            >
              {s === "hoy" ? "Hoy" : textoDia(diaProximo(l))}
            </span>
          )}
          {esAbierto(l) && (
            <button
              type="button"
              onClick={onProgramar}
              data-reprogramar
              className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-marino-700/80 transition hover:text-marino hover:underline dark:text-sky-300/90 dark:hover:text-white"
            >
              <IcoCalendario className="h-3 w-3 opacity-75" />
              <span>{diaProximo(l) ? "Reprogramar" : "Programar"}</span>
            </button>
          )}
        </div>
      </div>

      {/* 3. Última actualización compacta */}
      <div className="min-w-0">
        <UltimaActualizacion act={act} respaldo={respaldoActualizacion(l)} onAbrir={onHistorial} />
      </div>

      {/* 4. Semáforo + etapa interactiva */}
      <div className="flex flex-wrap items-center gap-2 xl:flex-col xl:items-start xl:gap-1.5">
        <Pill tono={e.tono}>
          <span className={`h-1.5 w-1.5 rounded-full ${DOT_TONO[e.tono] || "bg-slate-400"}`} aria-hidden="true" />
          {e.texto}
        </Pill>
        <button
          type="button"
          onClick={onEtapa}
          data-cambiar-etapa
          title="Cambiar etapa del interesado"
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-marino dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <span data-etapa>{esAbierto(l) ? ETIQUETA_ESTADO[l.estlea] : "Cambiar etapa"}</span>
          <IcoEditar className="h-3 w-3 opacity-65" />
        </button>
      </div>

      {/* 5. Acciones con jerarquía clara e íconos */}
      <div className="flex flex-wrap items-center gap-1.5 xl:justify-end">
        <button
          type="button"
          onClick={() => onRegistrar("avance")}
          data-registrar-contacto
          data-registrar-avance
          title="Registrar avance del contacto"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-marino-700 px-3 text-[12px] font-semibold text-white shadow-sm transition hover:bg-marino dark:bg-white dark:text-marino dark:hover:bg-slate-100"
        >
          <IcoAvance className="h-3.5 w-3.5" />
          <span>Registrar avance</span>
        </button>

        {ABIERTO(l) && vende && (
          <button
            type="button"
            onClick={() => onRegistrar("venta")}
            data-venta-concretada
            title="Registrar venta concretada"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[12px] font-semibold text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
          >
            <IcoCheckCirculo className="h-3.5 w-3.5" />
            <span>Venta</span>
          </button>
        )}

        {cel.length === 9 && (
          <a
            target="_blank"
            rel="noopener noreferrer"
            href={`https://wa.me/51${cel}?text=${encodeURIComponent(`Hola ${l.nomlea.split(" ")[0]}, te saluda EPSA Motor.`)}`}
            aria-label={`Escribir por WhatsApp a ${l.nomlea}`}
            title="Abrir WhatsApp"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-white text-emerald-600 transition hover:border-emerald-300 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-white/[0.04] dark:text-emerald-300 dark:hover:bg-emerald-500/15"
          >
            <IconWhatsapp className="h-4 w-4" />
          </a>
        )}

        {cel.length === 9 && (
          <a
            href={`tel:+51${cel}`}
            aria-label={`Llamar a ${l.nomlea}`}
            title={`Llamar al ${l.tellea}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/90 bg-white text-marino-700 transition hover:border-marino/35 hover:bg-marino-50/70 dark:border-white/15 dark:bg-white/[0.04] dark:text-white/85 dark:hover:bg-white/10"
          >
            <IconPhone className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// HU-016 · Registrar un avance comercial. Se usa en Seguimiento y en Leads.
// El autor y la fecha y hora los pone la base con la sesión; el vendedor solo registra en sus interesados.
// HU-017: la venta concretada ya no es un avance (la base lo rechaza). Con venta=true se abre el registro de la venta
// con el interesado elegido; un interesado con venta vigente no cambia de etapa desde aquí.
// ---------------------------------------------------------------------------------------------
export function ModalContacto({ lead, venta = false, onClose, onHecho }) {
  const toast = useToast();
  const [f, setF] = useState({});
  const [err, setErr] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [editarInteres, setEditarInteres] = useState(false);
  const [catalogo, setCatalogo] = useState({ form: null, error: null });
  const [interes, setInteres] = useState(() => estadoInicialInteres(null));
  const [avanceGuardado, setAvanceGuardado] = useState(false);
  // Al abrirse para otro interesado se limpia el formulario antes de mostrarse (sin campos vacíos en un primer dibujo)
  const clave = lead ? `${lead.codlea}|${venta}` : "";
  const [abiertoPara, setAbiertoPara] = useState("");
  if (abiertoPara !== clave) {
    setAbiertoPara(clave);
    setF({ tipo: TIPO_INICIAL, detalle: "", estado: "", fecha: "" });
    setErr({}); setEnviando(false);
    setEditarInteres(false);
    setInteres(estadoInicialInteres(lead));
    setAvanceGuardado(false);
  }
  useEffect(() => {
    if (!lead || venta || !editarInteres || catalogo.form) return undefined;
    let vivo = true;
    setCatalogo({ form: null, error: null });
    formularioPedidoApi()
      .then((d) => {
        if (!vivo) return;
        setCatalogo({ form: d, error: null });
        setInteres(estadoInicialInteres(lead, d));
      })
      .catch((e) => { if (vivo) setCatalogo({ form: null, error: e }); });
    return () => { vivo = false; };
  }, [lead?.codlea, venta, editarInteres]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lead) return null;
  if (venta) return <VenderDesdeLead lead={lead} onClose={onClose} onHecho={onHecho} />;
  const hoy = hoyLima();
  const convertido = lead.estlea === "Convertido";
  const cierra = ["Convertido", "Cerrado"].includes(f.estado || lead.estlea);
  // HU-018: el compromiso actual se muestra; dejar la fecha vacía lo mantiene (la base no lo borra)
  const compromiso = compromisoDe(lead, hoy);
  const techoActual = H.techoEfectivoLead(lead);
  const resumenPreferencia = [
    lead.nommod || lead.modelo?.nommod || "Sin modelo",
    (lead.colorPreferencia || lead.collea) ? capital(H.textoColor(lead.colorPreferencia, lead.collea)) : "",
    H.textoTechoLead(techoActual),
  ].filter(Boolean).join(" · ");
  const set = (k, v) => { setF((p) => ({ ...p, [k]: v, ...(k === "estado" && v === "Cerrado" ? { fecha: "" } : {}) })); setErr((x) => ({ ...x, [k]: undefined, general: undefined })); };

  function validar() {
    const x = {};
    if (!avanceGuardado) {
      const errDet = errorDetalle(f.detalle);
      if (errDet) x.detalle = errDet;
      const eF = errorProximo({ fecha: f.fecha, cierra, hoy });
      if (eF) x.fecha = eF;
    }
    if (editarInteres) {
      if (!catalogo.form) x.interes = "Espera a que cargue el catálogo de modelos y techos.";
      else {
        const errInt = validarInteresLead(interes, catalogo.form);
        if (errInt) x.interes = errInt;
      }
    }
    setErr(x); return Object.keys(x).length === 0;
  }

  function listo(datos, conInteres = false) {
    toast(conInteres
      ? (datos.proximo ? `Avance y preferencias guardados. Próximo contacto: ${textoDia(f.fecha)}` : "Avance y preferencias de moto/techo guardados")
      : (datos.proximo ? `Avance guardado. Próximo contacto: ${textoDia(f.fecha)}` : "Avance guardado"));
    onHecho?.(); onClose();
  }

  async function guardar(e) {
    e.preventDefault();
    if (enviando || !validar()) return;
    // El próximo contacto es un día de Lima: se envía su mediodía y la base guarda ese día (HU-018)
    const datos = datosAvance({ codlea: lead.codlea, tipo: f.tipo, detalle: f.detalle, estado: f.estado || null,
      proximo: f.fecha && !cierra ? instanteDeDia(f.fecha) : null });
    const desde = Date.now();
    setEnviando(true);
    let yaRegistrado = avanceGuardado;
    try {
      if (!yaRegistrado) {
        await seguimientoRegistrarApi(datos);
        yaRegistrado = true;
        setAvanceGuardado(true);
      }
      if (editarInteres && catalogo.form) {
        await actualizarInteresLeadApi(datosInteresParaApi(lead.codlea, interes));
      }
      listo(datos, editarInteres);
    } catch (er) {
      if (!yaRegistrado && sinRespuesta(er) && await seguimientoListarApi().then((l) => avanceGuardadoEn(l, { ...datos, desde })).catch(() => false)) {
        if (!editarInteres) return listo(datos, false);
        setAvanceGuardado(true);
        onHecho?.();
        setErr({ interes: "El avance ya quedó registrado, pero no se pudieron guardar los cambios de moto/techo. Vuelve a pulsar «Guardar cambios»." });
        setEnviando(false);
        return;
      }
      if (yaRegistrado) {
        onHecho?.();
        setErr({ interes: `El avance ya se guardó, pero hubo un error al actualizar moto/techo: ${mensajeError(er)}` });
        setEnviando(false);
        return;
      }
      // El interesado ya no está a cargo de esta cuenta, ya no existe, su etapa o su fecha cambió: se actualiza y se avisa
      if (interesadoDesactualizado(er) || H.etapaDesactualizada(er) || proximoDesactualizado(er)) onHecho?.();
      const mFecha = mensajeProximo(er);
      setErr(mFecha && /PT750/.test(er?.detalle?.code || "") ? { fecha: mFecha } : { general: H.mensajeEtapa(er) || mFecha || mensajeError(er) }); setEnviando(false);
    }
  }

  return (
    <Modal abierto onClose={onClose} titulo={`Registrar avance · ${lead.nomlea}`} ancho="max-w-lg"
      pie={<><button className="btn btn-secondary !py-2" onClick={onClose}>Cancelar</button><button form="f-contacto" className="btn btn-primary !py-2" disabled={enviando}>{enviando ? "Guardando…" : avanceGuardado ? "Guardar moto y techo" : "Guardar avance"}</button></>}>
      <form id="f-contacto" onSubmit={guardar} className="grid gap-4 sm:grid-cols-2" noValidate data-modal-contacto data-modal-avance>
        <p className="text-[13px] text-slate-500 sm:col-span-2">{[lead.tellea, lead.nommod || lead.modelo?.nommod].filter(Boolean).join(" · ")}{lead.tellea || lead.nommod || lead.modelo?.nommod ? " · " : ""}Estado actual: <b>{ETIQUETA_ESTADO[lead.estlea] || lead.estlea}</b></p>
        <Campo etiqueta="Tipo de avance"><select id="ct-tipo" className="field-input" value={f.tipo} disabled={avanceGuardado} onChange={(e) => set("tipo", e.target.value)}>{TIPOS_AVANCE.map((t) => <option key={t.valor} value={t.valor}>{t.texto}</option>)}</select></Campo>
        <Campo etiqueta="Estado del interesado" ayuda={convertido ? "Tiene una venta vigente: su etapa la mantiene la venta." : undefined}><select id="ct-estado" className="field-input" value={f.estado} disabled={convertido || avanceGuardado} onChange={(e) => set("estado", e.target.value)}>
          <option value="">{lead.estlea === "Nuevo" ? "Contactado (primer contacto)" : "Sin cambios"}</option>
          {!convertido && ["Contactado", "En seguimiento", "Cerrado"].filter((x) => x !== lead.estlea).map((x) => <option key={x} value={x}>{ETIQUETA_ESTADO[x]}</option>)}
        </select></Campo>
        <Campo etiqueta="¿Qué pasó?" className="sm:col-span-2" error={err.detalle} ayuda={`${largoDetalle(f.detalle)}/${DETALLE_MAX}${f.estado === "Cerrado" ? ". Queda como motivo del cierre." : ""}`}><textarea id="ct-detalle" rows={3} maxLength={DETALLE_MAX + 100} className="field-input" value={f.detalle} disabled={avanceGuardado} onChange={(e) => set("detalle", e.target.value)} placeholder="Ej: le envié la cotización, decide el fin de semana" /></Campo>
        {compromiso && !cierra && <p className={`text-[13px] sm:col-span-2 ${compromiso.vencido ? "font-semibold text-red-700 dark:text-red-300" : "text-slate-600 dark:text-slate-300"}`} data-compromiso={compromiso.vencido ? "vencido" : "vigente"}>{textoCompromiso(compromiso)}</p>}
        <Campo etiqueta="Próximo contacto (opcional)" className="sm:col-span-2" error={err.fecha} ayuda={cierra ? "Al cerrar se quita el próximo contacto." : compromiso ? "Déjalo vacío para mantener el actual." : "Déjalo vacío si no hace falta."}><input id="ct-fecha" type="date" min={hoy} className="field-input" value={f.fecha} disabled={cierra || avanceGuardado} onChange={(e) => set("fecha", e.target.value)} /></Campo>

        {/* Opción para actualizar modelo, color de moto, techo y color de techo tras el contacto */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 dark:border-white/10 dark:bg-white/[0.025] sm:col-span-2">
          <button
            type="button"
            onClick={() => { setEditarInteres((v) => !v); setErr((x) => ({ ...x, interes: undefined })); }}
            aria-expanded={editarInteres}
            data-toggle-interes-avance
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-marino dark:text-white">
                Cambiar modelo, color o techo de interés (opcional)
              </p>
              <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                Actual: {resumenPreferencia}
              </p>
            </div>
            <IcoChevron className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${editarInteres ? "rotate-180" : ""}`} />
          </button>
          {editarInteres && (
            <div className="mt-3 border-t border-slate-200/70 pt-3 dark:border-white/10">
              <CamposInteresLead
                idPrefijo="ct-int"
                lead={lead}
                form={catalogo.form}
                errCarga={catalogo.error}
                estado={interes}
                onCambio={(next) => { setInteres(next); setErr((x) => ({ ...x, interes: undefined })); }}
                error={err.interes}
              />
            </div>
          )}
        </div>

        {err.general && <div className="sm:col-span-2"><Aviso tipo="error"><span data-error-avance>{err.general}</span></Aviso></div>}
        <p className="text-[12.5px] text-slate-400 sm:col-span-2">Si compró, usa «Venta concretada»: se registra la venta y el interesado queda como venta concretada.</p>
      </form>
    </Modal>
  );
}
