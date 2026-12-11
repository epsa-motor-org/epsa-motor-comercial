import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearApp } from '../src/app';

const uuid='00000000-0000-0000-0000-000000000001';
const key='7c7d1e1e-cc5a-42c4-8a25-2c9269c4b731';
type RpcCall={name:string;params:unknown};

async function entorno(caso:(base:string,calls:RpcCall[])=>Promise<void>,codigo:string|null,respuestas:Record<string,unknown>={}){
  const calls:RpcCall[]=[];
  const fabrica=(token:string)=>({
    auth:{getUser:async()=>({data:{user:{id:uuid}},error:null})},
    rpc:async(name:string,params?:unknown)=>{
      if(name==='hu007_usuario_actual')return{data:{codusu:'1',uuidusu:uuid,rol:'Gerente'},error:null};
      calls.push({name,params});
      if(codigo===null)return{data:Object.hasOwn(respuestas,name)?respuestas[name]:{pedido:{},reutilizada:false},error:null};
      return {data:null,error:{code:'PGRST',message:JSON.stringify({code:codigo,message:'detalle SQL privado',details:null,hint:null}),
        details:JSON.stringify({status:codigo==='PT742'?422:422,headers:{}}),hint:'secreto'}};
    }
  } as unknown as SupabaseClient);
  const server=crearApp(fabrica).listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try{await caso(base,calls);}finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
}

test('HU-031/HU-017 HTTP: GET de pedidos llama la RPC consolidada y devuelve la lista',async()=>{
  const listado={items:[{codped:'9',estado:'Pendiente de unidad'}],total:1,limite:25,offset:0};
  await entorno(async(base,calls)=>{
    const r=await fetch(`${base}/api/pedidos?q=QA&limite=25&offset=0`,{headers:{Authorization:'Bearer qa'}});
    const body=await r.json() as {ok:boolean;data:unknown};
    assert.equal(r.status,200);assert.equal(body.ok,true);assert.deepEqual(body.data,listado);
    assert.equal(calls.length,1);assert.equal(calls[0]!.name,'hu031_consultar_pedidos');
    assert.deepEqual(calls[0]!.params,{p_codped:null,p_limite:25,p_offset:0,p_buscar:'QA'});
  },null,{hu031_consultar_pedidos:listado});
});

test('HU-031/HU-017 HTTP: GET del formulario devuelve catálogo de modelos y colores',async()=>{
  const formulario={usuarioActual:{codusu:'1',rol:'Gerente'},modelos:[{codmod:'1',colores:[{codcmo:'2',nombre:'Rojo'}]}],sedes:[]};
  await entorno(async(base,calls)=>{
    const r=await fetch(`${base}/api/pedidos/formulario`,{headers:{Authorization:'Bearer qa'}});
    const body=await r.json() as {ok:boolean;data:unknown};
    assert.equal(r.status,200);assert.equal(body.ok,true);assert.deepEqual(body.data,formulario);
    assert.equal(calls.length,1);assert.equal(calls[0]!.name,'hu031_formulario');
  },null,{hu031_formulario:formulario});
});

test('HU-031/HU-017 HTTP: ambos GET mapean 42501 a 403 sin filtrar el error SQL',async()=>{
  for(const [ruta,rpc] of [['/api/pedidos','hu031_consultar_pedidos'],['/api/pedidos/formulario','hu031_formulario']] as const){
    await entorno(async(base,calls)=>{
      const r=await fetch(`${base}${ruta}`,{headers:{Authorization:'Bearer qa'}});
      const body=await r.json() as {ok:boolean;message:string};
      assert.equal(r.status,403);assert.equal(body.message,'No tienes permiso para acceder a este pedido');
      assert.ok(!JSON.stringify(body).includes('detalle SQL privado'));
      assert.equal(calls.length,1);assert.equal(calls[0]!.name,rpc);
    },'42501');
  }
});

test('HU-031/HU-017 HTTP: pedido acepta lead y color estructurado; PostgREST PT742 responde 422 sanitizado',async()=>{
  await entorno(async(base,calls)=>{
    const r=await fetch(`${base}/api/pedidos`,{method:'POST',headers:{Authorization:'Bearer qa','Content-Type':'application/json','Idempotency-Key':key},
      body:JSON.stringify({codcli:10,codmod:2,codusuResponsable:3,codsedAtencion:1,codlea:7,codcmo:5,porDefinir:false,
        color:null,techo:{decision:'Por definir'}})});
    const body=await r.json() as {message:string};
    assert.equal(r.status,422);assert.equal(body.message,'El color debe estar activo y pertenecer al modelo del pedido, o quedar Por definir');
    assert.ok(!JSON.stringify(body).includes('detalle SQL privado'));
    assert.equal(calls.length,1);assert.equal(calls[0]!.name,'hu031_crear_pedido');
    const args=calls[0]!.params as {p_datos:Record<string,unknown>};
    assert.deepEqual({codlea:args.p_datos.codlea,codcmo:args.p_datos.codcmo,porDefinir:args.p_datos.porDefinir,color:args.p_datos.color},
      {codlea:7,codcmo:5,porDefinir:false,color:null});
  },'PT742');
});

