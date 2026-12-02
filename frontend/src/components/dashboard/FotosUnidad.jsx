// Galería de fotos reales por vehículo (máximo 5 fotos por unidad)
import { useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { eliminarFotoUnidad, MAX_FOTOS_UNIDAD, subirFotosUnidad } from "../../servicios/fotosUnidad";
import { Aviso, Modal, useConfirm, useToast } from "../ui";

const IconCamara = ({ className = "h-4 w-4" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

const IconPlus = ({ className = "h-4 w-4" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const IconTrash = ({ className = "h-3.5 w-3.5" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
  </svg>
);

// Celda compacta para la columna "Fotos" en Inventario
export function CeldaFotosUnidad({ fotos = [], gestiona, onAbrir }) {
  const n = fotos.length;
  return (
    <button
      type="button"
      onClick={onAbrir}
      data-fotos-celda
      className="group inline-flex items-center gap-2 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[12px] font-semibold text-slate-600 transition hover:border-marino/40 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-white/25"
      title={n ? `Ver ${n} foto${n === 1 ? "" : "s"}` : gestiona ? "Adjuntar fotos" : "Sin fotos"}
    >
      {n > 0 ? (
        <span className="flex -space-x-1.5">
          {fotos.slice(0, 3).map((f) => (
            <img
              key={f.codimguni}
              src={f.urlimguni}
              alt=""
              loading="lazy"
              className="h-6 w-6 rounded-md object-cover ring-2 ring-white dark:ring-[#121a2b]"
            />
          ))}
        </span>
      ) : (
        <IconCamara className="h-3.5 w-3.5 text-slate-400 transition group-hover:text-marino dark:group-hover:text-white" />
      )}
      <span className={`cifra ${n > 0 ? "text-marino dark:text-white" : "text-slate-400"}`}>
        {n}/{MAX_FOTOS_UNIDAD}
      </span>
    </button>
  );
}

// Panel reutilizable (usado en Modal desde Inventario y en la Ficha del vehículo)
export function FotosUnidadPanel({ unidad, fotos = [], faltaSql = false, gestiona, onCambio }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const inputRef = useRef(null);
  const [subiendo, setSubiendo] = useState(false);
  const [borrando, setBorrando] = useState(null);
  const [preview, setPreview] = useState(null);
  const [drag, setDrag] = useState(false);

  const restantes = Math.max(0, MAX_FOTOS_UNIDAD - fotos.length);

  async function manejarArchivos(archivos) {
    if (!gestiona || !archivos?.length || subiendo) return;
    if (restantes === 0) { toast(`Límite alcanzado (${MAX_FOTOS_UNIDAD}/${MAX_FOTOS_UNIDAD})`, "error"); return; }
    setSubiendo(true);
    try {
      const agregadas = await subirFotosUnidad(unidad.coduni, archivos, fotos, user?.codusu);
      if (agregadas.length) {
        toast(`${agregadas.length === 1 ? "Foto adjuntada" : `${agregadas.length} fotos adjuntadas`}`);
        await onCambio?.();
      }
    } catch (e) {
      toast(e?.message || "No se pudo subir la foto", "error");
    } finally {
      setSubiendo(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function borrar(foto) {
    if (!(await confirmar({ titulo: "Eliminar foto", texto: "¿Quitar esta foto del vehículo?", boton: "Eliminar" }))) return;
    setBorrando(foto.codimguni);
    try {
      await eliminarFotoUnidad(foto);
      if (preview?.codimguni === foto.codimguni) setPreview(null);
      toast("Foto eliminada");
      await onCambio?.();
    } catch (e) {
      toast(e?.message || "No se pudo eliminar", "error");
    } finally {
      setBorrando(null);
    }
  }

  if (faltaSql) {
    return <Aviso tipo="aviso">Activa la tabla de fotos en Supabase (`docs/supabase-fotos-unidad.sql`) para adjuntar imágenes.</Aviso>;
  }

  return (
    <div
      data-fotos-unidad={unidad.coduni}
      onDragOver={(e) => { if (gestiona && restantes > 0) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (gestiona && restantes > 0) manejarArchivos(e.dataTransfer.files);
      }}
      className={`rounded-xl transition ${drag ? "ring-2 ring-marino/40 ring-offset-2 dark:ring-white/30" : ""}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[14px] font-bold text-marino dark:text-white">Fotos del vehículo</h3>
          <span className="cifra rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
            {fotos.length}/{MAX_FOTOS_UNIDAD}
          </span>
        </div>
        {gestiona && restantes > 0 && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => manejarArchivos(e.target.files)}
            />
            <button
              type="button"
              disabled={subiendo}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-marino px-3 py-1.5 text-[12.5px] font-semibold text-white transition hover:bg-marino-700 disabled:opacity-50"
            >
              <IconPlus className="h-3.5 w-3.5" />
              {subiendo ? "Subiendo…" : "Adjuntar fotos"}
            </button>
          </>
        )}
      </div>

      {/* Grilla fija de 5 espacios */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {fotos.map((f, idx) => (
          <div key={f.codimguni} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5">
            <button
              type="button"
              onClick={() => setPreview(f)}
              className="block h-full w-full"
              aria-label={`Ampliar foto ${idx + 1}`}
            >
              <img src={f.urlimguni} alt={`Foto ${idx + 1}`} loading="lazy" className="h-full w-full object-cover transition duration-200 group-hover:scale-105" />
            </button>
            <span className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {idx + 1}
            </span>
            {gestiona && (
              <button
                type="button"
                disabled={borrando === f.codimguni}
                onClick={() => borrar(f)}
                aria-label="Eliminar foto"
                className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-md bg-black/60 text-white opacity-90 transition hover:bg-acento sm:opacity-0 sm:group-hover:opacity-100"
              >
                <IconTrash />
              </button>
            )}
          </div>
        ))}

        {Array.from({ length: restantes }).map((_, i) => (
          gestiona ? (
            <button
              key={`slot-${i}`}
              type="button"
              disabled={subiendo}
              onClick={() => inputRef.current?.click()}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-slate-400 transition hover:border-marino/50 hover:bg-marino-50/40 hover:text-marino dark:border-white/15 dark:bg-white/[0.02] dark:hover:border-white/30 dark:hover:text-white"
            >
              <IconPlus className="h-4 w-4" />
              <span className="text-[11px] font-medium">{fotos.length + i + 1}/{MAX_FOTOS_UNIDAD}</span>
            </button>
          ) : (
            <div
              key={`slot-${i}`}
              className="flex aspect-[4/3] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/40 text-[11px] text-slate-300 dark:border-white/10 dark:bg-white/[0.01] dark:text-white/20"
            >
              <IconCamara className="h-4 w-4" />
            </div>
          )
        ))}
      </div>

      {/* Visor ampliado */}
      {preview && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreview(null)}
        >
          <div className="relative max-h-[88vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <img src={preview.urlimguni} alt="Vista ampliada" className="max-h-[84vh] w-auto rounded-xl object-contain shadow-2xl" />
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-white text-marino shadow-lg hover:bg-slate-100"
              aria-label="Cerrar vista"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Modal rápido para adjuntar/ver fotos directo desde la tabla de Inventario
export function FotosUnidadModal({ unidad, fotos = [], faltaSql = false, gestiona, onClose, onCambio }) {
  return (
    <Modal
      abierto={!!unidad}
      onClose={onClose}
      titulo={unidad ? `${unidad.nommod} · ${unidad.nummotuni || `N° ${unidad.coduni}`}` : ""}
      ancho="max-w-3xl"
      sinAvisoCambios
      confirmarGuardar={false}
      pie={<button type="button" className="btn btn-primary !py-2 text-[13.5px]" onClick={onClose}>Listo</button>}
    >
      {unidad && (
        <FotosUnidadPanel
          unidad={unidad}
          fotos={fotos}
          faltaSql={faltaSql}
          gestiona={gestiona}
          onCambio={onCambio}
        />
      )}
    </Modal>
  );
}
