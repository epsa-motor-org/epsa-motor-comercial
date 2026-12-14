// Bitácora de auditoría ejecutiva (exclusiva para Gerente)
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "../../components/dashboard/LinkPanel";
import {
  MODULOS_BITACORA,
  claveDiaLima,
  formatearDiaLima,
  formatearHoraLima,
  hoyLimaIso,
  listarBitacora,
  restarDiasLima,
} from "../../servicios/bitacora";
import {
  consolidarBitacora,
  formatearHoraCortaLima,
} from "../../lib/bitacoraAgrupacion";
import { mensajeError } from "../../lib/errores";
import { Aviso, Card, PageHeader, Vacio } from "../../components/ui";
import useAutoRefresco from "../../hooks/useAutoRefresco";

const DOT_MODULO = {
  Inventario: "bg-sky-500",
  Ventas: "bg-indigo-500",
  Pagos: "bg-emerald-500",
  Entregas: "bg-teal-500",
  Documentos: "bg-violet-500",
  Leads: "bg-amber-500",
};

const PILL_MODULO = {
  Inventario: "bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20",
  Ventas: "bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20",
  Pagos: "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20",
  Entregas: "bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/20",
  Documentos: "bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/20",
  Leads: "bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20",
};

const PRESETS = [
  { id: "hoy", label: "Hoy", rango: () => ({ desde: hoyLimaIso(), hasta: hoyLimaIso() }) },
  { id: "ayer", label: "Ayer", rango: () => ({ desde: restarDiasLima(1), hasta: restarDiasLima(1) }) },
  { id: "7d", label: "7 días", rango: () => ({ desde: restarDiasLima(6), hasta: hoyLimaIso() }) },
  { id: "30d", label: "30 días", rango: () => ({ desde: restarDiasLima(29), hasta: hoyLimaIso() }) },
];

