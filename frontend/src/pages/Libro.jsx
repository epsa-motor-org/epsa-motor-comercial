import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { EMPRESA } from "../lib/empresa";
import { pedir } from "../lib/api";
import { CabeceraLegal } from "./Legal";
import HojaReclamacion from "../components/HojaReclamacion";

function Campo({ nombre, titulo, opciones, filas, amplio, ...props }) {
  const control = {name:nombre, required:true, className:"field-input", ...props};
  return <label className={amplio ? "sm:col-span-2" : ""}>
    <span className="field-label">{titulo}</span>
    {opciones ? <select {...control}>{opciones.map(o=><option key={o} value={o}>{o}</option>)}</select>
      : filas ? <textarea {...control} rows={filas} /> : <input {...control} />}
  </label>;
}
function Contacto({ prefijo = "" }) {
  return <>
    <Campo amplio nombre={prefijo+"nombre"} titulo="Nombres y apellidos" maxLength={120} autoComplete={prefijo ? "off" : "name"} />
    <Campo amplio nombre={prefijo+"domicilio"} titulo="Domicilio, distrito, provincia y departamento" maxLength={240} autoComplete={prefijo ? "off" : "street-address"} />
    <Campo nombre={prefijo+"telefono"} titulo="Teléfono o celular" type="tel" minLength={6} maxLength={22} placeholder="Ej. 987 654 321" />
    <Campo nombre={prefijo+"correo"} titulo="Correo electrónico" type="email" maxLength={254} />
  </>;
}

function Bloque({ numero, titulo, children }) {
  return <fieldset className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-white/10 dark:bg-white/5">
    <legend className="float-left mb-5 flex w-full items-center gap-3 text-lg font-bold">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-marino text-sm text-white dark:bg-white/10">{numero}</span>{titulo}
    </legend>
    <div className="clear-both grid gap-4 sm:grid-cols-2">{children}</div>
  </fieldset>;
}

function leer(form,menor) {
  const datos = new FormData(form);
  const valor = c => String(datos.get(c) || "").trim();
  const contacto = prefijo => Object.fromEntries(["nombre","domicilio","telefono","correo"].map(k=>[k,valor(prefijo+k)]));
  return {
    ...contacto(""), menor, representante:menor ? contacto("rep-") : null,
    tipoDoc:valor("tipoDoc"), documento:valor("documento"), sede:valor("sede"),
    bien:valor("bien"), monto:valor("monto").replace(",","."), descripcion:valor("descripcion"),
    tipo:valor("tipo"), detalle:valor("detalle"), pedido:valor("pedido"),
  };
}

