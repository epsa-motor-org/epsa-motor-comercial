// EMT-185 · Hero carrusel premium de la nueva línea 4V Bajaj — video HD escritorio + video vertical móvil + escala 2K + cotización WhatsApp
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ModeloImg from "./ModeloImg";
import { useCotizar } from "./CotizarModal";
import { IconFlecha, IconWhatsapp } from "./Icons";
import { TITULO_4V_GENERAL, escalaVisualUnidad, tituloAnimado4V } from "../lib/titulos4v";
import "./HeroComercial.css";

const AUTOPLAY_MS = 6500;
const TRANSICION_MS = 720;

// Contenido editorial y títulos SVG flotantes animados oficiales de la nueva línea 4V Bajaj
const CONTENIDO_4V = [
  {
    id: "torito-250-4v-glp",
    etiquetaTab: "250 4V GLP",
    titulo1: "Rinde más",
    titulo2: "Gasta menos",
    lead: "Llantas aro 10, doble suspensión delantera y transmisión CV-Shaft con el ahorro diario del GLP.",
    logo: "/assets/torito_250_4v_glp_animado.svg",
  },
  {
    id: "torito-4v-glp",
    etiquetaTab: "4V GLP",
    titulo1: "Más fuerza",
    titulo2: "Ahorro real",
    lead: "10.33 HP, 18 Nm y tanque GLP de 20.6 L con encendido ISG y retroceso en el manubrio.",
    logo: "/assets/torito_4v_glp_animado.svg",
  },
  {
    id: "torito-4v-gnv",
    etiquetaTab: "4V GNV",
    titulo1: "Mínimo gasto",
    titulo2: "Máximo retorno",
    lead: "El menor costo por kilómetro en gas natural, con encendido instantáneo ISG y triple filtrado de aceite.",
    logo: "/assets/torito_4v_gnv_animado.svg",
  },
  {
    id: "torito-4v-gsl",
    etiquetaTab: "4V Gasolina",
    titulo1: "Potencia total",
    titulo2: "En cada ruta",
    lead: "20 Nm de torque y 10.73 HP a gasolina: la mayor fuerza en subidas con respuesta inmediata.",
    logo: "/assets/torito_4v_gsl_animado.svg",
  },
  {
    id: "torito-maxima-4v-glp",
    ids: ["torito-maxima-4v-glp", "maxima-4v-glp", "maxima-glp"],
    etiquetaTab: "Maxima 4V",
    titulo1: "Fuerza máxima",
    titulo2: "Sin límites",
    lead: "11.06 HP, 350 kg de capacidad y asientos abatibles: pasajeros o carga en un solo vehículo.",
    logo: "/assets/maxima_4v_glp_animado.svg",
  },
];

const logoFallbackPorModelo = (m) => tituloAnimado4V(m) || TITULO_4V_GENERAL;

const detectarPerfilVideo = () => {
  if (typeof window === "undefined") return "desktop-720";
  if (window.matchMedia("(max-width: 767px)").matches) return "mobile";
  if (window.matchMedia("(min-width: 1280px)").matches) return "desktop-1080";
  return "desktop-720";
};

