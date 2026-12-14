// EMT-185 · Formulario compacto «Agenda tu visita en sede» con visual de epsamotor.com.pe integrado a HU-011 y HU-013
import { useRef, useState } from "react";
import { useApp } from "../store/appStore.jsx";
import { MODO_REAL, WHATSAPP_NUMERO } from "../lib/config";
import { registrarInteresadoWebApi } from "../lib/api";
import { mensajeError } from "../lib/errores";
import { formatoTelefono } from "../lib/validar";
import { POLITICA_DATOS, VERSION_CONSENTIMIENTO, TEXTO_CONSENTIMIENTO, registrarConsultaWeb } from "../servicios/consultas";
import { erroresConsultaWeb, intentoConsulta, normalizarCelular, normalizarTexto } from "../servicios/consultaWeb";
import { IconCheck, IconWhatsapp } from "./Icons";

const MOTIVOS = [
  { id: "Conocer unidades", etiqueta: "Ver unidades" },
  { id: "Visita y cotización", etiqueta: "Cotización en sede" },
  { id: "Crédito directo", etiqueta: "Crédito directo" },
];

const HORARIOS = [
  "Mañana (9:00 AM - 12:30 PM)",
  "Tarde (2:00 PM - 5:30 PM)",
];

const hoyISO = () => new Date().toLocaleDateString("en-CA");