test('HU-031/HU-017 HTTP: continuar Venta valida y transporta los pagos a la RPC existente',async()=>{
  await entorno(async(base,calls)=>{
    const pago={monto:500,fecha:'2026-12-04',medioPago:'Efectivo',observacion:'Recepción de prueba',ingresoConfirmado:true};
    const r=await fetch(`${base}/api/pedidos/9/continuar`,{method:'POST',headers:{Authorization:'Bearer qa','Content-Type':'application/json','Idempotency-Key':key},
      body:JSON.stringify({versionEsperada:2,destino:'Venta',modalidad:'Crédito',pagos:[pago]})});
    assert.equal(r.status,200);
    assert.equal(calls.length,1);assert.equal(calls[0]!.name,'hu031_actualizar_pedido');
    const args=calls[0]!.params as {p_accion:string;p_datos:Record<string,unknown>};
    assert.equal(args.p_accion,'continuar');assert.deepEqual(args.p_datos.pagos,[{...pago,referencia:null,rutaEvidencia:null,codusuConfirmador:null}]);
    const noAplica=await fetch(`${base}/api/pedidos/9/continuar`,{method:'POST',headers:{Authorization:'Bearer qa','Content-Type':'application/json','Idempotency-Key':key},
      body:JSON.stringify({versionEsperada:2,destino:'Separacion',pagos:[pago]})});
    assert.equal(noAplica.status,400);assert.equal(calls.length,1);
  },null);
});

test('HU-031/HU-017 HTTP: el exceso de efectivo recibido como PGRST PT741 responde 422 sin filtrar detalles',async()=>{
  await entorno(async(base,calls)=>{
    const r=await fetch(`${base}/api/pedidos/9/adelanto`,{method:'POST',headers:{Authorization:'Bearer qa','Content-Type':'application/json','Idempotency-Key':key},
      body:JSON.stringify({versionEsperada:1,monto:1000.01,fecha:'2026-12-04',medioPago:'Efectivo',
        observacion:'Recepción de prueba',ingresoConfirmado:true})});
    const body=await r.json() as {message:string};
    assert.equal(r.status,422);assert.equal(body.message,'El efectivo acumulado de la operación no puede superar S/ 2,000.00');
    assert.ok(!JSON.stringify(body).includes('detalle SQL privado'));
    assert.equal(calls.length,1);assert.equal(calls[0]!.name,'hu031_actualizar_pedido');
  },'PT741');
});

test('HU-031/HU-017 HTTP: Depósito pasa al RPC como medio bancarizado y un medio desconocido no se envía',async()=>{
  await entorno(async(base,calls)=>{
    const ruta='pedidos/9/deposito.pdf';
    const r=await fetch(`${base}/api/pedidos/9/adelanto`,{method:'POST',headers:{Authorization:'Bearer qa','Content-Type':'application/json','Idempotency-Key':key},
      body:JSON.stringify({versionEsperada:1,monto:1500,fecha:'2026-12-04',medioPago:'Depósito',referencia:'OP-PED-DEP',
        rutaEvidencia:ruta,codusuConfirmador:1,ingresoConfirmado:true})});
    assert.equal(r.status,200);assert.equal(calls.length,1);
    const args=calls[0]!.params as {p_datos:Record<string,unknown>};
    assert.equal(args.p_datos.medioPago,'Depósito');assert.equal(args.p_datos.referencia,'OP-PED-DEP');
    assert.equal(args.p_datos.rutaEvidencia,ruta);assert.equal(args.p_datos.codusuConfirmador,1);
    const invalid=await fetch(`${base}/api/pedidos/9/adelanto`,{method:'POST',headers:{Authorization:'Bearer qa','Content-Type':'application/json','Idempotency-Key':key},
      body:JSON.stringify({versionEsperada:1,monto:100,fecha:'2026-12-04',medioPago:'Yape',ingresoConfirmado:true})});
    assert.equal(invalid.status,422);assert.equal(calls.length,1);
  },null);
});
