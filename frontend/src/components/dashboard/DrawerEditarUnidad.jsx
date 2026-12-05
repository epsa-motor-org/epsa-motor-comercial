// Panel lateral deslizable (Quick-Edit Drawer) para editar techo (tipo, marca, color), precio y accesos de la unidad sin salir del inventario
import { useEffect, useState } from "react";
import { Link } from "./LinkPanel";
import * as api from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import { Aviso, useToast } from "../ui";
import { ColorUnidad, PillComercial, TextoUbicacion } from "./Central";

const COLORES_TECHO_SUGERIDOS = ["Azul", "Negro", "Rojo", "Blanco", "Amarillo", "Gris", "Verde"];
const MAX_DETALLE = 250;

export default function DrawerEditarUnidad({
  unidad,
  fotos = [],
  gestiona = false,
  onClose,
  onGuardado,
  onAbrirFotos,
  onAbrirTraslado,
}) {
  const toast = useToast();
  const [cat, setCat] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    codtte: "",
    codpro: "",
    detalle: "",
    colorTecho: "",
    precioUnidad: "",
  });

  useEffect(() => {
    if (!unidad) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [unidad, onClose]);

  useEffect(() => {
    if (!unidad) return undefined;
    let vivo = true;
    setError("");
    setCargando(true);
    setForm({
      codtte: "",
      codpro: "",
      detalle: unidad.detalleTecho || "",
      colorTecho: unidad.colorTecho || "",
      precioUnidad: unidad.precioUnidad !== null && unidad.precioUnidad !== undefined ? String(unidad.precioUnidad) : "",
    });
    Promise.all([api.tiposTechoApi(), api.proveedoresTechoApi(), api.techoUnidadApi(unidad.coduni)])
      .then(([tt, pp, c]) => {
        if (!vivo) return;
        const tipos = tt.data || [];
        const proveedores = pp.data || [];
        setCat({ tipos, proveedores });
        const conf = c.data || {};
        setForm({
          codtte: conf.tipoTecho?.codtte ? String(conf.tipoTecho.codtte) : (tipos.find((x) => x.nomtte === "Sin techo")?.codtte ? String(tipos.find((x) => x.nomtte === "Sin techo").codtte) : ""),
          codpro: conf.proveedor?.codpro ? String(conf.proveedor.codpro) : "",
          detalle: conf.detalle || "",
          colorTecho: unidad.colorTecho || "",
          precioUnidad: unidad.precioUnidad !== null && unidad.precioUnidad !== undefined ? String(unidad.precioUnidad) : "",
        });
      })
      .catch((e) => { if (vivo) setError(mensajeError(e)); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [unidad]);

  if (!unidad) return null;

  const vendida = unidad.comercial === "Vendida";
  const elegido = cat?.tipos.find((x) => String(x.codtte) === String(form.codtte));
  const requiereProveedor = Boolean(elegido?.reqprotte);
  const sinTecho = !elegido || elegido.nomtte === "Sin techo";
  const principal = fotos[0] || null;
  const precioBaseModelo = unidad.precioModelo !== null && unidad.precioModelo !== undefined ? Number(unidad.precioModelo) : null;

  async function guardar(e) {
    e.preventDefault();
    if (!gestiona || vendida) return;
    setError("");
    if (!elegido) { setError("Elige un tipo de techo."); return; }
    if (requiereProveedor && !form.codpro) { setError("Elige la marca / proveedor del techo."); return; }
    const det = requiereProveedor ? String(form.detalle || "").trim().replace(/\s+/g, " ") : "";
    if ([...det].length > MAX_DETALLE) { setError(`El detalle admite hasta ${MAX_DETALLE} caracteres.`); return; }

    const rawPrecio = String(form.precioUnidad || "").trim();
    let precioNum = null;
    if (rawPrecio !== "") {
      precioNum = Number(rawPrecio);
      if (!Number.isFinite(precioNum) || precioNum < 0 || precioNum > 999999.99) {
        setError("Ingresa un precio válido en soles (0 a 999,999.99).");
        return;
      }
    }

    const colorTecho = sinTecho ? null : (String(form.colorTecho || "").trim() || null);
    setGuardando(true);
    try {
      await api.guardarTechoUnidadApi(unidad.coduni, {
        codtte: String(elegido.codtte),
        codpro: requiereProveedor && form.codpro ? String(form.codpro) : null,
        detalle: det || null,
      });
      await api.guardarDatosInventarioUnidadApi(unidad.coduni, {
        colorTecho,
        precioUnidad: precioNum,
      });
      toast("Cambios guardados en la unidad");
      onGuardado?.();
      onClose?.();
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex justify-end" role="dialog" aria-modal="true" aria-label={`Editar ${unidad.nommod}`}>
      <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0f1830]">
        {/* Cabecera */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur dark:border-white/10 dark:bg-[#0f1830]/95">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[16px] font-bold text-marino dark:text-white">{unidad.nommod}</h2>
              <PillComercial comercial={unidad.comercial} />
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-slate-500 dark:text-slate-400">
              <ColorUnidad color={unidad.coluni} />
              <span>·</span>
              <span className="font-mono">{unidad.nummotuni || `#${unidad.coduni}`}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar panel" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/10">✕</button>
        </div>

        <div className="flex-1 space-y-5 p-5">
          {/* Imagen única */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-slate-400">Imagen del vehículo</span>
              {gestiona && (
                <button type="button" onClick={() => onAbrirFotos?.(unidad)} className="text-[12.5px] font-semibold text-marino hover:underline dark:text-sky-300">
                  {principal ? `Cambiar / gestionar (${fotos.length})` : "+ Subir foto"}
                </button>
              )}
            </div>
            <div className="relative aspect-[16/9] overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#0b1220]">
              {principal ? (
                <img src={principal.urlimguni} alt={unidad.nommod} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-400">
                  <span className="text-[12.5px]">Sin foto registrada</span>
                  {gestiona && (
                    <button type="button" onClick={() => onAbrirFotos?.(unidad)} className="btn btn-secondary !py-1.5 !px-3 text-[12.5px]">
                      Subir foto principal
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Series y ubicación */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-[12.5px] dark:border-white/10 dark:bg-white/[0.03]">
            <div>
              <p className="text-[11px] font-semibold uppercase text-slate-400">N° de motor</p>
              <p className="mt-0.5 font-mono font-semibold text-marino dark:text-white">{unidad.nummotuni || "—"}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase text-slate-400">N° de chasis</p>
              <p className="mt-0.5 truncate font-mono font-semibold text-marino dark:text-white" title={unidad.chauni || ""}>{unidad.chauni || "—"}</p>
            </div>
            <div className="col-span-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-white/10">
              <div>
                <p className="text-[11px] font-semibold uppercase text-slate-400">Ubicación actual</p>
                <div className="mt-0.5"><TextoUbicacion unidad={unidad} /></div>
              </div>
              {gestiona && !unidad.movimiento_activo && (
                <button type="button" onClick={() => onAbrirTraslado?.(unidad)} className="btn btn-secondary !py-1.5 !px-3 text-[12px]">
                  {unidad.ubicacion ? "Trasladar" : "Ubicar"}
                </button>
              )}
            </div>
          </div>

          {error && <Aviso tipo="error">{error}</Aviso>}
          {vendida && <Aviso tipo="info">Esta unidad ya fue vendida; su techo y precio son de solo lectura.</Aviso>}

          {/* Formulario editable: Techo (Tipo + Marca + Color) y Precio */}
          <form id="form-drawer-unidad" onSubmit={guardar} className="space-y-4" noValidate>
            <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-3 dark:border-white/10">
              <h3 className="text-[13px] font-bold text-marino dark:text-white">Techo de la unidad</h3>
              {cargando ? (
                <p className="text-[12.5px] text-slate-400">Cargando catálogo de techos…</p>
              ) : (
                <>
                  <div>
                    <label htmlFor="dr-tipo-techo" className="field-label">Tipo de techo</label>
                    <select
                      id="dr-tipo-techo"
                      className="field-input"
                      disabled={!gestiona || vendida || guardando}
                      value={form.codtte}
                      onChange={(e) => {
                        const cod = e.target.value;
                        const t = cat?.tipos.find((x) => String(x.codtte) === String(cod));
                        setForm((p) => ({
                          ...p,
                          codtte: cod,
                          codpro: t?.reqprotte ? p.codpro : "",
                          colorTecho: !t || t.nomtte === "Sin techo" ? "" : p.colorTecho,
                        }));
                      }}
                    >
                      {(cat?.tipos || []).map((t) => (
                        <option key={t.codtte} value={String(t.codtte)}>{t.nomtte}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="dr-marca-techo" className="field-label">Marca de techo</label>
                      <select
                        id="dr-marca-techo"
                        className="field-input"
                        disabled={!gestiona || vendida || guardando || !requiereProveedor}
                        value={form.codpro}
                        onChange={(e) => setForm((p) => ({ ...p, codpro: e.target.value }))}
                      >
                        <option value="">{requiereProveedor ? "Elegir marca…" : "No aplica"}</option>
                        {(cat?.proveedores || []).map((pr) => (
                          <option key={pr.codpro} value={String(pr.codpro)}>{pr.nompro}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="dr-color-techo" className="field-label">Color de techo</label>
                      <input
                        id="dr-color-techo"
                        list="dr-colores-techo-list"
                        className="field-input"
                        maxLength={60}
                        disabled={!gestiona || vendida || guardando || sinTecho}
                        value={form.colorTecho}
                        onChange={(e) => setForm((p) => ({ ...p, colorTecho: e.target.value }))}
                        placeholder={sinTecho ? "Sin techo" : "Ej: Negro, Azul…"}
                      />
                      <datalist id="dr-colores-techo-list">
                        {COLORES_TECHO_SUGERIDOS.map((c) => <option key={c} value={c} />)}
                      </datalist>
                    </div>
                  </div>

                  {requiereProveedor && (
                    <div>
                      <label htmlFor="dr-det-techo" className="field-label">Detalle (opcional)</label>
                      <input
                        id="dr-det-techo"
                        className="field-input"
                        maxLength={MAX_DETALLE}
                        disabled={!gestiona || vendida || guardando}
                        value={form.detalle}
                        onChange={(e) => setForm((p) => ({ ...p, detalle: e.target.value }))}
                        placeholder="Observación corta del techo…"
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-2 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="dr-precio" className="field-label !mb-0">Precio de venta (S/)</label>
                {precioBaseModelo !== null && form.precioUnidad !== "" && gestiona && !vendida && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, precioUnidad: "" }))}
                    className="text-[11.5px] font-semibold text-marino hover:underline dark:text-sky-300"
                  >
                    Usar precio del modelo (S/ {precioBaseModelo.toLocaleString("es-PE")})
                  </button>
                )}
              </div>
              <input
                id="dr-precio"
                type="number"
                step="0.01"
                min="0"
                max="999999.99"
                className="field-input cifra font-semibold"
                disabled={!gestiona || vendida || guardando}
                value={form.precioUnidad}
                onChange={(e) => setForm((p) => ({ ...p, precioUnidad: e.target.value }))}
                placeholder={precioBaseModelo !== null ? `Por defecto del modelo: ${precioBaseModelo}` : "Ej: 16200"}
              />
              <p className="text-[11.5px] text-slate-400">
                {form.precioUnidad === ""
                  ? (precioBaseModelo !== null ? `Mostrando precio catálogo del modelo (S/ ${precioBaseModelo.toLocaleString("es-PE")}).` : "Sin precio registrado aún.")
                  : "Precio personalizado para esta unidad individual."}
              </p>
            </div>
          </form>
        </div>

        {/* Footer de acciones */}
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-slate-100 bg-white px-5 py-3.5 dark:border-white/10 dark:bg-[#0f1830]">
          {gestiona && !vendida && (
            <button
              type="submit"
              form="form-drawer-unidad"
              disabled={guardando || cargando}
              className="btn btn-primary flex-1 !py-2.5 text-[13.5px]"
            >
              {guardando ? "Guardando…" : "Guardar cambios"}
            </button>
          )}
          <Link to={`/admin/inventario/${unidad.coduni}`} className="btn btn-secondary !py-2.5 !px-3.5 text-[13px]">
            Ficha completa →
          </Link>
        </div>
      </aside>
    </div>
  );
}
