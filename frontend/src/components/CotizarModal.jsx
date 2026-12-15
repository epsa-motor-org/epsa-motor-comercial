// HU-013 · Formulario «Cotizar mi Torito» · HU-011: enviar una consulta desde la web
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Modal, Aviso } from "./ui";
import { useApp } from "../store/appStore.jsx";
import { MODO_REAL, WHATSAPP_NUMERO } from "../lib/config";
import { IconCheck, IconCreditCard, IconEtiqueta, IconPhone, IconPin, IconWhatsapp } from "./Icons";
import ModeloImg from "./ModeloImg";
import IlustracionTecho from "./IlustracionTecho";
import { COLORES, COLOR_HEX, formatoSoles } from "../data/mockData";
import { useTechos } from "../servicios/techos";
import { registrarInteresadoWebApi } from "../lib/api";
import { mensajeError } from "../lib/errores";
import { limpiarTexto, formatoTelefono } from "../lib/validar";
import { POLITICA_DATOS, VERSION_CONSENTIMIENTO, TEXTO_CONSENTIMIENTO, registrarConsultaWeb } from "../servicios/consultas";
import { MAX_MENSAJE, erroresConsultaWeb, intentoConsulta, normalizarCelular, normalizarTexto } from "../servicios/consultaWeb";

const Ctx = createContext(() => {});
export const useCotizar = () => useContext(Ctx);

const VACIO = { tipo: "cotizar", nombre: "", telefono: "", modelo: "", color: "", sede: "", techo: "", pago: "Financiamiento", mensaje: "", acepta: false, trampa: "" };
// Colores para elegir: los del modelo en la base; si el modelo todavía no tiene, todos los de la marca
const coloresDe = (m) => (m?.colores?.length ? m.colores : m ? COLORES : []);
const colorInicial = (m, pedido) => (m?.colores?.length ? (m.colores.includes(pedido) ? pedido : m.colores[0]) : COLORES.includes(pedido) ? pedido : "");

const nombreTechoCorto = (nombre) => {
  const s = String(nombre || "").replace(/^Techo\s+(de\s+)?/i, "").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
};

