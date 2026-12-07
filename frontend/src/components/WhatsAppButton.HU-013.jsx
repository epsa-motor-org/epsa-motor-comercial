// HU-013 · Botón de WhatsApp en línea y dock flotante estilo epsamotor.com.pe que despliega el formulario de cotización (nombres, celular, modelo, sede)
// En móviles dentro del Inicio (/), se oculta mientras el usuario está en el Hero (que ya incluye CTA de WhatsApp) y aparece al pasar a la siguiente sección.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { IconWhatsapp } from "./Icons";
import { WHATSAPP_NUMERO } from "../lib/config";
import { useCotizar } from "./CotizarModal";
import "./WhatsAppButton.css";

export default function WhatsAppButton({ mensaje = "Hola, quisiera información sobre EPSA Motor.", className = "", modeloId }) {
  const cotizar = useCotizar();

  if (modeloId !== undefined) {
    return (
      <button
        type="button"
        onClick={() => cotizar({ modeloId })}
        className={`btn btn-whatsapp ${className}`}
      >
        <IconWhatsapp /> Cotizar por WhatsApp
      </button>
    );
  }

  const url = `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(mensaje)}`;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn btn-whatsapp ${className}`}
    >
      <IconWhatsapp /> Escribir por WhatsApp
    </a>
  );
}

export function WhatsAppFlotante() {
  const cotizar = useCotizar();
  const { pathname } = useLocation();
  const esInicio = pathname === "/";

  const [esMovil, setEsMovil] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false,
  );
  // En inicio móvil comienza oculto hasta superar el Hero; en otras rutas o escritorio es visible
  const [pasoHero, setPasoHero] = useState(!esInicio);
  const [modalAbierto, setModalAbierto] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setEsMovil(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Detecta cuando el usuario sale del Hero (#hero-section) en la página de inicio
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    if (!esInicio) {
      setPasoHero(true);
      return undefined;
    }

    const evaluar = () => {
      const hero = document.getElementById("hero-section");
      if (!hero) {
        setPasoHero(window.scrollY > window.innerHeight * 0.72);
        return;
      }
      const rect = hero.getBoundingClientRect();
      // Aparece en cuanto el borde inferior del Hero sube al 25% superior del viewport (ya en la siguiente sección)
      setPasoHero(rect.bottom <= window.innerHeight * 0.25);
    };

    evaluar();

    const heroEl = document.getElementById("hero-section");
    let obs;
    if (heroEl && "IntersectionObserver" in window) {
      obs = new IntersectionObserver(evaluar, { threshold: [0, 0.15, 0.25, 0.5] });
      obs.observe(heroEl);
    }

    window.addEventListener("scroll", evaluar, { passive: true });
    window.addEventListener("resize", evaluar, { passive: true });

    return () => {
      obs?.disconnect();
      window.removeEventListener("scroll", evaluar);
      window.removeEventListener("resize", evaluar);
    };
  }, [esInicio]);

  // Oculta el dock flotante mientras haya un modal o drawer abierto para no obstaculizar botones de cierre/envío
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const revisar = () => setModalAbierto(Boolean(document.querySelector('[role="dialog"][aria-modal="true"]')));
    revisar();
    const mo = new MutationObserver(revisar);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  const visible = !modalAbierto && (!esInicio || !esMovil || pasoHero);

  return (
    <div className={`contact-dock${visible ? "" : " is-hidden"}`} aria-hidden={!visible}>
      <button
        type="button"
        onClick={() => cotizar()}
        aria-label="Cotizar por WhatsApp"
        tabIndex={visible ? 0 : -1}
        data-whatsapp-flotante
        className="contact-dock__trigger"
      >
        <IconWhatsapp />
        <span className="contact-dock__copy">
          <strong>WhatsApp</strong>
          <small>Cotiza tu Torito ahora</small>
        </span>
      </button>
    </div>
  );
}
