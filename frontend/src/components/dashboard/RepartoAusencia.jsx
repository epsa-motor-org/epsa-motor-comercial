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
import { Aviso, Card, Modal, btnMini, useToast } from "../ui";
import { Pill } from "./Sprint2";
import { fechaCompleta } from "./Central";
import { ETIQUETA_ESTADO } from "./SeguimientoCentral";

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
    : `${activo ? (yo ? "Lo activaste" : "Lo activó") : (yo ? "Lo desactivaste" : "Lo desactivó")} ${autor} el ${fechaCompleta(estado.cambiadoEn)}.`;

  // La API publicada todavía no tiene el reparto (o la cuenta no tiene permiso): Leads sigue funcionando igual
  const fallo = modo?.error;
  if (!estado && fallo) {
    return (
      <Card className="mb-5" data-reparto-ausencia data-reparto-no-disponible>
        <h2 className="font-bold text-marino dark:text-white">Reparto automático por ausencia</h2>
        <div className="mt-2"><Aviso tipo={servicioNoDisponible(fallo) ? "aviso" : "error"}>{mensajeErrorReparto(fallo)} Mientras tanto, asigna los interesados nuevos con «Asignar».</Aviso></div>
      </Card>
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
    <Card className="mb-5" data-reparto-ausencia data-activo={estado ? (activo ? "si" : "no") : ""}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-marino dark:text-white">Reparto automático por ausencia</h2>
            {estado ? <Pill tono={activo ? "verde" : "gris"}>{activo ? "Activo" : "Apagado"}</Pill> : <span className="text-[12.5px] text-slate-400">Cargando…</span>}
          </div>
          <p className="mt-1 max-w-2xl text-[13.5px] text-slate-600 dark:text-slate-300">
            {activo
              ? "Los interesados nuevos sin responsable se asignan solos, por turnos, a los vendedores de la sede que eligió el cliente."
              : "Actívalo cuando no puedas asignar los interesados nuevos: el sistema los repartirá por turnos entre los vendedores de cada sede."}
          </p>
          {lineaCambio && <p className="mt-0.5 text-[12.5px] text-slate-400" data-reparto-cambio>{lineaCambio}</p>}
        </div>
        {estado && (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0">
            {activo && reintentables > 0 && (
              <button type="button" className="btn btn-secondary !py-2 text-[13.5px]" disabled={enviando} onClick={() => cambiar(true, { reintento: true })} data-reparto-reintentar>
                {enviando ? "Repartiendo…" : "Volver a repartir pendientes"}
              </button>
            )}
            <button type="button" className={`btn !py-2 text-[13.5px] ${activo ? "btn-secondary" : "btn-primary"}`} disabled={enviando} onClick={() => abrir(activo ? "desactivar" : "activar")} data-reparto-cambiar>
              {activo ? "Desactivar" : "Activar reparto"}
            </button>
          </div>
        )}
      </div>

      {resultado && (
        <div className="mt-3" data-reparto-resultado>
          <Aviso tipo={resultado.tipo}>
            <div className="flex items-start justify-between gap-3"><span>{resultado.texto}</span>
              <button type="button" className="shrink-0 text-[12.5px] font-semibold underline" onClick={() => setResultado(null)}>Entendido</button></div>
          </Aviso>
        </div>
      )}
      {error && !confirmar && <div className="mt-3" data-reparto-error><Aviso tipo="error">{error}</Aviso></div>}

      {/* Vendedores que participan en cada sede (solo lectura) */}
      <details className="mt-3 rounded-lg border border-slate-100 px-3 py-2 dark:border-white/10" data-reparto-vendedores>
        <summary className="cursor-pointer select-none text-[13px] font-semibold text-marino dark:text-white">
          Vendedores por sede{vendedores.data ? ` · ${habilitados} habilitado${habilitados === 1 ? "" : "s"}` : ""}
        </summary>
        {vendedores.error && !vendedores.data ? <p className="mt-2 text-[12.5px] text-acento">{mensajeErrorReparto(vendedores.error)}</p>
          : !vendedores.data ? <p className="mt-2 text-[12.5px] text-slate-400">Cargando…</p> : (
          <>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {grupos.map((g) => (
                <div key={g.codsed} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-white/5" data-sede-reparto={g.codsed}>
                  <p className="text-[13px] font-semibold text-marino dark:text-white">{g.nombre}</p>
                  {g.vendedores.length
                    ? <ol className="mt-0.5 text-[12.5px] text-slate-600 dark:text-slate-300">{g.vendedores.map((v, i) => <li key={v.codusu}>{i + 1}. {v.nombre}</li>)}</ol>
                    : <p className="mt-0.5 text-[12.5px] font-medium text-amber-700 dark:text-amber-300">Sin vendedores habilitados</p>}
                </div>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-slate-400">Los turnos siguen este orden dentro de cada sede. Qué vendedor atiende cada sede lo configura el equipo técnico.</p>
          </>
        )}
      </details>

      {pendientes?.error && !pendientes?.data && !servicioNoDisponible(pendientes.error) && (
        <p className="mt-3 text-[12.5px] text-acento" data-reparto-pendientes-error>No se pudo cargar la lista de pendientes: {mensajeErrorReparto(pendientes.error)}</p>
      )}

      {/* Interesados que el servidor no pudo asignar */}
      {items.length > 0 && (
        <div className="mt-4" data-reparto-pendientes>
          <p className="text-[13.5px] font-semibold text-marino dark:text-white">Pendientes de asignación ({items.length})</p>
          <p className="text-[12.5px] text-slate-500">El reparto no pudo asignarlos. Al asignarlos a mano salen de esta lista.</p>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-white/10">
            {visibles.map((p) => (
              <li key={p.codlea} className="flex flex-wrap items-center justify-between gap-2 py-2.5" data-pendiente={p.codlea} data-motivo={p.motivo}>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-marino dark:text-white">{p.nomlea} <span className="font-normal text-slate-400">· N° {p.codlea}</span></p>
                  <p className="text-[12.5px] text-slate-500">{p.tellea || "Sin celular"} · {p.nomsed || "Sin sede"}{p.actualizadoEn ? ` · desde ${fechaCompleta(p.actualizadoEn)}` : ""}{p.estado && p.estado !== "Nuevo" ? ` · ${ETIQUETA_ESTADO[p.estado] || p.estado}` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span title={ayudaMotivo(p.motivo)}><Pill tono="ambar">{textoMotivo(p.motivo)}</Pill></span>
                  <button type="button" className={btnMini} onClick={() => onAsignar?.(p)} data-asignar-pendiente>Asignar</button>
                </div>
              </li>
            ))}
          </ul>
          {items.length > VISIBLES && (
            <button type="button" className="mt-1 text-[13px] font-semibold text-acento hover:underline" onClick={() => setVerTodos((v) => !v)}>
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
    </Card>
  );
}
