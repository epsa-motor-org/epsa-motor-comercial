// Panel lateral deslizable (Quick-Edit Drawer):
// - Cambio ultrarrápido de techo con chips de 1 clic (tipo, marca con EPSA Motor y color de techo)
// - "Copiar techo y foto de otra unidad" (ej. hacer que una moto luzca igual a otra del inventario en 1 clic)
// - Subir o eliminar la foto principal directo en el panel
// - Habilitado para Gerente, Administradora y Vendedor (precio editable solo por Gerencia/Administración)
import { useEffect, useMemo, useState } from "react";
import { Link } from "./LinkPanel";
import * as api from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import { useAuth } from "../../context/AuthContext";
import { copiarFotoDesdeUnidad, eliminarFotoUnidad, listarFotosUnidad } from "../../servicios/fotosUnidad";
import { Aviso, useConfirm, useToast } from "../ui";
import { ColorUnidad, PillComercial, TextoUbicacion } from "./Central";

const COLORES_TECHO = [
  { nombre: "Blanco", hex: "#f8fafc" },
  { nombre: "Negro", hex: "#1e293b" },
  { nombre: "Azul", hex: "#2563eb" },
  { nombre: "Rojo", hex: "#dc2626" },
  { nombre: "Amarillo", hex: "#eab308" },
  { nombre: "Gris", hex: "#64748b" },
  { nombre: "Verde", hex: "#16a34a" },
];
const MAX_DETALLE = 250;

