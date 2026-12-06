// Desplegable inteligente (Combobox) que abre al hacer clic y combina Leads registrados + Clientes anteriores
// Prioriza arriba los leads interesados en el mismo modelo de la moto elegida, filtra en vivo por nombre/celular/DNI,
// autocompleta los datos del comprador y expone detección de duplicados por celular.
import { useEffect, useMemo, useRef, useState } from "react";
import * as V from "../../servicios/ventaCentral";
import { mensajeError } from "../../lib/errores";

const digitos = (v) => String(v || "").replace(/\D/g, "");

export function detectarCoincidenciaCelular(celular, compradores) {
  const d = digitos(celular);
  if (d.length < 9 || !compradores) return null;
  const ult9 = d.slice(-9);
  const cliente = (compradores.clientes || []).find((c) => digitos(c.celular).slice(-9) === ult9);
  if (cliente) return cliente;
  const lead = (compradores.leads || []).find((l) => digitos(l.celular).slice(-9) === ult9);
  return lead || null;
}

export default function BuscarCompradorCombobox({
  codmodActual = "",
  seleccionado = null,
  disabled = false,
  onSeleccionar,
  onQuitar,
  onDatosCargados,
}) {
  const [data, setData] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [filtroTab, setFiltroTab] = useState("todos"); // todos | leads | clientes
  const [q, setQ] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    V.compradoresVentaApi()
      .then((res) => {
        if (!vivo) return;
        const limpio = {
          leads: Array.isArray(res?.leads) ? res.leads : [],
          clientes: Array.isArray(res?.clientes) ? res.clientes : [],
        };
        setData(limpio);
        setError("");
        onDatosCargados?.(limpio);
      })
      .catch((er) => { if (vivo) setError(mensajeError(er)); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!abierto) return undefined;
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setAbierto(false); };
    const onKey = (e) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [abierto]);

  const items = useMemo(() => {
    if (!data) return [];
    const leads = (data.leads || []).map((l) => ({
      ...l,
      _clave: `lead-${l.codlead}`,
      _mismoModelo: Boolean(codmodActual && l.codmod && String(l.codmod) === String(codmodActual)),
      _busq: `${l.nombre || ""} ${l.celular || ""} ${l.modeloInteres || ""} ${l.etapa || ""} ${l.cliente?.numeroDocumento || ""}`.toLowerCase(),
    }));
    // Ordenar leads: mismo modelo primero
    leads.sort((a, b) => Number(b._mismoModelo) - Number(a._mismoModelo));

    const clientes = (data.clientes || []).map((c) => ({
      ...c,
      _clave: `cli-${c.codcli}`,
      _mismoModelo: false,
      _busq: `${c.nombre || ""} ${c.celular || ""} ${c.numeroDocumento || ""} ${c.correo || ""}`.toLowerCase(),
    }));

    const base = filtroTab === "leads" ? leads : filtroTab === "clientes" ? clientes : [...leads, ...clientes];
    const term = q.trim().toLowerCase();
    if (!term) return base;
    return base.filter((it) => it._busq.includes(term));
  }, [data, filtroTab, q, codmodActual]);

  const nLeads = data?.leads?.length || 0;
  const nClientes = data?.clientes?.length || 0;
  const totalReg = nLeads + nClientes;

  if (seleccionado) {
    const esLead = seleccionado.tipo === "lead";
    return (
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-[13px] dark:border-emerald-500/30 dark:bg-emerald-500/10"
        data-desde-interesado={esLead ? seleccionado.codlead : undefined}
      >
        <div className="min-w-0">
          <p className="font-semibold text-emerald-900 dark:text-emerald-200">
            ✓ {esLead ? "Vinculado al lead:" : "Cliente existente:"} {seleccionado.nombre}
          </p>
          <p className="text-[11.5px] text-emerald-700/90 dark:text-emerald-300/80">
            {esLead
              ? "Al registrar esta venta, el lead pasará automáticamente a Convertido."
              : "Datos precargados desde tu historial de clientes."}
          </p>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => { onQuitar?.(); setQ(""); }}
            className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[12px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-transparent dark:text-emerald-200"
          >
            × Cambiar
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative" data-buscar-interesado>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="ven-combobox-comprador" className="field-label !mb-1">
          Traer desde Leads o Clientes {totalReg > 0 ? `(${totalReg} registrados)` : "(opcional)"}
        </label>
        <span className="text-[11.5px] text-slate-400">O llena directo abajo si es cliente nuevo</span>
      </div>

      <div className="relative">
        <input
          id="ven-combobox-comprador"
          type="text"
          className="field-input !pr-9"
          disabled={disabled}
          autoComplete="off"
          value={q}
          onFocus={() => setAbierto(true)}
          onClick={() => setAbierto(true)}
          onChange={(e) => { setQ(e.target.value); setAbierto(true); }}
          placeholder={cargando ? "Cargando leads y clientes…" : "Haz clic para ver la lista o escribe nombre, celular o DNI…"}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => setAbierto((o) => !o)}
          aria-label="Desplegar lista"
          className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-marino dark:hover:bg-white/10"
        >
          {abierto ? "▴" : "▾"}
        </button>
      </div>

      {error && <p className="mt-1 text-[11.5px] text-amber-700 dark:text-amber-300">No se pudo cargar la lista ({error}); puedes escribir los datos abajo.</p>}

      {abierto && !disabled && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/15 dark:bg-[#121c35]">
          {/* Pestañas */}
          <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/80 px-2.5 py-2 text-[12px] dark:border-white/10 dark:bg-white/[0.03]">
            {[
              ["todos", `Todos (${totalReg})`],
              ["leads", `Leads (${nLeads})`],
              ["clientes", `Clientes (${nClientes})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFiltroTab(id)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  filtroTab === id
                    ? "bg-marino text-white dark:bg-white dark:text-marino"
                    : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-white/10">
            {cargando ? (
              <p className="px-4 py-5 text-center text-[12.5px] text-slate-400">Cargando lista…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-5 text-center text-[12.5px] text-slate-400">
                {q ? "Sin coincidencias. Puedes llenar el formulario abajo como cliente nuevo." : "No hay registros todavía."}
              </p>
            ) : (
              items.slice(0, 40).map((it) => {
                const esLead = it.tipo === "lead";
                return (
                  <button
                    key={it._clave}
                    type="button"
                    onClick={() => { onSeleccionar?.(it); setAbierto(false); setQ(""); }}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-marino/[0.04] dark:hover:bg-white/[0.06]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          esLead
                            ? "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300"
                            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                        }`}>
                          {esLead ? "Lead" : "Cliente"}
                        </span>
                        <span className="truncate text-[13px] font-semibold text-marino dark:text-white">{it.nombre}</span>
                        {it._mismoModelo && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            Mismo modelo
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11.5px] text-slate-500 dark:text-slate-400">
                        {it.celular ? `Cel. ${it.celular}` : "Sin celular"}
                        {esLead && it.modeloInteres ? ` · ${it.modeloInteres}` : ""}
                        {esLead && it.etapa ? ` · ${it.etapa}` : ""}
                        {!esLead && it.numeroDocumento ? ` · ${it.tipoDocumento || "Doc."} ${it.numeroDocumento}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11.5px] font-semibold text-marino dark:text-sky-300">Elegir →</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
