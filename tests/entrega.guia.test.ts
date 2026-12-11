import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearApp } from '../src/app';
import { validarRegistrarEntrega } from '../src/utils/entrega.validacion';

type Rol = 'Gerente' | 'Administradora' | 'Vendedor';
interface Perfil { codusu: string; uuidusu: string; rol: Rol }
interface ErrorRPC { code?: string; message?: string }
interface RpcCall { nombre: string; args: unknown; token: string; interno: boolean }
interface StorageCall { operacion: string; bucket: string; ruta: string; tamano?: number; mime?: string; ttl?: number; interno: boolean }
interface Respuesta { status: number; body: { ok?: boolean; message?: string; data?: Record<string, unknown> } }
const errorTransportado = (code: string): ErrorRPC => ({
  code: 'PGRST', message: JSON.stringify({ code, message: 'Mensaje interno SQL', details: null, hint: null })
});
type RpcResolver = (nombre: string, args: unknown, token: string, interno: boolean) => { data: unknown; error: ErrorRPC | null } | null;

const KEY = 'ff032000-0000-4000-8000-000000000001';
const UUIDS = {
  gerente: '00000000-0000-0000-0000-000000000001',
  admin: '00000000-0000-0000-0000-000000000002',
  vendedor: '00000000-0000-0000-0000-000000000003'
};
const perfiles: Record<string, Perfil> = {
  gerente: { codusu: '1', uuidusu: UUIDS.gerente, rol: 'Gerente' },
  admin: { codusu: '2', uuidusu: UUIDS.admin, rol: 'Administradora' },
  vendedor: { codusu: '3', uuidusu: UUIDS.vendedor, rol: 'Vendedor' }
};
const bodyBase = {
  coduni: 10, codcli: 20, modalidad: 'Embalada', fecha: '2026-11-14', receptor: 'Persona receptora QA',
  documentosPendientes: true, observacionDocumentos: 'Tarjeta y placa pendientes'
};
const entregaFinal = { conflicto: false, reutilizada: false, estado: 'Entregada', entrega: { codentrega: '90', codven: '50', coduni: '10', codcli: '20' } };

function pdf(size = 128): Buffer {
  const bytes = Buffer.alloc(size, 0x20);
  Buffer.from('%PDF-1.7\n').copy(bytes);
  Buffer.from('%%EOF').copy(bytes, size - 5);
  return bytes;
}
function png(): Buffer {
  const b = Buffer.alloc(45);
  Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(b,0);
  b.writeUInt32BE(13,8); b.write('IHDR',12,'ascii'); b.writeUInt32BE(1,16); b.writeUInt32BE(1,20);
  b[24]=8; b[25]=6; b[26]=0; b[27]=0; b[28]=0;
  b.writeUInt32BE(0,33); b.write('IEND',37,'ascii'); b.writeUInt32BE(0,41);
  return b;
}
function jpeg(): Buffer {
  const b = Buffer.alloc(100, 0);
  b[0]=0xff; b[1]=0xd8; b[2]=0xff; b[3]=0xc0; b[4]=0; b[5]=7; b[7]=1; b[9]=1;
  b[98]=0xff; b[99]=0xd9;
  return b;
}
function webp(): Buffer {
  const b = Buffer.alloc(30,0);
  b.write('RIFF',0,'ascii'); b.writeUInt32LE(22,4); b.write('WEBP',8,'ascii');
  b.write('VP8X',12,'ascii'); b.writeUInt32LE(10,16);
  return b;
}

type Config = { uploadError?: ErrorRPC; removeError?: ErrorRPC; signedError?: ErrorRPC; resolver?: RpcResolver };

