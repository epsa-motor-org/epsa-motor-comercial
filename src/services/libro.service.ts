import nodemailer from 'nodemailer';
import { crearClienteIntegracionSupabase } from '../config/supabase';
import type { Hoja } from '../routes/libro.routes';

type Copia = {numero:number; fecha:string; hoja:Hoja};
export function copiaTexto({numero,fecha,hoja:h}:Copia) {
  const r=h.representante;
  return [
    'INVERSIONES EPSA MOTOR S.A.C. · RUC 20555595469',
    'Av. 22 de Agosto 852, Comas, Lima · Establecimiento virtual epsamotor.com.pe',
    'Hoja de reclamación EPSA-WEB-'+String(numero).padStart(6,'0'),
    'Recepción en Lima · '+new Date(fecha).toLocaleString('es-PE',{timeZone:'America/Lima'}),
    '', '1. Consumidor',h.nombre,h.tipoDoc+' '+h.documento,h.domicilio,h.telefono,h.correo,
    ...(r ? ['Representante del menor',r.nombre,r.domicilio,r.telefono,r.correo] : ['Mayor de edad']),
    '', '2. '+h.bien+' · '+h.sede,h.descripcion,h.monto ? 'Monto reclamado S/ '+h.monto : 'Monto sin especificar',
    '', '3. '+h.tipo,h.detalle,'Pedido del consumidor',h.pedido,
    'Conformidad electrónica registrada al enviar la hoja.',
    '', '4. Acciones de EPSA Motor', 'Recibido. Pendiente de respuesta.',
    'Plazo máximo de respuesta de 15 días hábiles improrrogables.',
    'Puedes acudir a otras vías de solución de controversias o presentar una denuncia ante Indecopi.',
    'Si no reconoces este envío, comunícate con inversionesepsamotor@gmail.com.'
  ].join('\n');
}

export async function procesarCopia() {
  const {LIBRO_SMTP_HOST:host,LIBRO_SMTP_USUARIO:user,LIBRO_SMTP_CLAVE:pass,LIBRO_REMITENTE:from}=process.env;
  if (!host || !user || !pass || !from) return;
  const db=crearClienteIntegracionSupabase();
  const {data,error}=await db.rpc('reservar_copia_libro');
  if (error) throw error;
  if (!data) return;
  const copia:Copia=data;
  const port=Number(process.env.LIBRO_SMTP_PUERTO || 465);
  const transporte=nodemailer.createTransport({host,port,secure:port===465,requireTLS:true,auth:{user,pass},
    connectionTimeout:10000,socketTimeout:20000,greetingTimeout:10000,disableFileAccess:true,disableUrlAccess:true});
  await transporte.sendMail({from,to:{address:copia.hoja.correo,name:''},replyTo:'inversionesepsamotor@gmail.com',
    subject:'EPSA Motor · Hoja de reclamación EPSA-WEB-'+String(copia.numero).padStart(6,'0'),text:copiaTexto(copia)});
  const resultado=await db.from('libro_web').update({enviado:new Date().toISOString()}).eq('numero',copia.numero);
  if (resultado.error) throw resultado.error;
}
