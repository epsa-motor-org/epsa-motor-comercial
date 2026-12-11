// HU-004 · Ficha de la unidad (base central) · HU-001, HU-003, HU-005, HU-006, HU-021, HU-022, HU-033
// Vista limpia por pestañas: Resumen y fotos · Preparación y techo · Movimientos · Operación · Documentos · Historial (HU-020)
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Link } from "../../components/dashboard/LinkPanel";
import { useAuth } from "../../context/AuthContext";
import { MAX_DETALLE_TECHO, TIPOS_TECHO } from "../../data/mockData";
import * as api from "../../lib/api";
import { mensajeError } from "../../lib/errores";
import { unidadCentralApi, useConsultaCentral } from "../../servicios/central";
import { etapaConEntrega, preparacionDe, techoDe, ubicacionDe } from "../../servicios/inventarioCentral";
import { listarFotosUnidad } from "../../servicios/fotosUnidad";
import { listarDocumentosUnidad } from "../../servicios/documentosUnidad";
import { Aviso, Campo, Card, PageHeader, useConfirm, useToast } from "../../components/ui";
import { AvisoConexion, BarraActualizacion, ColorUnidad, PillComercial, PillPreparacion, capital } from "../../components/dashboard/Central";
import MovimientosUnidad from "../../components/dashboard/MovimientosUnidad";
import { PreparacionUnidadCard } from "../../components/dashboard/PreparacionUnidad";
import SepararMotoCentral, { SeparacionActivaCard } from "../../components/dashboard/SepararCentral";
import { sePuedeSeparar } from "../../servicios/separacionCentral";
import VenderMotoCentral, { VentaCard } from "../../components/dashboard/VenderCentral";
import { sePuedeVender } from "../../servicios/ventaCentral";
import { CancelacionesUnidadCard, CancelarOperacionModal } from "../../components/dashboard/CancelarCentral";
import { RegistrarRetornoModal } from "../../components/dashboard/EntregaCentral";
import { SEPARACION, VENTA } from "../../servicios/cancelacionCentral";
import { CorreccionesUnidadCard, CorregirVentaModal } from "../../components/dashboard/CorregirCentral";
import { FotosUnidadPanel } from "../../components/dashboard/FotosUnidad";
import DocumentosUnidadPanel from "../../components/dashboard/DocumentosUnidadPanel";
import HistorialUnidad from "../../components/dashboard/HistorialUnidad";

const limpiar = (t) => String(t || "").trim().replace(/\s+/g, " ");

const IconVolver = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
);

export default function FichaCentralRuta() {
  const { id } = useParams();
  return <FichaCentral key={id} id={id} />;
}