const Trazo = ({ className = "h-4 w-4", children }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const IcoUsuario = (p) => <Trazo {...p}><path d="M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z" /><path d="M4 20a8 8 0 0 1 16 0" /></Trazo>;
const IcoChat = (p) => <Trazo {...p}><path d="M4 5.5h16v10.5H9.5L5 19.5V16H4V5.5Z" /><path d="M8.5 10h7M8.5 13h4.5" /></Trazo>;
const IcoEfectivo = (p) => <Trazo {...p}><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6.5 9.5h.01M17.5 14.5h.01" /></Trazo>;
const IcoChevron = (p) => <Trazo {...p}><path d="m6 9 6 6 6-6" /></Trazo>;
const IcoEnviar = (p) => <Trazo {...p}><path d="M21 3 10 14" /><path d="m21 3-7 18-4-7-7-4 18-7Z" /></Trazo>;
const IcoNota = (p) => <Trazo {...p}><path d="M12 5v14M5 12h14" /></Trazo>;
const IcoInfo = (p) => <Trazo {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M12 11.5v4.5" /></Trazo>;

// Ventana de cotización o consulta (se abre desde cualquier página)
export function CotizarProvider({ children }) {
  const app = useApp();
  const { publicos, sedes } = app;
  const TECHOS = useTechos();
  const [abierto, setAbierto] = useState(false);
  const [f, setF] = useState(VACIO);
  const [err, setErr] = useState({});
  const [hecho, setHecho] = useState(null);
  const [pausaClic, setPausaClic] = useState(false);
  const [verPolitica, setVerPolitica] = useState(false);
  const [verTechos, setVerTechos] = useState(false);
  const [verComentario, setVerComentario] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const enviando = useRef(false);
  const intento = useRef(null);

  // pre: { modeloId, color, techo, tipo: "consulta" }
  const abrir = useCallback((pre = {}) => {
    const consulta = pre.tipo === "consulta";
    const m = publicos.find((x) => x.id === pre.modeloId) || (consulta ? null : publicos[0]);
    const color = colorInicial(m, pre.color);
    const techoPre = TECHOS.some((t) => t.id === pre.techo) ? pre.techo : "";
    setF({ ...VACIO, tipo: consulta ? "consulta" : "cotizar", modelo: m?.id || "", color, techo: techoPre, sede: pre.sede && sedes.some((s) => s.nombre === pre.sede) ? pre.sede : sedes[0]?.nombre || "" });
    setErr({}); setHecho(null); setVerPolitica(false); setVerTechos(Boolean(techoPre)); setVerComentario(false); enviando.current = false; intento.current = null; setAbierto(true);
  }, [publicos, sedes, TECHOS]);

  const consulta = f.tipo === "consulta";
  const modelo = publicos.find((m) => m.id === f.modelo);
  const techo = TECHOS.find((t) => t.id === f.techo);
  const colores = coloresDe(modelo);
  const conPrecio = Number(modelo?.precioDesde) > 0;
  const total = (Number(modelo?.precioDesde) || 0) + (techo?.precio || 0);
  // Horario de la sede elegida (viene de la base); si no tiene, no se muestra
  const horarioSede = hecho ? sedes.find((s) => s.nombre === hecho.sede)?.horario || "" : "";
  const set = (k, v) => {
    if (enviando.current) return;
    setF((p) => {
      const n = { ...p, [k]: v };
      if (k === "modelo") n.color = v ? colorInicial(publicos.find((x) => x.id === v), p.color) : "";
      return n;
    });
    setErr((x) => (x[k] || x.general ? { ...x, [k]: undefined, general: undefined } : x));
  };

  // Validación
  function validar() {
    const e = erroresConsultaWeb(f);
    if (f.modelo && !modelo) e.modelo = "Elige un modelo publicado.";
    if (!sedes.some((s) => s.nombre === f.sede)) e.sede = "Elige una sede activa.";
    setErr(e);
    if (e.mensaje) setVerComentario(true);
    return Object.keys(e).length === 0;
  }

  // Enviar: con la base conectada queda guardado como interesado en Leads (HU-015 lo asigna a un vendedor)
  async function enviar(e) {
    e.preventDefault();
    if (enviando.current || !validar()) return;
    if (f.trampa) { setErr({ general: "No se pudo enviar la consulta. Revisa el formulario." }); return; }
    enviando.current = true;
    const nombre = normalizarTexto(f.nombre);
    const techoTxt = techo?.precio ? techo.nombre : "";
    let r = { codigo: "", repetido: false, guardado: false };
    if (MODO_REAL) {
      const contexto = consulta ? "" : [!techo ? "Techo por definir" : techoTxt ? `Techo ${techoTxt} (+${formatoSoles(techo.precio)})` : "Sin techo", f.pago, conPrecio ? `Total referencial ${formatoSoles(total)}` : "Precio por confirmar"].join(" · ");
      const cuerpo = { nombre, telefono: normalizarCelular(f.telefono), codmod: modelo?.codmodApi || null, color: f.color || null, codsed: sedes.find((s) => s.nombre === f.sede)?.codsed, detalle: normalizarTexto(f.mensaje), tipo: consulta ? "Consulta general" : "Cotización", acepta: f.acepta, versionAviso: VERSION_CONSENTIMIENTO, contexto };
      setErr({}); setGuardando(true);
      try {
        intento.current = intentoConsulta(intento.current, cuerpo);
        const g = await registrarInteresadoWebApi({ ...cuerpo, idempotencia: intento.current.id });
        if (!g?.codigo) throw new Error("El servidor no confirmó el registro. Vuelve a intentarlo con los mismos datos.");
        r = { codigo: g.codigo, repetido: !!g.repetido, guardado: true };
      } catch (er) {
        setErr({ general: `${mensajeError(er)} Conservamos tus datos; puedes volver a enviar sin duplicar este intento.` }); setGuardando(false); enviando.current = false; return;
      }
      setGuardando(false);
    } else {
      // Vista de ejemplo: queda en este navegador con su número de consulta
      r = registrarConsultaWeb(app, { tipo: f.tipo, nombre, telefono: normalizarCelular(f.telefono), sede: f.sede, modelo, color: f.color, techo, pago: f.pago, total: conPrecio ? total : 0, mensaje: f.mensaje, acepta: f.acepta });
    }
    enviando.current = false;
    const msg = consulta
      ? `Hola, soy ${nombre}. ${modelo ? `Consulto por el ${modelo.nombre}. ` : ""}${limpiarTexto(f.mensaje)} Sede ${f.sede}. Mi celular: ${f.telefono}.`
      : `Hola, soy ${nombre}. Quisiera cotizar el ${modelo.nombre}${f.color ? ` en color ${f.color}` : ""}${!techo ? ", techo por definir" : techoTxt ? ` con techo ${techoTxt} (+${formatoSoles(techo.precio)})` : " sin techo"}, ${conPrecio ? `total referencial ${formatoSoles(total)}` : "precio por confirmar"} (${f.pago.toLowerCase()}). Sede ${f.sede}. Mi celular: ${f.telefono}.`;
    setPausaClic(true); setTimeout(() => setPausaClic(false), 700);
    setHecho({ ...r, modelo: modelo?.nombre || "", sede: f.sede, url: `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(r.codigo ? `${msg} (Consulta ${r.codigo})` : msg)}` });
  }

  const valor = useMemo(() => abrir, [abrir]);
  const titulo = hecho ? (!MODO_REAL ? "Consulta de demostración" : consulta ? "¡Consulta enviada!" : "¡Solicitud recibida!") : consulta ? "Envíanos tu consulta" : "Cotizar mi Torito";
  const mostrarComentario = consulta || verComentario || Boolean(f.mensaje) || Boolean(err.mensaje);

  return (
    <Ctx.Provider value={valor}>
      {children}
      <Modal abierto={abierto} onClose={() => { if (!pausaClic && !enviando.current) setAbierto(false); }} sinAvisoCambios={!!hecho || !publicos.length} titulo={titulo} ancho="max-w-xl" confirmarGuardar={false}>
        {/* Sin catálogo / confirmación / formulario */}
        {!hecho && !consulta && !publicos.length ? (
          <div className="space-y-4 text-center" data-cotizar-vacio>
            <p className="text-[15px] text-slate-600 dark:text-slate-300">Estamos actualizando nuestro catálogo. Escríbenos por WhatsApp y un asesor te cotiza al momento.</p>
            <a href={`https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent("Hola, quisiera cotizar un Torito.")}`} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp w-full"><IconWhatsapp /> Cotizar por WhatsApp</a>
            <button className="btn btn-secondary w-full" onClick={() => setF((p) => ({ ...p, tipo: "consulta", modelo: "", color: "" }))}>Enviar una consulta general</button>
            <button className="btn btn-secondary w-full" onClick={() => setAbierto(false)}>Cerrar</button>
          </div>
        ) : hecho ? (
          <div className={`space-y-5 ${pausaClic ? "pointer-events-none" : ""}`} data-consulta-enviada>
            <div className="text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300">
                <IconCheck className="h-7 w-7" />
              </div>
              <p className="mt-3 text-[15px] text-slate-600 dark:text-slate-300">
                {!MODO_REAL ? "Modo de demostración: guardado solo en este navegador, no enviado a EPSA." : <>{hecho.repetido ? "Este envío ya estaba registrado; no se duplicó" : consulta ? "Recibimos tu consulta" : "Registramos tu solicitud"}{hecho.modelo ? <> por el <strong>{hecho.modelo}</strong></> : ""}.</>}
              </p>
              {hecho.codigo && <p className="mt-2 text-[13.5px] text-slate-500">Número de consulta <b className="cifra break-all font-mono text-[15px] text-marino dark:text-white" data-codigo-consulta>{hecho.codigo}</b></p>}
            </div>
            {MODO_REAL && (
              <ol className="space-y-2 rounded-xl2 bg-marino-50 p-4 text-[13.5px] text-slate-600 dark:bg-white/5 dark:text-slate-300">
                <li><b className="text-marino dark:text-white">1.</b> Un asesor de la sede {hecho.sede} revisa tu {consulta ? "consulta" : "solicitud"}.</li>
                <li><b className="text-marino dark:text-white">2.</b> Te llamamos o escribimos al {formatoTelefono(normalizarCelular(f.telefono))} en horario de atención{horarioSede ? ` (${horarioSede})` : ""}.</li>
                <li><b className="text-marino dark:text-white">3.</b> Si prefieres, adelanta la conversación por WhatsApp.</li>
              </ol>
            )}
            {MODO_REAL && hecho.url && <a href={hecho.url} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp w-full"><IconWhatsapp /> Continuar por WhatsApp</a>}
            <button className="btn btn-secondary w-full" onClick={() => setAbierto(false)}>Cerrar</button>
          </div>
        ) : (
          <form onSubmit={enviar} className="space-y-4" noValidate data-formulario={consulta ? "consulta" : "cotizar"}>
            {/* Selector de modo con íconos */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]" role="tablist" aria-label="Tipo de mensaje">
              {[
                { id: "cotizar", label: "Cotizar un Torito", Ico: IconEtiqueta },
                { id: "consulta", label: "Tengo una pregunta", Ico: IcoChat },
              ].map(({ id, label, Ico }) => {
                const activo = f.tipo === id;
                return (
                  <button
                    key={id}
                    disabled={guardando}
                    type="button"
                    role="tab"
                    aria-selected={activo}
                    onClick={() => {
                      setErr({});
                      setF((p) => ({
                        ...p,
                        tipo: id,
                        modelo: id === "cotizar" && !p.modelo ? publicos[0]?.id || "" : p.modelo,
                        color: id === "cotizar" && !p.modelo ? colorInicial(publicos[0], p.color) : p.color,
                      }));
                    }}
                    className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold transition ${
                      activo
                        ? "bg-white text-marino shadow-sm dark:bg-white/15 dark:text-white"
                        : "text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    <Ico className="h-4 w-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tarjeta visual interactiva del vehículo (foto + selector de modelo + swatches de color + precio) */}
            {!consulta && modelo && (
              <div
                className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-marino-50/50 p-3.5 shadow-sm dark:border-white/10 dark:from-[#162238] dark:via-[#121a2b] dark:to-[#0f1830]"
                aria-live="polite"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="mx-auto flex h-24 w-32 shrink-0 items-center justify-center rounded-xl bg-white/80 p-1.5 ring-1 ring-slate-200/60 dark:bg-white/[0.04] dark:ring-white/10 sm:mx-0">
                    <ModeloImg modelo={modelo} color={f.color} className="h-full w-full object-contain" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <label htmlFor="cot-modelo" className="sr-only">Modelo</label>
                        {publicos.length > 1 ? (
                          <div className="relative inline-flex max-w-full items-center gap-1.5 rounded-lg pr-1 transition hover:bg-marino/5 dark:hover:bg-white/10">
                            <span className="truncate font-display text-[1.45rem] font-bold uppercase leading-none text-marino dark:text-white" data-cotizando>
                              {modelo.nombre}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-marino/8 px-1.5 py-0.5 text-[10.5px] font-semibold text-marino-700 dark:bg-white/10 dark:text-slate-200" aria-hidden="true">
                              <span>Cambiar</span>
                              <IcoChevron className="h-3 w-3" />
                            </span>
                            <select
                              id="cot-modelo"
                              aria-label="Modelo"
                              value={f.modelo}
                              onChange={(e) => set("modelo", e.target.value)}
                              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                            >
                              {publicos.map((m) => (
                                <option key={m.id} value={m.id}>{m.nombre}</option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <span className="block truncate font-display text-[1.45rem] font-bold uppercase leading-none text-marino dark:text-white" data-cotizando>
                            {modelo.nombre}
                          </span>
                        )}
                      </div>

                      {/* Total referencial integrado */}
                      <div className="text-right" data-presupuesto>
                        <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Referencial</p>
                        <p className="cifra text-[1.25rem] font-bold leading-tight text-marino dark:text-white">
                          {conPrecio ? formatoSoles(total) : "A consultar"}
                        </p>
                        {conPrecio && techo?.precio > 0 && (
                          <p className="cifra text-[11px] text-slate-400">
                            Moto {formatoSoles(modelo.precioDesde)} + {formatoSoles(techo.precio)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Swatches visuales de color (en vez de dropdown) */}
                    {colores.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5" data-colores={colores.length}>
                        <span className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                          Color: <b className="text-marino dark:text-white">{f.color || "Sin preferencia"}</b>
                        </span>
                        <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Color">
                          {colores.map((c) => {
                            const sel = f.color === c;
                            return (
                              <button
                                key={c}
                                type="button"
                                role="radio"
                                aria-checked={sel}
                                aria-label={`Color ${c}`}
                                title={c}
                                disabled={colores.length < 2}
                                onClick={() => set("color", c)}
                                className={`grid h-6 w-6 place-items-center rounded-full border-2 transition ${
                                  sel
                                    ? "scale-110 border-marino ring-2 ring-marino/20 dark:border-white dark:ring-white/25"
                                    : "border-white shadow-sm ring-1 ring-black/15 hover:scale-105 dark:border-[#121a2b] dark:ring-white/25"
                                }`}
                                style={{ backgroundColor: COLOR_HEX[c] || "#94a3b8" }}
                              >
                                {sel && (
                                  <IconCheck
                                    className={`h-3 w-3 ${c === "Amarillo" ? "text-marino" : "text-white"}`}
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {err.modelo && <p className="text-[12px] font-medium text-acento">{err.modelo}</p>}
                  </div>
                </div>
              </div>
            )}

            {/* Modo consulta: selector opcional compacto de modelo */}
            {consulta && (
              <div>
                <label className="mb-1 block text-[12.5px] font-semibold text-slate-600 dark:text-slate-300" htmlFor="cot-modelo-cons">
                  Modelo de interés <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <select
                  id="cot-modelo-cons"
                  aria-label="Modelo"
                  className="field-input !py-2 text-[13.5px]"
                  value={f.modelo}
                  onChange={(e) => set("modelo", e.target.value)}
                >
                  <option value="">Aún no lo decido</option>
                  {publicos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                </select>
                {err.modelo && <p className="mt-1 text-[12px] font-medium text-acento">{err.modelo}</p>}
              </div>
            )}

            {/* Opciones visuales en modo cotizar: Forma de compra + Techo opcional ilustrado */}
            {!consulta && (
              <div className="space-y-3">
                {/* Forma de compra: 2 pills visuales con ícono */}
                <div>
                  <span className="mb-1.5 block text-[12.5px] font-semibold text-slate-600 dark:text-slate-300">Forma de compra</span>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de compra">
                    {[
                      { valor: "Financiamiento", titulo: "Financiamiento", sub: "En cuotas mensuales", Ico: IconCreditCard },
                      { valor: "Pago al contado", titulo: "Pago al contado", sub: "Compra directa", Ico: IcoEfectivo },
                    ].map(({ valor: v, titulo: t, sub, Ico }) => {
                      const sel = f.pago === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={sel}
                          onClick={() => set("pago", v)}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                            sel
                              ? "border-marino bg-marino-50/70 ring-1 ring-marino/20 dark:border-white/50 dark:bg-white/10"
                              : "border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02]"
                          }`}
                        >
                          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${sel ? "bg-marino text-white dark:bg-white dark:text-marino" : "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300"}`}>
                            <Ico className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 leading-tight">
                            <span className="block text-[13px] font-semibold text-marino dark:text-white">{t}</span>
                            <span className="block truncate text-[11px] text-slate-400">{sub}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Techo opcional: compacto con ilustración real, desplegable bajo demanda */}
                <fieldset className="rounded-xl border border-slate-200/80 bg-slate-50/50 dark:border-white/10 dark:bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => setVerTechos((v) => !v)}
                    aria-expanded={verTechos}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-slate-100/60 dark:hover:bg-white/[0.03]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="grid h-9 w-12 shrink-0 place-items-center rounded-lg bg-white p-0.5 ring-1 ring-slate-200/70 dark:bg-[#0f1830] dark:ring-white/10">
                        <IlustracionTecho tipo={techo?.id || "ninguno"} nombre={techo?.nombre || ""} className="h-full w-full" />
                      </div>
                      <div className="min-w-0 leading-tight">
                        <span className="block text-[12.5px] font-semibold text-marino dark:text-white">
                          Techo: <span className={techo ? "text-marino-700 dark:text-sky-300" : "font-normal text-slate-500"}>{techo ? (techo.precio ? nombreTechoCorto(techo.nombre) : "Sin techo") : "Por definir"}</span>
                        </span>
                        <span className="cifra block text-[11.5px] text-slate-400">
                          {techo?.precio ? `+ ${formatoSoles(techo.precio)} adicional referencial` : "Opcional · Puedes elegirlo ahora o en sede"}
                        </span>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-semibold text-marino ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-white dark:ring-white/15">
                      <span>{verTechos ? "Ocultar" : techo ? "Cambiar" : "Elegir"}</span>
                      <IcoChevron className={`h-3.5 w-3.5 transition-transform ${verTechos ? "rotate-180" : ""}`} />
                    </span>
                  </button>

                  {verTechos && (
                    <div className="border-t border-slate-200/70 p-2.5 dark:border-white/10">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Techo">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={!f.techo}
                          onClick={() => set("techo", "")}
                          className={`relative flex flex-col items-center rounded-xl border p-2 text-center transition ${
                            !f.techo
                              ? "border-marino bg-white ring-1 ring-marino/25 dark:border-white/50 dark:bg-white/10"
                              : "border-slate-200/80 bg-white/70 hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02]"
                          }`}
                        >
                          <div className="grid h-11 w-16 place-items-center text-slate-400">
                            <IcoInfo className="h-6 w-6 opacity-60" />
                          </div>
                          <span className="mt-1 text-[12px] font-semibold leading-tight text-marino dark:text-white">Por definir</span>
                          <span className="text-[11px] text-slate-400">Lo veré en sede</span>
                        </button>

                        {TECHOS.map((t) => {
                          const sel = f.techo === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              role="radio"
                              aria-checked={sel}
                              onClick={() => set("techo", t.id)}
                              className={`relative flex flex-col items-center rounded-xl border p-2 text-center transition ${
                                sel
                                  ? "border-marino bg-white ring-1 ring-marino/25 dark:border-white/50 dark:bg-white/10"
                                  : "border-slate-200/80 bg-white/70 hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02]"
                              }`}
                            >
                              {sel && (
                                <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-marino text-white dark:bg-white dark:text-marino">
                                  <IconCheck className="h-2.5 w-2.5" />
                                </span>
                              )}
                              <IlustracionTecho tipo={t.id} nombre={t.nombre} className="h-11 w-16" />
                              <span className="mt-1 line-clamp-1 text-[12px] font-semibold leading-tight text-marino dark:text-white" title={t.nombre}>
                                {t.precio ? nombreTechoCorto(t.nombre) : "Sin techo"}
                              </span>
                              <span className="cifra text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {t.precio ? `+ ${formatoSoles(t.precio)}` : "Solo la moto"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      {err.techo && <p className="mt-1.5 text-[12px] font-medium text-acento">{err.techo}</p>}
                    </div>
                  )}
                </fieldset>
              </div>
            )}

            {/* Datos de contacto compactos con íconos */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12.5px] font-semibold text-slate-600 dark:text-slate-300" htmlFor="cot-nombre">Nombre completo</label>
                <div className="relative">
                  <IcoUsuario className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="cot-nombre"
                    className="field-input !py-2 !pl-9 text-[13.5px]"
                    value={f.nombre}
                    maxLength={320}
                    placeholder="Ej: Luis Ramos"
                    onChange={(e) => set("nombre", e.target.value)}
                    autoComplete="name"
                  />
                </div>
                {err.nombre && <p className="mt-1 text-[12px] font-medium text-acento">{err.nombre}</p>}
              </div>

              <div>
                <label className="mb-1 block text-[12.5px] font-semibold text-slate-600 dark:text-slate-300" htmlFor="cot-celular">Celular / WhatsApp</label>
                <div className="relative">
                  <IconPhone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="cot-celular"
                    className="field-input !py-2 !pl-9 text-[13.5px]"
                    type="tel"
                    maxLength={30}
                    value={f.telefono}
                    onChange={(e) => set("telefono", e.target.value)}
                    placeholder="987 654 321"
                    autoComplete="tel"
                  />
                </div>
                {err.telefono && <p className="mt-1 text-[12px] font-medium text-acento">{err.telefono}</p>}
              </div>
            </div>

            {/* Sede de atención visual (pills con pin para <= 4 sedes; select si hubiera más) */}
            <div>
              <span className="mb-1.5 block text-[12.5px] font-semibold text-slate-600 dark:text-slate-300">Sede más cercana</span>
              {sedes.length <= 4 ? (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Sede de atención">
                  {sedes.map((s) => {
                    const sel = f.sede === s.nombre;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={sel}
                        onClick={() => set("sede", s.nombre)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[13px] font-semibold transition ${
                          sel
                            ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
                            : "border-slate-200 bg-white text-slate-600 hover:border-marino/40 hover:text-marino dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                        }`}
                      >
                        <IconPin className="h-3.5 w-3.5 shrink-0" />
                        <span>{s.nombre}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <select className="field-input !py-2 text-[13.5px]" value={f.sede} onChange={(e) => set("sede", e.target.value)} aria-label="Sede de atención">
                  {sedes.map((s) => <option key={s.id}>{s.nombre}</option>)}
                </select>
              )}
              {err.sede && <p className="mt-1 text-[12px] font-medium text-acento">{err.sede}</p>}
            </div>

            {/* Comentario opcional colapsable en cotización; visible directo en consulta */}
            {!mostrarComentario ? (
              <button
                type="button"
                onClick={() => setVerComentario(true)}
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-marino-700/80 transition hover:text-marino hover:underline dark:text-sky-300"
              >
                <IcoNota className="h-3.5 w-3.5" />
                <span>Agregar un comentario (opcional)</span>
              </button>
            ) : (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[12.5px] font-semibold text-slate-600 dark:text-slate-300" htmlFor="cot-mensaje">
                    {consulta ? "Tu consulta" : "Comentario (opcional)"}
                  </label>
                  <span className="cifra text-[11px] text-slate-400">{[...normalizarTexto(f.mensaje)].length}/{MAX_MENSAJE}</span>
                </div>
                <textarea
                  id="cot-mensaje"
                  rows={consulta ? 3 : 2}
                  maxLength={MAX_MENSAJE * 2 + 20}
                  className="field-input !py-2 text-[13.5px]"
                  value={f.mensaje}
                  onChange={(e) => set("mensaje", e.target.value)}
                  placeholder={consulta ? "Ej: ¿Puedo financiar con 20% de inicial si soy independiente?" : "Ej: me interesa para trabajar como mototaxi"}
                />
                {err.mensaje && <p className="mt-1 text-[12px] font-medium text-acento">{err.mensaje}</p>}
              </div>
            )}

            {/* Campo trampa para robots: las personas no lo ven */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label htmlFor="cot-empresa">No llenar este campo</label>
              <input id="cot-empresa" tabIndex={-1} autoComplete="off" value={f.trampa} onChange={(e) => set("trampa", e.target.value)} />
            </div>

            {/* Consentimiento Ley 29733 */}
            <div>
              <label className="flex items-start gap-2 text-[12.5px] leading-snug text-slate-600 dark:text-slate-300">
                <input id="cot-acepta" type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#0e2c52]" checked={f.acepta} onChange={(e) => set("acepta", e.target.checked)} />
                <span>
                  {TEXTO_CONSENTIMIENTO}{" "}
                  <button type="button" className="font-semibold text-marino-700 underline-offset-2 hover:underline dark:text-white" aria-expanded={verPolitica} onClick={() => setVerPolitica(!verPolitica)}>
                    {verPolitica ? "Ocultar" : "Cómo usamos tus datos"}
                  </button>
                </span>
              </label>
              {verPolitica && (
                <ul className="mt-2 list-disc space-y-1 rounded-lg bg-slate-50 py-2.5 pl-8 pr-3 text-[12px] text-slate-600 dark:bg-white/5 dark:text-slate-300">
                  {POLITICA_DATOS.map((t) => <li key={t}>{t}</li>)}
                </ul>
              )}
              {err.acepta && <p className="mt-1 text-[12px] font-medium text-acento">{err.acepta}</p>}
            </div>

            {err.general && <Aviso tipo="error">{err.general}</Aviso>}

            {/* Acción principal + nota referencial discreta */}
            <div className="space-y-2 pt-0.5">
              <button id="cot-enviar" className="btn w-full bg-acento py-3 text-[15px] text-white shadow-sm hover:bg-acento-600" type="submit" disabled={guardando}>
                <IcoEnviar className="h-4 w-4" />
                <span>
                  {guardando ? "Enviando…" : consulta ? "Enviar consulta" : "Enviar solicitud"}
                </span>
              </button>
              {!consulta && (
                <p className="text-center text-[11.5px] text-slate-400">
                  Precio referencial · Un asesor confirmará el precio final y la disponibilidad.
                </p>
              )}
            </div>
          </form>
        )}
      </Modal>
    </Ctx.Provider>
  );
}
