// HU-035 · Reparto automático de interesados durante la ausencia de la administradora (en Leads)
// Solo lo ven Gerente y Administradora. Muestra si el reparto está activo, quién lo cambió y cuándo; permite
// activarlo o desactivarlo con una confirmación que explica qué pasará; lista los vendedores habilitados de cada
// sede (solo lectura: el padrón lo configura el equipo técnico) y los interesados que el servidor no pudo asignar,
// con su motivo y el botón para asignarlos a mano (HU-015). Las reglas viven en el servidor (PR #84).
import { useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useApp } from "../../store/appStore.jsx";
import { RESUMEN_DESACTIVADO, ayudaMotivo, esperanReparto, mensajeErrorReparto, resumenReparto, servicioNoDisponible, textoMotivo, vendedoresPorSede } from "../../lib/reparto";
import { cambiarModoRepartoApi, modoRepartoApi, vendedoresRepartoApi } from "../../servicios/reparto";
import { sinRespuesta, useConsultaCentral } from "../../servicios/central";
import { Aviso, AyudaTooltip, Modal, btnMini, useToast } from "../ui";
import { Pill } from "./Sprint2";
import { fechaCompleta } from "./Central";
import { ETIQUETA_ESTADO } from "./SeguimientoCentral";
import { AvatarIniciales, IcoAlertaCirculo, IcoChevron, IcoRayo, IcoRefrescar, IcoSedes, IcoUsuarioMas } from "./LeadsVisuales";