export default function AgendaVisita({ sedeInicial = "" }) {
  const app = useApp();
  const { publicos, sedes } = app;
  const [motivo, setMotivo] = useState(MOTIVOS[0].id);
  const [sede, setSede] = useState(sedeInicial || sedes[0]?.nombre || "Comas");
  const [modeloId, setModeloId] = useState("");
  const [fecha, setFecha] = useState("");
  const [horario, setHorario] = useState(HORARIOS[0]);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [acepta, setAcepta] = useState(false);
  const [verPolitica, setVerPolitica] = useState(false);
  const [err, setErr] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [hecho, setHecho] = useState(null);
  const enviando = useRef(false);
  const intento = useRef(null);

  const sedeActiva = sedes.some((s) => s.nombre === sede) ? sede : sedes[0]?.nombre || sede;
  const modelo = publicos.find((m) => m.id === modeloId) || null;
  const minFecha = hoyISO();

  async function enviar(e) {
    e.preventDefault();
    if (enviando.current) return;

    const detalleVisita = [
      `Motivo: ${motivo}`,
      fecha ? `Fecha: ${fecha}` : null,
      horario ? `Horario: ${horario}` : null,
    ].filter(Boolean).join(" · ");

    const errores = erroresConsultaWeb({
      tipo: "consulta",
      nombre,
      telefono,
      mensaje: detalleVisita,
      acepta,
    });
    if (!fecha || fecha < minFecha) errores.fecha = "Elige una fecha desde hoy en adelante.";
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
        codmod: modelo?.codmodApi || null,
        color: null,
        codsed: sedes.find((s) => s.nombre === sedeActiva)?.codsed,
        detalle: detalleVisita,
        tipo: "Consulta general",
        acepta: true,
        versionAviso: VERSION_CONSENTIMIENTO,
        contexto: `Agenda de visita · ${motivo} · ${fecha} (${horario})`,
      };
      setGuardando(true);
      setErr({});
      try {
        intento.current = intentoConsulta(intento.current, cuerpo);
        const g = await registrarInteresadoWebApi({ ...cuerpo, idempotencia: intento.current.id });
        if (!g?.codigo) throw new Error("El servidor no confirmó el registro. Vuelve a intentarlo.");
        r = { codigo: g.codigo, repetido: !!g.repetido, guardado: true };
      } catch (er) {
        setErr({ general: `${mensajeError(er)} Puedes confirmar directamente por WhatsApp abajo.` });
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
        modelo,
        mensaje: detalleVisita,
        acepta: true,
      });
    }

    enviando.current = false;
    const msg = `Hola, soy ${nombreLimpio}. Quiero agendar: ${motivo} en Sede ${sedeActiva}${modelo ? ` para el ${modelo.nombre}` : ""} el ${fecha} (${horario}). Mi celular: ${cel}.${r.codigo ? ` (Consulta ${r.codigo})` : ""}`;
    setHecho({
      codigo: r.codigo,
      nombre: nombreLimpio,
      motivo,
      sede: sedeActiva,
      modelo: modelo?.nombre || "",
      fecha,
      horario,
      url: `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(msg)}`,
    });
  }

  return (
    <section id="booking-section" className="wrap scroll-mt-20 py-14 lg:py-18" aria-labelledby="titulo-agenda-visita">
      <div className="grid gap-8 overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-card dark:border-white/10 dark:bg-[#101c33] sm:p-8 lg:grid-cols-[0.92fr_1.08fr] lg:items-stretch lg:p-10">
        {/* Columna izquierda con foto oficial de asesoría de epsamotor.com.pe */}
        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl bg-[#071e3d] text-white">
          <img
            src="/images/epsa/contacto-chico.webp"
            alt="Asesor comercial de EPSA Motor atendiendo en sede"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover object-top opacity-45"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071e3d] via-[#071e3d]/75 to-[#071e3d]/45" aria-hidden="true" />
          <div className="relative z-10 flex flex-1 flex-col justify-between p-6 sm:p-8">
            <div>
              <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-[#ff737a]">Visita nuestras sedes</p>
              <h2 id="titulo-agenda-visita" className="mt-1 font-display text-[2.2rem] font-bold uppercase leading-[0.95] tracking-tight text-white sm:text-[2.7rem]">
                Agenda tu visita en sede
              </h2>
              <p className="mt-3 text-[14.5px] leading-relaxed text-white/80">
                Reserva tu turno en menos de un minuto. Te esperamos en Comas, Puente Piedra o Ventanilla con la unidad lista.
              </p>
            </div>
            <ul className="mt-7 space-y-2.5 text-[14px] text-white/90">
              <li className="flex items-center gap-2"><IconCheck className="h-4 w-4 shrink-0 text-[#ed111d]" /> Conoce los 5 colores y tipos de techo en persona.</li>
              <li className="flex items-center gap-2"><IconCheck className="h-4 w-4 shrink-0 text-[#ed111d]" /> Evaluación de crédito directo en minutos (DNI + recibo).</li>
              <li className="flex items-center gap-2"><IconCheck className="h-4 w-4 shrink-0 text-[#ed111d]" /> Confirmación directa por WhatsApp con un asesor de tu sede.</li>
            </ul>
          </div>
        </div>

        {hecho ? (
          <div className="flex flex-col justify-center rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center dark:border-emerald-500/30 dark:bg-emerald-500/10" data-visita-agendada>
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-600 text-xl text-white">✓</div>
            <h3 className="mt-3 font-display text-[1.6rem] font-bold uppercase text-marino dark:text-white">¡Visita registrada, {hecho.nombre}!</h3>
            <p className="mt-1 text-[14px] text-slate-600 dark:text-slate-300">
              {hecho.motivo} · Sede {hecho.sede} · {hecho.fecha} ({hecho.horario})
              {hecho.modelo ? ` · ${hecho.modelo}` : ""}
            </p>
            {hecho.codigo && (
              <p className="mt-2 inline-block rounded-full bg-white px-3 py-1 text-[12.5px] font-semibold text-marino shadow-sm dark:bg-white/10 dark:text-white">
                Código: {hecho.codigo}
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <a href={hecho.url} target="_blank" rel="noopener noreferrer" className="btn btn-whatsapp">
                <IconWhatsapp /> Confirmar por WhatsApp
              </a>
              <button type="button" onClick={() => { setHecho(null); setFecha(""); setNombre(""); setTelefono(""); setAcepta(false); }} className="btn btn-secondary">
                Agendar otra visita
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={enviar} className="space-y-4" noValidate>
            <div>
              <span className="field-label">¿Qué deseas hacer en sede?</span>
              <div className="grid grid-cols-3 gap-2">
                {MOTIVOS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMotivo(item.id)}
                    aria-pressed={motivo === item.id}
                    className={`rounded-xl border px-2.5 py-2.5 text-center text-[12.5px] font-semibold transition ${
                      motivo === item.id
                        ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                        : "border-slate-200 bg-escenario/50 text-slate-600 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
                    }`}
                  >
                    {item.etiqueta}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="visita-sede" className="field-label">Sede</label>
                <select id="visita-sede" className="field-input" value={sedeActiva} onChange={(e) => setSede(e.target.value)}>
                  {(sedes.length ? sedes : [{ nombre: "Comas" }, { nombre: "Puente Piedra" }, { nombre: "Ventanilla" }]).map((s) => (
                    <option key={s.nombre} value={s.nombre}>Sede {s.nombre}</option>
                  ))}
                </select>
                {err.sede && <p className="mt-1 text-[12px] text-acento">{err.sede}</p>}
              </div>
              <div>
                <label htmlFor="visita-modelo" className="field-label">Modelo de interés (opcional)</label>
                <select id="visita-modelo" className="field-input" value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
                  <option value="">Aún estoy comparando</option>
                  {publicos.map((m) => (
                    <option key={m.id} value={m.id}>{m.nombre}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="visita-fecha" className="field-label">Fecha preferida</label>
                <input id="visita-fecha" type="date" min={minFecha} className="field-input" value={fecha} onChange={(e) => { setFecha(e.target.value); setErr((x) => ({ ...x, fecha: undefined })); }} />
                {err.fecha && <p className="mt-1 text-[12px] text-acento">{err.fecha}</p>}
              </div>
              <div>
                <label htmlFor="visita-horario" className="field-label">Horario</label>
                <select id="visita-horario" className="field-input" value={horario} onChange={(e) => setHorario(e.target.value)}>
                  {HORARIOS.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </div>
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
              <label className="flex items-start gap-2.5 text-[12.5px] text-slate-600 dark:text-slate-300">
                <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-marino" checked={acepta} onChange={(e) => { setAcepta(e.target.checked); setErr((x) => ({ ...x, acepta: undefined })); }} />
                <span>
                  {TEXTO_CONSENTIMIENTO}{" "}
                  <button type="button" onClick={() => setVerPolitica((v) => !v)} className="font-semibold text-marino underline dark:text-white">
                    {verPolitica ? "Ocultar aviso" : "Ver aviso"}
                  </button>
                </span>
              </label>
              {err.acepta && <p className="mt-1 text-[12px] text-acento">{err.acepta}</p>}
              <a href="/politica-de-privacidad" target="_blank" rel="noopener" className="mt-2 inline-block text-[13px] font-semibold underline underline-offset-2">Leer la política de privacidad</a>
              {verPolitica && <p className="mt-2 rounded-xl bg-slate-50 p-3 text-[12px] text-slate-500 dark:bg-white/5 dark:text-slate-300">{POLITICA_DATOS.join(" ")}</p>}
            </div>

            {err.general && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-700 dark:bg-red-500/15 dark:text-red-200">{err.general}</p>}

            <div className="flex flex-wrap gap-3 pt-1">
              <button type="submit" disabled={guardando} className="btn btn-acento flex-1">
                {guardando ? "Registrando visita…" : "Agendar mi visita"}
              </button>
              <a
                href={`https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(`Hola, quiero agendar ${motivo.toLowerCase()} en Sede ${sedeActiva}${modelo ? ` para el ${modelo.nombre}` : ""}.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-whatsapp"
              >
                <IconWhatsapp /> Por WhatsApp
              </a>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
