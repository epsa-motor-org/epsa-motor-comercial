import { useEffect, useState } from "react";
import { pedir } from "../../lib/api";
import HojaReclamacion, { codigoHoja, fechaHoja } from "../../components/HojaReclamacion";

export default function Reclamaciones() {
  const [pagina,setPagina] = useState(0);
  const [version,setVersion] = useState(0);
  const [datos,setDatos] = useState(null);
  const [error,setError] = useState("");
  const [abierta,setAbierta] = useState(null);
  const [guardando,setGuardando] = useState(false);
  useEffect(()=>{
    let vigente = true;
    setError(""); setDatos(null);
    pedir("/api/reclamaciones?pagina="+pagina)
      .then(({data})=>{if(vigente)setDatos(data);})
      .catch(()=>{if(vigente)setError("No se pudo cargar la bandeja. Vuelve a intentar.");});
    return ()=>{vigente=false;};
  },[pagina,version]);
  async function registrar(e) {
    e.preventDefault();
    const acciones = new FormData(e.currentTarget).get("acciones").trim();
    if (!acciones || guardando) return;
    setError(""); setGuardando(true);
    try {
      await pedir("/api/reclamaciones/"+abierta.numero,{metodo:"PATCH",cuerpo:{acciones}});
      setAbierta(null); setVersion(v=>v+1);
    } catch { setError("No pudimos confirmar la atención. Actualiza la bandeja antes de reintentar."); }
    finally { setGuardando(false); }
  }
  return <div className="mx-auto max-w-5xl space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">Libro de Reclamaciones</h1>
      <button disabled={guardando} className="btn btn-secondary" onClick={()=>{setAbierta(null);setVersion(v=>v+1);}}>{abierta?"Volver a la bandeja":"Actualizar"}</button>
    </div>
    {error && <p role="alert" className="text-acento">{error}</p>}
    {abierta ? <>
      <HojaReclamacion registro={abierta} />
      <button className="btn btn-secondary" onClick={()=>window.print()}>Imprimir hoja</button>
      {!abierta.respondido && <form onSubmit={registrar} className="space-y-4">
        <h2 className="text-lg font-bold">Registrar una respuesta ya enviada</h2>
        <p className="text-sm">Responde por escrito al consumidor y conserva la evidencia. Este formulario solo registra la atención interna.</p>
        <label className="block"><span className="field-label">Fecha, medio de respuesta y acciones adoptadas</span>
          <textarea className="field-input" name="acciones" rows={5} required maxLength={4000}/>
        </label>
        <label className="block text-sm"><input type="checkbox" required /> Confirmo que ya respondí al consumidor y guardé la constancia.</label>
        <button className="btn btn-primary" disabled={guardando}>Registrar atención</button>
      </form>}
    </> : <>
      <p className="text-sm">Primero se muestran las hojas pendientes. El plazo máximo de respuesta es de 15 días hábiles.</p>
      {!datos && !error && <p>Cargando hojas…</p>}
      {datos?.total === 0 && <p>Aún no hay reclamaciones.</p>}
      {datos?.items.map(r=><button key={r.numero} className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border p-5 text-left hover:border-marino-700" onClick={()=>setAbierta(r)}>
        <span><strong>{codigoHoja(r.numero)} · {r.hoja.tipo}</strong><span className="block text-sm">{fechaHoja(r.fecha)} · {r.hoja.sede}</span></span>
        <span className="text-sm">{r.enviado?"Copia enviada":r.intentos>=6?"Revisar envío de copia":"Copia pendiente"}</span>
        <strong>{r.respondido?"Atendida":"Pendiente"}</strong>
      </button>)}
      {datos?.total>20 && <div className="flex items-center gap-3">
        <button className="btn btn-secondary" disabled={!pagina} onClick={()=>setPagina(p=>p-1)}>Anterior</button>
        <span>{pagina+1} / {Math.ceil(datos.total/20)}</span>
        <button className="btn btn-secondary" disabled={(pagina+1)*20>=datos.total} onClick={()=>setPagina(p=>p+1)}>Siguiente</button>
      </div>}
    </>}
  </div>;
}
