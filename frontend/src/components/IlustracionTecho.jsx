// Imagen referencial realista de cada tipo de techo de Torito (Cotizar y Sedes · «Elige tu techo»).
// Las fotos base muestran el Torito rojo sobre fondo blanco puro; filtroEntre("Rojo", color) recolora
// solo la carrocería roja al color elegido (Azul, Amarillo, Verde, Negro) manteniendo techos y fondo intactos.
import { useState } from "react";
import { COLOR_HEX, filtroEntre } from "../data/mockData";

const FOTOS_TECHO = {
  ninguno: "/images/techos/sin-techo.webp",
  lona: "/images/techos/lona.webp",
  clasico: "/images/techos/clasico.webp",
  basico: "/images/techos/clasico.webp",
  equipado: "/images/techos/equipado.webp",
  superlujo: "/images/techos/equipado.webp",
  deportivo: "/images/techos/deportivo.webp",
};

const MARINO = "#0e2c52";
const ROJO = "#c62828";
const LLANTA = "#1f2937";
const ARO = "#cbd5e1";

function RespaldoSvg({ className, color }) {
  const tono = COLOR_HEX[color] || ROJO;
  return (
    <svg viewBox="0 0 240 155" className={className} aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <g transform="translate(-6 0)">
        <ellipse cx="132" cy="147" rx="104" ry="5" fill={MARINO} opacity=".12" />
        <path d="M40 92 L40 120 Q40 126 46 126 L57 126 A21 21 0 0 1 99 126 L168 126 Q176 126 178 118 L182 104 L168 92 Z" fill={tono} stroke={MARINO} strokeOpacity=".25" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M176 120 L184 100 L192 68 Q194 64 199 64 L203 65 L205 86 Q216 92 219 110 L219 114 L208 114 Q204 108 196 112 L190 120 Z" fill={tono} stroke={MARINO} strokeOpacity=".25" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="78" cy="128" r="17" fill={LLANTA} />
        <circle cx="78" cy="128" r="8" fill={ARO} />
        <circle cx="212" cy="131" r="13" fill={LLANTA} />
        <circle cx="212" cy="131" r="6" fill={ARO} />
      </g>
    </svg>
  );
}

export default function IlustracionTecho({ tipo = "ninguno", nombre = "", color = "Rojo", className = "" }) {
  const src = FOTOS_TECHO[tipo] || FOTOS_TECHO.ninguno;
  const filtro = filtroEntre("Rojo", color);
  const [fallo, setFallo] = useState("");
  const alt = `Torito${color ? ` ${color.toLowerCase()}` : ""} ${tipo === "ninguno" ? "sin techo" : `con ${nombre || tipo}`} (imagen referencial)`;
  if (fallo === src) return <RespaldoSvg className={className} color={color} />;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFallo(src)}
      className={`object-contain transition-[filter] duration-300 ${className}`}
      style={filtro ? { filter: filtro } : undefined}
      data-color={color || "Rojo"}
    />
  );
}
