// Panel lateral deslizable (Quick-Edit Drawer) en 3 pestañas limpias:
// 1) Techo y foto (chips 1-clic con EPSA Motor/FIVESA/JAVICAR/FIBRAT/Fibraser/Fibras Vilchez + copiar techo/equipamiento/foto de otra unidad)
// 2) Equipamiento (Tamaño/Tipo de aro, Tipo de ventana, Cámara de retroceso y Accesorios: Autoradio, Consola, Pantalla Android)
// 3) Fábrica y precio (Año fab./mod., Fecha compra + días en stock, SKU Crosland, Condición física, Trámite/Placa y Precio/Costos/Margen solo Gerencia/Admin)
import { useEffect, useMemo, useState } from "react";
import { Link } from "./LinkPanel";
import * as api from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import { useAuth } from "../../context/AuthContext";
import { copiarFotoDesdeUnidad, eliminarFotoUnidad, fotosVisiblesUnidad, listarFotosUnidad } from "../../servicios/fotosUnidad";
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
const TAMANOS_ARO = ['8"', '10"'];
const TIPOS_ARO = ["Original", "Deportivo"];
const TIPOS_VENTANA = [
  "Mica transparente estática",
  "Vidrio templado con sistema eléctrico",
  "Pivotante",
];
const CONDICIONES = ["Embalada en caja", "Armada", "Exhibición"];
const ESTADOS_PLACA = ["Sin iniciar", "Con tarjeta/placa"];
const ACCESORIOS = [
  { key: "autoradio", label: "Autoradio" },
  { key: "consola", label: "Consola" },
  { key: "pantallaAndroid", label: "Pantalla Android" },
];
const MAX_DETALLE = 250;

function diasDesde(iso) {
  if (!iso) return null;
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const diff = Math.floor((Date.now() - d.getTime()) / 86400000);
  return Math.max(0, diff);
}

const fmtSoles = (n) => (Number.isFinite(n) ? `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}` : "—");

