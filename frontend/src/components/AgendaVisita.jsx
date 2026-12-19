// Centro de Compra Rápida EPSA Motor (#booking-section)
// Reemplaza la agenda rígida de citas por 3 herramientas de alta conversión en pestañas limpias:
// 1) Pre-evaluador de crédito en 30 segundos (Crédito Directo sin Infocorp vs Lima Bike vs Contado) -> CRM Leads + WhatsApp
// 2) Consulta rápida de modelos por sede y combustible (con foto real <ModeloImg> y cotización/WhatsApp en 1 clic)
// 3) Atención directa por sede (fachada realista, llamada, WhatsApp y Google Maps sin formularios)
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { useCotizar } from "./CotizarModal";
import { MODO_REAL, WHATSAPP_NUMERO } from "../lib/config";
import { registrarInteresadoWebApi } from "../lib/api";
import { mensajeError } from "../lib/errores";
import { formatoTelefono } from "../lib/validar";
import { COLOR_HEX, enlaceGoogleMaps, formatoSoles } from "../data/mockData";
import { DETALLE_SEDES, EMPRESA_INFO } from "../data/seoContenido";
import { slugModelo } from "../lib/modelos";
import { rutaSede } from "../seo/paginas";
import { POLITICA_DATOS, VERSION_CONSENTIMIENTO, TEXTO_CONSENTIMIENTO, registrarConsultaWeb } from "../servicios/consultas";
import { erroresConsultaWeb, intentoConsulta, normalizarCelular, normalizarTexto } from "../servicios/consultaWeb";
import ModeloImg from "./ModeloImg";
import { IconCheck, IconFlecha, IconPhone, IconPin, IconWhatsapp } from "./Icons";

const TABS = [
  { id: "credito", titulo: "Pre-evaluar crédito", sub: "En 30 segundos" },
  { id: "modelos", titulo: "Stock y entrega", sub: "Por sede y gas" },
  { id: "directo", titulo: "Contacto directo", sub: "WhatsApp y mapa" },
];

const VIVIENDAS = [
  { id: "propia", label: "Casa propia" },
  { id: "aval", label: "Aval con casa propia" },
  { id: "alquilada", label: "Casa alquilada" },
];

const AFILIACION = [
  { id: "si", label: "Sí, soy mototaxista afiliado" },
  { id: "no", label: "Independiente / Nuevo" },
];

const INICIALES = [
  { id: "baja", label: "Inicial baja (10–20%)" },
  { id: "media", label: "Media (25–30%)" },
  { id: "alta", label: "Alta (40%+)" },
  { id: "contado", label: "Al contado" },
];

const COMBUSTIBLES = ["Todos", "GLP", "GNV", "Gasolina"];

function evaluarPerfil({ vivienda, afiliado, inicial }) {
  if (inicial === "contado") {
    return {
      etiqueta: "Compra al Contado",
      tono: "emerald",
      titulo: "Calificas para compra directa con entrega prioritaria",
      resumen: "Accedes al precio base más conveniente, eliges color y techo a medida, y recibes gratis el trámite de placa y tarjeta de propiedad SUNARP.",
      requisitos: [
        "DNI vigente del titular",
        "Elección de modelo, color y techo en sede o WhatsApp",
        "Trámite de placa y tarjeta SUNARP gratis incluido",
      ],
    };
  }
  if (vivienda === "propia" || vivienda === "aval") {
    return {
      etiqueta: "Crédito Directo EPSA Motor",
      tono: "emerald",
      titulo: "Pre-calificas al Crédito Directo (6 a 24 meses, SIN Infocorp)",
      resumen: afiliado === "si"
        ? "Puedes elegir Crédito Directo EPSA Motor sin revisar Infocorp, o comparar cuotas con nuestra financiera aliada Lima Bike."
        : "Tu evaluación es directa con EPSA Motor sin depender de historial en Infocorp, con cuotas flexibles y placa SUNARP gratis.",
      requisitos: [
        "DNI vigente del titular (y del aval si aplica)",
        "Recibo de luz o agua reciente",
        "Título o partida registral de casa propia o del aval",
      ],
    };
  }
  if (afiliado === "si") {
    return {
      etiqueta: "Financiera Aliada Lima Bike",
      tono: "sky",
      titulo: "Pre-calificas con Lima Bike (aplica en casa alquilada)",
      resumen: "Ideal para mototaxistas afiliados que alquilan vivienda: inicial baja, plazos desde 24 meses y placa/tarjeta SUNARP gratis con EPSA Motor.",
      requisitos: [
        "DNI vigente del titular",
        "Recibo de luz o agua del domicilio actual",
        "Constancia o acreditación de mototaxista afiliado",
      ],
    };
  }
  return {
    etiqueta: "Asesoría personalizada",
    tono: "amber",
    titulo: "Tienes 2 caminos viables para sacar tu Torito a crédito",
    resumen: "Si vives en casa alquilada y aún no estás afiliado, puedes aplicar presentando un aval con casa propia (Crédito Directo sin Infocorp) o afiliándote a una asociación (Lima Bike).",
    requisitos: [
      "Opción A: presentar un aval familiar con casa propia (sin Infocorp)",
      "Opción B: constancia de afiliación a paradero/asociación para Lima Bike",
      "Un asesor te orienta gratis paso a paso por WhatsApp o en sede",
    ],
  };
}