async function entorno(caso: (base: string, rpc: RpcCall[], storage: StorageCall[]) => Promise<void>, config: Config = {}) {
  const rpc: RpcCall[] = []; const storage: StorageCall[] = [];
  const resolver = (nombre: string, args: unknown, token: string, interno: boolean) => {
    rpc.push({ nombre, args, token, interno });
    const resuelto = config.resolver?.(nombre,args,token,interno);
    if (resuelto) return resuelto;
    if (nombre === 'hu032_reservar_guia_entrega') return { data: { codres: '81', ruta: 'ventas/50/entregas/test.pdf', estado: 'Reservada' }, error: null };
    if (nombre === 'hu032_iniciar_limpieza_guia') return { data: { eliminar: true, ruta: 'ventas/50/entregas/test.pdf' }, error: null };
    if (nombre === 'hu032_marcar_guia_subida') return { data: { estado: 'Subida' }, error: null };
    if (nombre === 'hu032_confirmar_limpieza_guia') return { data: { cancelada: true }, error: null };
    if (nombre === 'hu032_consultar_guia_venta') return { data: { ruta: 'ventas/50/entregas/test.pdf' }, error: null };
    if (nombre === 'hu032_registrar_entrega') return { data: entregaFinal, error: null };
    return { data: { estado: 'Lista para entrega' }, error: null };
  };
  const factory = (token: string, interno = false) => ({
    auth: { getUser: async () => ({ data: { user: token === 'vencido' ? null : { id: perfiles[token]?.uuidusu ?? '00000000-0000-0000-0000-000000000099' } }, error: null }) },
    rpc: async (nombre: string, args?: unknown) => nombre === 'hu007_usuario_actual'
      ? { data: token === 'inactivo' ? null : perfiles[token] ?? null, error: null }
      : resolver(nombre,args ?? {},token,interno),
    storage: { from: (bucket: string) => ({
      upload: async (ruta: string, bytes: Buffer, options: { contentType?: string }) => {
        storage.push({ operacion: 'upload', bucket, ruta, tamano: bytes.length, mime: options.contentType, interno });
        return { data: {}, error: config.uploadError ?? null };
      },
      remove: async (rutas: string[]) => {
        storage.push({ operacion: 'remove', bucket, ruta: rutas[0] ?? '', interno });
        return { data: [], error: config.removeError ?? null };
      },
      createSignedUrl: async (ruta: string, ttl: number) => {
        storage.push({ operacion: 'signed', bucket, ruta, ttl, interno });
        return config.signedError
          ? { data: null, error: config.signedError }
          : { data: { signedUrl: 'https://storage.example/short-lived' }, error: null };
      }
    }) }
  } as unknown as SupabaseClient);
  const server = crearApp(token => factory(token), undefined, undefined, () => factory('service_role',true)).listen(0,'127.0.0.1');
  await new Promise<void>(resolve => server.once('listening',resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try { await caso(base,rpc,storage); }
  finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

function multipart(datos: Record<string, unknown>, bytes: Buffer, mime: string, nombre = 'guia.pdf'): FormData {
  const form = new FormData();
  form.append('datos',JSON.stringify(datos));
  form.append('guia',new Blob([bytes],{type:mime}),nombre);
  return form;
}
async function post(base: string, form: FormData, token = 'gerente', key = KEY): Promise<Respuesta> {
  const response = await fetch(`${base}/api/ventas/50/entrega`,{
    method:'POST',headers:{Authorization:`Bearer ${token}`,'Idempotency-Key':key},body:form
  });
  return {status:response.status,body:await response.json() as Respuesta['body']};
}

test('HU-032 guía HTTP: acepta PDF, JPEG, PNG y WEBP con bytes reales y MIME coincidente', async () => entorno(async (base,rpc,storage) => {
  const cases = [
    ['application/pdf',pdf(),'guia.pdf'],['image/jpeg',jpeg(),'guia.jpg'],
    ['image/png',png(),'guia.png'],['image/webp',webp(),'guia.webp']
  ] as const;
  for (const [mime,bytes,name] of cases) assert.equal((await post(base,multipart(bodyBase,bytes,mime,name), 'gerente',randomUUID())).status,201,mime);
  const uploads = storage.filter(call=>call.operacion==='upload');
  assert.equal(uploads.length,4);
  assert.deepEqual(uploads.map(call=>call.mime),cases.map(c=>c[0]));
  assert.ok(rpc.filter(call=>call.nombre==='hu032_reservar_guia_entrega').every(call=>call.interno));
  assert.equal(rpc.filter(call=>call.nombre==='hu032_registrar_entrega').length,4);
}));

test('HU-032 guía HTTP: reserva usa el actor autenticado para Gerente, Administradora y Vendedor', async () => entorno(async (base,rpc,storage) => {
  for (const [token,codusu] of [['gerente','1'],['admin','2'],['vendedor','3']] as const) {
    const response = await post(base,multipart(bodyBase,pdf(),'application/pdf'),token,randomUUID());
    assert.equal(response.status,201,token);
    assert.equal(response.body.ok,true,token);
  }
  const reservas=rpc.filter(call=>call.nombre==='hu032_reservar_guia_entrega');
  assert.deepEqual(reservas.map(call=>(call.args as {p_codusu:string}).p_codusu),['1','2','3']);
  assert.ok(reservas.every(call=>call.interno), 'la reserva usa el cliente privilegiado interno');
  assert.equal(storage.filter(call=>call.operacion==='upload').length,3);
}));

test('HU-032 guía HTTP: acepta exactamente 5,242,880 bytes y devuelve 413 para 5,242,881', async () => entorno(async (base,rpc,storage) => {
  const aceptado = await post(base,multipart(bodyBase,pdf(5_242_880),'application/pdf'));
  assert.equal(aceptado.status,201);
  const rechazado = await post(base,multipart(bodyBase,pdf(5_242_881),'application/pdf'),'gerente','ff032000-0000-4000-8000-000000000002');
  assert.equal(rechazado.status,413);
  assert.equal(storage.filter(call=>call.operacion==='upload').length,1);
  assert.equal(rpc.filter(call=>call.nombre==='hu032_reservar_guia_entrega').length,1);
  assert.throws(()=>validarRegistrarEntrega('50',bodyBase,KEY,{buffer:pdf(5_242_881),originalname:'grande.pdf',mimetype:'application/pdf',size:5_242_881}));
}));

test('HU-032 guía HTTP: rechaza MIME distinto de bytes, formato no permitido y campos de path enviados por el cliente', async () => entorno(async (base,rpc,storage) => {
  assert.equal((await post(base,multipart(bodyBase,png(),'application/pdf'))).status,400);
  assert.equal((await post(base,multipart(bodyBase,Buffer.from('texto plano'),'text/plain'))).status,400);
  assert.equal((await post(base,multipart({...bodyBase,rutaGuia:'ventas/otra/guia.pdf'},pdf(),'application/pdf'))).status,400);
  assert.equal(rpc.filter(call=>call.nombre==='hu032_reservar_guia_entrega').length,0);
  assert.equal(storage.filter(call=>call.operacion==='upload').length,0);
}));

test('HU-032 guía HTTP: documentos pendientes aceptan archivo solo o referencia más archivo; sin prueba requieren error', async () => entorno(async (base,rpc) => {
  assert.equal((await post(base,multipart(bodyBase,pdf(),'application/pdf'), 'gerente',randomUUID())).status,201);
  const conRef = await post(base,multipart({...bodyBase,referenciaGuia:'GR-42'},pdf(),'application/pdf'),'gerente',randomUUID());
  assert.equal(conRef.status,201);
  const args = rpc.filter(call=>call.nombre==='hu032_registrar_entrega').map(call=>call.args as Record<string,unknown>);
  assert.equal(args[0]?.p_referencia_guia,null);
  assert.equal(args[1]?.p_referencia_guia,'GR-42');
  const sinAmbos = {...bodyBase}; delete (sinAmbos as Partial<typeof bodyBase>).observacionDocumentos;
  assert.equal((await post(base,multipart(sinAmbos,pdf(),'application/pdf'),'gerente',randomUUID())).status,400);
  assert.equal((await post(base,new FormData(),'gerente',randomUUID())).status,400);
}));

test('HU-032 guía HTTP: entrega JSON existente sigue aceptando referencia escrita o documentos sin guía', async () => entorno(async (base,rpc) => {
  const headers = {Authorization:'Bearer gerente','Content-Type':'application/json','Idempotency-Key':KEY};
  const json = async (datos: Record<string,unknown>) => {
    const response=await fetch(`${base}/api/ventas/50/entrega`,{method:'POST',headers,body:JSON.stringify(datos)});
    return response.status;
  };
  assert.equal(await json({...bodyBase,documentosPendientes:false,observacionDocumentos:undefined}),201);
  assert.equal(await json({...bodyBase,referenciaGuia:'GR-OLD'}),201);
  assert.equal(rpc.filter(call=>call.nombre==='hu032_registrar_entrega').length,2);
  assert.equal(rpc.filter(call=>call.nombre==='hu032_reservar_guia_entrega').length,0);
}));

test('HU-032 guía HTTP: misma clave y archivo reproduce entrega sin otra subida; distinto hash devuelve 409', async () => {
  let reserva = 0; let final = 0;
  await entorno(async (base,rpc,storage) => {
    assert.equal((await post(base,multipart(bodyBase,pdf(),'application/pdf'))).status,201);
    assert.equal((await post(base,multipart(bodyBase,pdf(),'application/pdf'))).status,200);
    assert.equal((await post(base,multipart(bodyBase,pdf(129),'application/pdf'))).status,409);
    assert.equal(storage.filter(call=>call.operacion==='upload').length,1);
    assert.equal(rpc.filter(call=>call.nombre==='hu032_registrar_entrega').length,2);
    assert.equal(rpc.filter(call=>call.nombre==='hu032_reservar_guia_entrega').length,3);
  },{resolver:(nombre) => {
    if(nombre==='hu032_reservar_guia_entrega') {
      reserva++;
      return reserva===3 ? {data:null,error:{code:'PT698'}}
        : {data:{codres:'81',ruta:'ventas/50/entregas/test.pdf',estado:reserva===1?'Reservada':'Consumida'},error:null};
    }
    if(nombre==='hu032_registrar_entrega') {
      final++;
      return {data:{...entregaFinal,reutilizada:final===2},error:null};
    }
    return null;
  }});
});

test('HU-032 guía HTTP: upload o RPC final fallidos intentan compensación; remove fallido deja reserva de limpieza trazable', async () => {
  await entorno(async (_base,rpc,storage) => {
    const response = await post(_base,multipart(bodyBase,pdf(),'application/pdf'));
    assert.equal(response.status,409);
    assert.ok(rpc.some(call=>call.nombre==='hu032_iniciar_limpieza_guia'&&call.interno),JSON.stringify(rpc));
    assert.equal(rpc.some(call=>call.nombre==='hu032_confirmar_limpieza_guia'&&call.interno),true);
    assert.deepEqual(storage.filter(call=>call.operacion==='remove').map(call=>call.ruta),['ventas/50/entregas/test.pdf']);
  },{resolver:(nombre)=>nombre==='hu032_registrar_entrega'?{data:null,error:{code:'PT696'}}:null});
  await entorno(async (_base,rpc,storage) => {
    const response = await post(_base,multipart(bodyBase,pdf(),'application/pdf'));
    assert.equal(response.status,500);
    assert.equal(rpc.some(call=>call.nombre==='hu032_iniciar_limpieza_guia'),true);
    assert.equal(rpc.some(call=>call.nombre==='hu032_confirmar_limpieza_guia'),false);
    assert.equal(storage.some(call=>call.operacion==='remove'),true);
  },{uploadError:{code:'StorageError'},removeError:{code:'StorageError'}});
});

test('HU-032 guía HTTP: no sesión ni perfil inactivo llegan a reserva/upload; signed URL usa ruta DB y expira en 60s', async () => entorno(async (base,rpc,storage) => {
  const sinToken = await fetch(`${base}/api/ventas/50/entrega/guia/url`);
  assert.equal(sinToken.status,401);
  assert.equal((await post(base,multipart(bodyBase,pdf(),'application/pdf'), 'vencido')).status,401);
  assert.equal((await post(base,multipart(bodyBase,pdf(),'application/pdf'), 'inactivo')).status,403);
  for(const token of ['gerente','admin','vendedor']) {
    const response=await fetch(`${base}/api/ventas/50/entrega/guia/url`,{headers:{Authorization:`Bearer ${token}`}});
    assert.equal(response.status,200);
    const body=await response.json() as {data:Record<string,unknown>};
    assert.deepEqual(body.data,{url:'https://storage.example/short-lived',expiraEnSegundos:60});
    assert.doesNotMatch(JSON.stringify(body.data),/sha256|rutaguia|ventas\/\d+\/entregas/);
  }
  assert.equal(storage.filter(call=>call.operacion==='upload').length,0);
  assert.deepEqual(storage.filter(call=>call.operacion==='signed').map(call=>call.ttl),[60,60,60]);
  assert.ok(rpc.filter(call=>call.nombre==='hu032_consultar_guia_venta').every(call=>JSON.stringify(call.args).includes('codven')));
  assert.equal(JSON.stringify(rpc).includes('ruta'),false);
}));

test('HU-032 guía HTTP: vendedor no responsable e inexistente sin archivo responden controlados', async () => entorno(async (base,rpc,storage) => {
  const denied=await fetch(`${base}/api/ventas/50/entrega/guia/url`,{headers:{Authorization:'Bearer vendedor'}});
  assert.equal(denied.status,403);
  assert.equal(denied.headers.get('content-type')?.includes('application/json'),true);
  const deniedBody=await denied.json() as {message:string};
  assert.equal(deniedBody.message,'Solo el responsable comercial vigente puede confirmar esta entrega');
  const withoutFile=await fetch(`${base}/api/ventas/50/entrega/guia/url`,{headers:{Authorization:'Bearer gerente'}});
  assert.equal(withoutFile.status,404);
  assert.equal((await withoutFile.json() as {message:string}).message,'La entrega no tiene una guía adjunta');
  const missingSale=await fetch(`${base}/api/ventas/999/entrega/guia/url`,{headers:{Authorization:'Bearer gerente'}});
  assert.equal(missingSale.status,404);
  assert.equal((await missingSale.json() as {message:string}).message,'No se encontró la venta solicitada');
  assert.equal(storage.filter(call=>call.operacion==='signed').length,0);
  assert.ok(rpc.some(call=>call.nombre==='hu032_consultar_guia_venta'));
},{resolver:(nombre,args,token)=>nombre==='hu032_consultar_guia_venta'
  ? {data:null,error:errorTransportado(token==='vendedor'?'PT697':
    (args as {p_codven:string}).p_codven==='999'?'PT695':'PT710')} : null}));

test('HU-032 guía HTTP: código transportado desconocido mantiene 500 genérico', async () => entorno(async base => {
  const response=await fetch(`${base}/api/ventas/50/entrega/guia/url`,
    {headers:{Authorization:'Bearer gerente'}});
  assert.equal(response.status,500);
  assert.deepEqual(await response.json(), {ok:false,message:'Error interno al procesar la entrega'});
}, {resolver:nombre=>nombre==='hu032_consultar_guia_venta'
  ? {data:null,error:errorTransportado('PT799')} : null}));

test('HU-032 guía HTTP: signed URL falla de forma controlada y perfil inactivo no la solicita', async () => entorno(async (base,rpc,storage) => {
  const inactivo=await fetch(`${base}/api/ventas/50/entrega/guia/url`,{headers:{Authorization:'Bearer inactivo'}});
  assert.equal(inactivo.status,403);
  const fallo=await fetch(`${base}/api/ventas/50/entrega/guia/url`,{headers:{Authorization:'Bearer gerente'}});
  assert.equal(fallo.status,500);
  const cuerpo=await fallo.json() as {message:string};
  assert.equal(cuerpo.message,'Error interno al procesar la entrega');
  assert.doesNotMatch(JSON.stringify(cuerpo),/ventas\/50|\.pdf|ruta|StorageError/);
  assert.equal(rpc.filter(call=>call.nombre==='hu032_consultar_guia_venta').length,1);
  assert.equal(storage.filter(call=>call.operacion==='signed').length,1);
} , {signedError:{code:'StorageError',message:'detalle interno'}}));