function FichaCentral({ id }) {
  const { puede } = useAuth();
  const gestiona = puede("unidades.gestionar");
  const separa = puede("separaciones.registrar");
  const [tab, setTab] = useState("resumen");
  const [separando, setSeparando] = useState(false);
  const [vendiendo, setVendiendo] = useState(false);
  const [cancelando, setCancelando] = useState(null);
  const [retornando, setRetornando] = useState(null);
  const [versionCancelaciones, setVersionCancelaciones] = useState(0);
  const [corrigiendo, setCorrigiendo] = useState(null);
  const [versionCorrecciones, setVersionCorrecciones] = useState(0);
  const [entregaVenta, setEntregaVenta] = useState(null);
  const [ventaActual, setVentaActual] = useState(null);
  const [fotos, setFotos] = useState([]);
  const [faltaSqlFotos, setFaltaSqlFotos] = useState(false);
  const [documentos, setDocumentos] = useState([]);
  const [faltaSqlDocs, setFaltaSqlDocs] = useState(false);

  const { state } = useLocation();
  const valido = /^[1-9]\d{0,18}$/.test(String(id));
  const consulta = useConsultaCentral(() => unidadCentralApi(id), [id], { activo: valido, clave: `unidad:${id}` });
  const desdeCompra = state?.unidad?.coduni === String(id) ? state.unidad : null;
  const u = consulta.data && desdeCompra ? { ...consulta.data, nummotuni: consulta.data.nummotuni || desdeCompra.nummotuni || "", chauni: consulta.data.chauni || desdeCompra.chauni || "" } : consulta.data;

  const [ubicaciones, setUbicaciones] = useState([]);
  useEffect(() => {
    if (!gestiona) return;
    api.listarUbicaciones().then((r) => setUbicaciones((r.data || []).map((l) => ({ codubi: String(l.codubi), nomubi: l.nomubi, tipubi: l.tipubi, estubi: !!l.estubi })))).catch(() => setUbicaciones([]));
  }, [gestiona]);

  const cargarFotos = useCallback(async () => {
    if (!valido) return;
    try {
      const r = await listarFotosUnidad(id);
      setFaltaSqlFotos(r.faltaSql);
      if (!r.faltaSql) setFotos(r.fotos);
    } catch { /* silencioso */ }
  }, [id, valido]);

  const cargarDocumentos = useCallback(async () => {
    if (!valido) return;
    try {
      const r = await listarDocumentosUnidad(id);
      setFaltaSqlDocs(r.faltaSql);
      if (!r.faltaSql) setDocumentos(r.docs);
    } catch { /* silencioso */ }
  }, [id, valido]);

  useEffect(() => { cargarFotos(); cargarDocumentos(); }, [cargarFotos, cargarDocumentos]);

  const recargar = () => { consulta.refrescar(true); cargarFotos(); cargarDocumentos(); };

  if (!valido || (consulta.error?.status === 404 && !consulta.error?.detalle?.sinRuta && !u)) {
    return <div className="space-y-3"><Aviso tipo="error">No encontramos la unidad {id}.</Aviso><Link className="btn btn-secondary !py-2 text-[13.5px]" to="/admin/inventario">Volver al inventario</Link></div>;
  }
  if (!u && consulta.error?.detalle?.sinRuta) {
    const r = state?.unidad?.coduni === String(id) ? state.unidad : null;
    const unidad = { coduni: String(id), preparacion: null, ...r };
    return (
      <div>
        <PageHeader titulo={r?.nommod || `Unidad N° ${id}`} subtitulo={r ? `${capital(r.coluni)} · ${r.chauni}` : ""}>
          <Link to={r?.codcom ? `/admin/compras/${r.codcom}` : "/admin/compras"} className="btn btn-secondary !py-2 text-[13.5px]">{r?.codcom ? `Compra #${r.codcom}` : "Compras"}</Link>
        </PageHeader>
        <div className="grid gap-6 xl:grid-cols-2">
          <MovimientosUnidad unidad={unidad} gestiona={gestiona} ubicaciones={ubicaciones} />
          <ConfigTecho unidad={unidad} gestiona={gestiona} onGuardado={() => {}} />
        </div>
      </div>
    );
  }
  if (!u) {
    return <div><AvisoConexion consulta={consulta} que="la ficha" />{!consulta.error && <p className="py-10 text-center text-slate-400">Cargando ficha…</p>}</div>;
  }

  const x = ubicacionDe(u);
  const p = u.preparacion;
  const t = techoDe(p);
  const entregaVigente = u.comercial === "Vendida" ? entregaVenta : null;
  const prep = etapaConEntrega(preparacionDe(p), entregaVigente);
  const tieneOperacion = u.comercial === "Separada" || u.comercial === "Vendida";

  const nVouchersVenta = (ventaActual?.pagos || []).filter((pg) => Boolean(pg.rutaEvidencia)).length;
  const nDocsTotal = documentos.length + nVouchersVenta;

  const tabs = [
    { id: "resumen", label: "Resumen y fotos", badge: fotos.length ? `${fotos.length}/5` : null },
    { id: "preparacion", label: "Preparación y techo" },
    { id: "movimientos", label: "Movimientos" },
    { id: "operacion", label: "Operación", badge: tieneOperacion ? u.comercial : null },
    { id: "documentos", label: "Documentos", badge: nDocsTotal ? String(nDocsTotal) : null },
    { id: "historial", label: "Historial" },
  ];

  return (
    <div>
      {/* Cabecera compacta con acciones directas */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <BotonVolver />
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-marino dark:text-white">{u.nommod}</h1>
            <span className="text-[14px] text-slate-500 dark:text-slate-400"><ColorUnidad color={u.coluni} /></span>
            <PillComercial comercial={u.comercial} />
            <PillPreparacion preparacion={p} entrega={entregaVigente} />
          </div>
          <p className="mt-1 font-mono text-[12.5px] text-slate-400">
            Motor {u.nummotuni || "—"} · Chasis {u.chauni || "—"} · #{u.coduni}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BarraActualizacion consulta={consulta} />
          {separa && sePuedeSeparar(u) && (
            <button type="button" className="btn btn-secondary !py-2 !px-4 text-[13.5px]" onClick={() => setSeparando(true)} data-separar-ficha>
              Separar
            </button>
          )}
          {separa && sePuedeVender(u) && u.comercial === "Libre" && (
            <button type="button" className="btn btn-primary !py-2 !px-4 text-[13.5px]" onClick={() => setVendiendo(true)} data-vender-ficha>
              Vender
            </button>
          )}
        </div>
      </div>

      <AvisoConexion consulta={consulta} que="la ficha" />

      {/* Navegación por pestañas */}
      <div className="mb-5 flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10" role="tablist" aria-label="Secciones de la ficha">
        {tabs.map((it) => {
          const activo = tab === it.id;
          return (
            <button
              key={it.id}
              type="button"
              role="tab"
              aria-selected={activo}
              onClick={() => setTab(it.id)}
              className={`relative inline-flex items-center gap-2 px-4 py-2.5 text-[13.5px] font-semibold transition ${
                activo
                  ? "text-marino after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-marino dark:text-white dark:after:bg-white"
                  : "text-slate-500 hover:text-marino dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              {it.label}
              {it.badge && (
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${activo ? "bg-marino/10 text-marino dark:bg-white/15 dark:text-white" : "bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400"}`}>
                  {it.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Resumen y Fotos */}
      {tab === "resumen" && (
        <div className="space-y-5">
          {/* Tira limpia de especificaciones clave */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-ejes>
            <Spec etiqueta="Ubicación" valor={x.texto} sub={x.detalle} acento={x.transito ? "azul" : x.sin ? "ambar" : ""} />
            <Spec etiqueta="Comercial" valor={u.comercial} />
            <Spec etiqueta="Preparación" valor={prep.etapa || "—"} />
            <Spec etiqueta="Techo" valor={t.config || "Sin techo"} sub={t.proveedor || ""} />
            <Spec etiqueta="Motor" valor={u.nummotuni || "—"} mono />
            <Spec etiqueta="Chasis" valor={u.chauni || "—"} mono />
          </div>

          {/* Alerta rápida si tiene separación o venta activa */}
          {tieneOperacion && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
              <div className="flex items-center gap-2.5 text-[13.5px]">
                <PillComercial comercial={u.comercial} />
                <span className="font-medium text-marino dark:text-white">
                  {u.comercial === "Separada" ? "Esta unidad tiene una separación activa." : "Esta unidad tiene una venta registrada."}
                </span>
              </div>
              <button type="button" onClick={() => setTab("operacion")} className="text-[13px] font-semibold text-marino hover:underline dark:text-white">
                Ver detalle →
              </button>
            </div>
          )}

          {/* Galería de fotos reales (hasta 5) */}
          <Card>
            <FotosUnidadPanel
              unidad={u}
              fotos={fotos}
              faltaSql={faltaSqlFotos}
              gestiona={gestiona}
              onCambio={cargarFotos}
            />
          </Card>
        </div>
      )}

      {/* Tab 2: Preparación y Techo */}
      {tab === "preparacion" && (
        <div className="grid gap-5 xl:grid-cols-[1fr_1.1fr]">
          <PreparacionUnidadCard unidad={u} gestiona={gestiona} onCambio={recargar} entrega={entregaVigente} />
          <ConfigTecho unidad={u} gestiona={gestiona} onGuardado={recargar} ventaCancelada={entregaVigente?.estadoVenta === "Cancelada" ? entregaVigente : null} />
        </div>
      )}

      {/* Tab 3: Movimientos */}
      {tab === "movimientos" && (
        <MovimientosUnidad unidad={u} gestiona={gestiona} ubicaciones={ubicaciones} onCambio={recargar} />
      )}

      {/* Tab 4: Operación comercial (Separación, Venta, Cancelaciones, Correcciones) */}
      <div className={tab === "operacion" ? "space-y-5" : "hidden"}>
        {u.comercial === "Separada" && (
          <SeparacionActivaCard
            unidad={u}
            puedeTecho={separa}
            onCambio={recargar}
            onVender={separa && sePuedeVender(u) ? () => setVendiendo(true) : undefined}
            onCancelar={(s) => setCancelando({ tipo: SEPARACION, operacion: s })}
          />
        )}
        {u.comercial === "Vendida" && (
          <VentaCard
            unidad={u}
            puedeEditar={separa}
            onCambio={recargar}
            onEntrega={setEntregaVenta}
            onVentaCargada={setVentaActual}
            onRetorno={setRetornando}
            version={versionCorrecciones + versionCancelaciones}
            onCancelar={(v) => setCancelando({ tipo: VENTA, operacion: v })}
            onCorregir={(v) => setCorrigiendo(v)}
          />
        )}
        {!tieneOperacion && (
          <Card className="flex flex-wrap items-center justify-between gap-4 py-8">
            <div>
              <p className="text-[15px] font-semibold text-marino dark:text-white">Unidad libre</p>
              <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">Sin separación ni venta activa.</p>
            </div>
            {separa && (
              <div className="flex gap-2">
                {sePuedeSeparar(u) && <button type="button" className="btn btn-secondary !py-2 text-[13.5px]" onClick={() => setSeparando(true)}>Separar</button>}
                {sePuedeVender(u) && <button type="button" className="btn btn-primary !py-2 text-[13.5px]" onClick={() => setVendiendo(true)}>Vender</button>}
              </div>
            )}
          </Card>
        )}
        <div className="empty:hidden"><CancelacionesUnidadCard unidad={u} version={versionCancelaciones} /></div>
        <div className="empty:hidden"><CorreccionesUnidadCard unidad={u} version={versionCorrecciones} /></div>
      </div>

      {/* Tab 5: Documentos (contratos, comprobantes de pago, boletas, tarjeta/placa, actas) */}
      {/* HU-020: cronología completa de la moto */}
      {tab === "historial" && <HistorialUnidad coduni={u.coduni} />}

      {tab === "documentos" && (
        <DocumentosUnidadPanel
          unidad={u}
          venta={ventaActual}
          documentos={documentos}
          faltaSql={faltaSqlDocs}
          puedeEditar={gestiona || separa}
          onCambio={cargarDocumentos}
        />
      )}

      {separando && <SepararMotoCentral unidad={u} onClose={() => setSeparando(false)} onHecho={() => { recargar(); setTab("operacion"); }} onConflicto={recargar} />}
      {vendiendo && <VenderMotoCentral unidad={u} onClose={() => setVendiendo(false)} onHecho={() => { recargar(); setTab("operacion"); }} onConflicto={recargar} />}
      {corrigiendo && <CorregirVentaModal venta={corrigiendo} unidad={u} onClose={() => setCorrigiendo(null)} onHecho={() => { recargar(); setVersionCorrecciones((n) => n + 1); }} onCambio={() => { recargar(); setVersionCorrecciones((n) => n + 1); }} />}
      {retornando && <RegistrarRetornoModal venta={retornando.venta} unidad={u} entrega={retornando.entrega} onClose={(cambio) => { setRetornando(null); if (cambio) { recargar(); setVersionCancelaciones((n) => n + 1); } }} onHecho={() => { setRetornando(null); recargar(); setVersionCancelaciones((n) => n + 1); }} />}
      {cancelando && <CancelarOperacionModal tipo={cancelando.tipo} operacion={cancelando.operacion} unidad={u} onClose={() => setCancelando(null)} onHecho={() => { recargar(); setVersionCancelaciones((n) => n + 1); }} onCambio={recargar} />}
    </div>
  );
}

function Spec({ etiqueta, valor, sub, mono, acento }) {
  const col = acento === "azul" ? "text-sky-700 dark:text-sky-300" : acento === "ambar" ? "text-amber-700 dark:text-amber-300" : "text-marino dark:text-white";
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 dark:border-white/10 dark:bg-[#121a2b]">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{etiqueta}</p>
      <p className={`mt-1 truncate text-[14px] font-bold ${mono ? "font-mono text-[12.5px]" : ""} ${col}`} title={String(valor || "")}>{valor}</p>
      {sub && <p className="truncate text-[11.5px] text-slate-400">{sub}</p>}
    </div>
  );
}

function BotonVolver() {
  const navigate = useNavigate();
  const location = useLocation();
  const volver = () => (location.key !== "default" ? navigate(-1) : navigate("/admin/inventario"));
  return (
    <button
      type="button"
      onClick={volver}
      data-volver
      className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-500 transition hover:text-marino dark:text-slate-400 dark:hover:text-white"
    >
      <IconVolver /> Volver al inventario
    </button>
  );
}

// HU-004 · Configuración de techo (versión limpia y compacta)
function ConfigTecho({ unidad, gestiona, onGuardado, ventaCancelada = null }) {
  const toast = useToast(); const confirmar = useConfirm();
  const [cat, setCat] = useState(null); const [errCarga, setErrCarga] = useState("");
  const [f, setF] = useState({ techo: "", proveedor: "", detalle: "" }); const [inicial, setInicial] = useState(null);
  const [err, setErr] = useState({}); const [guardando, setGuardando] = useState(false);
  const [soloLectura, setSoloLectura] = useState(null);
  useEffect(() => {
    if (!gestiona && !unidad.preparacion) {
      let vivo = true;
      api.techoUnidadApi(unidad.coduni).then((c) => vivo && setSoloLectura(c.data || {})).catch((e) => vivo && setErrCarga(mensajeError(e)));
      return () => { vivo = false; };
    }
    if (!gestiona) return undefined;
    let vivo = true;
    Promise.all([api.tiposTechoApi(), api.proveedoresTechoApi(), api.techoUnidadApi(unidad.coduni)])
      .then(([tt, pp, c]) => {
        if (!vivo) return;
        setCat({ tipos: tt.data || [], proveedores: pp.data || [] });
        const conf = c.data || {};
        const v = { techo: conf.tipoTecho?.nombre || "", proveedor: conf.proveedor?.nombre || "", detalle: conf.detalle || "" };
        setF(v); setInicial(v);
      })
      .catch((e) => vivo && setErrCarga(mensajeError(e)));
    return () => { vivo = false; };
  }, [gestiona, unidad.coduni]);
  const t = techoDe(unidad.preparacion);

  if (!gestiona) {
    const filas = soloLectura
      ? [["Techo", soloLectura.tipoTecho?.nombre || "Sin techo"], ["Proveedor", soloLectura.proveedor?.nombre || "—"], ["Detalle", soloLectura.detalle || "—"]]
      : [["Techo", t.config], ["Proveedor", t.proveedor || "—"], ["Instalación", t.avance === "No requiere" ? "No requiere" : t.avance]];
    return (
      <Card>
        <h2 className="text-[15px] font-bold text-marino dark:text-white">Techo</h2>
        {errCarga && <div className="mt-3"><Aviso tipo="error">{errCarga}</Aviso></div>}
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {filas.map(([k, v]) => (
            <div key={k} className="rounded-lg bg-slate-50 p-3 dark:bg-white/5"><p className="text-[11.5px] text-slate-400">{k}</p><p className="mt-0.5 text-[13.5px] font-semibold text-marino dark:text-white">{v}</p></div>
          ))}
        </div>
      </Card>
    );
  }

  const tipos = cat ? TIPOS_TECHO.map((n) => cat.tipos.find((x) => x.nomtte === n)).filter(Boolean) : [];
  if (cat) cat.tipos.forEach((x) => { if (!tipos.some((y) => y.codtte === x.codtte)) tipos.push(x); });
  const elegido = cat?.tipos.find((x) => x.nomtte === f.techo);
  const sinTecho = !elegido || elegido.nomtte === "Sin techo";
  const requiere = Boolean(elegido?.reqprotte);
  const comp = !ventaCancelada ? unidad.techoComercial : null;
  const vendidaPorDefinir = !ventaCancelada && unidad.comercial === "Vendida" && comp?.decision === "Por definir";
  const permitido = (x) => {
    if (ventaCancelada) return false;
    if (!comp) return true;
    if (comp.decision === "Por definir") return !vendidaPorDefinir;
    if (comp.decision === "Sin techo") return !x.reqinsttte;
    if (comp.decision === "Con techo") return comp.codtte ? String(x.codtte) === String(comp.codtte) : x.nomtte === comp.nombre;
    return true;
  };
  const cambio = inicial && (f.techo !== inicial.techo || (!sinTecho ? f.proveedor : "") !== inicial.proveedor || (!sinTecho ? limpiar(f.detalle) : "") !== limpiar(inicial.detalle));
  const difAcordado = comp && inicial && comp.decision !== "Por definir" && (
    (comp.decision === "Sin techo" && inicial.techo && inicial.techo !== "Sin techo") ? `Techo físico (${inicial.techo}) difiere del acordado (sin techo).`
      : (comp.decision === "Con techo" && comp.nombre && inicial.techo && inicial.techo !== comp.nombre) ? `Techo físico (${inicial.techo}) difiere del acordado (${comp.nombre}).` : ""
  );

  async function guardar(e) {
    e.preventDefault();
    const x = {};
    if (!elegido) x.techo = "Elige el tipo de techo.";
    const prov = !sinTecho && f.proveedor ? cat.proveedores.find((pp) => pp.nompro === f.proveedor) : null;
    if (requiere && !prov) x.proveedor = "Elige la marca o proveedor de techo.";
    const det = !sinTecho ? limpiar(f.detalle) : "";
    if (det && [...det].length > MAX_DETALLE_TECHO) x.detalle = `Máximo ${MAX_DETALLE_TECHO} caracteres.`;
    setErr(x); if (Object.keys(x).length) return;
    if (!(await confirmar({ titulo: "Guardar techo", texto: `¿Guardar «${elegido.nomtte}»${prov ? ` (${prov.nompro})` : ""}?`, boton: "Guardar" }))) return;
    setGuardando(true);
    try {
      const r = await api.guardarTechoUnidadApi(unidad.coduni, { codtte: String(elegido.codtte), codpro: prov ? String(prov.codpro) : null, detalle: det || null });
      const conf = r.data || {};
      const v = { techo: conf.tipoTecho?.nombre || elegido.nomtte, proveedor: conf.proveedor?.nombre || "", detalle: conf.detalle || "" };
      setF(v); setInicial(v);
      toast("Configuración guardada");
      onGuardado?.();
    } catch (er) { setErr({ general: mensajeError(er) }); }
    finally { setGuardando(false); }
  }

  return (
    <Card>
      <h2 className="text-[15px] font-bold text-marino dark:text-white">Configuración de techo</h2>
      {comp && comp.decision !== "Por definir" && (
        <div className="mt-3"><Aviso tipo="info"><span data-techo-elegido-comprador={comp.decision}>{comp.decision === "Con techo" ? `Comprador eligió: ${comp.nombre}.` : "Comprador eligió sin techo."}</span></Aviso></div>
      )}
      {difAcordado && <div className="mt-3"><Aviso tipo="aviso"><span data-techo-diferencia-ficha>{difAcordado}</span></Aviso></div>}
      {ventaCancelada && <div className="mt-3"><Aviso tipo="info"><span data-techo-venta-cancelada={ventaCancelada?.techoAcordado || ""}>Bloqueada hasta registrar retorno.</span></Aviso></div>}
      {vendidaPorDefinir && <div className="mt-3"><Aviso tipo="aviso">Techo por definir en la venta.</Aviso></div>}
      {!cat && !errCarga && <p className="mt-4 text-[13px] text-slate-400">Cargando…</p>}
      {errCarga && <div className="mt-4"><Aviso tipo="error">{errCarga}</Aviso></div>}
      {cat && (
        <form onSubmit={guardar} className="mt-4 space-y-4" noValidate>
          <fieldset>
            <legend className="field-label">Tipo de techo</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {tipos.map((x) => (
                <label
                  key={x.codtte}
                  data-tipo-config={x.nomtte}
                  data-bloqueado={permitido(x) ? undefined : "si"}
                  className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13.5px] font-semibold transition ${permitido(x) ? "cursor-pointer" : "cursor-not-allowed opacity-45"} ${f.techo === x.nomtte ? "border-marino bg-marino-50/70 text-marino dark:border-white/50 dark:bg-white/10 dark:text-white" : "border-slate-200 text-slate-600 hover:border-slate-300 dark:border-white/10 dark:text-slate-300"}`}
                >
                  <input type="radio" name="techo-central" className="h-3.5 w-3.5 accent-[#0e2c52]" checked={f.techo === x.nomtte} disabled={!permitido(x)} onChange={() => setF({ ...f, techo: x.nomtte, proveedor: x.nomtte === "Sin techo" ? "" : f.proveedor, detalle: x.nomtte === "Sin techo" ? "" : f.detalle })} />
                  <span>{x.nomtte}</span>
                </label>
              ))}
            </div>
            {err.techo && <p className="mt-1 text-[12px] font-medium text-acento">{err.techo}</p>}
          </fieldset>
          {!sinTecho && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta={requiere ? "Marca / proveedor *" : "Marca / proveedor (opcional)"} error={err.proveedor}>
                <select className="field-input" value={f.proveedor} onChange={(e) => setF({ ...f, proveedor: e.target.value })}>
                  <option value="">{requiere ? "Seleccionar" : "Sin especificar"}</option>
                  {cat.proveedores.map((pp) => <option key={pp.codpro}>{pp.nompro}</option>)}
                </select>
              </Campo>
              <Campo etiqueta="Detalle (opcional)" error={err.detalle}>
                <input className="field-input" value={f.detalle} maxLength={MAX_DETALLE_TECHO + 20} onChange={(e) => setF({ ...f, detalle: e.target.value })} placeholder="Ej. color o acabado" />
              </Campo>
            </div>
          )}
          {err.general && <Aviso tipo="error">{err.general}</Aviso>}
          <button className="btn btn-primary !py-2 !px-4 text-[13.5px]" disabled={!cambio || guardando}>
            {guardando ? "Guardando…" : "Guardar techo"}
          </button>
        </form>
      )}
    </Card>
  );
}
