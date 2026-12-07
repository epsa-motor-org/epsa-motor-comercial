// Barra de progreso de ruta y transiciones suaves entre páginas públicas + Scroll Reveal
import { useEffect, useRef, useState } from "react";
import "./TransicionesPublicas.css";

function prefiereMovimientoReducido() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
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
