// Piezas visuales compartidas para Leads, Seguimiento y Reparto automático.
// Iconografía consistente, miniaturas reales de modelos Torito, avatares y tarjetas KPI interactivas.
import { useMemo } from "react";
import { useApp } from "../../store/appStore.jsx";
import { claveModelo } from "../../lib/modelos";
import { IconFacebook, IconPhone, IconPin, IconWhatsapp } from "../Icons";
import ModeloImg from "../ModeloImg";
import MotoIllustration from "../MotoIllustration";
import { ColorPunto } from "./Sprint2";

const Trazo = ({ className = "h-4 w-4", children, ...p }) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.85"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...p}
  >
    {children}
  </svg>
);

// Iconos de secciones, estados y acciones
export const IcoUsuarios = (p) => (
  <Trazo {...p}>
    <path d="M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z" />
    <path d="M4 20a8 8 0 0 1 16 0" />
  </Trazo>
);

export const IcoUsuarioMas = (p) => (
  <Trazo {...p}>
    <path d="M15 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z" />
    <path d="M3 20a7 7 0 0 1 14 0" />
    <path d="M19 8v6M16 11h6" />
  </Trazo>
);

export const IcoSinResponsable = (p) => (
  <Trazo {...p}>
    <path d="M15 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z" />
    <path d="M3 20a7 7 0 0 1 13 0" />
    <path d="M19 8v4M19 15.5h.01" />
  </Trazo>
);

export const IcoActividad = (p) => (
  <Trazo {...p}>
    <path d="M3 12h4l2.5-6 4.5 12 2.5-6H21" />
  </Trazo>
);

export const IcoCalendario = (p) => (
  <Trazo {...p}>
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
  </Trazo>
);

export const IcoCalendarioHoy = (p) => (
  <Trazo {...p}>
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
    <circle cx="12" cy="15" r="2.2" fill="currentColor" stroke="none" />
  </Trazo>
);

export const IcoCalendarioCheck = (p) => (
  <Trazo {...p}>
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
    <path d="m9.5 15 1.8 1.8 3.5-3.6" />
  </Trazo>
);

export const IcoCalendarioX = (p) => (
  <Trazo {...p}>
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
    <path d="m10 13 4 4m0-4-4 4" />
  </Trazo>
);

