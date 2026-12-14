import { EMPRESA } from "../lib/empresa";

export const codigoHoja = numero => "EPSA-WEB-" + String(numero).padStart(6, "0");
export const fechaHoja = fecha => new Date(fecha).toLocaleString("es-PE", {timeZone:"America/Lima", dateStyle:"medium", timeStyle:"medium"});

export default function HojaReclamacion({ registro, revision = false }) {
  const { numero, fecha, hoja: h, acciones, respondido } = registro;
  const r = h.representante;
  return <article className="hoja-epsa space-y-5 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-800 [overflow-wrap:anywhere] sm:p-8">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-marino pb-4">
      <img src="/images/logo-epsa.png" alt="EPSA Motor" className="max-h-14 w-32 object-contain" />
      <div><h2 className="text-lg font-bold">Hoja de reclamación</h2>
        {revision ? "Vista previa · sin registrar" : <><strong>{codigoHoja(numero)}</strong><p>{fechaHoja(fecha)} · Lima</p></>}
      </div>
    </div>
    <p>{EMPRESA.razon} · RUC {EMPRESA.ruc}<br />{EMPRESA.direccion} · Establecimiento virtual epsamotor.com.pe</p>
    <div><h3 className="font-bold">1. Identificación del consumidor</h3>
      <p>{h.nombre} · {h.tipoDoc} {h.documento}</p><p>{h.domicilio}</p><p>{h.telefono} · {h.correo}</p>
      {r ? <><strong>Representante del menor</strong><p>{r.nombre} · {r.domicilio}</p><p>{r.telefono} · {r.correo}</p></> : <p>Mayor de edad</p>}
    </div>
    <div><h3 className="font-bold">2. {h.bien} · {h.sede}</h3><p className="whitespace-pre-wrap">{h.descripcion}</p>
      <p>Monto reclamado · {h.monto ? "S/ "+h.monto : "Sin especificar"}</p></div>
    <div><h3 className="font-bold">3. {h.tipo}</h3>
      <p className="whitespace-pre-wrap">{h.detalle}</p><h4 className="mt-2 font-semibold">Pedido del consumidor</h4><p className="whitespace-pre-wrap">{h.pedido}</p>
      {!revision && <p className="mt-2">Conformidad electrónica registrada al enviar la hoja.</p>}
    </div>
    <div><h3 className="font-bold">4. Observaciones y acciones de EPSA Motor</h3>
      {respondido ? <><p>Atención registrada el {fechaHoja(respondido)} · Lima</p><p className="whitespace-pre-wrap">{acciones}</p></> : <p>{revision ? "Pendiente de registro." : "Recibido. Pendiente de respuesta."}</p>}
    </div>
    <p className="border-t pt-3 text-[13px]">EPSA Motor debe responder en un plazo máximo de 15 días hábiles improrrogables. Puedes acudir a otras vías de solución de controversias o presentar una denuncia ante Indecopi.</p>
  </article>;
}