export default function DrawerEditarUnidad({
  unidad,
  fotos = [],
  todasUnidades = [],
  fotosMapa = {},
  gestiona = false,
  puedeEditarPrecio = false,
  tabInicial = "techo",
  onClose,
  onGuardado,
  onAbrirFotos,
  onAbrirTraslado,
}) {
  const { user } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();

  const [tab, setTab] = useState(tabInicial || "techo");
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
    tamanoAro: "",
    tipoAro: "",
    tipoVentana: "",
    camaraRetroceso: false,
    autoradio: false,
    consola: false,
    pantallaAndroid: false,
    anioFabricacion: "",
    anioModelo: "",
    fechaCompra: "",
    sku: "",
    condicionFisica: "",
    estadoPlaca: "Sin iniciar",
    placa: "",
    precioUnidad: "",
    precioTecho: "",
    costoCompra: "",
    costoEquipamiento: "",
  });

  // Copiar techo, equipamiento y foto desde otra unidad de referencia
  const [mostrarCopiar, setMostrarCopiar] = useState(false);
  const [qRef, setQRef] = useState("");
  const [refSeleccionada, setRefSeleccionada] = useState(null);
  const [fotoRef, setFotoRef] = useState(null);
  const [copiarFoto, setCopiarFoto] = useState(true);

  const coduni = unidad?.coduni ? String(unidad.coduni) : "";

  useEffect(() => {
    if (!coduni) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [coduni, onClose]);

  useEffect(() => {
    if (!coduni) return undefined;
    let vivo = true;
    const eq = unidad?.equipamiento || {};
    const strNum = (v) => (v !== null && v !== undefined && v !== "" ? String(v) : "");
    setTab(tabInicial || "techo");
    setError("");
    setCargando(true);
    setMostrarCopiar(false);
    setQRef("");
    setRefSeleccionada(null);
    setFotoRef(null);
    setCopiarFoto(true);

    const baseForm = {
      codtte: "",
      codpro: "",
      detalle: unidad?.detalleTecho || "",
      colorTecho: unidad?.colorTecho || "",
      tamanoAro: unidad?.tamanoAro || "",
      tipoAro: unidad?.tipoAro || "",
      tipoVentana: unidad?.tipoVentana || "",
      camaraRetroceso: Boolean(eq.camaraRetroceso),
      autoradio: Boolean(eq.autoradio),
      consola: Boolean(eq.consola),
      pantallaAndroid: Boolean(eq.pantallaAndroid),
      anioFabricacion: strNum(unidad?.anioFabricacion),
      anioModelo: strNum(unidad?.anioModelo),
      fechaCompra: unidad?.fechaCompraPropia ? String(unidad.fechaCompraPropia).slice(0, 10) : "",
      sku: unidad?.sku || "",
      condicionFisica: unidad?.condicionFisica || "",
      estadoPlaca: unidad?.estadoPlaca || "Sin iniciar",
      placa: unidad?.placa || "",
      precioUnidad: strNum(unidad?.precioUnidad),
      precioTecho: strNum(unidad?.precioTecho),
      costoCompra: strNum(unidad?.costoCompra),
      costoEquipamiento: strNum(unidad?.costoEquipamiento),
    };
    setForm(baseForm);

    Promise.all([api.tiposTechoApi(), api.proveedoresTechoApi(), api.techoUnidadApi(coduni)])
      .then(([tt, pp, c]) => {
        if (!vivo) return;
        const tipos = tt.data || [];
        const proveedores = pp.data || [];
        setCat({ tipos, proveedores });
        const conf = c.data || {};
        const sinTecho = tipos.find((x) => x.nomtte === "Sin techo");
        setForm((prev) => ({
          ...prev,
          codtte: conf.tipoTecho?.codtte ? String(conf.tipoTecho.codtte) : (sinTecho ? String(sinTecho.codtte) : ""),
          codpro: conf.proveedor?.codpro ? String(conf.proveedor.codpro) : "",
          detalle: conf.detalle || "",
        }));
      })
      .catch((e) => { if (vivo) setError(mensajeError(e)); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  // Solo recargar el formulario al cambiar de unidad (evita reinicios por auto-refresco de inventario)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coduni]);

  const candidatasRef = useMemo(() => {
    if (!coduni || !mostrarCopiar) return [];
    const q = qRef.trim().toLowerCase();
    return todasUnidades
      .filter((u) => String(u.coduni) !== coduni)
      .filter((u) => {
        if (!q) return true;
        return `${u.chauni || ""} ${u.nummotuni || ""} ${u.nommod || ""} ${u.coluni || ""} ${u._tipoTecho || ""} ${u._marcaTecho || ""} ${u.colorTecho || ""}`.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [todasUnidades, coduni, mostrarCopiar, qRef]);

  async function elegirReferencia(ref) {
    setRefSeleccionada(ref);
    setFotoRef(null);
    try {
      const [confRes, fotosRes] = await Promise.all([
        api.techoUnidadApi(ref.coduni).catch(() => null),
        fotosMapa[String(ref.coduni)]?.length
          ? Promise.resolve({ fotos: fotosMapa[String(ref.coduni)] })
          : listarFotosUnidad(ref.coduni).catch(() => ({ fotos: [] })),
      ]);
      const conf = confRes?.data || {};
      const primeraFoto = fotosRes?.fotos?.[0] || null;
      const eq = ref.equipamiento || {};
      setFotoRef(primeraFoto);
      setCopiarFoto(Boolean(primeraFoto));
      setForm((prev) => ({
        ...prev,
        codtte: conf.tipoTecho?.codtte ? String(conf.tipoTecho.codtte) : prev.codtte,
        codpro: conf.proveedor?.codpro ? String(conf.proveedor.codpro) : "",
        detalle: conf.detalle || "",
        colorTecho: ref.colorTecho || "",
        tamanoAro: ref.tamanoAro || prev.tamanoAro,
        tipoAro: ref.tipoAro || prev.tipoAro,
        tipoVentana: ref.tipoVentana || prev.tipoVentana,
        camaraRetroceso: Boolean(eq.camaraRetroceso),
        autoradio: Boolean(eq.autoradio),
        consola: Boolean(eq.consola),
        pantallaAndroid: Boolean(eq.pantallaAndroid),
      }));
      toast(`Techo y equipamiento cargados desde ${ref.chauni || ref.nummotuni || `#${ref.coduni}`}`);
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
  const marcaElegida = cat?.proveedores.find((x) => String(x.codpro) === String(form.codpro));
  const sinTecho = !elegido || elegido.nomtte === "Sin techo";
  const requiereProveedor = Boolean(elegido?.reqprotte);
  const esEpsaMarca = marcaElegida?.nompro === "EPSA Motor";
  const principalReal = fotos[0] || null;
  const principal = fotosVisiblesUnidad(unidad, fotos)[0] || null;
  const esFotoDefecto = Boolean(principal?.esDefecto);
  const precioBaseModelo = unidad.precioModelo !== null && unidad.precioModelo !== undefined ? Number(unidad.precioModelo) : null;

  // Cálculo en vivo de Total armada (base + techo) y margen (solo Gerencia/Admin)
  const precioBaseEfectivo = form.precioUnidad !== "" ? Number(form.precioUnidad) : precioBaseModelo;
  const precioTechoNum = form.precioTecho !== "" ? Number(form.precioTecho) : 0;
  const precioEfectivo = precioBaseEfectivo !== null ? precioBaseEfectivo + (Number.isFinite(precioTechoNum) ? precioTechoNum : 0) : null;
  const cCompra = form.costoCompra !== "" ? Number(form.costoCompra) : null;
  const cEquip = form.costoEquipamiento !== "" ? Number(form.costoEquipamiento) : null;
  const tieneAlgunCosto = cCompra !== null || cEquip !== null;
  const costoTotal = tieneAlgunCosto ? (cCompra || 0) + (cEquip || 0) : null;
  const margen = precioEfectivo !== null && costoTotal !== null ? precioEfectivo - costoTotal : null;
  const margenPct = margen !== null && precioEfectivo > 0 ? (margen / precioEfectivo) * 100 : null;

  const fechaEfectivaCompra = form.fechaCompra || unidad.fechaCompraFactura || unidad.fechaCompra || "";
  const diasStock = diasDesde(fechaEfectivaCompra);

  async function guardar(e) {
    e.preventDefault();
    if (!gestiona || vendida) return;
    setError("");
    if (!elegido) { setError("Elige un tipo de techo."); setTab("techo"); return; }
    if (requiereProveedor && !form.codpro) { setError("Elige la marca de techo (ej. EPSA Motor, JAVICAR, Fibraser, Fibras Vilchez)."); setTab("techo"); return; }
    const det = !sinTecho ? String(form.detalle || "").trim().replace(/\s+/g, " ") : "";
    if ([...det].length > MAX_DETALLE) { setError(`El detalle admite hasta ${MAX_DETALLE} caracteres.`); setTab("techo"); return; }

    const parseAnio = (val, etq) => {
      const s = String(val || "").trim();
      if (!s) return null;
      const n = Number(s);
      if (!Number.isInteger(n) || n < 2000 || n > 2100) throw new Error(`${etq} debe ser un año entre 2000 y 2100.`);
      return n;
    };
    const parseMonto = (val, etq) => {
      const s = String(val || "").trim();
      if (!s) return null;
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0 || n > 999999.99) throw new Error(`${etq} debe ser un monto válido en soles.`);
      return Math.round(n * 100) / 100;
    };

    let payloadFicha;
    try {
      payloadFicha = {
        colorTecho: sinTecho ? null : (String(form.colorTecho || "").trim() || null),
        tamanoAro: form.tamanoAro || null,
        tipoAro: form.tipoAro || null,
        tipoVentana: form.tipoVentana || null,
        equipamiento: {
          camaraRetroceso: Boolean(form.camaraRetroceso),
          autoradio: Boolean(form.autoradio),
          consola: Boolean(form.consola),
          pantallaAndroid: Boolean(form.pantallaAndroid),
        },
        anioFabricacion: parseAnio(form.anioFabricacion, "Año de fabricación"),
        anioModelo: parseAnio(form.anioModelo, "Año modelo"),
        fechaCompra: form.fechaCompra || null,
        sku: String(form.sku || "").trim() || null,
        condicionFisica: form.condicionFisica || null,
        estadoPlaca: form.estadoPlaca || "Sin iniciar",
        placa: String(form.placa || "").trim().toUpperCase() || null,
        precioUnidad: parseMonto(form.precioUnidad, "Precio base"),
        precioTecho: parseMonto(form.precioTecho, "Precio techo / equipamiento"),
      };
      if (puedeEditarPrecio) {
        payloadFicha.costoCompra = parseMonto(form.costoCompra, "Costo de compra");
        payloadFicha.costoEquipamiento = parseMonto(form.costoEquipamiento, "Costo de equipamiento");
      }
    } catch (valErr) {
      setError(valErr.message);
      setTab("fabrica");
      return;
    }

    setGuardando(true);
    try {
      await api.guardarTechoUnidadApi(unidad.coduni, {
        codtte: String(elegido.codtte),
        codpro: !sinTecho && form.codpro ? String(form.codpro) : null,
        detalle: det || null,
      });
      await api.guardarDatosInventarioUnidadApi(unidad.coduni, payloadFicha);
      if (copiarFoto && fotoRef) {
        await copiarFotoDesdeUnidad(unidad.coduni, fotoRef, fotos, user?.codusu, true);
      }
      toast(copiarFoto && fotoRef ? "Ficha y foto actualizadas correctamente" : "Cambios guardados en la unidad");
      onGuardado?.();
      onClose?.();
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      setGuardando(false);
    }
  }

  const chipCls = (activo) =>
    `rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
      activo
        ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
    }`;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end" role="dialog" aria-modal="true" aria-label={`Editar ${unidad.nommod}`}>
      <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0f1830]">
        {/* Cabecera fija + 3 pestañas */}
        <div className="sticky top-0 z-10 border-b border-slate-100 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-[#0f1830]/95">
          <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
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

          <div className="flex items-center gap-1 px-5" role="tablist">
            {[
              { id: "techo", label: "Techo y foto" },
              { id: "equipo", label: "Equipamiento" },
              { id: "fabrica", label: puedeEditarPrecio ? "Fábrica y finanzas" : "Fábrica y precio" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`border-b-2 px-3 py-2 text-[12.5px] font-semibold transition ${
                  tab === t.id
                    ? "border-marino text-marino dark:border-white dark:text-white"
                    : "border-transparent text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <form id="form-drawer-unidad" onSubmit={guardar} className="flex-1 space-y-4 p-5" noValidate>
          {error && <Aviso tipo="error">{error}</Aviso>}
          {vendida && <Aviso tipo="info">Esta unidad ya fue vendida; su configuración es de solo lectura.</Aviso>}

          {/* PESTAÑA 1: TECHO Y FOTO */}
          {tab === "techo" && (
            <div className="space-y-4">
              {/* Foto principal única */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Foto principal</span>
                  {gestiona && (
                    <div className="flex items-center gap-3">
                      <button type="button" onClick={() => onAbrirFotos?.(unidad)} className="text-[12px] font-semibold text-marino hover:underline dark:text-sky-300">
                        {principalReal ? "Cambiar / subir" : "+ Subir foto"}
                      </button>
                      {principalReal && (
                        <button type="button" disabled={borrandoFoto} onClick={borrarFotoPrincipal} className="text-[12px] font-semibold text-acento hover:underline disabled:opacity-50">
                          {borrandoFoto ? "Eliminando…" : "Eliminar foto"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className={`relative aspect-[16/9] overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 ${esFotoDefecto ? "bg-white" : "bg-slate-50 dark:bg-[#0b1220]"}`}>
                  {copiarFoto && fotoRef ? (
                    <>
                      <img src={fotoRef.urlimguni} alt="Nueva foto copiada" className="h-full w-full object-cover" />
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow">
                        Se copiará de {refSeleccionada?.chauni || `#${refSeleccionada?.coduni}`}
                      </span>
                    </>
                  ) : principal ? (
                    <>
                      <img
                        src={principal.urlimguni}
                        alt={esFotoDefecto ? "Vehículo en caja · Crossland Ancón" : unidad.nommod}
                        className={`h-full w-full ${esFotoDefecto ? "bg-white object-contain p-2" : "object-cover"}`}
                      />
                      {esFotoDefecto && (
                        <span className="absolute left-2.5 top-2.5 rounded-full bg-marino/85 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow">
                          Por defecto · Crossland Ancón
                        </span>
                      )}
                    </>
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

              {/* Ubicación rápida */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-[12px] dark:border-white/10 dark:bg-white/[0.03]">
                <div>
                  <p className="text-[10.5px] font-bold uppercase text-slate-400">Ubicación actual</p>
                  <div className="mt-0.5"><TextoUbicacion unidad={unidad} /></div>
                </div>
                {gestiona && !unidad.movimiento_activo && (
                  <button type="button" onClick={() => onAbrirTraslado?.(unidad)} className="btn btn-secondary !py-1.5 !px-3 text-[12px]">
                    {unidad.ubicacion ? "Cambiar ubicación" : "Asignar sede"}
                  </button>
                )}
              </div>

              {/* Copiar techo, equipamiento y foto de otra unidad */}
              {gestiona && !vendida && (
                <div className="rounded-xl border border-sky-200/80 bg-sky-50/50 p-3 dark:border-sky-400/20 dark:bg-sky-500/[0.06]">
                  <button
                    type="button"
                    onClick={() => setMostrarCopiar((v) => !v)}
                    className="flex w-full items-center justify-between text-left text-[12.5px] font-bold text-marino dark:text-sky-200"
                  >
                    <span>⚡ Copiar techo, equipo y foto de otra unidad</span>
                    <span className="text-[11px] font-semibold opacity-70">{mostrarCopiar ? "Ocultar" : "Abrir"}</span>
                  </button>
                  {mostrarCopiar && (
                    <div className="mt-2.5 space-y-2">
                      <input
                        type="search"
                        value={qRef}
                        onChange={(e) => setQRef(e.target.value)}
                        placeholder="Buscar por chasis, motor o modelo (ej: 70141)…"
                        className="field-input !py-1.5 text-[12.5px]"
                      />
                      <div className="max-h-44 space-y-1 overflow-y-auto">
                        {candidatasRef.map((ref) => {
                          const thumbFoto = fotosVisiblesUnidad(ref, fotosMapa[String(ref.coduni)])[0] || null;
                          const elegida = refSeleccionada?.coduni === ref.coduni;
                          return (
                            <button
                              key={ref.coduni}
                              type="button"
                              onClick={() => elegirReferencia(ref)}
                              className={`flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition ${elegida ? "border-marino bg-white shadow-sm dark:border-sky-300 dark:bg-[#121a2b]" : "border-transparent bg-white/70 hover:border-slate-200 dark:bg-white/[0.04]"}`}
                            >
                              <div className={`h-9 w-12 shrink-0 overflow-hidden rounded ${thumbFoto?.esDefecto ? "bg-white" : "bg-slate-100 dark:bg-white/10"}`}>
                                {thumbFoto ? <img src={thumbFoto.urlimguni} alt="" className={`h-full w-full ${thumbFoto.esDefecto ? "object-contain p-0.5" : "object-cover"}`} /> : <div className="grid h-full place-items-center text-[10px] text-slate-400">Sin foto</div>}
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

              {/* Techo en 1 clic */}
              <div className="space-y-3.5 rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
                <h3 className="text-[13px] font-bold text-marino dark:text-white">Techo en 1 clic</h3>
                {cargando ? (
                  <p className="text-[12.5px] text-slate-400">Cargando opciones…</p>
                ) : (
                  <>
                    <div>
                      <p className="field-label">Tipo de techo</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(cat?.tipos || []).map((t) => (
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
                            className={chipCls(String(form.codtte) === String(t.codtte))}
                          >
                            {t.nomtte}
                          </button>
                        ))}
                      </div>
                    </div>

                    {!sinTecho && (
                      <div>
                        <p className="field-label">Marca / fabricante de techo {requiereProveedor ? "*" : "(opcional)"}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {!requiereProveedor && (
                            <button type="button" disabled={!gestiona || vendida || guardando} onClick={() => setForm((p) => ({ ...p, codpro: "" }))} className={chipCls(!form.codpro)}>
                              Sin especificar
                            </button>
                          )}
                          {(cat?.proveedores || []).map((pr) => (
                            <button
                              key={pr.codpro}
                              type="button"
                              disabled={!gestiona || vendida || guardando}
                              onClick={() => setForm((p) => ({ ...p, codpro: String(pr.codpro) }))}
                              className={chipCls(String(form.codpro) === String(pr.codpro))}
                            >
                              {pr.nompro}
                            </button>
                          ))}
                        </div>
                        {esEpsaMarca && (
                          <p className="mt-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                            EPSA Motor fabrica el techo clásico/deportivo sin accesorios interiores.
                          </p>
                        )}
                      </div>
                    )}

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
                          placeholder="O escribe otro color…"
                        />
                      </div>
                    )}

                    {!sinTecho && (
                      <div>
                        <label htmlFor="dr-det-techo" className="field-label">Nota breve de techo (opcional)</label>
                        <input
                          id="dr-det-techo"
                          className="field-input !py-1.5 text-[12.5px]"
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
            </div>
          )}

          {/* PESTAÑA 2: EQUIPAMIENTO (AROS, VENTANA, CÁMARA Y MULTIMEDIA) */}
          {tab === "equipo" && (
            <div className="space-y-4">
              <div className="space-y-3.5 rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                <h3 className="text-[13px] font-bold text-marino dark:text-white">Aros y ventanas</h3>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <p className="field-label">Tamaño de aro</p>
                    <div className="flex flex-wrap gap-1.5">
                      {TAMANOS_ARO.map((t) => (
                        <button
                          key={t}
                          type="button"
                          disabled={!gestiona || vendida || guardando}
                          onClick={() => setForm((p) => ({ ...p, tamanoAro: p.tamanoAro === t ? "" : t }))}
                          className={chipCls(form.tamanoAro === t)}
                        >
                          Aro {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="field-label">Tipo de aro</p>
                    <div className="flex flex-wrap gap-1.5">
                      {TIPOS_ARO.map((t) => (
                        <button
                          key={t}
                          type="button"
                          disabled={!gestiona || vendida || guardando}
                          onClick={() => setForm((p) => ({ ...p, tipoAro: p.tipoAro === t ? "" : t }))}
                          className={chipCls(form.tipoAro === t)}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="field-label">Tipo de ventana</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TIPOS_VENTANA.map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!gestiona || vendida || guardando}
                        onClick={() => setForm((p) => ({ ...p, tipoVentana: p.tipoVentana === v ? "" : v }))}
                        className={chipCls(form.tipoVentana === v)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3.5 rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                <div>
                  <h3 className="text-[13px] font-bold text-marino dark:text-white">Accesorios y multimedia</h3>
                  <p className="text-[11.5px] text-slate-400">Habituales en fibras equipadas de terceros (JAVICAR, FIVESA, Fibraser, Fibras Vilchez).</p>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.03]">
                  <div>
                    <p className="text-[13px] font-semibold text-marino dark:text-white">Cámara de retroceso</p>
                    <p className="text-[11.5px] text-slate-400">{form.camaraRetroceso ? "Sí incluye cámara" : "No incluye"}</p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/15 dark:bg-[#0f1830]">
                    <button
                      type="button"
                      disabled={!gestiona || vendida || guardando}
                      onClick={() => setForm((p) => ({ ...p, camaraRetroceso: true }))}
                      className={`rounded-md px-3 py-1 text-[12px] font-semibold transition ${form.camaraRetroceso ? "bg-emerald-600 text-white" : "text-slate-500"}`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      disabled={!gestiona || vendida || guardando}
                      onClick={() => setForm((p) => ({ ...p, camaraRetroceso: false }))}
                      className={`rounded-md px-3 py-1 text-[12px] font-semibold transition ${!form.camaraRetroceso ? "bg-slate-700 text-white dark:bg-white dark:text-marino" : "text-slate-500"}`}
                    >
                      No
                    </button>
                  </div>
                </div>

                <div>
                  <p className="field-label">Audio y consola (puedes marcar varios)</p>
                  <div className="flex flex-wrap gap-2">
                    {ACCESORIOS.map((acc) => {
                      const on = Boolean(form[acc.key]);
                      return (
                        <button
                          key={acc.key}
                          type="button"
                          disabled={!gestiona || vendida || guardando}
                          onClick={() => setForm((p) => ({ ...p, [acc.key]: !p[acc.key] }))}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-semibold transition ${
                            on
                              ? "border-marino bg-marino text-white shadow-sm dark:border-white dark:bg-white dark:text-marino"
                              : "border-slate-200 bg-white text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                          }`}
                        >
                          <span>{on ? "✓" : "+"}</span>
                          <span>{acc.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PESTAÑA 3: FÁBRICA, PLACA Y FINANZAS */}
          {tab === "fabrica" && (
            <div className="space-y-4">
              <div className="space-y-3 rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                <h3 className="text-[13px] font-bold text-marino dark:text-white">Fábrica, compra y condición</h3>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="dr-anio-fab" className="field-label">Año fabricación</label>
                    <input id="dr-anio-fab" type="number" min="2000" max="2100" className="field-input cifra" disabled={!gestiona || vendida || guardando} value={form.anioFabricacion} onChange={(e) => setForm((p) => ({ ...p, anioFabricacion: e.target.value }))} placeholder="Ej: 2025" />
                  </div>
                  <div>
                    <label htmlFor="dr-anio-mod" className="field-label">Año modelo</label>
                    <input id="dr-anio-mod" type="number" min="2000" max="2100" className="field-input cifra" disabled={!gestiona || vendida || guardando} value={form.anioModelo} onChange={(e) => setForm((p) => ({ ...p, anioModelo: e.target.value }))} placeholder="Ej: 2026" />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="dr-fec-compra" className="field-label">Fecha compra / ingreso</label>
                    <input id="dr-fec-compra" type="date" className="field-input" disabled={!gestiona || vendida || guardando} value={form.fechaCompra} onChange={(e) => setForm((p) => ({ ...p, fechaCompra: e.target.value }))} />
                    <p className="mt-1 text-[11px] text-slate-400">
                      {form.fechaCompra
                        ? (diasStock !== null ? `${diasStock} días en stock` : "")
                        : (unidad.fechaCompraFactura ? `Factura Crosland: ${String(unidad.fechaCompraFactura).slice(0, 10)} (${diasStock} d)` : "Opcional si ingresó sin factura")}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="dr-sku" className="field-label">SKU Crosland</label>
                    <input id="dr-sku" className="field-input font-mono text-[12.5px]" maxLength={80} disabled={!gestiona || vendida || guardando} value={form.sku} onChange={(e) => setForm((p) => ({ ...p, sku: e.target.value }))} placeholder="Ej: B3-4TLPG250UG4V" />
                  </div>
                </div>

                <div>
                  <p className="field-label">Condición física</p>
                  <div className="flex flex-wrap gap-1.5">
                    {CONDICIONES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        disabled={!gestiona || vendida || guardando}
                        onClick={() => setForm((p) => ({ ...p, condicionFisica: p.condicionFisica === c ? "" : c }))}
                        className={chipCls(form.condicionFisica === c)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Trámite de placa */}
              <div className="space-y-3 rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                <h3 className="text-[13px] font-bold text-marino dark:text-white">Trámite de placa</h3>
                <div className="flex flex-wrap gap-1.5">
                  {ESTADOS_PLACA.map((est) => (
                    <button
                      key={est}
                      type="button"
                      disabled={!gestiona || vendida || guardando}
                      onClick={() => setForm((p) => ({ ...p, estadoPlaca: est, placa: est === "Sin iniciar" ? "" : p.placa }))}
                      className={chipCls(form.estadoPlaca === est)}
                    >
                      {est}
                    </button>
                  ))}
                </div>
                {form.estadoPlaca === "Con tarjeta/placa" && (
                  <div>
                    <label htmlFor="dr-placa" className="field-label">N° de placa</label>
                    <input id="dr-placa" className="field-input font-mono uppercase" maxLength={20} disabled={!gestiona || vendida || guardando} value={form.placa} onChange={(e) => setForm((p) => ({ ...p, placa: e.target.value.toUpperCase() }))} placeholder="Ej: 1234-5A" />
                  </div>
                )}
              </div>

              {/* Precio y Costos / Margen (costos invisibles para Vendedor) */}
              <div className="space-y-3 rounded-xl border border-slate-200/80 p-4 dark:border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-bold text-marino dark:text-white">
                    {puedeEditarPrecio ? "Precio, costos y margen" : "Precio de venta"}
                  </h3>
                  {gestiona && precioBaseModelo !== null && form.precioUnidad !== "" && !vendida && (
                    <button type="button" onClick={() => setForm((p) => ({ ...p, precioUnidad: "" }))} className="text-[11.5px] font-semibold text-marino hover:underline dark:text-sky-300">
                      Usar catálogo ({fmtSoles(precioBaseModelo)})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="dr-precio" className="field-label">Precio base moto (S/)</label>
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
                      placeholder={precioBaseModelo !== null ? `Catálogo: ${fmtSoles(precioBaseModelo)}` : "Precio base"}
                    />
                  </div>
                  <div>
                    <label htmlFor="dr-precio-techo" className="field-label">Precio techo / armada (S/)</label>
                    <input
                      id="dr-precio-techo"
                      type="number"
                      step="0.01"
                      min="0"
                      max="999999.99"
                      className="field-input cifra font-semibold"
                      disabled={!gestiona || vendida || guardando}
                      value={form.precioTecho}
                      onChange={(e) => setForm((p) => ({ ...p, precioTecho: e.target.value }))}
                      placeholder={sinTecho ? "0 (sin techo)" : "Ej: 4000"}
                    />
                  </div>
                </div>
                {precioEfectivo !== null && (
                  <div className="flex items-center justify-between rounded-xl bg-marino/[0.04] px-3.5 py-2 text-[12.5px] dark:bg-white/[0.05]">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      Total venta {precioTechoNum > 0 ? "(armada con techo)" : "(base)"}
                    </span>
                    <b className="cifra text-[14px] font-extrabold text-marino dark:text-white">{fmtSoles(precioEfectivo)}</b>
                  </div>
                )}

                {puedeEditarPrecio && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="dr-costo-compra" className="field-label">Costo compra (S/)</label>
                        <input id="dr-costo-compra" type="number" step="0.01" min="0" max="999999.99" className="field-input cifra" disabled={vendida || guardando} value={form.costoCompra} onChange={(e) => setForm((p) => ({ ...p, costoCompra: e.target.value }))} placeholder="Ej: 11800" />
                      </div>
                      <div>
                        <label htmlFor="dr-costo-equip" className="field-label">Costo equipamiento (S/)</label>
                        <input id="dr-costo-equip" type="number" step="0.01" min="0" max="999999.99" className="field-input cifra" disabled={vendida || guardando} value={form.costoEquipamiento} onChange={(e) => setForm((p) => ({ ...p, costoEquipamiento: e.target.value }))} placeholder="Techo + aros + pantalla" />
                      </div>
                    </div>

                    {costoTotal !== null && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-[12.5px] dark:border-white/10 dark:bg-white/[0.04]">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400">Costo total: </span>
                          <b className="cifra text-marino dark:text-white">{fmtSoles(costoTotal)}</b>
                        </div>
                        {margen !== null && (
                          <div className={`cifra font-bold ${margen >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-acento"}`}>
                            Margen: {fmtSoles(margen)}{margenPct !== null ? ` (${margenPct.toFixed(1)}%)` : ""}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </form>

        {/* Footer fijo */}
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-slate-100 bg-white px-5 py-3.5 dark:border-white/10 dark:bg-[#0f1830]">
          {gestiona && !vendida && (
            <button type="submit" form="form-drawer-unidad" disabled={guardando || cargando} className="btn btn-primary flex-1 !py-2.5 text-[13.5px]">
              {guardando ? "Guardando…" : (copiarFoto && fotoRef ? "Guardar ficha y copiar foto" : "Guardar cambios")}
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