export default function DrawerEditarUnidad({
  unidad,
  fotos = [],
  todasUnidades = [],
  fotosMapa = {},
  gestiona = false,
  puedeEditarPrecio = false,
  onClose,
  onGuardado,
  onAbrirFotos,
  onAbrirTraslado,
}) {
  const { user } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();

  const [cat, setCat] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [borrandoFoto, setBorrandoFoto] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    codtte: "",
    codpro: "",
    detalle: "",
    colorTecho: "",
    precioUnidad: "",
  });

  // Copiar techo y foto desde otra unidad de referencia
  const [mostrarCopiar, setMostrarCopiar] = useState(false);
  const [qRef, setQRef] = useState("");
  const [refSeleccionada, setRefSeleccionada] = useState(null);
  const [fotoRef, setFotoRef] = useState(null);
  const [copiarFoto, setCopiarFoto] = useState(true);

  const coduni = unidad?.coduni ? String(unidad.coduni) : "";
  const unidadInicialDetalle = unidad?.detalleTecho || "";
  const unidadInicialColorTecho = unidad?.colorTecho || "";
  const unidadInicialPrecio = unidad?.precioUnidad !== null && unidad?.precioUnidad !== undefined ? String(unidad.precioUnidad) : "";

  useEffect(() => {
    if (!coduni) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [coduni, onClose]);

  useEffect(() => {
    if (!coduni) return undefined;
    let vivo = true;
    setError("");
    setCargando(true);
    setMostrarCopiar(false);
    setQRef("");
    setRefSeleccionada(null);
    setFotoRef(null);
    setCopiarFoto(true);
    setForm({
      codtte: "",
      codpro: "",
      detalle: unidadInicialDetalle,
      colorTecho: unidadInicialColorTecho,
      precioUnidad: unidadInicialPrecio,
    });
    Promise.all([api.tiposTechoApi(), api.proveedoresTechoApi(), api.techoUnidadApi(coduni)])
      .then(([tt, pp, c]) => {
        if (!vivo) return;
        const tipos = tt.data || [];
        const proveedores = pp.data || [];
        setCat({ tipos, proveedores });
        const conf = c.data || {};
        const sinTecho = tipos.find((x) => x.nomtte === "Sin techo");
        setForm({
          codtte: conf.tipoTecho?.codtte ? String(conf.tipoTecho.codtte) : (sinTecho ? String(sinTecho.codtte) : ""),
          codpro: conf.proveedor?.codpro ? String(conf.proveedor.codpro) : "",
          detalle: conf.detalle || "",
          colorTecho: unidadInicialColorTecho,
          precioUnidad: unidadInicialPrecio,
        });
      })
      .catch((e) => { if (vivo) setError(mensajeError(e)); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  // Solo recargar el formulario al abrir otra unidad distinta (evita reinicios por auto-refresco del inventario)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coduni]);

  // Candidatas para copiar techo/foto (excluyendo la unidad actual)
  const candidatasRef = useMemo(() => {
    if (!unidad || !mostrarCopiar) return [];
    const q = qRef.trim().toLowerCase();
    return todasUnidades
      .filter((u) => String(u.coduni) !== String(unidad.coduni))
      .filter((u) => {
        if (!q) return true;
        return `${u.chauni || ""} ${u.nummotuni || ""} ${u.nommod || ""} ${u.coluni || ""} ${u._tipoTecho || ""} ${u._marcaTecho || ""} ${u.colorTecho || ""}`.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [todasUnidades, unidad, mostrarCopiar, qRef]);

  async function elegirReferencia(ref) {
    setRefSeleccionada(ref);
    setFotoRef(null);
    // Leer su techo y foto real para precargar de golpe
    try {
      const [confRes, fotosRes] = await Promise.all([
        api.techoUnidadApi(ref.coduni).catch(() => null),
        fotosMapa[String(ref.coduni)]?.length
          ? Promise.resolve({ fotos: fotosMapa[String(ref.coduni)] })
          : listarFotosUnidad(ref.coduni).catch(() => ({ fotos: [] })),
      ]);
      const conf = confRes?.data || {};
      const primeraFoto = fotosRes?.fotos?.[0] || null;
      setFotoRef(primeraFoto);
      setCopiarFoto(Boolean(primeraFoto));
      setForm((prev) => ({
        ...prev,
        codtte: conf.tipoTecho?.codtte ? String(conf.tipoTecho.codtte) : prev.codtte,
        codpro: conf.proveedor?.codpro ? String(conf.proveedor.codpro) : "",
        detalle: conf.detalle || "",
        colorTecho: ref.colorTecho || "",
      }));
      toast(`Referencia cargada desde ${ref.chauni || ref.nummotuni || `#${ref.coduni}`}`);
    } catch {
      toast("Se cargaron los datos básicos de la unidad de referencia");
    }
  }

  async function borrarFotoPrincipal() {
    const principal = fotos[0];
    if (!principal || !gestiona || borrandoFoto) return;
    if (!(await confirmar({ titulo: "Eliminar foto", texto: "¿Quitar la foto principal de esta unidad?", boton: "Eliminar" }))) return;
    setBorrandoFoto(true);
    try {
      await eliminarFotoUnidad(principal);
      toast("Foto eliminada");
      onGuardado?.();
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      setBorrandoFoto(false);
    }
  }

  if (!unidad) return null;

  const vendida = unidad.comercial === "Vendida";
  const elegido = cat?.tipos.find((x) => String(x.codtte) === String(form.codtte));
  const sinTecho = !elegido || elegido.nomtte === "Sin techo";
  const requiereProveedor = Boolean(elegido?.reqprotte);
  const principal = fotos[0] || null;
  const precioBaseModelo = unidad.precioModelo !== null && unidad.precioModelo !== undefined ? Number(unidad.precioModelo) : null;

  async function guardar(e) {
    e.preventDefault();
    if (!gestiona || vendida) return;
    setError("");
    if (!elegido) { setError("Elige un tipo de techo."); return; }
    if (requiereProveedor && !form.codpro) { setError("Elige la marca de techo (ej. EPSA Motor, JAVICAR)."); return; }
    const det = !sinTecho ? String(form.detalle || "").trim().replace(/\s+/g, " ") : "";
    if ([...det].length > MAX_DETALLE) { setError(`El detalle admite hasta ${MAX_DETALLE} caracteres.`); return; }

    let precioNum = unidad.precioUnidad !== null && unidad.precioUnidad !== undefined ? Number(unidad.precioUnidad) : null;
    if (puedeEditarPrecio) {
      const rawPrecio = String(form.precioUnidad || "").trim();
      if (rawPrecio === "") {
        precioNum = null;
      } else {
        precioNum = Number(rawPrecio);
        if (!Number.isFinite(precioNum) || precioNum < 0 || precioNum > 999999.99) {
          setError("Ingresa un precio válido en soles (0 a 999,999.99).");
          return;
        }
      }
    }

    const colorTecho = sinTecho ? null : (String(form.colorTecho || "").trim() || null);
    setGuardando(true);
    try {
      await api.guardarTechoUnidadApi(unidad.coduni, {
        codtte: String(elegido.codtte),
        codpro: !sinTecho && form.codpro ? String(form.codpro) : null,
        detalle: det || null,
      });
      await api.guardarDatosInventarioUnidadApi(unidad.coduni, {
        colorTecho,
        precioUnidad: precioNum,
      });
      if (copiarFoto && fotoRef) {
        await copiarFotoDesdeUnidad(unidad.coduni, fotoRef, fotos, user?.codusu, true);
      }
      toast(copiarFoto && fotoRef ? "Techo y foto actualizados correctamente" : "Cambios guardados en la unidad");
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
              <span className="font-mono">{unidad.chauni || unidad.nummotuni || `#${unidad.coduni}`}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar panel" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/10">✕</button>
        </div>

        <div className="flex-1 space-y-4 p-5">
          {/* Imagen principal única + subir / eliminar directo */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Foto principal</span>
              {gestiona && (
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => onAbrirFotos?.(unidad)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">
                    {principal ? "Cambiar / subir" : "+ Subir foto"}
                  </button>
                  {principal && (
                    <button
                      type="button"
                      disabled={borrandoFoto}
                      onClick={borrarFotoPrincipal}
                      className="text-[12px] font-semibold text-acento hover:underline disabled:opacity-50"
                    >
                      {borrandoFoto ? "Eliminando…" : "Eliminar foto"}
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="relative aspect-[16/9] overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#0b1220]">
              {copiarFoto && fotoRef ? (
                <>
                  <img src={fotoRef.urlimguni} alt="Nueva foto copiada" className="h-full w-full object-cover" />
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow">
                    Se copiará de {refSeleccionada?.chauni || `#${refSeleccionada?.coduni}`}
                  </span>
                </>
              ) : principal ? (
                <img src={principal.urlimguni} alt={unidad.nommod} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-400">
                  <span className="text-[12.5px]">Sin foto registrada</span>
                  {gestiona && (
                    <button type="button" onClick={() => onAbrirFotos?.(unidad)} className="btn btn-secondary !py-1.5 !px-3 text-[12px]">
                      Subir foto principal
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Series y ubicación (traslado directo) */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-[12px] dark:border-white/10 dark:bg-white/[0.03]">
            <div>
              <p className="text-[10.5px] font-bold uppercase text-slate-400">N° Motor</p>
              <p className="mt-0.5 font-mono font-semibold text-marino dark:text-white">{unidad.nummotuni || "—"}</p>
            </div>
            <div>
              <p className="text-[10.5px] font-bold uppercase text-slate-400">N° Chasis</p>
              <p className="mt-0.5 truncate font-mono font-semibold text-marino dark:text-white" title={unidad.chauni || ""}>{unidad.chauni || "—"}</p>
            </div>
            <div className="col-span-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-white/10">
              <div>
                <p className="text-[10.5px] font-bold uppercase text-slate-400">Ubicación</p>
                <div className="mt-0.5"><TextoUbicacion unidad={unidad} /></div>
              </div>
              {gestiona && !unidad.movimiento_activo && (
                <button type="button" onClick={() => onAbrirTraslado?.(unidad)} className="btn btn-secondary !py-1.5 !px-3 text-[12px]">
                  {unidad.ubicacion ? "Cambiar ubicación" : "Asignar sede"}
                </button>
              )}
            </div>
          </div>

          {error && <Aviso tipo="error">{error}</Aviso>}
          {vendida && <Aviso tipo="info">Esta unidad ya fue vendida; su techo y precio son de solo lectura.</Aviso>}

          {/* Copiar techo y foto de otra unidad del inventario en 1 clic */}
          {gestiona && !vendida && (
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3 dark:border-sky-400/20 dark:bg-sky-500/[0.06]">
              <button
                type="button"
                onClick={() => setMostrarCopiar((v) => !v)}
                className="flex w-full items-center justify-between text-left text-[12.5px] font-bold text-marino dark:text-sky-200"
              >
                <span>⚡ Copiar techo y foto de otra unidad</span>
                <span className="text-[11px] font-semibold opacity-70">{mostrarCopiar ? "Ocultar" : "Abrir"}</span>
              </button>

              {mostrarCopiar && (
                <div className="mt-2.5 space-y-2">
                  <input
                    type="search"
                    value={qRef}
                    onChange={(e) => setQRef(e.target.value)}
                    placeholder="Buscar unidad de referencia (ej: MD2A49AX4TWA70141)…"
                    className="field-input !py-1.5 text-[12.5px]"
                  />
                  <div className="max-h-44 space-y-1 overflow-y-auto">
                    {candidatasRef.map((ref) => {
                      const thumb = fotosMapa[String(ref.coduni)]?.[0]?.urlimguni;
                      const elegida = refSeleccionada?.coduni === ref.coduni;
                      return (
                        <button
                          key={ref.coduni}
                          type="button"
                          onClick={() => elegirReferencia(ref)}
                          className={`flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition ${elegida ? "border-marino bg-white shadow-sm dark:border-sky-300 dark:bg-[#121a2b]" : "border-transparent bg-white/70 hover:border-slate-200 dark:bg-white/[0.04]"}`}
                        >
                          <div className="h-9 w-12 shrink-0 overflow-hidden rounded bg-slate-100 dark:bg-white/10">
                            {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-[10px] text-slate-400">Sin foto</div>}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] font-semibold text-marino dark:text-white">{ref.nommod} · {ref._colorVeh}</p>
                            <p className="truncate font-mono text-[10.5px] text-slate-500">{ref.chauni || ref.nummotuni} · {ref._tipoTecho}{ref._marcaTecho !== "Sin marca" ? ` (${ref._marcaTecho})` : ""}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {refSeleccionada && fotoRef && (
                    <label className="flex cursor-pointer items-center gap-2 pt-1 text-[12px] font-medium text-marino dark:text-sky-200">
                      <input type="checkbox" checked={copiarFoto} onChange={(e) => setCopiarFoto(e.target.checked)} className="h-4 w-4 accent-marino" />
                      Reemplazar la foto principal por la de {refSeleccionada.chauni || `#${refSeleccionada.coduni}`}
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Formulario 1-clic: Tipo de techo + Marca + Color de techo + Precio */}
          <form id="form-drawer-unidad" onSubmit={guardar} className="space-y-4" noValidate>
            <div className="space-y-3.5 rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
              <h3 className="text-[13px] font-bold text-marino dark:text-white">Techo en 1 clic</h3>
              {cargando ? (
                <p className="text-[12.5px] text-slate-400">Cargando opciones…</p>
              ) : (
                <>
                  {/* Tipo de techo en chips */}
                  <div>
                    <p className="field-label">Tipo de techo</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(cat?.tipos || []).map((t) => {
                        const activo = String(form.codtte) === String(t.codtte);
                        return (
                          <button
                            key={t.codtte}
                            type="button"
                            disabled={!gestiona || vendida || guardando}
                            onClick={() => {
                              const esSin = t.nomtte === "Sin techo";
                              setForm((p) => ({
                                ...p,
                                codtte: String(t.codtte),
                                codpro: esSin ? "" : p.codpro,
                                colorTecho: esSin ? "" : p.colorTecho,
                              }));
                            }}
                            className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
                              activo
                                ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
                            }`}
                          >
                            {t.nomtte}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Marca de techo en chips (habilitada para cualquier techo distinto a Sin techo) */}
                  {!sinTecho && (
                    <div>
                      <p className="field-label">Marca de techo {requiereProveedor ? "*" : "(opcional)"}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {!requiereProveedor && (
                          <button
                            type="button"
                            disabled={!gestiona || vendida || guardando}
                            onClick={() => setForm((p) => ({ ...p, codpro: "" }))}
                            className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
                              !form.codpro
                                ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                : "border-slate-200 bg-slate-50 text-slate-600 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300"
                            }`}
                          >
                            Sin especificar
                          </button>
                        )}
                        {(cat?.proveedores || []).map((pr) => {
                          const activo = String(form.codpro) === String(pr.codpro);
                          return (
                            <button
                              key={pr.codpro}
                              type="button"
                              disabled={!gestiona || vendida || guardando}
                              onClick={() => setForm((p) => ({ ...p, codpro: String(pr.codpro) }))}
                              className={`rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
                                activo
                                  ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
                                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
                              }`}
                            >
                              {pr.nompro}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Color de techo en bolitas de 1 clic + texto libre */}
                  {!sinTecho && (
                    <div className="space-y-2">
                      <p className="field-label !mb-0">Color de techo</p>
                      <div className="flex flex-wrap gap-1.5">
                        {COLORES_TECHO.map((c) => {
                          const activo = form.colorTecho.toLowerCase() === c.nombre.toLowerCase();
                          return (
                            <button
                              key={c.nombre}
                              type="button"
                              disabled={!gestiona || vendida || guardando}
                              onClick={() => setForm((p) => ({ ...p, colorTecho: activo ? "" : c.nombre }))}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition ${
                                activo
                                  ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                                  : "border-slate-200 bg-white text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                              }`}
                            >
                              <span className="h-2.5 w-2.5 rounded-full border border-black/20" style={{ background: c.hex }} />
                              {c.nombre}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        id="dr-color-techo"
                        className="field-input !py-1.5 text-[12.5px]"
                        maxLength={60}
                        disabled={!gestiona || vendida || guardando}
                        value={form.colorTecho}
                        onChange={(e) => setForm((p) => ({ ...p, colorTecho: e.target.value }))}
                        placeholder="O escribe otro color personalizado…"
                      />
                    </div>
                  )}

                  {!sinTecho && (
                    <div>
                      <label htmlFor="dr-det-techo" className="field-label">Detalle (opcional)</label>
                      <input
                        id="dr-det-techo"
                        className="field-input !py-1.5 text-[12.5px]"
                        maxLength={MAX_DETALLE}
                        disabled={!gestiona || vendida || guardando}
                        value={form.detalle}
                        onChange={(e) => setForm((p) => ({ ...p, detalle: e.target.value }))}
                        placeholder="Nota breve del techo…"
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Precio (editable para Gerencia/Admin, informativo para Vendedor) */}
            <div className="space-y-2 rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="dr-precio" className="field-label !mb-0">Precio de venta (S/)</label>
                {puedeEditarPrecio && precioBaseModelo !== null && form.precioUnidad !== "" && !vendida && (
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, precioUnidad: "" }))}
                    className="text-[11.5px] font-semibold text-marino hover:underline dark:text-sky-300"
                  >
                    Usar catálogo (S/ {precioBaseModelo.toLocaleString("es-PE")})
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
                disabled={!puedeEditarPrecio || vendida || guardando}
                value={form.precioUnidad}
                onChange={(e) => setForm((p) => ({ ...p, precioUnidad: e.target.value }))}
                placeholder={precioBaseModelo !== null ? `Catálogo: S/ ${precioBaseModelo.toLocaleString("es-PE")}` : "Sin precio"}
              />
              <p className="text-[11.5px] text-slate-400">
                {!puedeEditarPrecio
                  ? "Solo Gerencia o Administración modifican el precio."
                  : form.precioUnidad === ""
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
              {guardando ? "Guardando…" : (copiarFoto && fotoRef ? "Guardar techo y copiar foto" : "Guardar cambios")}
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