export default function AgendaVisita({ sedeInicial = "" }) {
  const app = useApp();
  const { publicos, sedes } = app;
  const cotizar = useCotizar();

  const sedesLista = sedes.length
    ? sedes
    : [
      { nombre: "Comas", direccion: "Av. 22 de Agosto 852, Comas, Lima", horario: EMPRESA_INFO.horarioDefault, telefono: "907721481" },
      { nombre: "Puente Piedra", direccion: "Asoc. de Viv. Los Rosales, Mz. C, Lote 9, Puente Piedra, Lima", horario: EMPRESA_INFO.horarioDefault, telefono: "907721481" },
      { nombre: "Ventanilla", direccion: "Av. José Olaya Balandra Mz. Z, Lote 9, Ventanilla, Callao", horario: EMPRESA_INFO.horarioDefault, telefono: "907721481" },
    ];

  const [tab, setTab] = useState("credito");
  const [sede, setSede] = useState(sedeInicial || sedesLista[0]?.nombre || "Comas");

  // Estado Pestaña 1: Pre-evaluador de crédito
  const [vivienda, setVivienda] = useState("propia");
  const [afiliado, setAfiliado] = useState("si");
  const [inicial, setInicial] = useState("media");
  const [modeloId, setModeloId] = useState("");
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [acepta, setAcepta] = useState(false);
  const [verPolitica, setVerPolitica] = useState(false);
  const [err, setErr] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [hecho, setHecho] = useState(null);
  const enviando = useRef(false);
  const intento = useRef(null);

  // Estado Pestaña 2: Filtro de modelos por combustible
  const [combustible, setCombustible] = useState("Todos");

  const sedeObj = sedesLista.find((s) => s.nombre === sede) || sedesLista[0];
  const sedeActiva = sedeObj?.nombre || "Comas";
  const slugSede = slugModelo(sedeActiva);
  const detalleSede = DETALLE_SEDES[slugSede];
  const telSede = sedeObj?.telefono?.replace(/\D/g, "").slice(-9) || WHATSAPP_NUMERO.slice(2);
  const modeloSel = publicos.find((m) => m.id === modeloId) || null;
  const diagnostico = evaluarPerfil({ vivienda, afiliado, inicial });

  const modelosFiltrados = (combustible === "Todos"
    ? publicos
    : publicos.filter((m) => String(m.combustible || "").toLowerCase() === combustible.toLowerCase())
  ).slice(0, 6);

  async function enviarPreEvaluacion(e) {
    e.preventDefault();
    if (enviando.current) return;

    const viviendaTexto = VIVIENDAS.find((v) => v.id === vivienda)?.label || vivienda;
    const afiliadoTexto = afiliado === "si" ? "Mototaxista afiliado" : "Independiente/Nuevo";
    const inicialTexto = INICIALES.find((i) => i.id === inicial)?.label || inicial;
    const detallePerfil = `Pre-evaluación (${diagnostico.etiqueta}) · Vivienda: ${viviendaTexto} · ${afiliadoTexto} · ${inicialTexto}`;

    const errores = erroresConsultaWeb({
      tipo: "consulta",
      nombre,
      telefono,
      mensaje: detallePerfil,
      acepta,
    });
    if (!sedeActiva) errores.sede = "Elige una sede.";
    setErr(errores);
    if (Object.keys(errores).length > 0) return;

    enviando.current = true;
    const nombreLimpio = normalizarTexto(nombre);
    const cel = normalizarCelular(telefono);
    let r = { codigo: "", repetido: false, guardado: false };

    if (MODO_REAL) {
      const cuerpo = {
        nombre: nombreLimpio,
        telefono: cel,
        codmod: modeloSel?.codmodApi || null,
        color: null,
        codsed: sedes.find((s) => s.nombre === sedeActiva)?.codsed,
        detalle: detallePerfil,
        tipo: "Consulta general",
        acepta: true,
        versionAviso: VERSION_CONSENTIMIENTO,
        contexto: detallePerfil,
      };
      setGuardando(true);
      setErr({});
      try {
        intento.current = intentoConsulta(intento.current, cuerpo);
        const g = await registrarInteresadoWebApi({ ...cuerpo, idempotencia: intento.current.id });
        if (!g?.codigo) throw new Error("El servidor no confirmó el registro. Vuelve a intentarlo.");
        r = { codigo: g.codigo, repetido: !!g.repetido, guardado: true };
      } catch (er) {
        setErr({ general: `${mensajeError(er)} Puedes continuar directamente por WhatsApp abajo.` });
        setGuardando(false);
        enviando.current = false;
        return;
      }
      setGuardando(false);
    } else {
      r = registrarConsultaWeb(app, {
        tipo: "consulta",
        nombre: nombreLimpio,
        telefono: cel,
        sede: sedeActiva,
        modelo: modeloSel,
        mensaje: detallePerfil,
        acepta: true,
      });
    }

    enviando.current = false;
    const msg = `Hola, soy ${nombreLimpio}. Hice la pre-evaluación en la web (${diagnostico.etiqueta}): ${viviendaTexto}, ${afiliadoTexto}, ${inicialTexto}. Sede: ${sedeActiva}${modeloSel ? `, Modelo: ${modeloSel.nombre}` : ""}. Mi celular: ${cel}.${r.codigo ? ` (Código ${r.codigo})` : ""}`;
    setHecho({
      codigo: r.codigo,
      nombre: nombreLimpio,
      etiqueta: diagnostico.etiqueta,
      sede: sedeActiva,
      modelo: modeloSel?.nombre || "",
      url: `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(msg)}`,
    });
  }

  return (
    <section id="booking-section" className="wrap scroll-mt-20 py-14 lg:py-20" aria-labelledby="titulo-agenda-visita">
      <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-card dark:border-white/10 dark:bg-[#101c33] lg:grid lg:grid-cols-[0.88fr_1.12fr]">
        {/* Columna izquierda: foto realista del asesor EPSA Motor en local de Lima Norte */}
        <div className="relative flex min-h-[380px] flex-col justify-end overflow-hidden bg-[#071e3d] text-white lg:min-h-full">
          <img
            src="/images/epsa/asesor-visita-epsa.webp?v=2"
            alt="Asesor comercial de EPSA Motor con polo oficial en local de Lima Norte junto a mototaxis Bajaj Torito"
            width={864}
            height={1152}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-[50%_26%]"
          />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071e3d] via-[#071e3d]/75 via-45% to-[#071e3d]/10"
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-1 flex-col justify-between p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#071e3d]/85 px-3.5 py-1.5 text-[11.5px] font-bold uppercase tracking-[0.12em] text-white ring-1 ring-white/20 backdrop-blur-sm">
                <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                Atención en Lima Norte y Callao
              </span>
              <span className="rounded-full bg-acento px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white shadow">
                Placa SUNARP gratis
              </span>
            </div>

            <div className="mt-40 sm:mt-48 lg:mt-44">
              <h2 id="titulo-agenda-visita" className="font-display text-[2.15rem] font-bold uppercase leading-[0.95] tracking-tight text-white sm:text-[2.6rem]">
                Tu Torito sin trámites enredados
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-white/85">
                Descubre en 30 segundos a qué crédito calificas, consulta entrega esta semana o habla directo con tu sede más cercana.
              </p>

              {/* Selector de sede sincronizado en las 3 pestañas */}
              <div className="mt-4 rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/15 backdrop-blur-md">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/70">Sede seleccionada</p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {sedesLista.map((s) => (
                    <button
                      key={s.nombre}
                      type="button"
                      onClick={() => setSede(s.nombre)}
                      aria-pressed={sedeActiva === s.nombre}
                      className={`rounded-xl px-2 py-1.5 text-[12px] font-bold transition ${
                        sedeActiva === s.nombre
                          ? "bg-white text-[#071e3d] shadow"
                          : "bg-white/10 text-white/85 hover:bg-white/20"
                      }`}
                    >
                      {s.nombre}
                    </button>
                  ))}
                </div>
                {sedeObj?.direccion && (
                  <p className="mt-2.5 flex items-start gap-1.5 text-[12.5px] text-white/85">
                    <IconPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ff6b72]" />
                    <span>{sedeObj.direccion} · {sedeObj.horario || EMPRESA_INFO.horarioDefault}</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Columna derecha: 3 herramientas de conversión en pestañas */}
        <div className="flex flex-col p-6 sm:p-8 lg:p-9">
          {/* Barra de pestañas */}
          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-escenario p-1.5 dark:bg-white/[0.05]" role="tablist" aria-label="Opciones de atención rápida">
            {TABS.map((item) => {
              const activa = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => setTab(item.id)}
                  className={`rounded-xl px-2.5 py-2.5 text-center transition ${
                    activa
                      ? "bg-marino text-white shadow-sm dark:bg-white dark:text-marino"
                      : "text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/5"
                  }`}
                >
                  <span className="block text-[12.5px] font-bold leading-tight sm:text-[13.5px]">{item.titulo}</span>
                  <span className={`mt-0.5 hidden text-[11px] sm:block ${activa ? "text-white/75 dark:text-marino/70" : "text-slate-400"}`}>
                    {item.sub}
                  </span>
                </button>
              );
            })}
          </div>

          {/* ================================================================================= */}
          {/* PESTAÑA 1: PRE-EVALUADOR DE CRÉDITO EN 30 SEGUNDOS                                */}
          {/* ================================================================================= */}
          {tab === "credito" && (
            <div className="mt-6 flex-1" role="tabpanel">
              {hecho ? (
                <div className="flex h-full flex-col justify-center rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center dark:border-emerald-500/30 dark:bg-emerald-500/10" data-visita-agendada>
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-600 text-xl text-white">✓</div>
                  <h3 className="mt-3 font-display text-[1.7rem] font-bold uppercase text-marino dark:text-white">¡Pre-evaluación lista, {hecho.nombre}!</h3>
                  <p className="mt-1.5 text-[14.5px] text-slate-600 dark:text-slate-300">
                    Perfil: <strong>{hecho.etiqueta}</strong> · Sede {hecho.sede}{hecho.modelo ? ` · ${hecho.modelo}` : ""}
                  </p>
                  {hecho.codigo && (
                    <p className="mx-auto mt-3 inline-block rounded-full bg-white px-3.5 py-1 text-[12.5px] font-semibold text-marino shadow-sm dark:bg-white/10 dark:text-white">
                      Código: {hecho.codigo}
                    </p>
                  )}
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <a href={hecho.url} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp">
                      <IconWhatsapp /> Enviar resultado por WhatsApp
                    </a>
                    <button type="button" onClick={() => { setHecho(null); setNombre(""); setTelefono(""); setAcepta(false); }} className="btn btn-secondary">
                      Hacer otra consulta
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={enviarPreEvaluacion} className="space-y-4" noValidate>
                  {/* 3 preguntas rápidas */}
                  <div className="grid gap-3.5">
                    <div>
                      <span className="field-label">1. ¿En qué tipo de vivienda resides?</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {VIVIENDAS.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setVivienda(v.id)}
                            aria-pressed={vivienda === v.id}
                            className={`rounded-xl border px-2 py-2 text-[12px] font-semibold transition sm:text-[12.5px] ${
                              vivienda === v.id
                                ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                : "border-slate-200 bg-escenario/50 text-slate-700 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200"
                            }`}
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <span className="field-label">2. ¿Estás afiliado a una asociación?</span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {AFILIACION.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => setAfiliado(a.id)}
                              aria-pressed={afiliado === a.id}
                              className={`rounded-xl border px-2 py-2 text-[12px] font-semibold leading-tight transition ${
                                afiliado === a.id
                                  ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                  : "border-slate-200 bg-escenario/50 text-slate-700 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200"
                              }`}
                            >
                              {a.id === "si" ? "Sí, afiliado" : "Independiente"}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="field-label">3. Inicial aproximada</span>
                        <select
                          aria-label="Inicial aproximada"
                          className="field-input"
                          value={inicial}
                          onChange={(e) => setInicial(e.target.value)}
                        >
                          {INICIALES.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Diagnóstico instantáneo */}
                  <div
                    className={`rounded-2xl border p-4 ${
                      diagnostico.tono === "emerald"
                        ? "border-emerald-200 bg-emerald-50/75 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                        : diagnostico.tono === "sky"
                          ? "border-sky-200 bg-sky-50/75 dark:border-sky-500/30 dark:bg-sky-500/10"
                          : "border-amber-200 bg-amber-50/75 dark:border-amber-500/30 dark:bg-amber-500/10"
                    }`}
                    aria-live="polite"
                  >
                    <span className="inline-block rounded-md bg-marino px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                      {diagnostico.etiqueta}
                    </span>
                    <p className="mt-1.5 text-[15px] font-bold leading-snug text-marino dark:text-white">{diagnostico.titulo}</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{diagnostico.resumen}</p>
                    <ul className="mt-2.5 space-y-1 text-[12.5px] text-slate-700 dark:text-slate-200">
                      {diagnostico.requisitos.map((req) => (
                        <li key={req} className="flex items-start gap-1.5">
                          <IconCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-acento" />
                          <span>{req}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Modelo opcional + nombre + celular */}
                  <div>
                    <label htmlFor="preeval-modelo" className="field-label">Modelo que te interesa (opcional)</label>
                    <select id="preeval-modelo" className="field-input" value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
                      <option value="">Quiero que un asesor me recomiende</option>
                      {publicos.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nombre}{Number(m.precioDesde) > 0 ? ` — desde ${formatoSoles(m.precioDesde)}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="visita-nombre" className="field-label">Tu nombre</label>
                      <input id="visita-nombre" type="text" className="field-input" placeholder="Ej. Juan Pérez" value={nombre} onChange={(e) => { setNombre(e.target.value); setErr((x) => ({ ...x, nombre: undefined })); }} />
                      {err.nombre && <p className="mt-1 text-[12px] text-acento">{err.nombre}</p>}
                    </div>
                    <div>
                      <label htmlFor="visita-telefono" className="field-label">Celular (WhatsApp)</label>
                      <input id="visita-telefono" type="tel" className="field-input" placeholder="9XX XXX XXX" value={telefono} onChange={(e) => { setTelefono(formatoTelefono(e.target.value)); setErr((x) => ({ ...x, telefono: undefined })); }} />
                      {err.telefono && <p className="mt-1 text-[12px] text-acento">{err.telefono}</p>}
                    </div>
                  </div>

                  <div>
                    <label className="flex items-start gap-2.5 text-[12px] text-slate-600 dark:text-slate-300">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-marino" checked={acepta} onChange={(e) => { setAcepta(e.target.checked); setErr((x) => ({ ...x, acepta: undefined })); }} />
                      <span>
                        {TEXTO_CONSENTIMIENTO}{" "}
                        <button type="button" onClick={() => setVerPolitica((v) => !v)} className="font-semibold text-marino underline dark:text-white">
                          {verPolitica ? "Ocultar aviso" : "Ver aviso"}
                        </button>
                      </span>
                    </label>
                    {err.acepta && <p className="mt-1 text-[12px] text-acento">{err.acepta}</p>}
                    {verPolitica && <p className="mt-2 rounded-xl bg-slate-50 p-3 text-[12px] text-slate-500 dark:bg-white/5 dark:text-slate-300">{POLITICA_DATOS}</p>}
                  </div>

                  {err.general && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700 dark:bg-red-500/15 dark:text-red-200">{err.general}</p>}

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button type="submit" disabled={guardando} className="btn btn-acento flex-1">
                      {guardando ? "Enviando pre-evaluación…" : `Solicitar ${diagnostico.etiqueta}`}
                    </button>
                    <Link to="/credito-directo" className="btn btn-secondary">Ver requisitos</Link>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ================================================================================= */}
          {/* PESTAÑA 2: CONSULTA RÁPIDA DE STOCK Y ENTREGA POR SEDE                            */}
          {/* ================================================================================= */}
          {tab === "modelos" && (
            <div className="mt-6 flex-1" role="tabpanel">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] font-semibold text-marino dark:text-white">
                  Modelos para consultar entrega en <strong>Sede {sedeActiva}</strong>
                </p>
                <div className="flex flex-wrap gap-1">
                  {COMBUSTIBLES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCombustible(c)}
                      aria-pressed={combustible === c}
                      className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold transition ${
                        combustible === c
                          ? "bg-marino text-white dark:bg-white dark:text-marino"
                          : "bg-escenario text-slate-600 hover:bg-slate-200/70 dark:bg-white/5 dark:text-slate-300"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {modelosFiltrados.map((m) => (
                  <li key={m.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-escenario/40 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex items-center gap-3">
                      <Link to={`/modelos/${m.id}`} className="grid h-16 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-white p-1.5 dark:bg-[#0b1528]">
                        <ModeloImg modelo={m} alt={`${m.nombre} disponible en Sede ${sedeActiva}`} className="h-full w-full object-contain" />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-acento dark:text-red-300">{m.combustible}</p>
                        <Link to={`/modelos/${m.id}`} className="block truncate text-[15px] font-bold text-marino hover:underline dark:text-white">
                          {m.nombre}
                        </Link>
                        <p className="cifra text-[14px] font-bold text-slate-700 dark:text-slate-200">
                          {Number(m.precioDesde) > 0 ? `Desde ${formatoSoles(m.precioDesde)}` : "A consultar"}
                        </p>
                        {(m.colores || []).length > 0 && (
                          <div className="mt-1 flex items-center gap-1" aria-label={`Colores: ${m.colores.join(", ")}`}>
                            {m.colores.slice(0, 5).map((col) => (
                              <span key={col} title={col} className="h-3 w-3 rounded-full ring-1 ring-black/15" style={{ background: COLOR_HEX[col] || "#94a3b8" }} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => cotizar({ modeloId: m.id })}
                        className="flex-1 rounded-xl bg-marino px-3 py-2 text-[12px] font-bold text-white transition hover:bg-marino/90 dark:bg-white dark:text-marino"
                      >
                        Cotizar
                      </button>
                      <a
                        href={`https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(`Hola, quiero consultar stock y fecha de entrega del ${m.nombre} en Sede ${sedeActiva}.`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#25D366] px-3 py-2 text-[12px] font-bold text-white transition hover:brightness-95"
                      >
                        <IconWhatsapp className="h-3.5 w-3.5" /> Stock
                      </a>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[13px] dark:border-white/10">
                <span className="text-slate-500">Todos incluyen placa y tarjeta SUNARP gratis.</span>
                <Link to="/modelos" className="inline-flex items-center gap-1 font-semibold text-marino hover:text-acento dark:text-white">
                  Ver los {publicos.length} modelos <IconFlecha className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}

          {/* ================================================================================= */}
          {/* PESTAÑA 3: ATENCIÓN DIRECTA POR SEDE (SIN FORMULARIO)                             */}
          {/* ================================================================================= */}
          {tab === "directo" && (
            <div className="mt-6 flex flex-1 flex-col justify-between gap-5" role="tabpanel">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-escenario/40 dark:border-white/10 dark:bg-white/[0.03]">
                {detalleSede?.foto && (
                  <img
                    src={detalleSede.foto}
                    alt={detalleSede.fotoAlt || `Fachada de EPSA Motor Sede ${sedeActiva}`}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[16/9] w-full object-cover"
                  />
                )}
                <div className="p-5">
                  <p className="text-[12px] font-bold uppercase tracking-wider text-acento dark:text-red-300">
                    {detalleSede?.etiqueta || `Sede Oficial · ${sedeActiva}`}
                  </p>
                  <h3 className="mt-1 font-display text-[1.7rem] font-bold uppercase leading-tight text-marino dark:text-white">
                    EPSA Motor — Sede {sedeActiva}
                  </h3>
                  <p className="mt-2 text-[14px] text-slate-600 dark:text-slate-300">
                    <strong>Dirección:</strong> {sedeObj?.direccion}
                  </p>
                  <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">
                    <strong>Horario:</strong> {sedeObj?.horario || EMPRESA_INFO.horarioDefault}
                  </p>
                  {detalleSede?.distritosAtendidos?.length > 0 && (
                    <p className="mt-2 text-[12.5px] text-slate-500 dark:text-slate-400">
                      Atendemos clientes de {detalleSede.distritosAtendidos.join(", ")}.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <a
                  href={`https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(`Hola, quiero atención directa para comprar un Bajaj Torito en Sede ${sedeActiva}.`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-whatsapp sm:col-span-2"
                >
                  <IconWhatsapp /> Escribir directo a Sede {sedeActiva}
                </a>
                <a href={`tel:+51${telSede}`} className="btn btn-primary">
                  <IconPhone className="h-4 w-4" /> Llamar: {telSede.replace(/(\d{3})(?=\d)/g, "$1 ")}
                </a>
                <a
                  href={enlaceGoogleMaps(sedeObj?.direccion || sedeActiva)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                >
                  <IconPin className="h-4 w-4" /> Cómo llegar (Maps)
                </a>
              </div>

              {sedeObj?.direccion && (
                <div className="text-center">
                  <Link to={rutaSede(sedeObj)} className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-marino underline underline-offset-4 hover:text-acento dark:text-white">
                    Ver página completa y FAQs de Sede {sedeActiva} <IconFlecha className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
