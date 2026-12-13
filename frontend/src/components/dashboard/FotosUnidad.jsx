// Galería de fotos reales por vehículo (máximo 5 fotos por unidad)
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { eliminarFotoUnidad, fotosVisiblesUnidad, MAX_FOTOS_UNIDAD, subirFotosUnidad } from "../../servicios/fotosUnidad";
import { Aviso, Modal, useConfirm, useToast } from "../ui";

const IconCamara = ({ className = "h-4 w-4" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

const IconPlus = ({ className = "h-4 w-4" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const IconTrash = ({ className = "h-3.5 w-3.5" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
  </svg>
);

const IconEditar = ({ className = "h-3.5 w-3.5" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const IconExpandir = ({ className = "h-3.5 w-3.5" }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
  </svg>
);

// Visor lightbox reutilizable con navegación anterior/siguiente y teclado
export function LightboxFotos({ fotos, indice, onIndice, onCerrar, onGestionar }) {
  useEffect(() => {
    if (indice === null || !fotos.length) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onCerrar();
      if (e.key === "ArrowLeft" && fotos.length > 1) onIndice((indice - 1 + fotos.length) % fotos.length);
      if (e.key === "ArrowRight" && fotos.length > 1) onIndice((indice + 1) % fotos.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [indice, fotos.length, onCerrar, onIndice]);

  if (indice === null || !fotos[indice]) return null;
  const actual = fotos[indice];
  const total = fotos.length;
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onCerrar}
      role="dialog"
      aria-modal="true"
      aria-label="Vista previa de fotos del vehículo"
    >
      <div className="relative flex max-h-[90vh] max-w-4xl flex-col items-center" onClick={(e) => e.stopPropagation()}>
        <img
          src={actual.urlimguni}
          alt={actual.esDefecto ? "Vehículo en caja · Crossland Ancón" : `Foto ${indice + 1} de ${total}`}
          className={`max-h-[78vh] w-auto rounded-xl object-contain shadow-2xl ${actual.esDefecto ? "bg-white p-3" : ""}`}
        />
        <div className="mt-3 flex items-center gap-3 rounded-full bg-white/10 px-4 py-1.5 text-[12.5px] font-semibold text-white backdrop-blur">
          {total > 1 && (
            <button
              type="button"
              onClick={() => onIndice((indice - 1 + total) % total)}
              className="rounded-full px-2 py-0.5 transition hover:bg-white/20"
              aria-label="Foto anterior"
            >
              ←
            </button>
          )}
          <span className="cifra">{indice + 1} / {total}</span>
          {total > 1 && (
            <button
              type="button"
              onClick={() => onIndice((indice + 1) % total)}
              className="rounded-full px-2 py-0.5 transition hover:bg-white/20"
              aria-label="Siguiente foto"
            >
              →
            </button>
          )}
          {onGestionar && (
            <button
              type="button"
              onClick={() => { onCerrar(); onGestionar(); }}
              className="ml-2 border-l border-white/25 pl-3 text-white/90 hover:text-white"
            >
              Gestionar
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onCerrar}
          className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-white text-marino shadow-lg hover:bg-slate-100"
          aria-label="Cerrar vista"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

// Bloque visual para la vista Cuadrícula de Inventario: solo 1 foto principal limpia (sin tira de 5 cajas +)
export function GaleriaTarjetaUnidad({ fotos = [], gestiona, onAbrir, badges = null, unidad = null }) {
  const [visorIdx, setVisorIdx] = useState(null);
  const idxSeguro = 0;
  const lista = unidad ? fotosVisiblesUnidad(unidad, fotos) : fotos;
  const fotoPrincipal = lista[0] || null;
  const esDefecto = Boolean(fotoPrincipal?.esDefecto);
  const totalReales = esDefecto ? 0 : lista.length;

  return (
    <div>
      {/* Foto principal grande */}
      <div className={`group relative aspect-[16/10] overflow-hidden ${esDefecto ? "bg-white" : "bg-slate-100 dark:bg-[#0b1526]"}`}>
        {fotoPrincipal ? (
          <>
            <button
              type="button"
              onClick={() => setVisorIdx(idxSeguro)}
              className="block h-full w-full"
              aria-label={esDefecto ? "Ampliar imagen por defecto de Crossland Ancón" : "Ampliar foto del vehículo"}
            >
              <img
                src={fotoPrincipal.urlimguni}
                alt={esDefecto ? "Vehículo en caja · Crossland Ancón" : `Foto ${idxSeguro + 1}`}
                loading="lazy"
                className={`h-full w-full transition duration-300 group-hover:scale-[1.03] ${esDefecto ? "bg-white object-contain p-2" : "object-cover"}`}
              />
            </button>
            <button
              type="button"
              onClick={() => setVisorIdx(idxSeguro)}
              aria-label="Ver en pantalla completa"
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur-sm transition hover:bg-black/80"
            >
              <IconExpandir className="h-3 w-3" />
              <span className={esDefecto ? "" : "cifra"}>{esDefecto ? "Por defecto" : `${idxSeguro + 1}/${totalReales}`}</span>
            </button>
          </>
        ) : gestiona ? (
          <button
            type="button"
            onClick={onAbrir}
            className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400 transition hover:bg-marino-50/40 hover:text-marino dark:hover:bg-white/[0.04] dark:hover:text-white"
          >
            <span className="grid h-11 w-11 place-items-center rounded-full bg-white shadow-sm ring-1 ring-slate-200/80 dark:bg-white/10 dark:ring-white/10">
              <IconCamara className="h-5 w-5" />
            </span>
            <span className="text-[12.5px] font-semibold">+ Adjuntar fotos (0/{MAX_FOTOS_UNIDAD})</span>
          </button>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-slate-300 dark:text-white/20">
            <IconCamara className="h-7 w-7" />
            <span className="text-[12px] font-medium">Sin fotos</span>
          </div>
        )}

        {/* Badges superpuestos arriba a la izquierda */}
        {badges && (
          <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
            {badges}
          </div>
        )}

        {/* Botón gestionar arriba a la derecha */}
        {gestiona && lista.length > 0 && (
          <button
            type="button"
            onClick={onAbrir}
            title="Gestionar fotos"
            aria-label="Gestionar fotos"
            className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-lg bg-white/90 px-2 py-1 text-[11.5px] font-semibold text-marino shadow-sm backdrop-blur-sm transition hover:bg-white dark:bg-[#0f1830]/90 dark:text-white"
          >
            <IconEditar className="h-3 w-3" />
            <span className="cifra">{totalReales}/{MAX_FOTOS_UNIDAD}</span>
          </button>
        )}
      </div>

      <LightboxFotos
        fotos={lista}
        indice={visorIdx}
        onIndice={setVisorIdx}
        onCerrar={() => setVisorIdx(null)}
        onGestionar={gestiona ? onAbrir : null}
      />
    </div>
  );
}

// Miniatura única limpia para la vista Tabla de Inventario (sin las 5 cajas vacías de +; permite borrar foto directo)
export function FotoPrincipalUnidad({ fotos = [], gestiona, onAbrir, onEliminar = null, unidad = null }) {
  const [visorIdx, setVisorIdx] = useState(null);
  const lista = unidad ? fotosVisiblesUnidad(unidad, fotos) : fotos;
  const principal = lista[0] || null;
  const esDefecto = Boolean(principal?.esDefecto);

  return (
    <div className="shrink-0" data-foto-principal>
      {principal ? (
        <div className="group/thumb relative">
          <button
            type="button"
            onClick={() => setVisorIdx(0)}
            title={esDefecto ? "Imagen por defecto · Crossland Ancón" : lista.length > 1 ? `Ver fotos (${lista.length})` : "Ampliar foto"}
            aria-label={esDefecto ? "Previsualizar imagen por defecto de Crossland Ancón" : "Previsualizar foto principal del vehículo"}
            className={`relative block h-11 w-14 overflow-hidden rounded-lg border border-slate-200 transition hover:border-marino/60 hover:ring-2 hover:ring-marino/15 dark:border-white/15 ${esDefecto ? "bg-white" : "bg-slate-100 dark:bg-white/5"}`}
          >
            <img
              src={principal.urlimguni}
              alt={esDefecto ? "Vehículo en caja · Crossland Ancón" : "Foto principal"}
              loading="lazy"
              className={`h-full w-full transition duration-150 group-hover/thumb:scale-105 ${esDefecto ? "bg-white object-contain p-0.5" : "object-cover"}`}
            />
            {!esDefecto && lista.length > 1 && (
              <span className="cifra absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 py-0.2 text-[10px] font-semibold text-white">
                +{lista.length - 1}
              </span>
            )}
          </button>
          {gestiona && onEliminar && !esDefecto && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onEliminar(principal); }}
              title="Eliminar foto principal"
              aria-label="Eliminar foto principal"
              className="absolute -right-1.5 -top-1.5 z-10 grid h-5 w-5 place-items-center rounded-full bg-slate-900/80 text-white opacity-0 shadow transition hover:bg-acento group-hover/thumb:opacity-100 focus:opacity-100"
            >
              <IconTrash className="h-3 w-3" />
            </button>
          )}
          <div className="pointer-events-none invisible absolute bottom-full left-0 z-40 mb-2 hidden w-56 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-2xl opacity-0 transition duration-150 group-hover/thumb:visible group-hover/thumb:opacity-100 dark:border-white/15 dark:bg-[#121a2b] lg:block">
            <img src={principal.urlimguni} alt="" className={`aspect-[4/3] w-full rounded-lg ${esDefecto ? "bg-white object-contain p-2" : "object-cover"}`} />
          </div>
        </div>
      ) : gestiona ? (
        <button
          type="button"
          onClick={onAbrir}
          title="Subir foto principal"
          aria-label="Subir foto principal"
          className="grid h-11 w-14 place-items-center rounded-lg border border-dashed border-slate-300/90 bg-slate-50/70 text-slate-400 transition hover:border-marino/50 hover:bg-marino-50/50 hover:text-marino dark:border-white/15 dark:bg-white/[0.02] dark:text-slate-500 dark:hover:border-white/35 dark:hover:text-white"
        >
          <IconCamara className="h-4 w-4" />
        </button>
      ) : (
        <span
          className="grid h-11 w-14 place-items-center rounded-lg border border-dashed border-slate-200 bg-slate-50/40 text-slate-300 dark:border-white/10 dark:bg-white/[0.01] dark:text-white/20"
          aria-hidden="true"
        >
          <IconCamara className="h-4 w-4" />
        </span>
      )}

      <LightboxFotos
        fotos={lista}
        indice={visorIdx}
        onIndice={setVisorIdx}
        onCerrar={() => setVisorIdx(null)}
        onGestionar={gestiona ? onAbrir : null}
      />
    </div>
  );
}

// Celda de Inventario (vista Tabla): miniaturas más grandes en pantallas anchas + hover ampliado + lightbox
export function CeldaFotosUnidad({ fotos = [], gestiona, onAbrir }) {
  const [visorIdx, setVisorIdx] = useState(null);
  const restantes = Math.max(0, MAX_FOTOS_UNIDAD - fotos.length);

  return (
    <div className="flex items-center gap-1.5" data-fotos-celda>
      <div className="flex items-center gap-1.5">
        {fotos.slice(0, MAX_FOTOS_UNIDAD).map((f, idx) => (
          <div key={f.codimguni} className="group/thumb relative">
            <button
              type="button"
              onClick={() => setVisorIdx(idx)}
              title={`Ampliar foto ${idx + 1}`}
              aria-label={`Previsualizar foto ${idx + 1}`}
              className="block h-11 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 transition hover:border-marino/60 hover:ring-2 hover:ring-marino/15 dark:border-white/15 dark:bg-white/5 xl:h-14 xl:w-[4.5rem]"
            >
              <img
                src={f.urlimguni}
                alt={`Foto ${idx + 1}`}
                loading="lazy"
                className="h-full w-full object-cover transition duration-150 group-hover/thumb:scale-105"
              />
            </button>
            {/* Previsualización flotante al pasar el mouse en escritorio */}
            <div className="pointer-events-none invisible absolute bottom-full left-1/2 z-40 mb-2 hidden w-56 -translate-x-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-2xl opacity-0 transition duration-150 group-hover/thumb:visible group-hover/thumb:opacity-100 dark:border-white/15 dark:bg-[#121a2b] lg:block">
              <img src={f.urlimguni} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
            </div>
          </div>
        ))}

        {Array.from({ length: restantes }).map((_, i) => (
          gestiona ? (
            <button
              key={`vacio-${i}`}
              type="button"
              onClick={onAbrir}
              title="Adjuntar foto"
              aria-label={`Adjuntar foto ${fotos.length + i + 1}`}
              className="grid h-11 w-14 shrink-0 place-items-center rounded-lg border border-dashed border-slate-300/90 bg-slate-50/70 text-slate-400 transition hover:border-marino/50 hover:bg-marino-50/50 hover:text-marino dark:border-white/15 dark:bg-white/[0.02] dark:text-slate-500 dark:hover:border-white/35 dark:hover:text-white xl:h-14 xl:w-[4.5rem]"
            >
              <IconPlus className="h-4 w-4" />
            </button>
          ) : (
            <span
              key={`vacio-${i}`}
              className="grid h-11 w-14 shrink-0 place-items-center rounded-lg border border-dashed border-slate-200 bg-slate-50/40 text-slate-300 dark:border-white/10 dark:bg-white/[0.01] dark:text-white/15 xl:h-14 xl:w-[4.5rem]"
              aria-hidden="true"
            >
              <IconCamara className="h-4 w-4" />
            </span>
          )
        ))}
      </div>

      {gestiona && fotos.length > 0 && (
        <button
          type="button"
          onClick={onAbrir}
          title="Gestionar fotos"
          aria-label="Gestionar fotos"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-400 transition hover:border-marino/40 hover:text-marino dark:border-white/15 dark:text-slate-400 dark:hover:text-white"
        >
          <IconEditar />
        </button>
      )}

      <LightboxFotos
        fotos={fotos}
        indice={visorIdx}
        onIndice={setVisorIdx}
        onCerrar={() => setVisorIdx(null)}
        onGestionar={gestiona ? onAbrir : null}
      />
    </div>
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
  const [visorIdx, setVisorIdx] = useState(null);
  const [drag, setDrag] = useState(false);

  const fotosVisibles = fotosVisiblesUnidad(unidad, fotos);
  const fotoDefecto = fotos.length === 0 && fotosVisibles[0]?.esDefecto ? fotosVisibles[0] : null;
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
      setVisorIdx(null);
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

      {/* Imagen por defecto cuando el vehículo está embalado en Crossland Ancón */}
      {fotoDefecto && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 dark:border-white/10 dark:bg-white/[0.03]">
          <button
            type="button"
            onClick={() => setVisorIdx(0)}
            className="h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-1 transition hover:border-marino/50"
            aria-label="Ampliar imagen por defecto de Crossland Ancón"
          >
            <img src={fotoDefecto.urlimguni} alt="Vehículo en caja · Crossland Ancón" className="h-full w-full object-contain" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-marino dark:text-white">Imagen por defecto · Crossland Ancón</p>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
              Se muestra automáticamente mientras el vehículo permanezca en Crossland Ancón sin techo configurado. Se reemplaza al subir una foto real, cambiar su ubicación o modificar el techo.
            </p>
          </div>
        </div>
      )}

      {/* Grilla fija de 5 espacios */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {fotos.map((f, idx) => (
          <div key={f.codimguni} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5">
            <button
              type="button"
              onClick={() => setVisorIdx(idx)}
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
              className="flex aspect-[4/3] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/40 text-slate-300 dark:border-white/10 dark:bg-white/[0.01] dark:text-white/20"
            >
              <IconCamara className="h-4 w-4" />
            </div>
          )
        ))}
      </div>

      <LightboxFotos fotos={fotoDefecto ? fotosVisibles : fotos} indice={visorIdx} onIndice={setVisorIdx} onCerrar={() => setVisorIdx(null)} />
    </div>
  );
}

// Modal rápido para adjuntar/gestionar fotos directo desde Inventario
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