function FilaBitacora({ ev }) {
  const [abierto, setAbierto] = useState(false);
  const tieneDetalle = ev.esLote ? ev.subitems.length > 0 : ev.cambios.length > 0;

  return (
    <div className="border-b border-slate-100 last:border-b-0 dark:border-white/[0.06]">
      <div
        role={tieneDetalle ? "button" : undefined}
        tabIndex={tieneDetalle ? 0 : undefined}
        onClick={() => tieneDetalle && setAbierto((v) => !v)}
        onKeyDown={(e) => {
          if (tieneDetalle && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setAbierto((v) => !v);
          }
        }}
        className={`grid grid-cols-1 gap-2 px-4 py-2.5 text-[13px] transition md:grid-cols-12 md:items-center md:gap-3 ${
          tieneDetalle ? "cursor-pointer hover:bg-slate-50/90 dark:hover:bg-white/[0.03]" : ""
        }`}
      >
        {/* Hora */}
        <div className="flex items-center justify-between md:col-span-1 md:block">
          <span
            title={formatearHoraLima(ev.fecbit)}
            className="cifra font-semibold text-slate-500 dark:text-slate-400"
          >
            {formatearHoraCortaLima(ev.fecbit)}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold md:hidden ${
              PILL_MODULO[ev.modulo] || "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${DOT_MODULO[ev.modulo] || "bg-slate-400"}`} />
            {ev.modulo}
          </span>
        </div>

        {/* Usuario */}
        <div className="flex items-center gap-2.5 md:col-span-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-marino/10 text-[11.5px] font-bold text-marino dark:bg-white/10 dark:text-white">
            {ev.actor.inicial}
          </div>
          <div className="min-w-0 leading-tight">
            <p className="truncate font-semibold text-marino dark:text-white">{ev.actor.nombre}</p>
            <p className="truncate text-[11px] text-slate-400">{ev.actor.rol}</p>
          </div>
        </div>

        {/* Módulo */}
        <div className="hidden md:col-span-2 md:flex">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold ${
              PILL_MODULO[ev.modulo] || "border-slate-200 bg-slate-50 text-slate-600"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${DOT_MODULO[ev.modulo] || "bg-slate-400"}`} />
            {ev.modulo}
          </span>
        </div>

        {/* Actividad */}
        <div className="min-w-0 md:col-span-4">
          <p className="truncate font-medium text-slate-800 dark:text-slate-100" title={ev.titulo}>
            {ev.titulo}
          </p>
        </div>

        {/* Acciones compactas */}
        <div
          className="flex items-center justify-end gap-2 md:col-span-2"
          onClick={(e) => e.stopPropagation()}
        >
          {tieneDetalle && (
            <button
              type="button"
              onClick={() => setAbierto((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[11.5px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-marino dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300"
            >
              <span>
                {ev.esLote
                  ? `${ev.subitems.length} ítems`
                  : `${ev.cambios.length} ${ev.cambios.length === 1 ? "dato" : "datos"}`}
              </span>
              <span className="text-[10px] opacity-70">{abierto ? "▲" : "▾"}</span>
            </button>
          )}
          {ev.ruta_app && (
            <Link
              to={ev.ruta_app}
              className="rounded-lg px-2 py-1 text-[11.5px] font-semibold text-marino transition hover:bg-marino/5 dark:text-sky-300 dark:hover:bg-white/10"
              title="Abrir registro"
            >
              Ver →
            </Link>
          )}
        </div>
      </div>

      {/* Detalle colapsable bajo demanda */}
      {abierto && tieneDetalle && (
        <div className="border-t border-slate-100 bg-slate-50/75 px-4 py-2.5 md:pl-14 dark:border-white/[0.05] dark:bg-white/[0.02]">
          {ev.esLote ? (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {ev.subitems.map((sub) => (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white px-2.5 py-1.5 text-[12px] dark:border-white/10 dark:bg-[#0f1830]"
                >
                  <div className="min-w-0 truncate">
                    <span className="cifra mr-2 text-[11px] text-slate-400">
                      {formatearHoraCortaLima(sub.fecbit)}
                    </span>
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {sub.titulo.includes(" · ") ? sub.titulo.split(" · ").slice(1).join(" · ") : sub.titulo}
                    </span>
                  </div>
                  {sub.ruta_app && (
                    <Link
                      to={sub.ruta_app}
                      className="shrink-0 text-[11px] font-semibold text-marino hover:underline dark:text-sky-300"
                    >
                      Ficha →
                    </Link>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-[12px]">
              {ev.cambios.map((c, idx) => (
                <div key={`${ev.id}-d-${idx}`} className="flex items-baseline gap-1.5">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">{c.campo}:</span>
                  {c.antes ? (
                    <>
                      <span className="text-slate-400 line-through">{c.antes}</span>
                      <span className="text-slate-400">→</span>
                      <span className="font-semibold text-marino dark:text-white">{c.despues}</span>
                    </>
                  ) : (
                    <span className="font-semibold text-marino dark:text-white">{c.despues}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Bitacora() {
  const [preset, setPreset] = useState("7d");
  const [desde, setDesde] = useState(() => restarDiasLima(6));
  const [hasta, setHasta] = useState(() => hoyLimaIso());
  const [actorClave, setActorClave] = useState("");
  const [modulo, setModulo] = useState("");
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [verFechas, setVerFechas] = useState(false);

  const [items, setItems] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [faltaSql, setFaltaSql] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setBusqueda(texto.trim()), 260);
    return () => clearTimeout(t);
  }, [texto]);

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true);
    setError("");
    try {
      const r = await listarBitacora({ desde, hasta, modulo, q: busqueda, limit: 250 });
      setItems(r.items);
      setFaltaSql(r.faltaSql);
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      if (!silencioso) setCargando(false);
    }
  }, [desde, hasta, modulo, busqueda]);

  useEffect(() => { cargar(false); }, [cargar]);
  useAutoRefresco(() => cargar(true), 30000, true);

  function aplicarPreset(p) {
    const r = p.rango();
    setPreset(p.id);
    setDesde(r.desde);
    setHasta(r.hasta);
  }

  // Eventos consolidados (sin ruido de triggers duplicados ni lotes masivos repetidos)
  const eventosConsolidados = useMemo(() => consolidarBitacora(items), [items]);

  // Cuentas que intervinieron en el rango actual (para filtro rápido en 1 clic)
  const cuentasActivas = useMemo(() => {
    const mapa = new Map();
    for (const ev of eventosConsolidados) {
      const k = ev.actor.clave;
      const cur = mapa.get(k) || {
        clave: k,
        nombre: ev.actor.nombre,
        rol: ev.actor.rol,
        total: 0,
      };
      cur.total += 1;
      mapa.set(k, cur);
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  }, [eventosConsolidados]);

  const eventosFiltrados = useMemo(() => {
    if (!actorClave) return eventosConsolidados;
    return eventosConsolidados.filter((ev) => ev.actor.clave === actorClave);
  }, [eventosConsolidados, actorClave]);

  // Agrupación cronológica por día (hora Lima)
  const gruposDia = useMemo(() => {
    const mapa = new Map();
    for (const ev of eventosFiltrados) {
      const k = claveDiaLima(ev.fecbit) || "sin-fecha";
      if (!mapa.has(k)) mapa.set(k, { key: k, titulo: formatearDiaLima(ev.fecbit), filas: [] });
      mapa.get(k).filas.push(ev);
    }
    return [...mapa.values()];
  }, [eventosFiltrados]);

  const hayFiltros = Boolean(actorClave || modulo || texto.trim());

  return (
    <div className="space-y-4">
      <PageHeader
        titulo="Bitácora de auditoría"
        ayuda="Trazabilidad consolidada de operaciones por usuario, módulo y hora (solo Gerencia)."
      >
        <div className="flex items-center gap-2">
          <span className="hidden rounded-full bg-slate-100 px-3 py-1.5 text-[12px] font-semibold text-slate-600 sm:inline-flex dark:bg-white/10 dark:text-slate-300">
            <strong className="cifra mr-1 text-marino dark:text-white">{eventosFiltrados.length}</strong>
            eventos · {cuentasActivas.length} cuentas
          </span>
          <button
            type="button"
            className="btn btn-secondary !py-2"
            onClick={() => cargar(false)}
            disabled={cargando}
          >
            {cargando ? "Actualizando…" : "Actualizar"}
          </button>
        </div>
      </PageHeader>

      {faltaSql && (
        <Aviso tipo="aviso">
          La tabla de bitácora aún no está activa en esta base de datos.
        </Aviso>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}

      {/* Barra única compacta de filtros y cuentas */}
      <Card className="space-y-3 !p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => aplicarPreset(p)}
                className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold transition ${
                  preset === p.id
                    ? "bg-marino text-white shadow-sm dark:bg-white dark:text-marino"
                    : "text-slate-600 hover:text-marino dark:text-slate-300"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="min-w-[200px] flex-1">
            <input
              type="search"
              className="field-input !py-1.5 text-[12.5px]"
              placeholder="Buscar cliente, unidad, usuario…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </div>

          <select
            className="field-input !w-auto !py-1.5 text-[12.5px]"
            value={modulo}
            onChange={(e) => setModulo(e.target.value)}
          >
            <option value="">Todos los módulos</option>
            {MODULOS_BITACORA.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setVerFechas((v) => !v)}
            className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
          >
            {verFechas ? "Ocultar fechas" : "Fechas"}
          </button>

          {hayFiltros && (
            <button
              type="button"
              onClick={() => { setActorClave(""); setModulo(""); setTexto(""); }}
              className="rounded-xl px-2.5 py-1.5 text-[12px] font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
            >
              Limpiar
            </button>
          )}
        </div>

        {verFechas && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2.5 text-[12px] dark:border-white/[0.06]">
            <label className="flex items-center gap-1.5 text-slate-500">
              <span>Desde</span>
              <input
                type="date"
                className="field-input !w-auto !py-1 text-[12px]"
                value={desde}
                max={hasta || hoyLimaIso()}
                onChange={(e) => { setPreset("custom"); setDesde(e.target.value); }}
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-500">
              <span>Hasta</span>
              <input
                type="date"
                className="field-input !w-auto !py-1 text-[12px]"
                value={hasta}
                min={desde}
                max={hoyLimaIso()}
                onChange={(e) => { setPreset("custom"); setHasta(e.target.value); }}
              />
            </label>
          </div>
        )}

        {/* Chips rápidos por cuenta */}
        {cuentasActivas.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setActorClave("")}
              className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold transition ${
                !actorClave
                  ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300"
              }`}
            >
              Todas las cuentas ({eventosConsolidados.length})
            </button>
            {cuentasActivas.map((c) => {
              const activo = actorClave === c.clave;
              return (
                <button
                  key={c.clave}
                  type="button"
                  onClick={() => setActorClave(activo ? "" : c.clave)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold transition ${
                    activo
                      ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                      : "border-slate-200 bg-slate-50/80 text-slate-700 hover:border-marino/40 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
                  }`}
                >
                  <span>{c.nombre}</span>
                  <span className={`text-[10.5px] font-normal ${activo ? "opacity-80" : "text-slate-400"}`}>
                    {c.rol}
                  </span>
                  <span className={`cifra rounded-full px-1.5 text-[10.5px] font-bold ${activo ? "bg-white/20" : "bg-marino/10 text-marino dark:bg-white/10 dark:text-white"}`}>
                    {c.total}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Tabla compacta agrupada por día */}
      {cargando && items.length === 0 ? (
        <p className="py-12 text-center text-[13px] text-slate-400">Cargando bitácora…</p>
      ) : eventosFiltrados.length === 0 ? (
        <Vacio
          titulo="Sin eventos en este rango"
          texto={hayFiltros ? "Prueba limpiar los filtros o cambiar el período." : "Las operaciones del equipo aparecerán aquí automáticamente."}
        />
      ) : (
        <div className="space-y-4">
          {gruposDia.map((g) => (
            <section key={g.key} className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-white/10 dark:bg-[#0f1830]">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-2 dark:border-white/[0.06] dark:bg-white/[0.03]">
                <h2 className="text-[12.5px] font-bold capitalize text-marino dark:text-white">
                  {g.titulo}
                </h2>
                <span className="cifra text-[11.5px] font-semibold text-slate-400">
                  {g.filas.length} {g.filas.length === 1 ? "evento" : "eventos"}
                </span>
              </div>

              {/* Encabezado de columnas (desktop) */}
              <div className="hidden grid-cols-12 gap-3 border-b border-slate-100 px-4 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 md:grid dark:border-white/[0.06]">
                <div className="col-span-1">Hora</div>
                <div className="col-span-3">Usuario</div>
                <div className="col-span-2">Módulo</div>
                <div className="col-span-4">Actividad</div>
                <div className="col-span-2 text-right">Detalle</div>
              </div>

              <div>
                {g.filas.map((ev) => (
                  <FilaBitacora key={ev.id} ev={ev} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
