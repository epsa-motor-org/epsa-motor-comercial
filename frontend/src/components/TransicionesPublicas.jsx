// Preloader de bienvenida (1 vez por sesión), barra de progreso de ruta y transiciones suaves entre páginas
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../store/appStore.jsx";
import "./TransicionesPublicas.css";

const CLAVE_SPLASH = "epsa-splash-visto-v1";
const MIN_SPLASH_MS = 680;
const MAX_SPLASH_MS = 1450;
const SALIDA_SPLASH_MS = 540;

function prefiereMovimientoReducido() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

// Pantalla de carga de bienvenida (solo primera visita de la sesión en web pública)
export function SplashPreloader() {
  const { catalogo } = useApp();
  const [estado, setEstado] = useState(() => {
    if (typeof window === "undefined" || prefiereMovimientoReducido()) return "oculto";
    try {
      if (window.sessionStorage.getItem(CLAVE_SPLASH) === "1") return "oculto";
      return "visible";
    } catch {
      return "visible";
    }
  });

  const minCumplido = useRef(false);
  const listoRef = useRef(false);
  const salidaIniciada = useRef(false);
  const timerDesmontar = useRef(null);

  const iniciarSalida = useCallback(() => {
    if (salidaIniciada.current) return;
    salidaIniciada.current = true;
    try {
      window.sessionStorage.setItem(CLAVE_SPLASH, "1");
    } catch {}
    setEstado("saliendo");
    timerDesmontar.current = window.setTimeout(() => {
      setEstado("oculto");
    }, SALIDA_SPLASH_MS);
  }, []);

  useEffect(() => {
    if (estado !== "visible") return undefined;

    const tMin = window.setTimeout(() => {
      minCumplido.current = true;
      if (listoRef.current) iniciarSalida();
    }, MIN_SPLASH_MS);

    const tMax = window.setTimeout(() => {
      iniciarSalida();
    }, MAX_SPLASH_MS);

    return () => {
      window.clearTimeout(tMin);
      window.clearTimeout(tMax);
    };
  }, [estado, iniciarSalida]);

  useEffect(() => {
    if (estado !== "visible") return;
    if (catalogo?.estado === "listo" || catalogo?.estado === "error") {
      listoRef.current = true;
      if (minCumplido.current) iniciarSalida();
    }
  }, [catalogo?.estado, estado, iniciarSalida]);

  useEffect(() => () => {
    if (timerDesmontar.current) window.clearTimeout(timerDesmontar.current);
  }, []);

  if (estado === "oculto") return null;

  return (
    <div
      className={`epsa-splash${estado === "saliendo" ? " is-leaving" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="Cargando EPSA Motor"
    >
      <div className="epsa-splash__inner">
        <div className="epsa-splash__ring">
          <img
            src="/images/brand/epsa-motor-logo-claro.webp"
            alt="EPSA Motor"
            className="epsa-splash__logo"
            loading="eager"
            decoding="sync"
            fetchPriority="high"
          />
        </div>
        <p className="epsa-splash__tagline">Distribuidor Autorizado Bajaj</p>
        <div className="epsa-splash__track" aria-hidden="true">
          <span className="epsa-splash__bar" />
        </div>
      </div>
    </div>
  );
}

// Barra fina superior de progreso al navegar entre páginas públicas
export function BarraProgresoRuta({ pathname }) {
  const primero = useRef(true);
  const [claveAnim, setClaveAnim] = useState(0);

  useEffect(() => {
    if (primero.current) {
      primero.current = false;
      return;
    }
    if (prefiereMovimientoReducido()) return;
    setClaveAnim((k) => k + 1);
  }, [pathname]);

  if (!claveAnim) return null;
  return <div key={claveAnim} className="epsa-route-bar" aria-hidden="true" />;
}

// Contenedor con transición de página + Scroll Reveal automático para secciones inferiores
export function TransicionPagina({ pathname, children }) {
  const contenedorRef = useRef(null);

  useEffect(() => {
    const root = contenedorRef.current;
    if (!root || prefiereMovimientoReducido() || typeof IntersectionObserver === "undefined") {
      return undefined;
    }

    const secciones = Array.from(root.querySelectorAll("section")).filter((el) => {
      if (el.id === "hero-section") return false;
      if (el.dataset.noReveal === "true") return false;
      const rect = el.getBoundingClientRect();
      // Todo lo que ya está visible al cargar la página entra directo con la transición de ruta
      return rect.top > window.innerHeight * 0.92;
    });

    if (secciones.length === 0) return undefined;

    secciones.forEach((el) => {
      el.classList.add("epsa-reveal-pending");
    });

    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("epsa-reveal-visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.06, rootMargin: "0px 0px -36px 0px" },
    );

    secciones.forEach((el) => obs.observe(el));

    // Red de seguridad para pantallas muy altas o saltos por ancla
    const revelarSiVisible = () => {
      secciones.forEach((el) => {
        if (el.classList.contains("epsa-reveal-visible")) return;
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 1.02) {
          el.classList.add("epsa-reveal-visible");
          obs.unobserve(el);
        }
      });
    };

    const tSeguridad = window.setTimeout(revelarSiVisible, 420);
    window.addEventListener("scroll", revelarSiVisible, { passive: true });

    return () => {
      window.clearTimeout(tSeguridad);
      window.removeEventListener("scroll", revelarSiVisible);
      obs.disconnect();
    };
  }, [pathname]);

  return (
    <div key={pathname} ref={contenedorRef} className="epsa-page-stage">
      {children}
    </div>
  );
}
