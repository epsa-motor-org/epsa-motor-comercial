// HU-013 · Botón de WhatsApp en línea y dock flotante estilo epsamotor.com.pe que despliega el formulario de cotización (nombres, celular, modelo, sede)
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

  return (
    <div className="contact-dock">
      <button
        type="button"
        onClick={() => cotizar()}
        aria-label="Cotizar por WhatsApp"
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
