import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import express from 'express';
import nodemailer from 'nodemailer';
import { rutasLibro, validarHoja } from '../src/routes/libro.routes';
import { copiaTexto } from '../src/services/libro.service';

const contacto={nombre:'Cliente de prueba',domicilio:'Dirección ficticia, Lima',correo:'prueba@example.invalid',telefono:'000000000'};
const hoja={...contacto,conforme:true,menor:false,tipoDoc:'DNI',documento:'00000000',sede:'Web',tipo:'Reclamo',bien:'Producto',descripcion:'Producto de prueba',detalle:'Caso de prueba',pedido:'Revisión',monto:'12,50'};
test('Libro · solo acepta los datos de la hoja y normaliza soles',()=>{
  const validada=validarHoja({...hoja,acciones:'resuelto',numero:77});
  assert.ok(validada);
  assert.equal(validada.monto,'12.50');
  assert.equal('acciones' in validada,false);
  assert.equal('numero' in validada,false);
  for(const invalido of [{documento:'1'},{conforme:false},{detalle:'   '},{correo:'a@test.pe,b@test.pe'},{monto:'-1'},{tipo:'Otro'},{telefono:'12'},{pedido:'x'.repeat(2001)}]){
    assert.equal(validarHoja({...hoja,...invalido}),null);
  }
});
test('Libro · queja de menor requiere datos del representante y permite omitir el monto',()=>{
  const menor={...hoja,menor:true,tipo:'Queja',bien:'Servicio',monto:''};
  assert.equal(validarHoja(menor),null);
  assert.equal(validarHoja({...menor,representante:contacto})?.monto,null);
});
test('Libro · copia para correo con constancia y hora de Lima, sin envío real',async()=>{
  const texto=copiaTexto({numero:42,fecha:'2026-12-14T02:00:00Z',hoja:validarHoja(hoja)!});
  assert.match(texto,/EPSA-WEB-000042/);
  assert.match(texto,/13\/12\/2026/);
  assert.match(texto,/15 días hábiles/);
  assert.ok(texto.includes(hoja.pedido) && texto.includes(hoja.detalle));
  const correo=await nodemailer.createTransport({jsonTransport:true}).sendMail({from:'epsa@example.invalid',to:hoja.correo,text:texto});
  assert.equal(JSON.parse(correo.message.toString()).text,texto);
});
test('Libro · permisos, numeración, reintentos y reserva de copias en PostgreSQL', async()=>{
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    await db.exec(readFileSync('supabase/migrations/20261213175618_libro_reclamaciones_web.sql','utf8'));
    const clave=randomUUID();
    const guardar=async (id:string,datos=hoja)=>(await db.query<any>('select public.registrar_hoja_web($1,$2) as registro',[id,JSON.stringify(datos)])).rows[0].registro;
    for(const rol of ['anon','authenticated']){
      await db.exec('set role '+rol);
      await assert.rejects(db.exec('select * from public.libro_web'),/permission denied/);
      await assert.rejects(guardar(clave),/permission denied/);
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    const primera=await guardar(clave);
    assert.equal(primera.numero,1);
    assert.deepEqual(await guardar(clave),primera);
    await assert.rejects(guardar(clave,{...hoja,detalle:'Cambio'}),/Solicitud distinta/);
    assert.equal((await guardar(randomUUID())).numero,2);
    const reservar=async ()=>(await db.query<any>('select public.reservar_copia_libro() as r')).rows[0].r;
    assert.equal((await reservar()).numero,1);
    assert.equal((await reservar()).numero,2);
    assert.equal(await reservar(),null);
    await db.exec('update public.libro_web set enviado=now() where numero=1');
    await assert.rejects(db.exec('delete from public.libro_web'),/permission denied/);
    await assert.rejects(db.exec('update public.libro_web set hoja=hoja'),/permission denied/);
    for(let i=0;i<3;i++) await guardar(randomUUID());
    await assert.rejects(guardar(randomUUID()),/Demasiadas solicitudes/);
  } finally {await db.close();}
});
test('Libro · el público solo registra. La bandeja exige gerencia o administración',async()=>{
  const auth=(rol:string)=>({
    auth:{getUser:async()=>({data:{user:{id:rol}}})},
    rpc:async()=>({data:{codusu:'1',uuidusu:rol,rol}})
  } as unknown as SupabaseClient);
  const cliente=()=>({
    rpc:async()=>({data:{numero:7,fecha:'2026-12-13T17:00:00Z'}}),
    from:()=>{const q={select:()=>q,order:()=>q,range:()=>({data:[],count:0})};return q;}
  } as unknown as SupabaseClient);
  const app=express();
  app.use(express.json(),rutasLibro(auth,cliente,async()=>{throw Error('SMTP no disponible');}));
  const server=app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+(server.address() as {port:number}).port;
  try{
    const enviar=(body:unknown)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await enviar({hoja})).status,400);
    const enviada=await enviar({solicitud:randomUUID(),hoja});
    assert.equal(enviada.status,201);
    assert.equal((await enviada.json()).data.numero,7);
    assert.equal(enviada.headers.get('cache-control'),'no-store');
    assert.equal((await fetch(url)).status,401);
    for(const rol of ['Gerente','Administradora','Vendedor']){
      const headers={Authorization:'Bearer '+rol};
      assert.equal((await fetch(url,{headers})).status,rol==='Vendedor'?403:200);
      if(rol==='Vendedor')assert.equal((await fetch(url+'/7',{method:'PATCH',headers})).status,403);
    }
  }finally{server.closeAllConnections();server.close();}
});
