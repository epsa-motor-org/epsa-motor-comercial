// Etiqueta de estado con paleta semántica uniforme en claro y oscuro (HU-028 / EMT-33)
const ESTILOS = {
  // Verde (éxito / disponible / activo)
  "Disponible": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  "Libre": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  "Lista para entrega": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  "Publicado": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  "Activo": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  "Convertido": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  "Registrada": "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  // Ámbar (en proceso / pendiente / alerta moderada)
  "Separada": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "En preparación": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "En tránsito": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "En seguimiento": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "Borrador": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  "Pendiente de factura": "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  // Rojo (cancelado / crítico / vencido)
  "Cancelada": "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  "Vencida": "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  "Sin ubicación": "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  // Azul informativo
  "Nuevo": "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  "Contactado": "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  "Pagada por recoger": "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  // Neutro (cerrado / histórico)
  "Vendida": "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300",
  "Cerrado": "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300",
  "No publicado": "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300",
  "Inactivo": "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300",
};

export default function Badge({ estado }) {
  const clase = ESTILOS[estado] || "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300";
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-[12.5px] font-semibold ${clase}`}>
      {estado}
    </span>
  );
}
