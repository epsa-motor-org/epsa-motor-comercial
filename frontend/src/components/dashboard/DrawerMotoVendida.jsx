// Drawer lateral de detalle y edición de cliente/post-venta para el panel "Motos vendidas" (Gerente y Administradora)
import { useEffect, useState } from "react";
import { Link } from "./LinkPanel";
import * as V from "../../servicios/ventaCentral";
import { mensajeError } from "../../lib/errores";
import { formatoDia } from "../../lib/validar";
import { Aviso, useToast } from "../ui";
import { ColorUnidad } from "./Central";
import SelectorUbigeoPeru from "./SelectorUbigeoPeru";

const TIPOS_DOC = [
  { codtdo: "1", label: "DNI" },
  { codtdo: "2", label: "RUC" },
  { codtdo: "3", label: "Carné de extranjería" },
  { codtdo: "4", label: "Pasaporte" },
];
const ESTADOS_PLACA = ["Sin iniciar", "Con tarjeta/placa"];

const soles = (v) =>
  v !== null && v !== undefined && Number.isFinite(Number(v))
    ? `S/ ${Number(v).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";

const fechaCorta = (f) => (f ? formatoDia(f, { day: "numeric", month: "short", year: "numeric" }).replace(".", "") : "—");

function whatsappUrl(tel, nombre, modelo) {
  const digitos = String(tel || "").replace(/\D/g, "");
  if (!digitos) return "";
  const numero = digitos.length === 9 ? `51${digitos}` : digitos;
  const msg = encodeURIComponent(`Hola ${nombre || ""}, te escribimos de EPSA Motor respecto a tu ${modelo || "Torito Bajaj"}.`);
  return `https://wa.me/${numero}?text=${msg}`;
}

