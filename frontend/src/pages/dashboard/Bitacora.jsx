// Bitácora de actividad del equipo (exclusiva para Gerente)
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "../../components/dashboard/LinkPanel";
import {
  MODULOS_BITACORA,
  claveDiaLima,
  formatearDiaLima,
  formatearHoraLima,
  hoyLimaIso,
  listarBitacora,
  listarUsuariosBitacora,
  restarDiasLima,
} from "../../servicios/bitacora";
import { mensajeError } from "../../lib/errores";
import { Aviso, Card, PageHeader, Vacio } from "../../components/ui";
import useAutoRefresco from "../../hooks/useAutoRefresco";

const COLOR_MODULO = {
  Inventario: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  Ventas: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300",
  Pagos: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  Entregas: "bg-teal-100 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300",
  Documentos: "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300",
  Leads: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
};

const COLOR_ACCION = {
  Creó: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25",
  Modificó: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/25",
  "Cambió estado": "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25",
  Trasladó: "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-500/25",
  Subió: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/25",
  Canceló: "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/25",
  Eliminó: "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/25",
};

const PRESETS = [
  { id: "hoy", label: "Hoy", rango: () => ({ desde: hoyLimaIso(), hasta: hoyLimaIso() }) },
  { id: "ayer", label: "Ayer", rango: () => ({ desde: restarDiasLima(1), hasta: restarDiasLima(1) }) },
  { id: "7d", label: "Últimos 7 días", rango: () => ({ desde: restarDiasLima(6), hasta: hoyLimaIso() }) },
  { id: "30d", label: "Últimos 30 días", rango: () => ({ desde: restarDiasLima(29), hasta: hoyLimaIso() }) },
];