export const IcoRelojAlerta = (p) => (
  <Trazo {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v5l3 2" />
  </Trazo>
);

export const IcoAlertaCirculo = (p) => (
  <Trazo {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v4.5M12 16h.01" />
  </Trazo>
);

export const IcoCheckCirculo = (p) => (
  <Trazo {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.8 12.2 2.2 2.2 4.4-4.6" />
  </Trazo>
);

export const IcoRayo = (p) => (
  <Trazo {...p}>
    <path d="M13 2.5 5 13h6l-1 8.5L19 11h-6l0-8.5Z" />
  </Trazo>
);

export const IcoTransferir = (p) => (
  <Trazo {...p}>
    <path d="M7 7h12m-3-3 3 3-3 3" />
    <path d="M17 17H5m3-3-3 3 3 3" />
  </Trazo>
);

export const IcoAvance = (p) => (
  <Trazo {...p}>
    <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
    <rect x="9" y="3" width="6" height="4" rx="1" />
    <path d="m9 14 2 2 4-4" />
  </Trazo>
);

export const IcoHistorial = (p) => (
  <Trazo {...p}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6l-2.5 2.5" />
    <path d="M3.5 4.5v4h4" />
    <path d="M12 8v4l2.8 1.6" />
  </Trazo>
);

export const IcoGlobo = (p) => (
  <Trazo {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3.5 12h17M12 3a13.5 13.5 0 0 1 3.4 9A13.5 13.5 0 0 1 12 21a13.5 13.5 0 0 1-3.4-9A13.5 13.5 0 0 1 12 3Z" />
  </Trazo>
);

export const IcoTienda = (p) => (
  <Trazo {...p}>
    <path d="M3 10.5 4.5 5h15L21 10.5M3 10.5h18M5 13v7h14v-7" />
    <path d="M10 20v-4.5h4V20" />
  </Trazo>
);

export const IcoTikTok = (p) => (
  <Trazo {...p}>
    <path d="M14 4v10.5a3.5 3.5 0 1 1-2.5-3.35" />
    <path d="M14 4c.8 2.2 2.4 3.6 5 4" />
  </Trazo>
);

export const IcoReferido = (p) => (
  <Trazo {...p}>
    <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
    <path d="M17 11a2.5 2.5 0 1 0 0-5" />
    <path d="M3 19a6 6 0 0 1 12 0" />
    <path d="M15.5 14a4.5 4.5 0 0 1 5.5 5" />
  </Trazo>
);

export const IcoEditar = (p) => (
  <Trazo {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </Trazo>
);

export const IcoVenta = (p) => (
  <Trazo {...p}>
    <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
  </Trazo>
);

export const IcoRefrescar = (p) => (
  <Trazo {...p}>
    <path d="M20 11a8 8 0 1 0 2 5.3" />
    <path d="M20 4v7h-7" />
  </Trazo>
);

export const IcoChevron = (p) => (
  <Trazo {...p}>
    <path d="m6 9 6 6 6-6" />
  </Trazo>
);

export const IcoArchivo = (p) => (
  <Trazo {...p}>
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8" />
    <path d="M10 12h4" />
  </Trazo>
);

export const IcoSedes = (p) => (
  <Trazo {...p}>
    <path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 1 1 13 0C18.5 15.4 12 21 12 21Z" />
    <circle cx="12" cy="10.5" r="2.2" />
  </Trazo>
);

export const IcoConsultaWeb = (p) => (
  <Trazo {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
    <path d="M3.5 9h17M7.5 13h9M7.5 16h5.5" />
  </Trazo>
);

export const IcoTecho = (p) => (
  <Trazo {...p}>
    <path d="M3.5 11.5 12 5l8.5 6.5" />
    <path d="M6 10v8h12v-8" />
  </Trazo>
);

// ---------------------------------------------------------------------------------------------
// Avatar circular con iniciales (tinte determinista suave para lectura rápida)
// ---------------------------------------------------------------------------------------------
const PALETA_AVATAR = [
  "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
  "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200",
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200",
  "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
  "bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200",
];

function inicialesDe(nombre) {
  const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function indiceColor(texto) {
  let h = 0;
  const s = String(texto || "");
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % PALETA_AVATAR.length;
}

export function AvatarIniciales({ nombre, tamano = "md", neutro = false, className = "" }) {
  const dim = tamano === "sm" ? "h-6 w-6 text-[10.5px]" : tamano === "lg" ? "h-10 w-10 text-[13px]" : "h-8 w-8 text-[11.5px]";
  const color = neutro
    ? "bg-marino/10 text-marino dark:bg-white/10 dark:text-white"
    : PALETA_AVATAR[indiceColor(nombre)];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-tight ${dim} ${color} ${className}`}
    >
      {inicialesDe(nombre)}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// Badge visual de origen / canal de llegada
// ---------------------------------------------------------------------------------------------
const ESTILO_ORIGEN = {
  Web: {
    cls: "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/25",
    Ico: IcoGlobo,
  },
  WhatsApp: {
    cls: "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-200 dark:ring-emerald-500/25",
    Ico: ({ className }) => <IconWhatsapp className={className} />,
  },
  Facebook: {
    cls: "bg-blue-50 text-blue-700 ring-blue-200/80 dark:bg-blue-500/15 dark:text-blue-200 dark:ring-blue-500/25",
    Ico: ({ className }) => <IconFacebook className={className} />,
  },
  TikTok: {
    cls: "bg-slate-100 text-slate-700 ring-slate-200/90 dark:bg-white/10 dark:text-slate-200 dark:ring-white/15",
    Ico: IcoTikTok,
  },
  Presencial: {
    cls: "bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-200 dark:ring-indigo-500/25",
    Ico: IcoTienda,
  },
  Llamada: {
    cls: "bg-teal-50 text-teal-700 ring-teal-200/80 dark:bg-teal-500/15 dark:text-teal-200 dark:ring-teal-500/25",
    Ico: ({ className }) => <IconPhone className={className} />,
  },
  Referido: {
    cls: "bg-violet-50 text-violet-700 ring-violet-200/80 dark:bg-violet-500/15 dark:text-violet-200 dark:ring-violet-500/25",
    Ico: IcoReferido,
  },
};

export function BadgeOrigen({ origen, secundario = "", receptor = "" }) {
  const cfg = ESTILO_ORIGEN[origen] || {
    cls: "bg-slate-100 text-slate-600 ring-slate-200/80 dark:bg-white/10 dark:text-slate-300 dark:ring-white/15",
    Ico: ({ className }) => <IconPin className={className} />,
  };
  const Ico = cfg.Ico;
  const titulo = [origen, secundario, receptor ? `Recibido en ${receptor}` : ""].filter(Boolean).join(" · ");
  return (
    <span
      title={titulo}
      className={`inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${cfg.cls}`}
    >
      <Ico className="h-3 w-3 shrink-0" />
      <span>{origen}</span>
      {secundario && <span className="font-normal opacity-75">· {secundario.replace(/^Vía\s+/i, "")}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// Resolución y miniatura real del modelo Torito (con su color preferido)
// ---------------------------------------------------------------------------------------------
export function useCatalogoModelosIndex() {
  const { publicos = [], modelos = [] } = useApp();
  return useMemo(() => {
    const porCod = new Map();
    const porClave = new Map();
    // Primero los locales (siempre traen foto oficial y colores) y luego públicos de la API (prioridad en producción)
    for (const m of [...modelos, ...publicos]) {
      if (!m) continue;
      if (m.codmodApi) porCod.set(String(m.codmodApi), m);
      if (m.codmod) porCod.set(String(m.codmod), m);
      const cl = claveModelo(m.nombre);
      if (cl) porClave.set(cl, m);
    }
    return {
      buscar(codmod, nommod) {
        if (codmod && porCod.has(String(codmod))) return porCod.get(String(codmod));
        const cl = claveModelo(nommod);
        if (cl && porClave.has(cl)) return porClave.get(cl);
        return null;
      },
    };
  }, [publicos, modelos]);
}

function normalizarColorFoto(colorTexto) {
  const t = String(colorTexto || "").trim().toLowerCase();
  if (!t || t.includes("definir") || t.includes("registrado")) return "";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function MiniaturaMoto({ modelo, nommod = "", color = "", size = "md" }) {
  const dim = size === "sm" ? "h-10 w-12" : "h-12 w-16";
  const colorLimpio = normalizarColorFoto(color);
  if (!modelo) {
    return (
      <div
        className={`relative grid shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50 text-slate-300 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/25 ${dim}`}
        aria-hidden="true"
      >
        <MotoIllustration className="h-8 w-10 opacity-45" />
      </div>
    );
  }
  return (
    <div className="group/moto relative shrink-0">
      <div
        className={`grid place-items-center overflow-hidden rounded-xl border border-slate-200/80 bg-gradient-to-br from-slate-50 to-white p-1 shadow-sm transition group-hover/moto:border-marino/35 dark:border-white/10 dark:from-[#162238] dark:to-[#0f1830] ${dim}`}
      >
        <ModeloImg
          modelo={modelo}
          color={colorLimpio}
          alt={nommod || modelo.nombre}
          className="h-full w-full object-contain transition duration-200 group-hover/moto:scale-105"
        />
      </div>
      {/* Previsualización flotante al pasar el mouse en escritorio */}
      <div className="pointer-events-none invisible absolute bottom-full left-0 z-40 mb-2 hidden w-48 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-2xl opacity-0 transition duration-150 group-hover/moto:visible group-hover/moto:opacity-100 dark:border-white/15 dark:bg-[#121a2b] lg:block">
        <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-50 p-1.5 dark:bg-white/[0.04]">
          <ModeloImg
            modelo={modelo}
            color={colorLimpio}
            alt=""
            className="h-full w-full object-contain"
          />
        </div>
        <p className="mt-1.5 truncate text-center text-[11.5px] font-semibold text-marino dark:text-white">
          {nommod || modelo.nombre}
          {colorLimpio ? ` · ${colorLimpio}` : ""}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Chip de color con punto real + botón sutil para editar modelo, color y techo
// ---------------------------------------------------------------------------------------------
export function ChipColor({ texto, estado = "", historico = false, puedeEditar = false, etiquetaEditar = "Editar", tituloEditar = "Cambiar modelo, color o techo", onEditar }) {
  const sinColor = !texto || /no registrado|por definir/i.test(texto);
  const colorPunto = sinColor ? "" : texto;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {texto && (
        <span
          className="inline-flex items-center gap-1.5 text-[12px] text-slate-500 dark:text-slate-300"
          data-color-lead={estado}
        >
          {!sinColor && <ColorPunto color={colorPunto} className="h-2.5 w-2.5 dark:ring-white/35" />}
          <span className={sinColor ? "text-slate-400" : ""}>{texto}</span>
          {historico && <span className="text-[11px] text-slate-400">(anterior)</span>}
        </span>
      )}
      {puedeEditar && (
        <button
          type="button"
          onClick={onEditar}
          data-cambiar-color
          data-cambiar-interes
          title={tituloEditar}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-marino-700/80 transition hover:bg-marino-50 hover:text-marino dark:text-sky-300/80 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <IcoEditar className="h-3 w-3" />
          <span>{etiquetaEditar}</span>
        </button>
      )}
    </span>
  );
}

// Chip compacto de techo y color de techo del interesado
export function ChipTecho({ techo, onEditar }) {
  if (!techo?.decision) return null;
  const esCon = techo.decision === "Con techo";
  const texto = esCon ? (techo.nombre || "Con techo") : techo.decision === "Sin techo" ? "Sin techo" : "Techo por definir";
  const color = esCon ? techo.color : "";
  const Comp = onEditar ? "button" : "span";
  return (
    <Comp
      type={onEditar ? "button" : undefined}
      onClick={onEditar}
      title={onEditar ? "Cambiar modelo, color o techo" : undefined}
      data-techo-lead={techo.decision}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-md bg-slate-100/90 px-2 py-0.5 text-[11.5px] font-medium text-slate-600 dark:bg-white/[0.06] dark:text-slate-300 ${
        onEditar ? "transition hover:bg-marino-50 hover:text-marino dark:hover:bg-white/10 dark:hover:text-white" : ""
      }`}
    >
      <IcoTecho className="h-3 w-3 shrink-0 opacity-70" />
      <span className="truncate">{texto}</span>
      {color && (
        <span className="inline-flex shrink-0 items-center gap-1 text-slate-500 dark:text-slate-300">
          <span aria-hidden="true">·</span>
          <ColorPunto color={color} className="h-2 w-2 dark:ring-white/35" />
          <span>{color}</span>
        </span>
      )}
    </Comp>
  );
}

// ---------------------------------------------------------------------------------------------
// Tarjeta KPI ejecutiva con ícono y soporte de filtro en 1 clic
// ---------------------------------------------------------------------------------------------
const ESTILO_KPI = {
  marino: {
    icono: "bg-marino/8 text-marino dark:bg-white/10 dark:text-white",
    valor: "text-marino dark:text-white",
    ring: "border-marino/50 ring-2 ring-marino/15 bg-marino-50/40 dark:border-white/40 dark:ring-white/15 dark:bg-white/[0.06]",
  },
  ambar: {
    icono: "bg-amber-100/90 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
    valor: "text-amber-700 dark:text-amber-300",
    ring: "border-amber-400/70 ring-2 ring-amber-400/20 bg-amber-50/40 dark:border-amber-400/40 dark:bg-amber-500/10",
  },
  rojo: {
    icono: "bg-red-100/90 text-acento dark:bg-red-500/20 dark:text-red-300",
    valor: "text-acento dark:text-red-400",
    ring: "border-red-400/70 ring-2 ring-red-400/20 bg-red-50/40 dark:border-red-400/40 dark:bg-red-500/10",
  },
  verde: {
    icono: "bg-emerald-100/90 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
    valor: "text-emerald-700 dark:text-emerald-400",
    ring: "border-emerald-400/70 ring-2 ring-emerald-400/20 bg-emerald-50/40 dark:border-emerald-400/40 dark:bg-emerald-500/10",
  },
  celeste: {
    icono: "bg-sky-100/90 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
    valor: "text-sky-700 dark:text-sky-300",
    ring: "border-sky-400/70 ring-2 ring-sky-400/20 bg-sky-50/40 dark:border-sky-400/40 dark:bg-sky-500/10",
  },
};

export function KpiTarjeta({ etiqueta, valor, nota, icono: Icono, tono = "marino", activo = false, onClick }) {
  const st = ESTILO_KPI[tono] || ESTILO_KPI.marino;
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? activo : undefined}
      className={`group flex w-full items-center gap-3.5 rounded-xl2 border px-4 py-3.5 text-left shadow-card transition ${
        activo
          ? st.ring
          : "border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#121a2b]"
      } ${onClick ? "cursor-pointer hover:border-marino/35 hover:shadow-cardHover dark:hover:border-white/25" : ""}`}
    >
      {Icono && (
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl transition group-hover:scale-105 ${st.icono}`}>
          <Icono className="h-5 w-5" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-bold uppercase tracking-wider text-slate-400">{etiqueta}</p>
        <div className="mt-0.5 flex items-baseline gap-2">
          <span className={`cifra text-2xl font-bold leading-none tracking-tight sm:text-[1.65rem] ${st.valor}`}>
            {valor}
          </span>
          {nota && <span className="hidden truncate text-[11.5px] text-slate-400 sm:inline">{nota}</span>}
        </div>
      </div>
    </Comp>
  );
}
