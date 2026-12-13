// Selector visual moderno en 1 clic para elegir la moto a vender (usado en "Motos vendidas" y "Ventas a clientes")
// Muestra foto real de cada unidad, precio, color, ubicación, techo (tipo/marca/color), equipamiento,
// últimos dígitos de chasis/motor resaltados y filtros rápidos (estado, modelo, ubicación, color y techo).
import { useEffect, useMemo, useState } from "react";
import { inventarioApi } from "../../servicios/central";
import { techoDe, ubicacionDe } from "../../servicios/inventarioCentral";
import { fotosVisiblesUnidad, listarFotosUnidades } from "../../servicios/fotosUnidad";
import * as S from "../../servicios/separacionCentral";
import * as V from "../../servicios/ventaCentral";
import { mensajeError } from "../../lib/errores";
import { Aviso, Modal } from "../ui";
import { ColorUnidad } from "./Central";

const soles = (v) =>
  v !== null && v !== undefined && Number.isFinite(Number(v))
    ? `S/ ${Number(v).toLocaleString("es-PE", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
    : "Sin precio";

function SerieResaltada({ etiqueta, valor }) {
  const txt = String(valor || "");
  if (!txt) return null;
  const corte = Math.max(0, txt.length - 5);
  return (
    <span className="inline-flex items-baseline gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
      <span className="font-sans text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{etiqueta}</span>
      <span>
        {txt.slice(0, corte)}
        <strong className="font-bold text-marino dark:text-sky-200">{txt.slice(corte)}</strong>
      </span>
    </span>
  );
}

function resumenTecho(u) {
  const t = techoDe(u.preparacion);
  const tipo = t?.config || "Sin techo";
  const partes = [tipo];
  if (u.marcaTecho && !/^sin /i.test(tipo)) partes.push(u.marcaTecho);
  if (u.colorTecho && !/^sin /i.test(tipo)) partes.push(u.colorTecho);
  return { tipo, texto: partes.join(" · "), sinTecho: /^sin techo$/i.test(tipo) };
}

function chipsEquip(u) {
  const list = [];
  if (u.tamanoAro) list.push(`Aro ${u.tamanoAro}`);
  if (u.tipoAro) list.push(u.tipoAro);
  if (u.equipamiento?.camaraRetroceso) list.push("Cámara");
  if (u.equipamiento?.pantallaAndroid) list.push("Android");
  else if (u.equipamiento?.autoradio) list.push("Autoradio");
  if (u.equipamiento?.consola) list.push("Consola");
  return list;
}

export default function ElegirMotoVentaModal({ onClose, onElegir }) {
  const [unidades, setUnidades] = useState(null);
  const [fotosMapa, setFotosMapa] = useState({});
  const [error, setError] = useState(null);

  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState("todas"); // todas | Libre | Separada
  const [modelo, setModelo] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [color, setColor] = useState("");
  const [techo, setTecho] = useState("");

  const cargar = () => {
    setError(null);
    inventarioApi()
      .then(({ unidades: u }) => {
        setUnidades(u || []);
        const ids = (u || []).filter(V.sePuedeVender).map((x) => x.coduni);
        if (ids.length) {
          listarFotosUnidades(ids).then(({ mapa }) => setFotosMapa(mapa || {})).catch(() => {});
        }
      })
      .catch(setError);
  };

  useEffect(() => { cargar(); }, []);

  const vendibles = useMemo(() => {
    return (unidades || []).filter(V.sePuedeVender).map((u) => {
      const ub = ubicacionDe(u).texto || "Sin ubicación";
      const tc = resumenTecho(u);
      return { ...u, _ubicacion: ub, _techo: tc, _equip: chipsEquip(u) };
    });
  }, [unidades]);

  const conteos = useMemo(() => {
    let libres = 0;
    let separadas = 0;
    for (const u of vendibles) {
      if (u.comercial === "Separada") separadas += 1;
      else libres += 1;
    }
    return { total: vendibles.length, libres, separadas };
  }, [vendibles]);

  const opciones = useMemo(() => {
    const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    return {
      modelos: uniq(vendibles.map((u) => u.nommod)),
      ubicaciones: uniq(vendibles.map((u) => u._ubicacion)),
      colores: uniq(vendibles.map((u) => u.coluni)),
      techos: uniq(vendibles.map((u) => u._techo.tipo)),
    };
  }, [vendibles]);

  const filtradas = useMemo(() => {
    const q = S.limpio(texto).toLowerCase();
    return vendibles.filter((u) => {
      if (estado !== "todas" && u.comercial !== estado) return false;
      if (modelo && u.nommod !== modelo) return false;
      if (ubicacion && u._ubicacion !== ubicacion) return false;
      if (color && u.coluni !== color) return false;
      if (techo && u._techo.tipo !== techo) return false;
      if (q) {
        const bolsa = `${u.nummotuni} ${u.chauni} ${u.nommod} ${u.coluni} ${u._ubicacion} ${u._techo.texto} ${u.sku || ""}`.toLowerCase();
        if (!bolsa.includes(q)) return false;
      }
      return true;
    });
  }, [vendibles, texto, estado, modelo, ubicacion, color, techo]);

  const hayFiltros = Boolean(texto || estado !== "todas" || modelo || ubicacion || color || techo);
  const limpiar = () => {
    setTexto("");
    setEstado("todas");
    setModelo("");
    setUbicacion("");
    setColor("");
    setTecho("");
  };

  return (
    <Modal
      abierto
      onClose={onClose}
      titulo="Registrar venta · Elige la moto"
      ancho="max-w-5xl"
      sinAvisoCambios
      confirmarGuardar={false}
      pie={
        <div className="flex w-full items-center justify-between gap-3">
          <p className="text-[12px] text-slate-500 dark:text-slate-400">
            {unidades
              ? `Mostrando ${filtradas.length} de ${vendibles.length} moto${vendibles.length === 1 ? "" : "s"} disponible${vendibles.length === 1 ? "" : "s"} · Haz clic en una moto para continuar`
              : "Cargando inventario…"}
          </p>
          <button type="button" className="btn btn-secondary !py-2" onClick={onClose}>Cerrar</button>
        </div>
      }
    >
      <div className="space-y-4" data-elegir-moto-venta>
        {/* Indicador de pasos */}
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[12.5px] dark:bg-white/[0.04]">
          <span className="inline-flex items-center gap-2 font-bold text-marino dark:text-white">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-marino text-[11px] font-bold text-white dark:bg-white dark:text-marino">1</span>
            Elige la moto
          </span>
          <span className="h-px flex-1 bg-slate-200 dark:bg-white/15" />
          <span className="inline-flex items-center gap-2 font-medium text-slate-400">
            <span className="grid h-5 w-5 place-items-center rounded-full border border-slate-300 text-[11px] font-semibold dark:border-white/20">2</span>
            Datos del cliente y pago
          </span>
        </div>

        {/* Buscador y filtros rápidos */}
        <div className="space-y-2.5">
          <div className="relative">
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </svg>
            <input
              id="ven-buscar-moto"
              autoFocus
              className="field-input !pl-10 !pr-9"
              value={texto}
              maxLength={100}
              autoComplete="off"
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Busca por últimos dígitos de chasis o motor, modelo, color, techo o sede…"
            />
            {texto && (
              <button
                type="button"
                onClick={() => setTexto("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Tabs de estado */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[12px] dark:border-white/10 dark:bg-white/[0.03]">
              {[
                ["todas", `Todas (${conteos.total})`],
                ["Libre", `Libres (${conteos.libres})`],
                ["Separada", `Separadas (${conteos.separadas})`],
              ].map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setEstado(id)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    estado === id
                      ? "bg-marino text-white shadow-sm dark:bg-white dark:text-marino"
                      : "text-slate-600 hover:text-marino dark:text-slate-300"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <select
              aria-label="Filtrar por modelo"
              value={modelo}
              onChange={(e) => setModelo(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-slate-700 focus:border-marino focus:outline-none dark:border-white/15 dark:bg-[#121c35] dark:text-slate-200"
            >
              <option value="">Modelo: Todos</option>
              {opciones.modelos.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>

            <select
              aria-label="Filtrar por ubicación"
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-slate-700 focus:border-marino focus:outline-none dark:border-white/15 dark:bg-[#121c35] dark:text-slate-200"
            >
              <option value="">Ubicación: Todas</option>
              {opciones.ubicaciones.map((ub) => <option key={ub} value={ub}>{ub}</option>)}
            </select>

            <select
              aria-label="Filtrar por color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-slate-700 focus:border-marino focus:outline-none dark:border-white/15 dark:bg-[#121c35] dark:text-slate-200"
            >
              <option value="">Color: Todos</option>
              {opciones.colores.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>

            <select
              aria-label="Filtrar por techo"
              value={techo}
              onChange={(e) => setTecho(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-slate-700 focus:border-marino focus:outline-none dark:border-white/15 dark:bg-[#121c35] dark:text-slate-200"
            >
              <option value="">Techo: Todos</option>
              {opciones.techos.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>

            {hayFiltros && (
              <button
                type="button"
                onClick={limpiar}
                className="ml-auto rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-acento hover:bg-red-50 dark:hover:bg-red-500/10"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </div>

        {/* Estados de carga / error */}
        {error && (
          <Aviso tipo="error">
            No se pudo cargar el inventario: {mensajeError(error)}{" "}
            <button type="button" className="font-semibold underline" onClick={cargar}>Reintentar</button>
          </Aviso>
        )}
        {!unidades && !error && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-slate-100/70 dark:border-white/10 dark:bg-white/5" />
            ))}
          </div>
        )}

        {/* Grilla visual de motos */}
        {unidades && (filtradas.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center dark:border-white/15" data-sin-motos>
            <p className="text-[14px] font-semibold text-marino dark:text-white">
              {vendibles.length ? "Ninguna moto coincide con esos filtros" : "No hay motos libres o separadas para vender"}
            </p>
            {hayFiltros && (
              <button type="button" onClick={limpiar} className="mt-2 text-[13px] font-semibold text-marino underline dark:text-sky-300">
                Ver todas las motos disponibles ({vendibles.length})
              </button>
            )}
          </div>
        ) : (
          <div className="grid max-h-[54vh] grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2">
            {filtradas.slice(0, 60).map((u) => {
              const fotoObj = fotosVisiblesUnidad(u, fotosMapa[String(u.coduni)])[0] || null;
              const esFotoDefecto = Boolean(fotoObj?.esDefecto);
              const separada = u.comercial === "Separada";
              return (
                <button
                  key={u.coduni}
                  type="button"
                  data-moto-venta={u.coduni}
                  onClick={() => onElegir(u)}
                  className="group flex w-full items-stretch gap-3 rounded-2xl border border-slate-200/90 bg-white p-3 text-left transition hover:border-marino hover:bg-marino/[0.02] hover:shadow-md focus:border-marino focus:outline-none dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-sky-300/60 dark:hover:bg-white/[0.05]"
                >
                  {/* Foto real o imagen por defecto de Crossland Ancón */}
                  <div className={`relative h-24 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10 ${esFotoDefecto ? "bg-white" : "bg-slate-100 dark:bg-white/5"}`}>
                    {fotoObj ? (
                      <img
                        src={fotoObj.urlimguni}
                        alt={esFotoDefecto ? "Vehículo en caja · Crossland Ancón" : u.nommod}
                        className={`h-full w-full transition duration-300 group-hover:scale-105 ${esFotoDefecto ? "bg-white object-contain p-1.5" : "object-cover"}`}
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1 text-slate-400">
                        <svg viewBox="0 0 24 24" className="h-6 w-6 opacity-60" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                          <path d="M3 14l2-5h9l4 3h3v4H3Zm4 4a2 2 0 1 0 0-4m10 4a2 2 0 1 0 0-4" />
                        </svg>
                        <span className="text-[10px]">Sin foto</span>
                      </div>
                    )}
                    {(u.anioFabricacion || u.anioModelo) && (
                      <span className="absolute bottom-1 left-1 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                        {u.anioModelo || u.anioFabricacion}
                      </span>
                    )}
                  </div>

                  {/* Información clave */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-[14px] font-bold text-marino dark:text-white">{u.nommod}</p>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                          separada
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                            : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                        }`}>
                          {separada ? "Separada" : "Libre"}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px]">
                        <span className="cifra font-extrabold text-marino dark:text-sky-200">{soles(u.precio)}</span>
                        <ColorUnidad color={u.coluni} />
                        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" /><circle cx="12" cy="11" r="2" />
                          </svg>
                          <span className="truncate max-w-[140px]">{u._ubicacion}</span>
                        </span>
                      </div>

                      {/* Techo y equipamiento */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <span className={`inline-block max-w-full truncate rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          u._techo.sinTecho
                            ? "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400"
                            : "bg-sky-50 text-marino dark:bg-sky-400/15 dark:text-sky-200"
                        }`}>
                          {u._techo.texto}
                        </span>
                        {u._equip.slice(0, 3).map((e) => (
                          <span key={e} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                            {e}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Series + CTA 1 clic */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 dark:border-white/10">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <SerieResaltada etiqueta="Chasis" valor={u.chauni} />
                        <SerieResaltada etiqueta="Motor" valor={u.nummotuni} />
                      </div>
                      <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-bold text-marino opacity-85 transition group-hover:translate-x-0.5 group-hover:opacity-100 dark:text-sky-300">
                        Vender →
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ))}
        {filtradas.length > 60 && (
          <p className="text-center text-[12px] text-slate-400">
            Se muestran las primeras 60 de {filtradas.length}. Usa los filtros o escribe los últimos dígitos del chasis para afinar.
          </p>
        )}
      </div>
    </Modal>
  );
}
