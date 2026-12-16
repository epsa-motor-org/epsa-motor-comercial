// Inicio de la web (EMT-185 · Orden exacto de secciones de epsamotor.com.pe + datos reales de torito.pe / Supabase)
import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../store/appStore.jsx";
import { useCotizar } from "../components/CotizarModal";
import HeroComercial from "../components/HeroComercial";
import AsesorModelos from "../components/AsesorModelos";
import ComparadorModelos from "../components/ComparadorModelos";
import CalculadoraRentabilidad from "../components/CalculadoraRentabilidad";
import { Testimonios, PreguntasFrecuentes } from "../components/TestimoniosFaq";
import AgendaVisita from "../components/AgendaVisita";
import { IconFlecha, IconMail, IconPhone, IconPin } from "../components/Icons";
import { WHATSAPP_NUMERO } from "../lib/config";
import { DETALLE_SEDES } from "../data/seoContenido";
import { slugModelo } from "../lib/modelos";
import { rutaSede } from "../seo/paginas";
import "../components/EpsaSecciones.css";

// Respaldo y confianza EPSA Motor con imágenes oficiales de epsamotor.com.pe
const VENTAJAS = [
  { foto: "/images/epsa/nosotros-respaldo-comercial.webp", alt: "Respaldo oficial de EPSA Motor en Lima Norte y Callao", t: "+12 años en el mercado", d: "Distribuidor oficial autorizado por Bajaj y Crosland Perú S.A.C." },
  { foto: "/images/epsa/benefit-credito-directo.webp", alt: "Opciones de crédito directo y financiamiento con Lima Bike", t: "Crédito directo y financiera", d: "Crédito directo de 6 a 24 meses sin Infocorp, o financiamiento con Lima Bike." },
  { foto: "/images/epsa/benefit-tramite-placa-modelo-real-v2.webp", alt: "Trámite de placa y tarjeta Sunarp incluido gratis", t: "Placa y tarjeta gratis", d: "Trámite de placa y tarjeta Sunarp incluido sin costo adicional." },
  { foto: "/images/epsa/benefit-sedes-lima-callao.webp", alt: "Atención presencial en nuestras 3 sedes autorizadas", t: "3 sedes autorizadas", d: "Atención presencial en Comas, Puente Piedra y Ventanilla." },
];

// Cómo comprar
const PASOS = [
  ["Elige tu modelo", "Explora los nuevos ingresos 4V o compara motores y combustible."],
  ["Cotiza en línea", "Arma tu cotización con color y techo; un asesor de tu sede te responde."],
  ["Visita tu sede", "Mira la unidad en persona y evaluamos tu crédito directo o financiamiento Lima Bike."],
  ["Llévatelo", "Te acompañamos con la placa y tarjeta Sunarp gratis hasta la entrega."],
];

const CORREO_CONTACTO = "inversionesepsamotor@gmail.com";
const TELEFONO_CONTACTO = `+${WHATSAPP_NUMERO.slice(0, 2)} ${WHATSAPP_NUMERO.slice(2).replace(/(\d{3})(?=\d)/g, "$1 ")}`;

const META_SEDE = (nombre = "", direccion = "") => {
  const n = nombre.toLowerCase();
  if (n.includes("comas")) {
    return {
      address: direccion || "Av. 22 de Agosto 852, Comas",
      reference: "Tienda principal · TORITO BAJAJ EPSA MOTOR — SEDE COMAS",
      embedQuery: "TORITO BAJAJ EPSA MOTOR - SEDE COMAS",
    };
  }
  if (n.includes("ventanilla")) {
    return {
      address: direccion || "Av. José Olaya Balandra Mz. Z, Lote 9, Ventanilla, Callao",
      reference: "Atención comercial · TORITO BAJAJ EPSA MOTOR — VENTANILLA",
      embedQuery: "TORITO BAJAJ EPSA MOTOR - SEDE VENTANILLA",
    };
  }
  if (n.includes("puente")) {
    return {
      address: direccion || "Asoc. de Viv. Los Rosales — Mz. C, Lote 9, Puente Piedra, Lima",
      reference: "Atención comercial · EPSA Motor Sede Puente Piedra",
      embedQuery: "TORITO BAJAJ EPSA MOTOR - SEDE PUENTE PIEDRA",
    };
  }
  return {
    address: direccion || `Sede ${nombre}`,
    reference: `Atención comercial · EPSA Motor Sede ${nombre}`,
    embedQuery: direccion || `TORITO BAJAJ EPSA MOTOR ${nombre}`,
  };
};