const VISIBLES = 5;
const lista = (nombres) => (nombres.length <= 1 ? nombres.join("") : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`);

export default function RepartoAusencia({ modo, pendientes, leads = [], responsables, onAsignar, onCambio }) {
  const { user } = useAuth();
  const { sedes = [] } = useApp();
  const toast = useToast();
  const vendedores = useConsultaCentral(() => vendedoresRepartoApi(), [], { clave: "reparto-vendedores", intervalo: 60000 });
  const [confirmar, setConfirmar] = useState(null); // "activar" | "desactivar"
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [verTodos, setVerTodos] = useState(false);
  const [verSedes, setVerSedes] = useState(false);
  // Estado que devolvió el último cambio: se muestra al instante hasta que llegue la siguiente consulta
  const [ultimo, setUltimo] = useState(null);

  const consultado = modo?.data || null;
  const estado = ultimo && (!consultado || Date.parse(modo?.actualizado || 0) < ultimo.t) ? ultimo.estado : consultado;
  const activo = estado?.activo === true;
  const grupos = useMemo(() => vendedoresPorSede(vendedores.data || [], sedes), [vendedores.data, sedes]);
  const habilitados = grupos.reduce((n, g) => n + g.vendedores.length, 0);
  const sedesVacias = grupos.filter((g) => !g.vendedores.length).map((g) => g.nombre);
  const items = pendientes?.data?.items || [];
  const reintentables = items.filter((p) => p.estado === "Nuevo").length;
  const enEspera = esperanReparto(leads).length;

  // Quién hizo el último cambio (la API devuelve su número de usuario)
  const yo = estado?.cambiadoPor && String(user?.codusu) === estado.cambiadoPor;
  const autor = estado?.cambiadoPor ? (yo ? "tú" : responsables?.find((r) => r.codusu === estado.cambiadoPor)?.nombre || "otro usuario") : "";
  const lineaCambio = !estado ? "" : !estado.cambiadoEn ? "Nunca se ha activado."
    : `${activo ? (yo ? "Activado por ti" : `Activado por ${autor}`) : (yo ? "Desactivado por ti" : `Desactivado por ${autor}`)} · ${fechaCompleta(estado.cambiadoEn)}`;

  const textoAyuda = activo
    ? "Los interesados nuevos sin responsable se asignan solos, por turnos, a los vendedores habilitados de la sede que eligió el cliente."
    : "Actívalo cuando no puedas asignar interesados nuevos: el sistema los repartirá por turnos entre los vendedores habilitados de cada sede.";

  // La API publicada todavía no tiene el reparto (o la cuenta no tiene permiso): Leads sigue funcionando igual
  const fallo = modo?.error;
  if (!estado && fallo) {
    return (
      <div className="mb-4 rounded-xl2 border border-slate-200/80 bg-white px-4 py-3 shadow-card dark:border-white/10 dark:bg-[#121a2b]" data-reparto-ausencia data-reparto-no-disponible>
        <div className="flex items-center gap-2">
          <IcoRayo className="h-4 w-4 text-slate-400" />
          <h2 className="text-[13.5px] font-bold text-marino dark:text-white">Reparto automático por ausencia</h2>
        </div>
        <div className="mt-2"><Aviso tipo={servicioNoDisponible(fallo) ? "aviso" : "error"}>{mensajeErrorReparto(fallo)} Mientras tanto, asigna los interesados nuevos con «Asignar».</Aviso></div>
      </div>
    );
  }

  function abrir(accion) {
    setError(""); setResultado(null); setConfirmar(accion);
    modo?.refrescar(true); vendedores.refrescar(true);
  }

  async function cambiar(quiero, { reintento = false } = {}) {
    if (enviando) return;
    setEnviando(true); setError(""); setResultado(null);
    try {
      const r = await cambiarModoRepartoApi(quiero);
      setUltimo({ estado: { activo: r.activo, cambiadoPor: r.cambiadoPor, cambiadoEn: r.cambiadoEn }, t: Date.now() });
      setResultado(quiero ? resumenReparto(r, { reintento }) : RESUMEN_DESACTIVADO);
      toast(quiero ? (reintento ? "Se volvió a intentar el reparto" : "Reparto automático activado") : "Reparto automático desactivado");
      setConfirmar(null);
    } catch (e) {
      if (sinRespuesta(e)) {
        // Sin respuesta: puede que el cambio sí se haya guardado. Se consulta el estado antes de decir nada.
        const actual = await modoRepartoApi().catch(() => null);
        if (actual) setUltimo({ estado: actual, t: Date.now() });
        if (actual && actual.activo === quiero) {
          setResultado(quiero ? { tipo: "aviso", texto: "El reparto quedó activado, pero no se pudo leer su resultado. Revisa la lista de interesados y los pendientes." } : RESUMEN_DESACTIVADO);
          setConfirmar(null);
        } else setError("No se pudo confirmar el cambio por un problema de conexión. Revisa tu internet y vuelve a intentarlo.");
      } else setError(mensajeErrorReparto(e));
    } finally {
      setEnviando(false);
      onCambio?.();
    }
  }

  // Mientras la ventana estaba abierta, otra persona ya hizo el mismo cambio
  const yaHecho = Boolean(confirmar && estado && !enviando && (confirmar === "activar") === activo);
  const visibles = verTodos ? items : items.slice(0, VISIBLES);

  return (
    <section
      className={`mb-4 rounded-xl2 border px-4 py-3 shadow-card transition ${
        activo
          ? "border-emerald-200/90 bg-gradient-to-r from-emerald-50/60 via-white to-white dark:border-emerald-500/25 dark:from-emerald-500/[0.08] dark:via-[#121a2b] dark:to-[#121a2b]"
          : "border-slate-200/80 bg-white dark:border-white/10 dark:bg-[#121a2b]"
      }`}
      data-reparto-ausencia
      data-activo={estado ? (activo ? "si" : "no") : ""}
    >
      {/* Barra ejecutiva compacta en 1 sola línea (apilada limpiamente en móvil) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
              activo
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                : "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300"
            }`}
            aria-hidden="true"
          >
            <IcoRayo className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[14px] font-bold text-marino dark:text-white">Reparto automático por ausencia</h2>
              {estado ? (
                <Pill tono={activo ? "verde" : "gris"}>
                  <span className={`h-1.5 w-1.5 rounded-full ${activo ? "bg-emerald-500" : "bg-slate-400"}`} aria-hidden="true" />
                  {activo ? "Activo" : "Apagado"}
                </Pill>
              ) : (
                <span className="text-[12px] text-slate-400">Cargando…</span>
              )}
              <AyudaTooltip texto={textoAyuda} etiqueta="Cómo funciona el reparto automático" />
            </div>
            {lineaCambio && (
              <p className="mt-0.5 truncate text-[12px] text-slate-500 dark:text-slate-400" data-reparto-cambio>
                {lineaCambio}
              </p>
            )}
          </div>
        </div>

        {/* Controles compactos */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setVerSedes((v) => !v)}
            aria-expanded={verSedes}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold transition ${
              verSedes
                ? "border-marino/35 bg-marino-50/70 text-marino dark:border-white/25 dark:bg-white/10 dark:text-white"
                : "border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:text-marino dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-300"
            }`}
          >
            <IcoSedes className="h-3.5 w-3.5 opacity-80" />
            <span>
              Vendedores{vendedores.data ? ` (${habilitados})` : ""}
            </span>
            <IcoChevron className={`h-3.5 w-3.5 opacity-60 transition-transform ${verSedes ? "rotate-180" : ""}`} />
          </button>

          {estado && activo && reintentables > 0 && (
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-[12px] font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
              disabled={enviando}
              onClick={() => cambiar(true, { reintento: true })}
              data-reparto-reintentar
            >
              <IcoRefrescar className={`h-3.5 w-3.5 ${enviando ? "animate-spin" : ""}`} />
              <span>{enviando ? "Repartiendo…" : `Repartir pendientes (${reintentables})`}</span>
            </button>
          )}

          {estado && (
            <button
              type="button"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold transition disabled:opacity-50 ${
                activo
                  ? "border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-white/15 dark:bg-white/[0.04] dark:text-white"
                  : "bg-marino-700 text-white hover:bg-marino dark:bg-white dark:text-marino"
              }`}
              disabled={enviando}
              onClick={() => abrir(activo ? "desactivar" : "activar")}
              data-reparto-cambiar
            >
              {activo ? "Desactivar" : "Activar"}
            </button>
          )}
        </div>
      </div>

      {resultado && (
        <div className="mt-3" data-reparto-resultado>
          <Aviso tipo={resultado.tipo}>
            <div className="flex items-start justify-between gap-3">
              <span>{resultado.texto}</span>
              <button type="button" className="shrink-0 text-[12.5px] font-semibold underline" onClick={() => setResultado(null)}>Entendido</button>
            </div>
          </Aviso>
        </div>
      )}
      {error && !confirmar && <div className="mt-3" data-reparto-error><Aviso tipo="error">{error}</Aviso></div>}

      {/* Panel desplegable de vendedores por sede (solo lectura, oculto por defecto) */}
      {verSedes && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-white/10" data-reparto-vendedores>
          {vendedores.error && !vendedores.data ? (
            <p className="text-[12.5px] text-acento">{mensajeErrorReparto(vendedores.error)}</p>
          ) : !vendedores.data ? (
            <p className="text-[12.5px] text-slate-400">Cargando vendedores…</p>
          ) : (
            <>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {grupos.map((g) => (
                  <div key={g.codsed} className="rounded-xl border border-slate-100 bg-slate-50/75 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.03]" data-sede-reparto={g.codsed}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-marino dark:text-white">
                        <IcoSedes className="h-3.5 w-3.5 text-marino/60 dark:text-white/60" />
                        {g.nombre}
                      </p>
                      <span className="cifra rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-slate-300 dark:ring-white/10">
                        {g.vendedores.length}
                      </span>
                    </div>
                    {g.vendedores.length ? (
                      <ol className="mt-2 space-y-1.5">
                        {g.vendedores.map((v, i) => (
                          <li key={v.codusu} className="flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-200">
                            <span className="cifra grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-marino/10 text-[10.5px] font-bold text-marino dark:bg-white/15 dark:text-white">
                              {i + 1}
                            </span>
                            <AvatarIniciales nombre={v.nombre} tamano="sm" />
                            <span className="truncate font-medium">{v.nombre}</span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="mt-1.5 text-[12px] font-medium text-amber-700 dark:text-amber-300">Sin vendedores habilitados</p>
                    )}
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11.5px] text-slate-400">Los turnos siguen este orden dentro de cada sede. La asignación de sedes la configura el equipo técnico.</p>
            </>
          )}
        </div>
      )}

      {pendientes?.error && !pendientes?.data && !servicioNoDisponible(pendientes.error) && (
        <p className="mt-2.5 text-[12px] text-acento" data-reparto-pendientes-error>No se pudo cargar la lista de pendientes: {mensajeErrorReparto(pendientes.error)}</p>
      )}

      {/* Interesados que el servidor no pudo asignar (solo aparece si existen) */}
      {items.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 dark:border-amber-500/25 dark:bg-amber-500/[0.08]" data-reparto-pendientes>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <IcoAlertaCirculo className="h-4 w-4 text-amber-600 dark:text-amber-300" />
              <p className="text-[13px] font-bold text-amber-900 dark:text-amber-100">
                Pendientes de asignación manual ({items.length})
              </p>
            </div>
            <span className="text-[11.5px] text-amber-800/80 dark:text-amber-200/80">
              Al asignarlos salen de esta lista
            </span>
          </div>
          <ul className="mt-2 divide-y divide-amber-200/50 dark:divide-amber-500/15">
            {visibles.map((p) => (
              <li key={p.codlea} className="flex flex-wrap items-center justify-between gap-2 py-2" data-pendiente={p.codlea} data-motivo={p.motivo}>
                <div className="flex min-w-0 items-center gap-2.5">
                  <AvatarIniciales nombre={p.nomlea} tamano="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-marino dark:text-white">
                      {p.nomlea} <span className="cifra font-normal text-slate-400">#{p.codlea}</span>
                    </p>
                    <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-300">
                      {p.tellea || "Sin celular"} · {p.nomsed || "Sin sede"}
                      {p.actualizadoEn ? ` · ${fechaCompleta(p.actualizadoEn)}` : ""}
                      {p.estado && p.estado !== "Nuevo" ? ` · ${ETIQUETA_ESTADO[p.estado] || p.estado}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span title={ayudaMotivo(p.motivo)}><Pill tono="ambar">{textoMotivo(p.motivo)}</Pill></span>
                  <button type="button" className={btnMini} onClick={() => onAsignar?.(p)} data-asignar-pendiente>
                    <IcoUsuarioMas className="h-3.5 w-3.5" />
                    Asignar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {items.length > VISIBLES && (
            <button type="button" className="mt-1 text-[12.5px] font-semibold text-acento hover:underline" onClick={() => setVerTodos((v) => !v)}>
              {verTodos ? "Ver menos" : `Ver los ${items.length}`}
            </button>
          )}
        </div>
      )}

      {/* Confirmación: explica qué pasará antes de cambiar */}
      <Modal abierto={Boolean(confirmar)} onClose={() => !enviando && setConfirmar(null)} titulo={confirmar === "activar" ? "¿Activar el reparto automático?" : "¿Desactivar el reparto automático?"}
        ancho="max-w-lg" sinAvisoCambios confirmarGuardar={false}
        pie={yaHecho
          ? <button type="button" className="btn btn-primary !py-2" onClick={() => setConfirmar(null)}>Entendido</button>
          : <>
            <button type="button" className="btn btn-secondary !py-2" disabled={enviando} onClick={() => setConfirmar(null)}>Cancelar</button>
            <button type="button" className="btn btn-primary !py-2" disabled={enviando} onClick={() => cambiar(confirmar === "activar")} data-reparto-confirmar>
              {enviando ? (confirmar === "activar" ? "Activando…" : "Desactivando…") : confirmar === "activar" ? "Activar reparto" : "Desactivar"}
            </button>
          </>}>
        <div className="space-y-3 text-[14px] text-slate-600 dark:text-slate-300" data-reparto-confirmacion={confirmar || ""}>
          {yaHecho ? (
            <Aviso tipo="info">{autor && autor !== "tú" ? `Mientras revisabas, ${autor} ya lo ${activo ? "activó" : "desactivó"}.` : `Mientras revisabas, el reparto ya quedó ${activo ? "activado" : "desactivado"}.`} No hace falta hacer nada más.</Aviso>
          ) : confirmar === "activar" ? (
            <>
              <p>Mientras esté activo, cada interesado nuevo sin responsable se asigna solo a un vendedor de la sede que eligió el cliente, por turnos.</p>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px]">
                <li data-reparto-en-espera={enEspera}>{enEspera ? `Ahora hay ${enEspera === 1 ? "1 interesado nuevo" : `${enEspera} interesados nuevos`} sin responsable: se repartirán al activar.` : "Ahora no hay interesados nuevos sin responsable."}</li>
                <li>Los interesados que ya tienen responsable no cambian.</li>
                <li>Si una sede no tiene vendedor habilitado, sus interesados no se envían a otra sede: quedan pendientes aquí para que los asignes.</li>
                <li>Cerrar sesión no lo apaga: se desactiva solo con el botón «Desactivar».</li>
              </ul>
              {vendedores.data && habilitados === 0 && <Aviso tipo="aviso">Todavía no hay vendedores habilitados en ninguna sede: si lo activas, todos los interesados nuevos quedarán pendientes.</Aviso>}
              {vendedores.data && habilitados > 0 && sedesVacias.length > 0 && <Aviso tipo="aviso">{lista(sedesVacias)} {sedesVacias.length === 1 ? "no tiene" : "no tienen"} vendedores habilitados: sus interesados quedarán pendientes.</Aviso>}
            </>
          ) : (
            <>
              <p>Los interesados ya asignados conservan su responsable, su etapa y su historial.</p>
              <p>Desde ahora, los interesados nuevos vuelven a quedar «Sin responsable» hasta que alguien los asigne.{items.length === 1 ? " El pendiente sigue en la lista para asignarlo a mano." : items.length > 1 ? ` Los ${items.length} pendientes siguen en la lista para asignarlos a mano.` : ""}</p>
            </>
          )}
          {error && <Aviso tipo="error">{error}</Aviso>}
        </div>
      </Modal>
    </section>
  );
}