export default function Libro() {
  const [menor,setMenor]=useState(false);
  const [dni,setDni]=useState(true);
  const [hoja,setHoja]=useState(null);
  const [registro,setRegistro]=useState(null);
  const [error,setError]=useState("");
  const [enviando,setEnviando]=useState(false);
  const solicitud=useRef(null);
  const inicio=useRef(null);
  const irArriba=()=>requestAnimationFrame(()=>inicio.current?.focus());
  function revisar(e) {
    e.preventDefault();
    const form=e.currentTarget;
    for (const campo of form.elements) {
      if (campo.required && !campo.value.trim()) { campo.focus(); setError("Completa el campo indicado."); return; }
    }
    solicitud.current ||= crypto.randomUUID();
    setError(""); setHoja(leer(form,menor)); irArriba();
  }
  async function enviar(e) {
    e.preventDefault();
    if (enviando) return;
    setEnviando(true); setError("");
    try {
      const {data} = await pedir("/api/reclamaciones",{metodo:"POST",privada:false,cuerpo:{
        solicitud:solicitud.current,hoja:{...hoja,conforme:true},
      }});
      if (!data?.numero || !data?.fecha || !data?.hoja) throw Error();
      setRegistro(data); setHoja(null); irArriba();
    } catch (err) {
      setError([400,409,429].includes(err.status) ? err.message : "No pudimos confirmar el registro. Reintenta aquí sin cambiar los datos. Si persiste, escríbenos a "+EMPRESA.correo+".");
    } finally { setEnviando(false); }
  }
  return <>
    <CabeceraLegal titulo="Libro de Reclamaciones">
      Puedes registrar un reclamo o una queja sin iniciar sesión. Recibirás una hoja numerada que podrás imprimir o guardar como PDF.
    </CabeceraLegal>
    <div className="mx-auto grid max-w-6xl items-start gap-7 px-5 py-10 sm:px-10 lg:grid-cols-[1fr_17rem] lg:gap-10">
      <div className="min-w-0">
        <h2 ref={inicio} tabIndex={-1} className="mb-2 scroll-mt-24 text-2xl font-bold outline-none">
          {registro ? "Tu hoja quedó registrada" : hoja ? "Revisa tu hoja antes de enviarla" : "Hoja de reclamación"}
        </h2>
        {registro ? <>
          <p role="status" className="mb-5">Conserva tu número de hoja. Si no recibes la copia por correo, comunícate con EPSA Motor.</p>
          <HojaReclamacion registro={registro} />
          <button type="button" className="btn btn-primary mt-5" onClick={()=>window.print()}>Imprimir o guardar PDF</button>
        </> : <>
          <form hidden={!!hoja} onSubmit={revisar} className="space-y-6">
            <p className="text-sm leading-6">Completa todos los campos salvo los marcados como opcionales. Usa un correo al que tengas acceso para recibir la copia.</p>
            <Bloque numero="1" titulo="Datos del consumidor">
              <Campo nombre="tipoDoc" titulo="Tipo de documento" opciones={["DNI","Carné de extranjería","Pasaporte","Otro"]} onChange={e=>setDni(e.target.value==="DNI")} />
              <Campo nombre="documento" titulo="Número de documento" inputMode={dni?"numeric":"text"} pattern={dni?"[0-9]{8}":undefined} title={dni?"Escribe los 8 dígitos del DNI":undefined} minLength={dni?8:3} maxLength={dni?8:20} />
              <Contacto />
              <label className="flex items-center gap-3 text-sm sm:col-span-2"><input type="checkbox" checked={menor} onChange={e=>setMenor(e.target.checked)} className="h-5 w-5 accent-marino"/>El consumidor es menor de edad</label>
              {menor && <><h3 className="border-t pt-4 font-semibold sm:col-span-2">Padre, madre o representante</h3><Contacto prefijo="rep-" /></>}
            </Bloque>
            <Bloque numero="2" titulo="Producto o servicio">
              <Campo nombre="bien" titulo="Tipo de bien" opciones={["Producto","Servicio"]} />
              <Campo nombre="sede" titulo="Canal o sede de atención" opciones={["Web","Comas","Puente Piedra","Ventanilla","Otra"]} />
              <Campo amplio nombre="descripcion" titulo="Descripción del producto o servicio" filas={3} maxLength={600} placeholder="Indica el modelo de la moto o el servicio recibido." />
              <Campo nombre="monto" titulo="Monto reclamado en soles (opcional)" required={false} inputMode="decimal" maxLength={13} pattern="[0-9]{1,10}([.,][0-9]{1,2})?" title="Usa hasta dos decimales, sin separadores de miles." placeholder="Ej. 200,00" />
            </Bloque>
            <Bloque numero="3" titulo="Motivo y pedido">
              {[["Reclamo","Disconformidad con el producto o servicio."],["Queja","Malestar por la atención u otro motivo ajeno al producto o servicio."]].map(([t,ayuda])=>
                <label key={t} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-300 p-4 has-[:checked]:border-marino-700 has-[:checked]:ring-1 has-[:checked]:ring-marino-700">
                  <input type="radio" name="tipo" value={t} required className="mt-1 h-4 w-4 shrink-0 accent-marino" /><span><strong>{t}</strong><span className="mt-1 block text-sm">{ayuda}</span></span>
                </label>)}
              <Campo amplio nombre="detalle" titulo="¿Qué ocurrió?" filas={5} maxLength={3000} placeholder="Cuéntanos los hechos, cuándo y dónde sucedieron." />
              <Campo amplio nombre="pedido" titulo="¿Qué solución solicitas?" filas={3} maxLength={2000} />
            </Bloque>
            <p className="text-sm leading-6">Usaremos tus datos para registrar y atender tu solicitud. Evita incluir contraseñas, datos bancarios o información de salud. Consulta la <a className="font-semibold underline" target="_blank" rel="noopener" href="/politica-de-privacidad">Política de privacidad</a>.</p>
            {error && !hoja && <p role="alert" className="text-acento">{error}</p>}
            <button className="btn btn-primary" type="submit">Revisar hoja</button>
          </form>
          {hoja && <form onSubmit={enviar} className="mt-5 space-y-5">
            <HojaReclamacion registro={{hoja}} revision />
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" required className="h-5 w-5 shrink-0 accent-marino"/>Confirmo que esta hoja refleja mi reclamo o queja y mi pedido. Dejo constancia de mi conformidad al enviarla.</label>
            {error && <p role="alert" className="font-medium text-acento">{error}</p>}
            <div className="flex flex-wrap gap-3"><button className="btn btn-secondary" type="button" disabled={enviando} onClick={()=>{setHoja(null);setError("");irArriba();}}>Editar datos</button>
              <button type="submit" className="btn btn-primary" disabled={enviando}>{enviando?"Registrando…":"Enviar hoja"}</button></div>
          </form>}
        </>}
      </div>
      <aside className="min-w-0 space-y-5 rounded-xl bg-slate-50 p-6 text-sm leading-6 lg:sticky lg:top-24 dark:bg-white/5">
        <h2 className="text-lg font-bold">Plazo de respuesta</h2>
        <p>Responderemos por escrito en un máximo de <strong>15 días hábiles improrrogables</strong>. Puedes acudir a Indecopi o utilizar otras vías de solución de controversias.</p>
        <div className="border-t pt-5"><strong>{EMPRESA.razon}</strong><p>RUC {EMPRESA.ruc}</p><p>{EMPRESA.direccion}</p><p>Establecimiento virtual epsamotor.com.pe</p></div>
        <div><a className="break-all underline" href={"mailto:"+EMPRESA.correo}>{EMPRESA.correo}</a><p>{EMPRESA.telefono}</p></div>
        <Link className="block font-semibold underline" to="/sedes">Ver sedes y horarios</Link>
      </aside>
    </div>
  </>;
}