export default function Home() {
  const { publicos, sedes } = useApp();
  const cotizar = useCotizar();

  return (
    <div className="fade-in">
      <h1 className="sr-only">Mototaxis Bajaj Torito en Lima Norte y Callao | EPSA Motor</h1>
      {/* 1. HERO SECTION (#hero-section) */}
      <HeroComercial publicos={publicos} />

      {/* 2. CATÁLOGO DIRECTO EMPEZANDO POR NUEVOS INGRESOS (#models-section) */}
      <AsesorModelos />

      {/* 3. COMPARADOR LADO A LADO (#comparer-section) */}
      <ComparadorModelos />

      {/* 4. CALCULADORA DE RENTABILIDAD (#calculator-section — exacta a epsamotor.com.pe) */}
      <CalculadoraRentabilidad />

      {/* 5. HISTORIAS DE ÉXITO COMERCIAL (#testimonials-section — cinta infinita continua) */}
      <Testimonios />

      {/* 6. QUIÉNES SOMOS + RESPALDO (#about-section) */}
      <section id="about-section" className="scroll-mt-20 border-t border-slate-200/80 bg-escenario/40 dark:border-white/10 dark:bg-white/[0.015]" aria-labelledby="home-nosotros">
        <div className="wrap py-16 lg:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12.5px] font-bold uppercase tracking-[0.14em] text-acento dark:text-red-300">Respaldo oficial Bajaj</p>
              <h2 id="home-nosotros" className="titulo mt-1">Por qué elegir EPSA Motor</h2>
              <p className="bajada mt-3">Más de 12 años acompañando a conductores y emprendedores de Lima Norte y Callao con unidades nuevas y respaldo directo.</p>
            </div>
            <Link to="/nosotros" className="btn btn-secondary">
              Conocer más de nosotros <IconFlecha className="h-4 w-4" />
            </Link>
          </div>

          <ul className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {VENTAJAS.map(({ foto, alt, t, d }) => (
              <li key={t} className="group overflow-hidden rounded-2xl bg-white shadow-cardHover ring-1 ring-black/[0.04] dark:bg-[#101c33] dark:ring-white/10" data-ventaja={t}>
                <div className="relative aspect-[4/3] overflow-hidden sm:aspect-[16/10]">
                  <img src={foto} alt={alt} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.05]" />
                  <div className="absolute inset-0 bg-gradient-to-t from-marino/90 via-marino/15 to-transparent" aria-hidden="true" />
                  <p className="absolute inset-x-3 bottom-2.5 font-display text-[1.2rem] font-bold uppercase leading-[1.05] text-white sm:inset-x-4 sm:bottom-3 sm:text-[1.45rem]">{t}</p>
                </div>
                <p className="px-3 py-3 text-[13px] leading-snug text-slate-600 sm:px-4 sm:text-[14px] dark:text-slate-300">{d}</p>
              </li>
            ))}
          </ul>

          {/* Tu Torito en 4 pasos */}
          <div className="mt-10 rounded-[28px] bg-white px-6 py-9 shadow-card ring-1 ring-black/[0.04] dark:bg-[#101c33] dark:ring-white/10 sm:px-10 lg:px-12 lg:py-12">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <h3 className="titulo">Tu Torito en 4 pasos</h3>
              <button type="button" onClick={() => cotizar()} className="btn btn-acento">
                Empezar mi cotización <IconFlecha className="h-[18px] w-[18px]" />
              </button>
            </div>
            <ol className="mt-8 grid gap-7 lg:grid-cols-4">
              {PASOS.map(([t, d], i) => (
                <li key={t} className="relative flex gap-5 lg:block">
                  {i < PASOS.length - 1 && (
                    <>
                      <span aria-hidden="true" className="absolute -bottom-6 left-5 top-12 w-px bg-slate-300 dark:bg-white/15 lg:hidden" />
                      <span aria-hidden="true" className="absolute -right-5 left-[3.25rem] top-5 hidden h-px bg-slate-300 dark:bg-white/15 lg:block" />
                    </>
                  )}
                  <span className="cifra grid h-10 w-10 shrink-0 place-items-center rounded-full bg-marino font-display text-[19px] font-bold text-white dark:bg-white dark:text-marino">{i + 1}</span>
                  <div className="pt-1.5 lg:pt-0">
                    <h4 className="text-[17px] font-semibold text-marino dark:text-white lg:mt-4">{t}</h4>
                    <p className="mt-1.5 max-w-xs text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">{d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* 7. CANALES DE VENTA Y SERVICIO · NUESTRAS SEDES AUTORIZADAS (#branches-section — exacta a epsamotor.com.pe) */}
      {sedes.length > 0 && <NuestrasSedes sedes={sedes} />}

      {/* 8. AGENDA TU VISITA (#booking-section) */}
      <AgendaVisita />

      {/* 9. PREGUNTAS FRECUENTES (#faq-section — exacta a epsamotor.com.pe) */}
      <PreguntasFrecuentes />
    </div>
  );
}

function TarjetaSedeInicio({ s }) {
  const meta = META_SEDE(s.nombre, s.direccion);
  const detalle = DETALLE_SEDES[slugModelo(s.nombre)];
  const tieneFoto = Boolean(detalle?.foto);
  const [vista, setVista] = useState(tieneFoto ? "foto" : "mapa");
  const mapsQuery = encodeURIComponent(meta.embedQuery);
  const mapEmbedUrl = `https://maps.google.com/maps?q=${mapsQuery}&z=16&output=embed`;
  const mapDetailsUrl = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;
  const horarioSemana = s.horario || "Lunes a Sábado de 9:00 AM a 5:00 PM";

  return (
    <article className="branch-card" data-sede-inicio={s.nombre}>
      <div className="branch-card-media">
        {tieneFoto && vista === "foto" ? (
          <img
            src={detalle.foto}
            alt={detalle.fotoAlt}
            width={detalle.fotoAncho}
            height={detalle.fotoAlto}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <iframe
            src={mapEmbedUrl}
            title={`Mapa de la sede EPSA Motor ${s.nombre}: ${meta.address}`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        )}
        {tieneFoto && (
          <div className="branch-media-toggle" role="group" aria-label={`Vista de la sede ${s.nombre}`}>
            <button
              type="button"
              onClick={() => setVista("foto")}
              aria-pressed={vista === "foto"}
              className={`branch-media-pill ${vista === "foto" ? "is-active" : ""}`}
            >
              Fachada
            </button>
            <button
              type="button"
              onClick={() => setVista("mapa")}
              aria-pressed={vista === "mapa"}
              className={`branch-media-pill ${vista === "mapa" ? "is-active" : ""}`}
            >
              Mapa
            </button>
          </div>
        )}
      </div>

      <div className="branch-card-body">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="branch-kicker">Sede Oficial</span>
              <h3 className="mt-0.5 text-[1.2rem] font-bold leading-tight">
                {s.direccion ? (
                  <Link to={rutaSede(s)} className="hover:text-acento hover:underline">
                    {s.nombre}
                  </Link>
                ) : (
                  s.nombre
                )}
              </h3>
            </div>
            <span className="branch-status">Atención en sede</span>
          </div>

          <div className="space-y-3 pt-1 text-[13px] text-slate-600 dark:text-[#aebdce] sm:space-y-3.5">
            <div className="flex gap-3">
              <IconPin className="branch-info-icon mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold text-marino dark:text-white">{meta.address}</p>
                <p className="mt-0.5 text-[12px] text-slate-500 dark:text-[#91a8c2]">{meta.reference}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <IconPhone className="branch-info-icon h-4 w-4 shrink-0" />
              <span className="font-medium text-marino dark:text-white">{TELEFONO_CONTACTO}</span>
            </div>

            <div className="flex items-center gap-3">
              <IconMail className="branch-info-icon h-4 w-4 shrink-0" />
              <span className="break-all">{CORREO_CONTACTO}</span>
            </div>

            <div className="flex gap-3 border-t border-slate-200/80 pt-3 dark:border-[#21466f]/70 sm:pt-3.5">
              <svg viewBox="0 0 24 24" className="branch-info-icon mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <div className="space-y-1">
                <p className="font-medium text-marino dark:text-white">{horarioSemana}</p>
                <p className="text-[12px] text-slate-500 dark:text-[#91a8c2]">Domingos: consultar por WhatsApp o en sede</p>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-2">
          <a
            href={mapDetailsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="branch-map-link"
          >
            Cómo llegar
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 3h6v6" />
              <path d="M10 14 21 3" />
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            </svg>
          </a>
        </div>
      </div>
    </article>
  );
}

function NuestrasSedes({ sedes }) {
  const [activaIdx, setActivaIdx] = useState(0);
  const sedeActiva = sedes[Math.min(activaIdx, sedes.length - 1)] || sedes[0];

  return (
    <section id="branches-section" className="branches-section scroll-mt-20 py-12 sm:py-16 lg:py-20" aria-labelledby="home-sedes">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 relative z-10">
        <div className="mx-auto mb-7 max-w-2xl text-center sm:mb-14 lg:mb-16">
          <span className="branches-eyebrow">Canales de Venta y Servicio</span>
          <h2 id="home-sedes" className="font-display text-[2.2rem] font-bold uppercase leading-[1.02] tracking-tight sm:text-[2.85rem]">
            Nuestras Sedes Autorizadas
          </h2>
          <p className="mt-3 text-[14px] leading-relaxed text-slate-600 dark:text-[#aebdce] sm:mt-4 sm:text-[15px]">
            Visítanos para conocer las unidades en persona, cotizar tu configuración o pre-evaluar tu crédito con un asesor comercial.
          </p>
        </div>

        {/* Vista móvil (< md): las 3 sedes visibles juntas en pestañas superiores sin scrollear una por una */}
        <div className="md:hidden">
          <div
            role="tablist"
            aria-label="Seleccionar sede EPSA Motor"
            className="grid gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5 dark:border-[#21466f] dark:bg-[#071e3d]/80"
            style={{ gridTemplateColumns: `repeat(${Math.min(sedes.length, 3)}, minmax(0, 1fr))` }}
          >
            {sedes.map((s, idx) => {
              const activa = idx === Math.min(activaIdx, sedes.length - 1);
              return (
                <button
                  key={`tab-sede-${s.id}`}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => setActivaIdx(idx)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-center transition ${
                    activa
                      ? "bg-[#0b3b82] text-white shadow-sm ring-1 ring-white/15 dark:bg-[#124f9f]"
                      : "text-slate-600 hover:bg-white/60 hover:text-marino dark:text-[#aebdce] dark:hover:bg-white/5 dark:hover:text-white"
                  }`}
                >
                  <IconPin className={`h-3.5 w-3.5 shrink-0 ${activa ? "text-[#ff8f95]" : "text-[#ed111d]"}`} />
                  <span className="line-clamp-2 text-[11.5px] font-bold leading-tight">{s.nombre}</span>
                </button>
              );
            })}
          </div>

          {sedeActiva && (
            <div key={sedeActiva.id} className="fade-in mt-3.5" role="tabpanel" aria-label={`Sede ${sedeActiva.nombre}`}>
              <TarjetaSedeInicio s={sedeActiva} />
            </div>
          )}
        </div>

        {/* Vista tablet/escritorio (>= md): las 3 sedes en paralelo */}
        <div className="hidden gap-6 md:grid md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {sedes.map((s) => (
            <TarjetaSedeInicio key={s.id} s={s} />
          ))}
        </div>
      </div>
    </section>
  );
}