export default function DrawerMotoVendida({ item, onClose, onGuardado }) {
  const toast = useToast();
  const codven = item?.codven || "";
  const [tab, setTab] = useState("cliente");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    nombres: "",
    apellidoPaterno: "",
    apellidoMaterno: "",
    codtdo: "1",
    numeroDocumento: "",
    celular: "",
    correo: "",
    direccion: "",
    departamento: "",
    provincia: "",
    distrito: "",
    estadoPlaca: "Sin iniciar",
    placa: "",
    observacion: "",
  });

  useEffect(() => {
    if (!codven) return;
    setTab("cliente");
    setError("");
    setForm({
      nombres: item.cliente?.nombres || "",
      apellidoPaterno: item.cliente?.apellidoPaterno || "",
      apellidoMaterno: item.cliente?.apellidoMaterno || "",
      codtdo: item.cliente?.codtdo ? String(item.cliente.codtdo) : "",
      numeroDocumento: item.cliente?.numeroDocumento || "",
      celular: item.cliente?.celular || "",
      correo: item.cliente?.correo || "",
      direccion: item.cliente?.direccion || "",
      departamento: item.cliente?.departamento || "",
      provincia: item.cliente?.provincia || "",
      distrito: item.cliente?.distrito || "",
      estadoPlaca: item.unidad?.estadoPlaca || "Sin iniciar",
      placa: item.unidad?.placa || "",
      observacion: item.observacion || "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codven]);

  useEffect(() => {
    if (!codven) return undefined;
    const onKey = (e) => { if (e.key === "Escape" && !guardando) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [codven, guardando, onClose]);

  if (!item) return null;

  const cancelada = item.estadoVenta === "Cancelada";
  const m = item.montos || {};
  const u = item.unidad || {};
  const ent = item.entrega || {};
  const tieneCostos = m.costoCompra !== null && m.costoCompra !== undefined || m.costoEquipamiento !== null && m.costoEquipamiento !== undefined;
  const costoTotal = tieneCostos ? Number(m.costoCompra || 0) + Number(m.costoEquipamiento || 0) : null;
  const margen = costoTotal !== null && !cancelada ? Number(m.totalVenta || 0) - costoTotal : null;
  const margenPct = margen !== null && Number(m.totalVenta) > 0 ? Math.round((margen / Number(m.totalVenta)) * 100) : null;

  const waHref = whatsappUrl(form.celular || item.cliente?.celular, form.nombres || item.cliente?.nombres, u.modelo);

  const equipChips = [];
  if (u.tamanoAro) equipChips.push(`Aro ${u.tamanoAro}`);
  if (u.tipoAro) equipChips.push(u.tipoAro);
  if (u.tipoVentana) equipChips.push(u.tipoVentana);
  if (u.equipamiento?.camaraRetroceso) equipChips.push("Cámara retroceso");
  if (u.equipamiento?.autoradio) equipChips.push("Autoradio");
  if (u.equipamiento?.consola) equipChips.push("Consola");
  if (u.equipamiento?.pantallaAndroid) equipChips.push("Pantalla Android");

  async function guardar(e) {
    e.preventDefault();
    setError("");
    const nombres = form.nombres.trim();
    if (!nombres) { setError("El nombre del cliente es obligatorio."); setTab("cliente"); return; }
    if (form.correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.correo.trim())) {
      setError("Escribe un correo electrónico válido.");
      setTab("cliente");
      return;
    }
    setGuardando(true);
    try {
      await V.actualizarClienteVentaApi(item.codven, {
        nombres,
        apellidoPaterno: form.apellidoPaterno.trim() || null,
        apellidoMaterno: form.apellidoMaterno.trim() || null,
        codtdo: form.codtdo || null,
        numeroDocumento: form.numeroDocumento.trim().toUpperCase() || null,
        celular: form.celular.trim() || null,
        correo: form.correo.trim() || null,
        direccion: form.direccion.trim() || null,
        departamento: form.departamento || null,
        provincia: form.provincia || null,
        distrito: form.distrito || null,
        estadoPlaca: form.estadoPlaca || "Sin iniciar",
        placa: form.placa.trim().toUpperCase() || null,
        observacion: form.observacion.trim() || null,
      });
      toast("Datos del cliente y venta actualizados");
      onGuardado?.();
      onClose();
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]" role="dialog" aria-modal="true" aria-label="Detalle de moto vendida">
      <div className="flex-1" onClick={() => !guardando && onClose()} />
      <form
        onSubmit={guardar}
        className="flex h-full w-full max-w-[540px] flex-col bg-white shadow-2xl dark:bg-[#0f1830]"
      >
        {/* Cabecera */}
        <div className="border-b border-slate-200 px-5 pt-4 dark:border-white/10">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-12 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-white/10 dark:bg-white/5">
                {u.fotoUrl ? (
                  <img src={u.fotoUrl} alt={u.modelo} className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full place-items-center text-[10px] text-slate-400">Sin foto</div>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-[16px] font-bold text-marino dark:text-white">
                    {item.cliente?.nombreCompleto || "Cliente sin nombre"}
                  </h2>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cancelada ? "bg-red-100 text-acento dark:bg-red-500/15 dark:text-red-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"}`}>
                    {cancelada ? "Cancelada" : "Vendida"}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[12.5px] text-slate-500 dark:text-slate-400">
                  {u.modelo} · {u.colorMoto || "Sin color"} · Venta #{item.codven} ({fechaCorta(item.fechaVenta)})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => !guardando && onClose()}
              aria-label="Cerrar"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
            >
              ✕
            </button>
          </div>

          {/* Acciones rápidas de contacto */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-emerald-700"
              >
                WhatsApp
              </a>
            )}
            {(form.celular || item.cliente?.celular) && (
              <a
                href={`tel:${String(form.celular || item.cliente?.celular || "").replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-semibold text-marino transition hover:bg-slate-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5"
              >
                Llamar
              </a>
            )}
            <Link
              to={`/admin/inventario/${u.coduni}`}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[12px] font-semibold text-marino transition hover:bg-slate-50 dark:border-white/15 dark:text-white dark:hover:bg-white/5"
            >
              Abrir ficha completa →
            </Link>
          </div>

          {/* Tabs */}
          <div className="mt-3 flex gap-1">
            {[
              ["cliente", "Cliente y placa"],
              ["moto", "Moto, entrega y finanzas"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`border-b-2 px-3 py-2 text-[13px] font-semibold transition ${
                  tab === id
                    ? "border-marino text-marino dark:border-white dark:text-white"
                    : "border-transparent text-slate-500 hover:text-marino dark:text-slate-400"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && <div className="mb-3"><Aviso tipo="error">{error}</Aviso></div>}

          {tab === "cliente" && (
            <div className="space-y-4">
              <div className="space-y-3 rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
                <h3 className="text-[13px] font-bold text-marino dark:text-white">Datos del cliente</h3>
                <div>
                  <label htmlFor="mv-nombres" className="field-label">Nombres *</label>
                  <input
                    id="mv-nombres"
                    className="field-input"
                    maxLength={100}
                    value={form.nombres}
                    onChange={(e) => setForm((p) => ({ ...p, nombres: e.target.value }))}
                    placeholder="Ej. Carlos Alberto"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mv-apepat" className="field-label">Apellido paterno</label>
                    <input
                      id="mv-apepat"
                      className="field-input"
                      maxLength={100}
                      value={form.apellidoPaterno}
                      onChange={(e) => setForm((p) => ({ ...p, apellidoPaterno: e.target.value }))}
                      placeholder="Ej. Quispe"
                    />
                  </div>
                  <div>
                    <label htmlFor="mv-apemat" className="field-label">Apellido materno</label>
                    <input
                      id="mv-apemat"
                      className="field-input"
                      maxLength={100}
                      value={form.apellidoMaterno}
                      onChange={(e) => setForm((p) => ({ ...p, apellidoMaterno: e.target.value }))}
                      placeholder="Ej. Mamani"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mv-tdoc" className="field-label">Tipo de documento</label>
                    <select
                      id="mv-tdoc"
                      className="field-input"
                      value={form.codtdo}
                      onChange={(e) => setForm((p) => ({ ...p, codtdo: e.target.value }))}
                    >
                      <option value="">Sin especificar</option>
                      {TIPOS_DOC.map((d) => <option key={d.codtdo} value={d.codtdo}>{d.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mv-ndoc" className="field-label">N° de documento</label>
                    <input
                      id="mv-ndoc"
                      className="field-input font-mono"
                      maxLength={20}
                      value={form.numeroDocumento}
                      onChange={(e) => setForm((p) => ({ ...p, numeroDocumento: e.target.value.toUpperCase() }))}
                      placeholder="DNI / RUC / CE"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mv-cel" className="field-label">Celular</label>
                    <input
                      id="mv-cel"
                      className="field-input font-mono"
                      maxLength={25}
                      value={form.celular}
                      onChange={(e) => setForm((p) => ({ ...p, celular: e.target.value }))}
                      placeholder="999 888 777"
                    />
                  </div>
                  <div>
                    <label htmlFor="mv-cor" className="field-label">Correo electrónico (opcional)</label>
                    <input
                      id="mv-cor"
                      type="email"
                      className="field-input"
                      maxLength={120}
                      value={form.correo}
                      onChange={(e) => setForm((p) => ({ ...p, correo: e.target.value }))}
                      placeholder="cliente@correo.com"
                    />
                  </div>
                </div>
                <SelectorUbigeoPeru
                  idPrefijo="mv-ubigeo"
                  disabled={guardando}
                  departamento={form.departamento}
                  provincia={form.provincia}
                  distrito={form.distrito}
                  onChange={({ departamento, provincia, distrito }) => setForm((p) => ({ ...p, departamento, provincia, distrito }))}
                />
                <div>
                  <label htmlFor="mv-dir" className="field-label">Dirección (calle / referencia)</label>
                  <input
                    id="mv-dir"
                    className="field-input"
                    maxLength={200}
                    value={form.direccion}
                    onChange={(e) => setForm((p) => ({ ...p, direccion: e.target.value }))}
                    placeholder="Ej. Av. Túpac Amaru 1240"
                  />
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
                <h3 className="text-[13px] font-bold text-marino dark:text-white">Seguimiento de placa y notas</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="mv-estplaca" className="field-label">Estado trámite de placa</label>
                    <select
                      id="mv-estplaca"
                      className="field-input"
                      value={form.estadoPlaca}
                      onChange={(e) => setForm((p) => ({ ...p, estadoPlaca: e.target.value }))}
                    >
                      {ESTADOS_PLACA.map((ep) => <option key={ep} value={ep}>{ep}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mv-placa" className="field-label">N° de placa</label>
                    <input
                      id="mv-placa"
                      className="field-input font-mono uppercase"
                      maxLength={20}
                      value={form.placa}
                      onChange={(e) => setForm((p) => ({ ...p, placa: e.target.value.toUpperCase() }))}
                      placeholder="Ej. 1234-AB"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="mv-obs" className="field-label">Observaciones de venta / post-venta</label>
                  <textarea
                    id="mv-obs"
                    rows={3}
                    maxLength={500}
                    className="field-input"
                    value={form.observacion}
                    onChange={(e) => setForm((p) => ({ ...p, observacion: e.target.value }))}
                    placeholder="Notas sobre entrega, tarjeta de propiedad, financiamiento, etc."
                  />
                </div>
              </div>
            </div>
          )}

          {tab === "moto" && (
            <div className="space-y-4 text-[13px]">
              <div className="rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
                <h3 className="mb-2.5 text-[13px] font-bold text-marino dark:text-white">Moto vendida</h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <div><dt className="text-[11px] text-slate-400">Modelo</dt><dd className="font-semibold text-marino dark:text-white">{u.modelo}</dd></div>
                  <div><dt className="text-[11px] text-slate-400">Color vehículo</dt><dd className="font-semibold"><ColorUnidad color={u.colorMoto} /></dd></div>
                  <div><dt className="text-[11px] text-slate-400">N° de motor</dt><dd className="font-mono text-[12px] font-semibold text-marino dark:text-white">{u.motor || "—"}</dd></div>
                  <div><dt className="text-[11px] text-slate-400">N° de chasis</dt><dd className="font-mono text-[12px] font-semibold text-marino dark:text-white">{u.chasis || "—"}</dd></div>
                  <div><dt className="text-[11px] text-slate-400">Fab. / Modelo</dt><dd className="font-semibold">{u.anioFabricacion || "—"} / {u.anioModelo || "—"}</dd></div>
                  <div><dt className="text-[11px] text-slate-400">Placa</dt><dd className="font-semibold">{u.placa || u.estadoPlaca}</dd></div>
                  <div className="col-span-2">
                    <dt className="text-[11px] text-slate-400">Techo</dt>
                    <dd className="font-semibold text-marino dark:text-white">
                      {u.tipoTecho}{u.marcaTecho ? ` · ${u.marcaTecho}` : ""}{u.colorTecho ? ` · Color ${u.colorTecho}` : ""}
                    </dd>
                  </div>
                  {equipChips.length > 0 && (
                    <div className="col-span-2">
                      <dt className="mb-1 text-[11px] text-slate-400">Equipamiento</dt>
                      <dd className="flex flex-wrap gap-1">
                        {equipChips.map((c) => (
                          <span key={c} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11.5px] font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200">{c}</span>
                        ))}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
                <h3 className="mb-2.5 text-[13px] font-bold text-marino dark:text-white">Resumen financiero y margen</h3>
                <dl className="space-y-1.5">
                  <div className="flex justify-between"><dt className="text-slate-500">Modalidad</dt><dd className="font-semibold">{item.modalidad}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">Precio base moto</dt><dd className="cifra font-semibold">{soles(m.precioBase)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">Adicional techo</dt><dd className="cifra font-semibold">{soles(m.adicionalTecho)}</dd></div>
                  {Number(m.descuento) > 0 && <div className="flex justify-between"><dt className="text-slate-500">Descuento</dt><dd className="cifra font-semibold text-acento">− {soles(m.descuento)}</dd></div>}
                  <div className="flex justify-between border-t border-slate-100 pt-1.5 dark:border-white/10"><dt className="font-bold text-marino dark:text-white">Total venta</dt><dd className="cifra font-bold text-marino dark:text-white">{soles(m.totalVenta)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">Total recibido</dt><dd className="cifra font-semibold text-emerald-700 dark:text-emerald-300">{soles(m.totalRecibido)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">Saldo pendiente</dt><dd className={`cifra font-bold ${Number(m.saldo) > 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}>{soles(m.saldo)}</dd></div>
                  {m.metodosPago && <div className="flex justify-between"><dt className="text-slate-500">Medios de pago</dt><dd className="font-medium">{m.metodosPago}</dd></div>}
                  {costoTotal !== null && (
                    <div className="mt-2 rounded-lg bg-slate-50 p-2.5 dark:bg-white/[0.04]">
                      <div className="flex justify-between text-[12px]"><span className="text-slate-500">Costo total (compra + equip.)</span><span className="cifra font-semibold">{soles(costoTotal)}</span></div>
                      {margen !== null && (
                        <div className="mt-1 flex justify-between text-[12.5px]">
                          <span className="font-semibold text-marino dark:text-white">Margen estimado</span>
                          <span className={`cifra font-bold ${margen >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-acento"}`}>
                            {soles(margen)}{margenPct !== null ? ` (${margenPct}%)` : ""}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200/80 p-3.5 dark:border-white/10">
                <h3 className="mb-2 text-[13px] font-bold text-marino dark:text-white">Entrega y vendedor</h3>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <div><dt className="text-[11px] text-slate-400">Estado entrega</dt><dd className="font-semibold">{ent.estado || "Pendiente"}</dd></div>
                  <div><dt className="text-[11px] text-slate-400">Fecha entrega</dt><dd className="font-semibold">{fechaCorta(ent.fechaEntrega)}</dd></div>
                  <div><dt className="text-[11px] text-slate-400">Vendedor responsable</dt><dd className="font-semibold">{item.vendedor || "—"}</dd></div>
                  <div><dt className="text-[11px] text-slate-400">Sede atención</dt><dd className="font-semibold">{item.sede || "—"}</dd></div>
                  {ent.receptor && <div className="col-span-2"><dt className="text-[11px] text-slate-400">Receptor</dt><dd className="font-semibold">{ent.receptor}</dd></div>}
                </dl>
              </div>
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-white/10 dark:bg-white/[0.02]">
          <button type="button" onClick={onClose} disabled={guardando} className="btn btn-secondary !py-2">
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className="btn btn-primary !py-2">
            {guardando ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </form>
    </div>
  );
}