function ItemBitacora({ item }) {
  const [expandido, setExpandido] = useState(false);
  const cambios = Array.isArray(item.cambios) ? item.cambios : [];
  const visibles = expandido ? cambios : cambios.slice(0, 2);
  const inicial = String(item.nomusu || "S").trim().charAt(0).toUpperCase();

  return (
    <div className="group flex gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition hover:border-slate-300 dark:border-white/10 dark:bg-[#0f1830] dark:hover:border-white/20">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-marino/10 text-[13px] font-bold text-marino dark:bg-white/10 dark:text-white">
        {inicial}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13.5px] font-bold text-marino dark:text-white">
              {item.nomusu || "Sistema"}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
              {item.rolusu || "Sistema"}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${COLOR_MODULO[item.modulo] || "bg-slate-100 text-slate-700"}`}>
              {item.modulo}
            </span>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${COLOR_ACCION[item.accion] || "border-slate-200 bg-slate-50 text-slate-600"}`}>
              {item.accion}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="cifra text-[12px] font-medium text-slate-400">
              {formatearHoraLima(item.fecbit)}
            </span>
            {item.ruta_app && (
              <Link
                to={item.ruta_app}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11.5px] font-semibold text-marino transition hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/10"
              >
                Ver ficha →
              </Link>
            )}
          </div>
        </div>

        <p className="mt-1.5 text-[13.5px] leading-snug text-slate-700 dark:text-slate-200">
          {item.resumen}
        </p>

        {visibles.length > 0 && (
          <div className="mt-2.5 space-y-1.5 rounded-xl bg-slate-50/90 px-3 py-2 text-[12px] dark:bg-white/[0.03]">
            {visibles.map((c, idx) => (
              <div key={`${item.codbit}-c-${idx}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-semibold text-slate-500 dark:text-slate-400">{c.campo}:</span>
                {c.antes !== null && c.antes !== undefined && String(c.antes) !== "" ? (
                  <>
                    <span className="text-slate-400 line-through">{String(c.antes)}</span>
                    <span className="text-slate-400">→</span>
                    <span className="font-semibold text-marino dark:text-white">{String(c.despues ?? "—")}</span>
                  </>
                ) : (
                  <span className="font-semibold text-marino dark:text-white">{String(c.despues ?? "—")}</span>
                )}
              </div>
            ))}
            {cambios.length > 2 && (
              <button
                type="button"
                onClick={() => setExpandido((v) => !v)}
                className="text-[11.5px] font-semibold text-marino underline underline-offset-2 dark:text-sky-300"
              >
                {expandido ? "Ocultar detalle" : `Ver ${cambios.length - 2} cambio${cambios.length - 2 === 1 ? "" : "s"} más`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Bitacora() {
  const [preset, setPreset] = useState("7d");
  const [desde, setDesde] = useState(() => restarDiasLima(6));
  const [hasta, setHasta] = useState(() => hoyLimaIso());
  const [codusu, setCodusu] = useState("");
  const [modulo, setModulo] = useState("");
  const [texto, setTexto] = useState("");
  const [busqueda, setBusqueda] = useState("");

  const [usuarios, setUsuarios] = useState([]);
  const [items, setItems] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [faltaSql, setFaltaSql] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setBusqueda(texto.trim()), 280);
    return () => clearTimeout(t);
  }, [texto]);

  useEffect(() => {
    let vivo = true;
    listarUsuariosBitacora().then((u) => { if (vivo) setUsuarios(u); });
    return () => { vivo = false; };
  }, []);

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true);
    setError("");
    try {
      const r = await listarBitacora({ desde, hasta, codusu, modulo, q: busqueda, limit: 250 });
      setItems(r.items);
      setFaltaSql(r.faltaSql);
    } catch (er) {
      setError(mensajeError(er));
    } finally {
      if (!silencioso) setCargando(false);
    }
  }, [desde, hasta, codusu, modulo, busqueda]);

  useEffect(() => { cargar(false); }, [cargar]);
  useAutoRefresco(() => cargar(true), 30000, true);

  function aplicarPreset(p) {
    const r = p.rango();
    setPreset(p.id);
    setDesde(r.desde);
    setHasta(r.hasta);
  }

  // Resumen por usuario en el periodo filtrado
  const resumenUsuarios = useMemo(() => {
    const mapa = new Map();
    for (const it of items) {
      const key = it.codusu ? String(it.codusu) : `sys-${it.nomusu}`;
      const actual = mapa.get(key) || { codusu: it.codusu ? String(it.codusu) : "", nombre: it.nomusu || "Sistema", rol: it.rolusu || "", total: 0 };
      actual.total += 1;
      mapa.set(key, actual);
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  }, [items]);

  // Agrupación cronológica por día (hora Lima)
  const gruposDia = useMemo(() => {
    const mapa = new Map();
    for (const it of items) {
      const k = claveDiaLima(it.fecbit) || "sin-fecha";
      if (!mapa.has(k)) mapa.set(k, { key: k, titulo: formatearDiaLima(it.fecbit), filas: [] });
      mapa.get(k).filas.push(it);
    }
    return [...mapa.values()];
  }, [items]);

  const hayFiltros = Boolean(codusu || modulo || texto.trim());

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Bitácora de actividad"
        ayuda="Registro automático de todos los cambios realizados por el equipo durante sus jornadas (solo visible para Gerencia)."
      >
        <button type="button" className="btn btn-secondary !py-2" onClick={() => cargar(false)} disabled={cargando}>
          {cargando ? "Actualizando…" : "Actualizar"}
        </button>
      </PageHeader>

      {faltaSql && (
        <Aviso tipo="aviso">
          La tabla de bitácora aún no está activa en esta base de datos. Aplica la migración SQL de bitácora para comenzar a registrar cambios.
        </Aviso>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}

      {/* Resumen de la jornada */}
      <div className="grid gap-3 md:grid-cols-3">
        <Card className="!p-4">
          <p className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Acciones en el período</p>
          <p className="cifra mt-1 text-[26px] font-extrabold text-marino dark:text-white">{items.length}</p>
          <p className="text-[12px] text-slate-500">Se actualiza automáticamente cada 30 s</p>
        </Card>

        <Card className="!p-4 md:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11.5px] font-bold uppercase tracking-wide text-slate-400">Actividad por usuario</p>
            {codusu && (
              <button
                type="button"
                onClick={() => setCodusu("")}
                className="text-[11.5px] font-semibold text-marino underline dark:text-sky-300"
              >
                Ver todos
              </button>
            )}
          </div>
          {resumenUsuarios.length === 0 ? (
            <p className="mt-2 text-[13px] text-slate-400">Sin movimientos en este rango.</p>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {resumenUsuarios.map((u) => {
                const activo = codusu && u.codusu === codusu;
                return (
                  <button
                    key={`${u.codusu}-${u.nombre}`}
                    type="button"
                    disabled={!u.codusu}
                    onClick={() => u.codusu && setCodusu(activo ? "" : u.codusu)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${
                      activo
                        ? "border-marino bg-marino text-white dark:border-white dark:bg-white dark:text-marino"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-marino/40 dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-200"
                    }`}
                  >
                    <span>{u.nombre}</span>
                    {u.rol && <span className={`text-[11px] font-normal ${activo ? "opacity-80" : "text-slate-400"}`}>{u.rol}</span>}
                    <span className={`cifra rounded-full px-1.5 py-0.5 text-[11px] font-bold ${activo ? "bg-white/20" : "bg-marino/10 text-marino dark:bg-white/10 dark:text-white"}`}>
                      {u.total}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Filtros de jornada */}
      <Card className="space-y-3 !p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => aplicarPreset(p)}
                className={`rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition ${
                  preset === p.id
                    ? "bg-marino text-white dark:bg-white dark:text-marino"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <label className="flex items-center gap-1.5 text-slate-500">
              <span>Desde</span>
              <input
                type="date"
                className="field-input !w-auto !py-1.5 text-[12.5px]"
                value={desde}
                max={hasta || hoyLimaIso()}
                onChange={(e) => { setPreset("custom"); setDesde(e.target.value); }}
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-500">
              <span>Hasta</span>
              <input
                type="date"
                className="field-input !w-auto !py-1.5 text-[12.5px]"
                value={hasta}
                min={desde}
                max={hoyLimaIso()}
                onChange={(e) => { setPreset("custom"); setHasta(e.target.value); }}
              />
            </label>
          </div>
        </div>

        <div className="grid gap-2.5 md:grid-cols-12">
          <div className="md:col-span-5">
            <input
              type="search"
              className="field-input"
              placeholder="Buscar por motor, chasis, cliente, techo o detalle…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </div>
          <div className="md:col-span-4">
            <select
              className="field-input"
              value={codusu}
              onChange={(e) => setCodusu(e.target.value)}
            >
              <option value="">Todos los usuarios</option>
              {usuarios.map((u) => (
                <option key={u.codusu} value={String(u.codusu)}>
                  {u.nombre} ({u.rol}){u.activo ? "" : " · Inactivo"}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 md:col-span-3">
            <select
              className="field-input flex-1"
              value={modulo}
              onChange={(e) => setModulo(e.target.value)}
            >
              <option value="">Todos los módulos</option>
              {MODULOS_BITACORA.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            {hayFiltros && (
              <button
                type="button"
                onClick={() => { setCodusu(""); setModulo(""); setTexto(""); }}
                className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-[12.5px] font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Timeline agrupado por día */}
      {cargando && items.length === 0 ? (
        <p className="py-12 text-center text-[13.5px] text-slate-400">Cargando bitácora de actividad…</p>
      ) : items.length === 0 ? (
        <Vacio
          titulo="No hay actividad registrada en este rango"
          texto={hayFiltros ? "Prueba limpiar los filtros o ampliar las fechas." : "Cuando los vendedores o administración editen motos, ventas, pagos, entregas, documentos o leads aparecerán aquí al instante."}
        />
      ) : (
        <div className="space-y-6">
          {gruposDia.map((g) => (
            <section key={g.key} className="space-y-2.5">
              <div className="flex items-center gap-3">
                <h2 className="text-[13px] font-bold capitalize text-marino dark:text-white">
                  {g.titulo}
                </h2>
                <span className="cifra rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {g.filas.length}
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              </div>
              <div className="space-y-2">
                {g.filas.map((item) => (
                  <ItemBitacora key={item.codbit} item={item} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
