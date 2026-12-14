import { Router } from 'express';
import { crearClienteIntegracionSupabase } from '../config/supabase';
import { autenticar, exigirGestion, type FabricaCliente } from '../middleware/autenticacion';
import { procesarCopia } from '../services/libro.service';

type Registro = Record<string,unknown>;
const objeto = (v: unknown): v is Registro => !!v && typeof v === 'object' && !Array.isArray(v);
const texto = (v: unknown, max: number) => typeof v === 'string' && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v) ? v.trim() : '';
const de = (v: unknown, lista: string[]) => typeof v === 'string' && lista.includes(v) ? v : '';
function contacto(v: unknown) {
  if (!objeto(v)) return null;
  const nombre = texto(v.nombre,120), domicilio = texto(v.domicilio,240);
  const correo = texto(v.correo,254).toLowerCase(), telefono = texto(v.telefono,22);
  if (!nombre || !domicilio || !/^[^\s@,;<>"\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(correo)
    || !/^\+?[\d ()-]+$/.test(telefono) || !/^\d{6,15}$/.test(telefono.replace(/\D/g,''))) return null;
  return {nombre, domicilio, correo, telefono};
}

export function validarHoja(v: unknown) {
  if (!objeto(v) || v.conforme !== true || typeof v.menor !== 'boolean') return null;
  const consumidor = contacto(v), representante = v.menor ? contacto(v.representante) : null;
  const tipoDoc = de(v.tipoDoc,['DNI','Carné de extranjería','Pasaporte','Otro']);
  const documento = texto(v.documento,20);
  const bien = de(v.bien,['Producto','Servicio']), tipo = de(v.tipo,['Reclamo','Queja']);
  const sede = de(v.sede,['Web','Comas','Puente Piedra','Ventanilla','Otra']);
  const descripcion = texto(v.descripcion,600), detalle = texto(v.detalle,3000), pedido = texto(v.pedido,2000);
  if (!consumidor || (v.menor && !representante) || !tipoDoc || !bien || !tipo || !sede || !descripcion || !detalle || !pedido
    || !(tipoDoc === 'DNI' ? /^\d{8}$/ : /^[\p{L}\d-]{3,20}$/u).test(documento)
    || typeof v.monto !== 'string' || !/^(?:\d{1,10}(?:[.,]\d{1,2})?)?$/.test(v.monto)) return null;
  const monto = v.monto ? Number(v.monto.replace(',','.')).toFixed(2) : null;
  return {...consumidor, tipoDoc, documento, menor:v.menor, representante, bien, tipo, sede, descripcion, detalle, pedido, monto, conforme:true};
}
export type Hoja = NonNullable<ReturnType<typeof validarHoja>>;

export function rutasLibro(fabrica?: FabricaCliente, cliente = crearClienteIntegracionSupabase, enviar = procesarCopia) {
  const rutas = Router();
  rutas.use((_req,res,next) => { res.set('Cache-Control','no-store'); next(); });
  rutas.post('/', async (req,res) => {
    const hoja = validarHoja(req.body?.hoja);
    const solicitud = req.body?.solicitud;
    if (!hoja || typeof solicitud !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(solicitud))
      return void res.status(400).json({ok:false,message:'Revisa tu documento, teléfono, correo y los campos obligatorios.'});
    try {
      const {data,error} = await cliente().rpc('registrar_hoja_web',{p_solicitud:solicitud,p_hoja:hoja});
      if (error?.code === 'PT429') return void res.status(429).json({ok:false,message:'Hay varios envíos recientes. Espera diez minutos o comunícate con EPSA.'});
      if (error?.code === 'PT409') return void res.status(409).json({ok:false,message:'Este envío ya fue registrado con otros datos. Solicita tu copia a EPSA antes de volver a enviar.'});
      if (error || !data?.numero || !data.fecha) throw Error();
      res.status(201).json({ok:true,data:{numero:data.numero,fecha:data.fecha,hoja}});
      void enviar().catch(() => {});
    } catch {
      res.status(503).json({ok:false,message:'No pudimos confirmar la recepción. Reintenta en esta página con los mismos datos o contacta a EPSA.'});
    }
  });
  rutas.use(autenticar(fabrica), exigirGestion);
  rutas.get('/', async (req,res) => {
    const pagina = Number(req.query.pagina ?? 0);
    if (!Number.isInteger(pagina) || pagina < 0 || pagina > 1000000) return void res.sendStatus(400);
    try {
      const {data,error,count} = await cliente().from('libro_web')
        .select('numero,fecha,hoja,enviado,intentos,acciones,respondido',{count:'exact'})
        .order('respondido',{ascending:false,nullsFirst:true}).order('numero',{ascending:false})
        .range(pagina*20,pagina*20+19);
      if (error) throw error;
      res.json({ok:true,data:{items:data,total:count}});
    } catch { res.status(503).json({ok:false,message:'No se pudo consultar el libro.'}); }
  });
  rutas.patch('/:numero',async (req,res) => {
    const numero=Number(req.params.numero), acciones=texto(req.body?.acciones,4000);
    if (!Number.isSafeInteger(numero) || numero<1 || !acciones) return void res.sendStatus(400);
    try {
      const {data,error}=await cliente().from('libro_web')
        .update({acciones,respondido:new Date().toISOString(),atendido_por:res.locals.usuario.codusu})
        .eq('numero',numero).is('respondido',null).select('numero').maybeSingle();
      if (error) throw error;
      if (!data) return void res.status(409).json({ok:false,message:'La hoja ya fue atendida o no existe. Actualiza la lista.'});
      res.json({ok:true,data});
    } catch { res.status(503).json({ok:false,message:'No se pudo registrar la atención.'}); }
  });
  return rutas;
}