export default function HeroComercial({ publicos = [] }) {
  const cotizar = useCotizar();
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const [activoIdx, setActivoIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState(-1);
  const [direccion, setDireccion] = useState(1);
  const [ciclo, setCiclo] = useState(0);
  const [enPausa, setEnPausa] = useState(false);
  const [videoListo, setVideoListo] = useState(false);
  const [perfilVideo, setPerfilVideo] = useState(detectarPerfilVideo);
  const toqueX = useRef(null);
  const timerSalida = useRef(null);

  // Construye los slides 4V desde el catálogo real publicado en Supabase (torito.pe)
  const slides = useMemo(() => {
    const vistos = new Set();
    const resultado = [];

    for (const cfg of CONTENIDO_4V) {
      const m = publicos.find((x) => x.id === cfg.id || (cfg.ids && cfg.ids.includes(x.id)));
      if (m && !vistos.has(m.id)) {
        vistos.add(m.id);
        resultado.push({ ...cfg, id: m.id, modelo: m });
      }
    }

    for (const m of publicos) {
      if (vistos.has(m.id)) continue;
      if (m.id === "torito-250-glp" && vistos.has("torito-250-4v-glp")) continue;
      const es4V = /\b4v\b|4\s*v[aá]lvulas/i.test(`${m.nombre} ${m.familia || ""}`);
      if (es4V) {
        vistos.add(m.id);
        resultado.push({
          id: m.id,
          etiquetaTab: m.nombre.replace(/^Torito\s+/i, ""),
          titulo1: "Nueva línea 4V",
          titulo2: "Más rendimiento",
          lead: m.descripcion || `Conoce el nuevo ${m.nombre} con motor Bajaj de 4 válvulas.`,
          logo: logoFallbackPorModelo(m),
          modelo: m,
        });
      }
    }

    if (resultado.length === 0 && publicos.length > 0) {
      const m = publicos[0];
      resultado.push({
        id: m.id,
        etiquetaTab: m.nombre.replace(/^Torito\s+/i, ""),
        titulo1: "Rinde más",
        titulo2: "Gasta menos",
        lead: m.descripcion || `Conoce el nuevo ${m.nombre}.`,
        logo: logoFallbackPorModelo(m),
        modelo: m,
      });
    }

    return resultado;
  }, [publicos]);

  const total = slides.length;
  const idxSeguro = total ? activoIdx % total : 0;

  const cambiarA = useCallback(
    (destino, dirForzada = null) => {
      if (total < 2) return;
      const siguiente = ((destino % total) + total) % total;
      if (siguiente === idxSeguro) return;

      const dir =
        dirForzada !== null
          ? dirForzada
          : (siguiente > idxSeguro && !(idxSeguro === 0 && siguiente === total - 1)) ||
              (idxSeguro === total - 1 && siguiente === 0)
            ? 1
            : -1;

      setDireccion(dir);
      setPrevIdx(idxSeguro);
      setActivoIdx(siguiente);
      setCiclo((c) => c + 1);

      if (timerSalida.current) window.clearTimeout(timerSalida.current);
      timerSalida.current = window.setTimeout(() => {
        setPrevIdx(-1);
      }, TRANSICION_MS);
    },
    [idxSeguro, total],
  );

  useEffect(() => () => {
    if (timerSalida.current) window.clearTimeout(timerSalida.current);
  }, []);

  // Si hubo preloader de primera visita, reproduce la entrada del título 4V al descubrir el Hero
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const alTerminarPreloader = () => setCiclo((c) => c + 1);
    window.addEventListener("epsa:preloader-done", alTerminarPreloader, { once: true });
    return () => window.removeEventListener("epsa:preloader-done", alTerminarPreloader);
  }, []);

  // Sincroniza en vivo el perfil de video adaptativo: móvil vertical (<=767px), 720p (768–1279px) y 1080p (>=1280px)
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mqMovil = window.matchMedia("(max-width: 767px)");
    const mqFhd = window.matchMedia("(min-width: 1280px)");
    const actualizar = () => setPerfilVideo(detectarPerfilVideo());
    actualizar();
    mqMovil.addEventListener("change", actualizar);
    mqFhd.addEventListener("change", actualizar);
    return () => {
      mqMovil.removeEventListener("change", actualizar);
      mqFhd.removeEventListener("change", actualizar);
    };
  }, []);

  // Carga diferida del video HD (sin afectar LCP): espera a load + requestIdleCallback
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const reducido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const ahorroDatos = navigator.connection?.saveData;
    if (reducido || ahorroDatos) return undefined;

    let idleId;
    let timeoutId;
    const activar = () => {
      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(() => setVideoListo(true), { timeout: 1200 });
      } else {
        timeoutId = window.setTimeout(() => setVideoListo(true), 450);
      }
    };

    if (document.readyState === "complete") activar();
    else window.addEventListener("load", activar, { once: true });

    return () => {
      window.removeEventListener("load", activar);
      if (idleId !== undefined && "cancelIdleCallback" in window) window.cancelIdleCallback(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, []);

  // Pausa el video cuando sale del viewport o la pestaña pasa a segundo plano (ahorra CPU/GPU)
  useEffect(() => {
    if (!videoListo) return undefined;
    const root = rootRef.current;
    const video = videoRef.current;
    if (!root || !video) return undefined;

    let visible = true;
    const sincronizar = () => {
      if (visible && document.visibilityState === "visible") {
        void video.play().catch(() => undefined);
      } else {
        video.pause();
      }
    };

    const obs = new IntersectionObserver(
      ([entry]) => {
        visible = Boolean(entry?.isIntersecting);
        sincronizar();
      },
      { threshold: 0.05 },
    );
    obs.observe(root);
    document.addEventListener("visibilitychange", sincronizar);
    sincronizar();

    return () => {
      obs.disconnect();
      document.removeEventListener("visibilitychange", sincronizar);
    };
  }, [videoListo, perfilVideo]);

  // Avance automático suave entre los modelos 4V
  useEffect(() => {
    const reducido = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (enPausa || reducido || total < 2) return undefined;
    const t = window.setTimeout(() => {
      cambiarA(idxSeguro + 1, 1);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(t);
  }, [enPausa, total, idxSeguro, ciclo, cambiarA]);

  if (!total) return null;

  return (
    <section
      ref={rootRef}
      id="hero-section"
      aria-label="Nueva línea Torito 4V Bajaj"
      aria-roledescription="carousel"
      className={`hero-home-section${enPausa ? " is-paused" : ""}`}
      style={{ "--hero-dir": direccion, "--hero-autoplay": `${AUTOPLAY_MS}ms` }}
      onMouseEnter={() => setEnPausa(true)}
      onMouseLeave={() => setEnPausa(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") cambiarA(idxSeguro + 1, 1);
        if (e.key === "ArrowLeft") cambiarA(idxSeguro - 1, -1);
      }}
      onTouchStart={(e) => { toqueX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (toqueX.current == null || total < 2) return;
        const delta = e.changedTouches[0].clientX - toqueX.current;
        if (Math.abs(delta) > 48) {
          cambiarA(idxSeguro + (delta < 0 ? 1 : -1), delta < 0 ? 1 : -1);
        }
        toqueX.current = null;
      }}
    >
      {/* Video HD diferido adaptativo: vertical en móvil, 720p en pantallas medianas y 1080p Full HD en escritorio >=1280px */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {videoListo && (
          <video
            key={`hero-video-${perfilVideo}`}
            ref={videoRef}
            className="hero-background-video"
            autoPlay
            loop
            muted
            playsInline
            preload="none"
            poster={
              perfilVideo === "mobile"
                ? "/videos/hero-mobile-poster.webp"
                : perfilVideo === "desktop-1080"
                  ? "/videos/background-animation-1080-poster.webp"
                  : "/videos/background-animation-poster.webp"
            }
          >
            {perfilVideo === "mobile" ? (
              <source src="/videos/hero-mobile-720.mp4" type="video/mp4" />
            ) : perfilVideo === "desktop-1080" ? (
              <>
                <source src="/videos/background-animation-1080.webm" type="video/webm" />
                <source src="/videos/background-animation-1080.mp4" type="video/mp4" />
              </>
            ) : (
              <>
                <source src="/videos/background-animation-720.webm" type="video/webm" />
                <source src="/videos/background-animation-720.mp4" type="video/mp4" />
              </>
            )}
          </video>
        )}
        <div className="hero-scrim" />
      </div>

      {/* Carrusel apilado en una sola celda CSS grid: cero saltos, transición direccional premium */}
      <div className="hero-carousel-track">
        {slides.map((slide, idx) => {
          const m = slide.modelo;
          const esActivo = idx === idxSeguro;
          const esSaliendo = idx === prevIdx && !esActivo;
          const estado = esActivo ? "is-active" : esSaliendo ? "is-exiting" : "is-idle";
          const TituloTag = esActivo ? "h1" : "p";

          return (
            <div
              key={slide.id}
              className={`hero-stage hero-slide ${estado}`}
              aria-hidden={!esActivo}
              role="group"
              aria-roledescription="slide"
              aria-label={`${idx + 1} de ${total}: ${m.nombre}`}
            >
              <div className="hero-stage__copy">
                <TituloTag className="hero-stage__headline font-display">
                  {slide.titulo1} <em>{slide.titulo2}</em>
                </TituloTag>
                <p className="hero-stage__lead">{slide.lead}</p>
              </div>

              <div className="hero-stage__media">
                <div className="hero-stage__glow" aria-hidden="true" />
                <div className="hero-stage__logo-slot">
                  {esActivo || esSaliendo ? (
                    <img
                      key={`${slide.id}-${esActivo ? ciclo : "exit"}`}
                      className="hero-stage__logo"
                      src={slide.logo}
                      alt={esActivo ? m.nombre : ""}
                      decoding={idx === 0 ? "sync" : "async"}
                      fetchPriority={idx === 0 ? "high" : "auto"}
                    />
                  ) : null}
                </div>
                <div
                  className="hero-stage__unit-wrap"
                  style={{ "--hero-unit-scale": escalaVisualUnidad(m) }}
                >
                  <ModeloImg
                    modelo={m}
                    alt={esActivo ? m.nombre : ""}
                    className="hero-stage__unit"
                    priority={idx === 0}
                  />
                  <div className="hero-stage__ground" aria-hidden="true" />
                </div>
              </div>

              <div className="hero-stage__actions">
                <Link
                  to={`/modelos/${m.id}`}
                  tabIndex={esActivo ? 0 : -1}
                  className="hero-cta-primary"
                >
                  Conoce más <IconFlecha />
                </Link>
                <button
                  type="button"
                  onClick={() => cotizar({ modeloId: m.id })}
                  tabIndex={esActivo ? 0 : -1}
                  className="hero-cta-whatsapp"
                >
                  <IconWhatsapp /> Cotizar por WhatsApp
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Flechas discretas para recorrer los modelos 4V */}
      {total > 1 && (
        <>
          <button
            type="button"
            onClick={() => cambiarA(idxSeguro - 1, -1)}
            aria-label="Modelo 4V anterior"
            className="hero-4v-arrow hero-4v-arrow--prev"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 5-7 7 7 7" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => cambiarA(idxSeguro + 1, 1)}
            aria-label="Siguiente modelo 4V"
            className="hero-4v-arrow hero-4v-arrow--next"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 5 7 7-7 7" />
            </svg>
          </button>
        </>
      )}
    </section>
  );
}
