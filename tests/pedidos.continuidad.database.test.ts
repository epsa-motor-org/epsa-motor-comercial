import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { basePedido, IDENTIDADES_PEDIDO } from './helpers/pedido.fixture';

test('HU-031: adelantos, propuesta, continuidad atómica, cancelación y techo físico',async t=>{
 const db=await basePedido();
 const login=async(i=0)=>db.exec(`RESET ROLE;SET ROLE authenticated;SELECT set_config('request.jwt.claim.sub','${IDENTIDADES_PEDIDO[i]}',false)`);
 const val=async<T=any>(sql:string,args:unknown[]=[]) => (await db.query<{r:T}>(sql,args)).rows[0]!.r;
 const own=async<T>(fn:()=>Promise<T>)=>{await db.exec('RESET ROLE');try{return await fn();}finally{await login();}};
 const datos=()=>({codcli:1,codmod:1,codusuResponsable:3,codsedAtencion:1,codcmo:1,porDefinir:false,techo:{decision:'Por definir'}});
 const crear=async(extra:Record<string,unknown>={})=>(await val('SELECT public.hu031_crear_pedido($1::jsonb,$2::uuid) r',[JSON.stringify({...datos(),...extra}),randomUUID()])).pedido;
 const act=async(p:any,accion:string,d:Record<string,unknown>,key=randomUUID())=>(await val('SELECT public.hu031_actualizar_pedido($1,$2,$3::jsonb,$4::uuid) r',[p.codped,accion,JSON.stringify({versionEsperada:p.version,...d}),key]));
 const pago=(monto=100)=>({monto,fecha:'2026-11-19',medioPago:'Efectivo',observacion:'PRUEBA QA CODEX recibido en caja',ingresoConfirmado:true});
 const pagoVentaEfectivo=(monto:number)=>({monto,fecha:'2026-12-04',medioPago:'Efectivo',referencia:null,
   rutaEvidencia:null,observacion:'PRUEBA QA CODEX efectivo de venta',ingresoConfirmado:true,codusuConfirmador:null});
 const crearVentaConPagos=(coduni:string,pagos:unknown[],key=randomUUID(),techo:unknown={decision:'Por definir'})=>val(`SELECT public.hu006_crear_venta_http(
   $1,1,3,1,'2026-12-04','Crédito',NULL,NULL,$2::jsonb,$4::jsonb,NULL,NULL,'PRUEBA QA CODEX HU-017',$3::uuid,
   0,NULL,NULL,false,NULL) r`,[coduni,JSON.stringify(pagos),key,techo===null?null:JSON.stringify(techo)]);
 const crearSeparacionEfectivo=(coduni:string,monto:number,key=randomUUID())=>val(`SELECT public.hu005_crear_separacion(
   $1,1,3,NULL,$2,'2026-12-04','Efectivo',NULL,NULL,'PRUEBA QA CODEX efectivo recibido',true,$3::uuid,'Por definir',NULL) r`,
   [coduni,monto,key]);
 const error=(code:string)=>(e:unknown)=>{const x=e as {code?:string;message?:string};if(x.code===code)return true;if(x.code==='PGRST'){try{return(JSON.parse(x.message??'{}') as {code?:string}).code===code;}catch{return false;}}return false;};
 let unidad=0;
 const nuevaUnidad=async()=>own(async()=>{
   const n=++unidad;
   const c=await val("INSERT INTO compra(codmod,codusu,colcom,cancom) VALUES(1,1,'Rojo',1) RETURNING codcom::text r");
   await db.query("INSERT INTO factura_compra(codcom,emisor,numero,fecha_emision,cantidad_motos,codusu)VALUES($1,'QA',$2,'2026-11-19',1,1)",[c,`EPSA-TEST-FACTURA-${n}`]);
   return val("INSERT INTO unidad(codcom,codmod,nummotuni,chauni,coluni)VALUES($1,1,$2,$3,'Rojo')RETURNING coduni::text r",[c,`EPSA-TEST-MOT-${n}`,`EPSA-TEST-VIN-${n}`]);
 });
 try{
  await login();
  await t.test('adelanto sin unidad queda una vez; reintento no duplica',async()=>{
    const p=await crear();const k=randomUUID();const a=await act(p,'adelanto',pago(),k);const b=await act(p,'adelanto',pago(),k);
    assert.equal(a.pedido.totalRecibido,100);assert.equal(b.reutilizada,true);assert.equal(b.pedido.pagos.length,1);assert.equal(b.pedido.coduniPropuesta,null);
  });
  await t.test('99.99, cero, negativo, exceso y futuro se rechazan sin recibo parcial',async()=>{
    const p=await crear();for(const d of [pago(99.99),pago(0),pago(-1),pago(999999),{...pago(),fecha:'2999-01-01'}])await assert.rejects(()=>act(p,'adelanto',d),error('PT422'));
    assert.equal((await val('SELECT public.hu031_consultar_pedidos($1) r',[p.codped])).totalRecibido,0);
  });
  await t.test('transferencia exige evidencia propia del pedido y gerente activo',async()=>{
    const p=await crear();const ruta=`pedidos/${p.codped}/${randomUUID()}.pdf`;
    const d={...pago(),medioPago:'Transferencia',referencia:'EPSA-TEST-OP',rutaEvidencia:ruta,codusuConfirmador:1};
    await assert.rejects(()=>act(p,'adelanto',d),error('PT422'));
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('pedidos-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[0]]));
    const a=await act(p,'adelanto',d);assert.equal(a.pedido.pagos[0].rutaEvidencia,ruta);assert.equal(a.pedido.pagos[0].confirmadoPor,'1');
    const otro=await crear();await assert.rejects(()=>act(otro,'adelanto',d),error('PT422'));
  });
  await t.test('HU-005 CP-017-18: Depósito exige referencia/evidencia y no consume el tope de efectivo',async()=>{
    const u=await nuevaUnidad();const ruta=`separaciones/${u}/${randomUUID()}.pdf`;const key=randomUUID();
    const crearDeposito=(referencia:string|null,rutaEvidencia:string|null,confirmador:number|null=1,medio='Depósito')=>val(`SELECT public.hu005_crear_separacion(
      $1,1,3,$4,2000.01,'2026-12-04',$5,$2,$3,NULL,true,$6::uuid,'Por definir',NULL) r`,
      [u,referencia,rutaEvidencia,confirmador,medio,key]);
    await assert.rejects(()=>crearDeposito(null,ruta),error('PT400'));
    await assert.rejects(()=>crearDeposito('OP-HU017-SEP-DEPOSITO',ruta),error('PT434'));
    await assert.rejects(()=>crearDeposito('OP-HU017-SEP-DEPOSITO',ruta,null),error('PT433'));
    await assert.rejects(()=>crearDeposito('OP-HU017-SEP-DEPOSITO',ruta,3),error('PT433'));
    await assert.rejects(()=>crearDeposito('OP-HU017-SEP-DEPOSITO',ruta,1,'Yape'),error('PT400'));
    assert.equal(await own(()=>val<number>('SELECT count(*)::int r FROM separacion WHERE coduni=$1',[u])),0,
      'los rechazos de validación no comprometen la unidad');
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('separaciones-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[0]]));
    const separacion=await crearDeposito('OP-HU017-SEP-DEPOSITO',ruta);
    assert.equal(separacion.medioPago,'Depósito');assert.equal(separacion.reutilizada,false);
    assert.equal(Number(await own(()=>val('SELECT monadesep r FROM separacion WHERE codsep=$1',[separacion.codsep]))),2000.01);
    const replay=await crearDeposito('OP-HU017-SEP-DEPOSITO',ruta);
    assert.equal(replay.reutilizada,true);
    assert.equal(await own(()=>val('SELECT count(*)::int r FROM separacion WHERE idempotenciasep=$1',[key])),1);
  });
  await t.test('propuesta sin adelanto conserva stock libre; tercero puede vender',async()=>{
    const p=await crear();const u=await nuevaUnidad();const x=(await act(p,'proponer',{coduni:u})).pedido;
    assert.equal(x.estado,'Unidad propuesta');assert.equal(await own(()=>val('SELECT estcomuni r FROM unidad WHERE coduni=$1',[u])),'Disponible');
    await own(()=>db.query("INSERT INTO venta(coduni,codcli,codusu,modcomven)VALUES($1,1,1,'Crédito')",[u]));
    await assert.rejects(()=>act(x,'continuar',{destino:'Venta',modalidad:'Crédito'}),error('PT409'));
    assert.equal((await val('SELECT public.hu031_consultar_pedidos($1) r',[p.codped])).estado,'Unidad propuesta');
  });
  await t.test('sin adelanto no crea separación ni pago cero',async()=>{
    const p=await crear();const u=await nuevaUnidad();const x=(await act(p,'proponer',{coduni:u})).pedido;
    await assert.rejects(()=>act(x,'continuar',{destino:'Separacion'}),error('PT422'));
    assert.equal(await own(()=>val('SELECT count(*)::int r FROM separacion WHERE coduni=$1',[u])),0);
  });
  await t.test('venta a crédito sin adelanto constituye compromiso legítimo',async()=>{
    const p=await crear();const u=await nuevaUnidad();const x=(await act(p,'proponer',{coduni:u})).pedido;
    const y=(await act(x,'continuar',{destino:'Venta',modalidad:'Crédito'})).pedido;
    assert.equal(y.estado,'Vinculado');assert.ok(y.codven);assert.equal(y.codsep,null);assert.equal(y.totalRecibido,0);
    assert.equal(await own(()=>val('SELECT estcomuni r FROM unidad WHERE coduni=$1',[u])),'Vendida');
    assert.equal(await own(()=>val('SELECT codlea::text r FROM venta WHERE codven=$1',[y.codven])),null);
  });
  await t.test('varios recibos originales se conservan en separación sin duplicar pagoventa',async()=>{
    let p=await crear();p=(await act(p,'adelanto',pago(100))).pedido;p=(await act(p,'adelanto',pago(50))).pedido;
    const u=await nuevaUnidad();p=(await act(p,'proponer',{coduni:u})).pedido;const k=randomUUID();const x=await act(p,'continuar',{destino:'Separacion'},k);
    assert.equal(x.pedido.totalRecibido,150);assert.equal(x.pedido.pagos.length,2);assert.ok(x.pedido.codsep);
    const s=await own(()=>val('SELECT row_to_json(s) r FROM separacion s WHERE codsep=$1',[x.pedido.codsep]));assert.equal(s.monadesep,150);assert.equal(String(s.codpedorigen),p.codped);assert.equal(s.metpagsep,'Adelanto de pedido');
    assert.equal(await own(()=>val('SELECT count(*)::int r FROM pagoventa')),0);
    const replay=await act(p,'continuar',{destino:'Separacion'},k);assert.equal(replay.reutilizada,true);assert.equal(replay.pedido.codsep,x.pedido.codsep);
  });
  await t.test('venta con descuento y techo distinto conserva dinero y físico; sin doble cobro',async()=>{
    const cat=await val('SELECT public.hu031_formulario() r');const lona=cat.tiposTecho.find((x:any)=>x.nombre==='Lona');
    const clasico=cat.tiposTecho.find((x:any)=>x.nombre==='Techo clásico de fibra');
    let p=await crear({techo:{decision:'Con techo',codtte:Number(lona.codtte)}});p=(await act(p,'adelanto',pago(100))).pedido;
    const u=await nuevaUnidad();await own(()=>db.query('UPDATE unidad SET codtte=$1 WHERE coduni=$2',[clasico.codtte,u]));
    await own(()=>db.query("UPDATE preparacionunidad SET esttecho='Instalado' WHERE coduni=$1",[u]));
    await assert.rejects(()=>act(p,'proponer',{coduni:u}),error('PT422'));
    p=(await act(p,'proponer',{coduni:u,adecuacionAceptada:true})).pedido;
    assert.equal(p.unidadPropuesta.techoFisico,'Techo clásico de fibra');
    const x=(await act(p,'continuar',{destino:'Venta',modalidad:'Crédito',adecuacionAceptada:true,descuento:300,motivoDescuento:'PRUEBA QA CODEX autorizado',codusuAutorizadorDescuento:1,confirmacionTelefonicaRecibida:true})).pedido;
    const v=await val('SELECT public.hu006_venta_de_unidad_http($1) r',[u]);
    assert.equal(v.importe,18235);assert.equal(v.totalRecibido,100);assert.equal(v.saldo,18135);assert.equal(x.pagos.length,1);
    const recargado=await val('SELECT public.hu031_consultar_pedidos($1) r',[x.codped]);
    assert.equal(recargado.operacion.venta.total,18235);assert.equal(recargado.operacion.venta.saldo,18135);
    assert.equal(recargado.operacion.venta.descuento,300);assert.equal(recargado.operacion.coduni,u);
    assert.equal(await own(()=>val('SELECT codtte::text r FROM unidad WHERE coduni=$1',[u])),clasico.codtte);
    assert.equal(await own(()=>val('SELECT count(*)::int r FROM pagoventa WHERE codven=$1',[x.codven])),0);
  });
  await t.test('separación originada en pedido continúa por HU006 y corrige moto por HU022 sin perder dinero',async()=>{
    let p=await crear();p=(await act(p,'adelanto',pago())).pedido;
    const u=await nuevaUnidad();p=(await act(p,'proponer',{coduni:u})).pedido;
    p=(await act(p,'continuar',{destino:'Separacion'})).pedido;
    const v=await val(`SELECT public.hu006_crear_venta_http($1,1,3,1,'2026-11-19','Crédito',0,null,'[]'::jsonb,
      '{"decision":"Por definir"}'::jsonb,null,null,'PRUEBA QA CODEX',$2::uuid,0,null,null,false) r`,[u,randomUUID()]);
    assert.equal(v.totalRecibido,100);assert.equal(v.saldo,18235);
    const otra=await nuevaUnidad();
    await val('SELECT public.hu022_corregir_venta($1,null,$2,1,$3,$4::uuid) r',[v.codven,otra,'PRUEBA QA CODEX corrección legítima',randomUUID()]);
    const x=await val('SELECT public.hu031_consultar_pedidos($1) r',[p.codped]);
    assert.equal(x.operacion.codven,v.codven);assert.equal(x.operacion.coduni,otra);assert.equal(x.totalRecibido,100);
    assert.equal(x.operacion.venta.recibido,100);assert.equal(x.pagos.length,1);
    assert.equal(await own(()=>val('SELECT codpedorigen::text r FROM separacion WHERE codsep=$1',[p.codsep])),p.codped);
    assert.equal(await own(()=>val('SELECT count(*)::int r FROM pagoventa WHERE codven=$1',[v.codven])),0);
  });
  await t.test('recibos históricos y techo no se falsean al proyectar un pedido pagado completo',async()=>{
    const cat=await val('SELECT public.hu031_formulario() r');const lona=cat.tiposTecho.find((x:any)=>x.nombre==='Lona');
    let p=await crear({techo:{decision:'Con techo',codtte:Number(lona.codtte)}});
    const ruta=`pedidos/${p.codped}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('pedidos-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[2]]));
    p=(await act(p,'adelanto',{...pago(18535),medioPago:'Transferencia',referencia:'OP-HU031-COMPLETO',rutaEvidencia:ruta,codusuConfirmador:1})).pedido;
    // Fixture de envejecimiento: simula el paso de 45 días sin cobrar otra vez.
    await own(()=>db.query("UPDATE pagopedidocliente SET fecha=(now() AT TIME ZONE 'America/Lima')::date-45 WHERE codped=$1",[p.codped]));
    const u=await nuevaUnidad();p=(await act(p,'proponer',{coduni:u})).pedido;
    const x=(await act(p,'continuar',{destino:'Venta',modalidad:'Contado'})).pedido;
    assert.equal(x.operacion.venta.total,18535);assert.equal(x.operacion.venta.recibido,18535);assert.equal(x.operacion.venta.saldo,0);
    assert.equal(await own(()=>val('SELECT (fecpagsep=(now() AT TIME ZONE \'America/Lima\')::date-45) r FROM separacion WHERE codsep=$1',[x.codsep])),true);
    assert.equal(await own(()=>val('SELECT count(*)::int r FROM pagoventa WHERE codven=$1',[x.codven])),0);
  });
  await t.test('HU-017 CP-017-14: lead del pedido pasa a la venta solo al convertir; adelanto e idempotencia se conservan',async()=>{
    const antes=await own(()=>val<number>('SELECT count(*)::int r FROM unidad'));
    const codlea=await own(()=>val<string>(`INSERT INTO public.lead(codmod,codusu,codcli,nomlea,orilea,canlea,estlea)
      VALUES(1,3,1,'Lead origen pedido CP-017-14','Manual','Llamada','Contactado') RETURNING codlea::text r`));
    let p=await crear({codlea:Number(codlea)});
    assert.deepEqual(p.lead,{codlea,etapa:'Contactado'});
    assert.equal(await own(()=>val<number>('SELECT count(*)::int r FROM unidad')),antes,'crear pedido no crea una moto');
    const claveAdelanto=randomUUID();const solicitudAdelanto=pago(100);
    const pedidoAntesAdelanto=p;
    p=(await act(pedidoAntesAdelanto,'adelanto',solicitudAdelanto,claveAdelanto)).pedido;
    const replayAdelanto=await act(pedidoAntesAdelanto,'adelanto',solicitudAdelanto,claveAdelanto);
    assert.equal(replayAdelanto.reutilizada,true);
    assert.equal(replayAdelanto.pedido.totalRecibido,100);
    assert.deepEqual(await own(()=>val<{etapa:string;eventos:number}>(`SELECT jsonb_build_object('etapa',estlea,
      'eventos',(SELECT count(*)::int FROM historialetapalead WHERE codlea=$1)) r FROM lead WHERE codlea=$1`,[codlea])),
      {etapa:'Contactado',eventos:0},'ni crear ni adelantar convierte o agrega transición de venta');
    assert.equal(await own(()=>val<number>('SELECT count(*)::int r FROM unidad')),antes,'el adelanto tampoco altera inventario');
    const unidadReal=await nuevaUnidad();
    p=(await act(p,'proponer',{coduni:unidadReal})).pedido;
    const body={destino:'Venta',modalidad:'Crédito',pagos:[]};const claveVenta=randomUUID();
    const resultado=await act(p,'continuar',body,claveVenta);
    assert.equal(resultado.pedido.estado,'Vinculado');
    assert.deepEqual(resultado.pedido.lead,{codlea,etapa:'Convertido'});
    assert.equal(resultado.pedido.totalRecibido,100);
    assert.equal(resultado.pedido.pagos.length,1);
    assert.equal(resultado.pedido.pagos[0].medioPago,'Efectivo');
    const replay=await act(p,'continuar',body,claveVenta);
    assert.equal(replay.reutilizada,true);
    assert.equal(replay.pedido.codven,resultado.pedido.codven);
    const persisted=await own(()=>val<{ventas:number;separaciones:number;pagosPedido:number;pagosVenta:number;transiciones:number;
      lead:string;recibido:number;unidad:string}>(`SELECT jsonb_build_object(
        'ventas',(SELECT count(*)::int FROM venta WHERE codven=$1),
        'separaciones',(SELECT count(*)::int FROM separacion WHERE codpedorigen=$2),
        'pagosPedido',(SELECT count(*)::int FROM pagopedidocliente WHERE codped=$2),
        'pagosVenta',(SELECT count(*)::int FROM pagoventa WHERE codven=$1),
        'transiciones',(SELECT count(*)::int FROM historialetapalead WHERE codlea=$3 AND origen='Venta'),
        'lead',(SELECT estlea FROM lead WHERE codlea=$3),'recibido',((public.hu006_venta_de_unidad_http($4))->>'totalRecibido')::numeric,
        'unidad',(SELECT estcomuni FROM unidad WHERE coduni=$4)) r`,
      [resultado.pedido.codven,p.codped,codlea,unidadReal]));
    assert.deepEqual(persisted,{ventas:1,separaciones:1,pagosPedido:1,pagosVenta:0,transiciones:1,
      lead:'Convertido',recibido:100,unidad:'Vendida'});
  });
  await t.test('HU-017 CP-017-14: conversión vuelve a validar comprador y responsable vigente del lead',async()=>{
    await own(()=>db.query("INSERT INTO public.cliente(nomcli,apepatcli,telcli)VALUES('Comprador Revalidación','QA','987654325')"));
    for(const cambio of ['comprador','responsable'] as const){
      const codlea=await own(()=>val<string>(`INSERT INTO public.lead(codmod,codusu,codcli,nomlea,orilea,canlea,estlea)
        VALUES(1,3,1,'Lead revalidado HU-017','Manual','Llamada','En seguimiento') RETURNING codlea::text r`));
      let p=await crear({codlea:Number(codlea)});const unidadReal=await nuevaUnidad();
      await login(2);p=(await act(p,'proponer',{coduni:unidadReal})).pedido;
      await own(()=>db.query(cambio==='comprador'
        ? 'UPDATE public.lead SET codcli=2 WHERE codlea=$1'
        : 'UPDATE public.lead SET codusu=4 WHERE codlea=$1',[codlea]));
      await login(2);
      await assert.rejects(()=>act(p,'continuar',{destino:'Venta',modalidad:'Crédito'}),error(cambio==='comprador'?'PT745':'PT744'));
      assert.deepEqual(await own(()=>val<{estadoPedido:string;ventas:number;unidad:string}>(`SELECT jsonb_build_object(
        'estadoPedido',p.estadoped,'ventas',(SELECT count(*)::int FROM venta WHERE coduni=$2),
        'unidad',(SELECT estcomuni FROM unidad WHERE coduni=$2)) r FROM pedidocliente p WHERE p.codped=$1`,[p.codped,unidadReal])),
        {estadoPedido:'Unidad propuesta',ventas:0,unidad:'Disponible'});
    }
  });
  await t.test('HU-017 CP-017-18: efectivo acumulado de separación permite 1999.99 y 2000, rechaza 2000.01 sin escritura',async()=>{
    for(const monto of [1999.99,2000]){
      const u=await nuevaUnidad();const sep=await crearSeparacionEfectivo(u,monto);
      assert.ok(sep.codsep);assert.equal(Number(await own(()=>val<number|string>('SELECT monadesep r FROM separacion WHERE codsep=$1',[sep.codsep]))),monto);
    }
    const u=await nuevaUnidad();
    await assert.rejects(()=>crearSeparacionEfectivo(u,2000.01),error('PT741'));
    assert.deepEqual(await own(()=>val<{separaciones:number;estado:string}>(`SELECT jsonb_build_object(
      'separaciones',(SELECT count(*)::int FROM separacion WHERE coduni=$1),'estado',estcomuni) r FROM unidad WHERE coduni=$1`,[u])),
      {separaciones:0,estado:'Disponible'},'el trigger PostgreSQL revierte la escritura y no compromete la unidad');
  });
  await t.test('HU-017 CP-017-18: pedido suma abonos, admite mezcla con transferencia, replay no suma y revierte el exceso',async()=>{
    let p=await crear();
    p=(await act(p,'adelanto',pago(1000))).pedido;
    const claveReplay=randomUUID();const mismoAbono=pago(999.99);
    const primero=await act(p,'adelanto',mismoAbono,claveReplay);
    assert.equal(primero.pedido.totalRecibido,1999.99);
    const replay=await act(p,'adelanto',mismoAbono,claveReplay);
    assert.equal(replay.reutilizada,true);assert.equal(replay.pedido.totalRecibido,1999.99);
    assert.equal(replay.pedido.pagos.length,2);
    let exacto=await crear();exacto=(await act(exacto,'adelanto',pago(1000))).pedido;
    exacto=(await act(exacto,'adelanto',pago(1000))).pedido;
    assert.equal(exacto.totalRecibido,2000);
    let excedido=await crear();excedido=(await act(excedido,'adelanto',pago(1000))).pedido;
    const versionAntes=excedido.version;
    await assert.rejects(()=>act(excedido,'adelanto',pago(1000.01)),error('PT741'));
    const sinParcial=await val('SELECT public.hu031_consultar_pedidos($1) r',[excedido.codped]);
    assert.equal(sinParcial.totalRecibido,1000);assert.equal(sinParcial.version,versionAntes);assert.equal(sinParcial.pagos.length,1);
    let mixto=await crear();mixto=(await act(mixto,'adelanto',pago(1500))).pedido;
    const ruta=`pedidos/${mixto.codped}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('pedidos-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[0]]));
    mixto=(await act(mixto,'adelanto',{...pago(600),medioPago:'Transferencia',referencia:'OP-HU017-MIXTA',
      rutaEvidencia:ruta,codusuConfirmador:1})).pedido;
    assert.equal(mixto.totalRecibido,2100);assert.equal(mixto.pagos.filter((x:any)=>x.medioPago==='Efectivo').reduce((s:number,x:any)=>s+x.monto,0),1500);
  });
  await t.test('HU-017 CP-017-18: adelanto Depósito requiere evidencia, replay conserva una fila y no se suma como efectivo',async()=>{
    let p=await crear();const ruta=`pedidos/${p.codped}/${randomUUID()}.pdf`;const key=randomUUID();
    const deposito={...pago(1500),medioPago:'Depósito',referencia:'OP-HU017-PED-DEPOSITO',rutaEvidencia:ruta,codusuConfirmador:1};
    await assert.rejects(()=>act(p,'adelanto',{...deposito,referencia:null}),error('PT422'));
    await assert.rejects(()=>act(p,'adelanto',{...deposito,codusuConfirmador:null}),error('PT422'));
    await assert.rejects(()=>act(p,'adelanto',{...deposito,codusuConfirmador:3}),error('PT422'));
    await assert.rejects(()=>act(p,'adelanto',{...deposito,medioPago:'Yape'}),error('PT422'));
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('pedidos-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[0]]));
    const primero=await act(p,'adelanto',deposito,key);
    assert.equal(primero.pedido.pagos[0].medioPago,'Depósito');assert.equal(primero.pedido.totalRecibido,1500);
    const replay=await act(p,'adelanto',deposito,key);
    assert.equal(replay.reutilizada,true);assert.equal(replay.pedido.pagos.length,1);
    await assert.rejects(()=>act(primero.pedido,'adelanto',{...pago(100),medioPago:'Depósito',
      referencia:'OP-HU017-PED-DEPOSITO',rutaEvidencia:ruta,codusuConfirmador:1}),error('PT409'));
    assert.equal((await val('SELECT public.hu031_consultar_pedidos($1) r',[p.codped])).pagos.length,1,
      'la referencia bancarizada única evita duplicar otro abono');
    const efectivo=await act(primero.pedido,'adelanto',pago(2000));
    assert.equal(efectivo.pedido.totalRecibido,3500);
    assert.equal(Number(await own(()=>val<number|string>('SELECT coalesce(sum(monto),0) r FROM pagopedidocliente WHERE codped=$1 AND medio=\'Efectivo\'',[p.codped]))),2000);
  });
  await t.test('HU-017 CP-017-18: pagos directos de venta suman solo efectivo y el exceso revierte venta/pagos/unidad',async()=>{
    for(const monto of [1999.99,2000]){
      const unidadReal=await nuevaUnidad();
      const clave=monto===1999.99?randomUUID():undefined;
      const venta=await crearVentaConPagos(unidadReal,[pagoVentaEfectivo(monto)],clave);
      assert.equal(venta.totalRecibido,monto);
      if(clave){
        const replay=await crearVentaConPagos(unidadReal,[pagoVentaEfectivo(monto)],clave);
        assert.equal(replay.reutilizada,true);assert.equal(replay.totalRecibido,monto);
        assert.equal(await own(()=>val<number>('SELECT count(*)::int r FROM pagoventa WHERE codven=$1',[venta.codven])),1);
      }
    }
    for(const pagos of [[pagoVentaEfectivo(2000.01)],[pagoVentaEfectivo(1000),pagoVentaEfectivo(1000.01)]]){
      const unidadReal=await nuevaUnidad();
      await assert.rejects(()=>crearVentaConPagos(unidadReal,pagos),error('PT741'));
      assert.deepEqual(await own(()=>val<{ventas:number;pagos:number;estado:string}>(`SELECT jsonb_build_object(
        'ventas',(SELECT count(*)::int FROM venta WHERE coduni=$1),
        'pagos',(SELECT count(*)::int FROM pagoventa pg JOIN venta v USING(codven) WHERE v.coduni=$1),
        'estado',estcomuni) r FROM unidad WHERE coduni=$1`,[unidadReal])),
        {ventas:0,pagos:0,estado:'Disponible'});
    }
    const unidadMixta=await nuevaUnidad();const ruta=`ventas/${unidadMixta}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('ventas-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[0]]));
    const mixto=await crearVentaConPagos(unidadMixta,[pagoVentaEfectivo(1500),{monto:600,fecha:'2026-12-04',
      medioPago:'Transferencia',referencia:'OP-HU017-VENTA-MIXTA',rutaEvidencia:ruta,observacion:null,
      ingresoConfirmado:true,codusuConfirmador:1}]);
    assert.equal(mixto.totalRecibido,2100);
  });
  await t.test('HU-017 CP-017-18: pago Depósito en venta requiere datos bancarios y no consume el tope de efectivo',async()=>{
    const unidadReal=await nuevaUnidad();const ruta=`ventas/${unidadReal}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('ventas-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[0]]));
    const deposito={monto:1500,fecha:'2026-12-04',medioPago:'Depósito',referencia:'OP-HU017-VENTA-DEPOSITO',
      rutaEvidencia:ruta,observacion:null,ingresoConfirmado:true,codusuConfirmador:1};
    await assert.rejects(()=>crearVentaConPagos(unidadReal,[{...deposito,referencia:null}]),error('PT615'));
    await assert.rejects(()=>crearVentaConPagos(unidadReal,[{...deposito,codusuConfirmador:null}]),error('PT617'));
    await assert.rejects(()=>crearVentaConPagos(unidadReal,[{...deposito,codusuConfirmador:3}]),error('PT617'));
    await assert.rejects(()=>crearVentaConPagos(unidadReal,[{...deposito,medioPago:'Cheque'}]),error('PT609'));
    const venta=await crearVentaConPagos(unidadReal,[deposito,pagoVentaEfectivo(2000)]);
    assert.equal(venta.totalRecibido,3500);assert.equal(venta.pagos.length,2);
    assert.equal(venta.pagos[0].medioPago,'Depósito');
    assert.equal(Number(await own(()=>val<number|string>('SELECT coalesce(sum(montopagven),0) r FROM pagoventa WHERE codven=$1 AND metpagven=\'Efectivo\'',[venta.codven]))),2000);

    const otraUnidad=await nuevaUnidad();const otraRuta=`ventas/${otraUnidad}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('ventas-evidencia',$1,$2)",[otraRuta,IDENTIDADES_PEDIDO[0]]));
    const depositoSobreTopeEfectivo=await crearVentaConPagos(otraUnidad,[{...deposito,monto:2000.01,
      rutaEvidencia:otraRuta,referencia:'OP-HU017-VENTA-DEPOSITO-2'}]);
    assert.equal(depositoSobreTopeEfectivo.totalRecibido,2000.01,
      'un pago bancarizado puede superar por sí solo el límite de efectivo');

    const unidadEfectivoExcedido=await nuevaUnidad();const rutaMixta=`ventas/${unidadEfectivoExcedido}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('ventas-evidencia',$1,$2)",[rutaMixta,IDENTIDADES_PEDIDO[0]]));
    await assert.rejects(()=>crearVentaConPagos(unidadEfectivoExcedido,[
      {...deposito,monto:1500,rutaEvidencia:rutaMixta,referencia:'OP-HU017-VENTA-DEPOSITO-3'},
      pagoVentaEfectivo(2000.01),
    ]),error('PT741'));
    assert.deepEqual(await own(()=>val<{ventas:number;pagos:number;estado:string}>(`SELECT jsonb_build_object(
      'ventas',(SELECT count(*)::int FROM venta WHERE coduni=$1),
      'pagos',(SELECT count(*)::int FROM pagoventa pg JOIN venta v USING(codven) WHERE v.coduni=$1),
      'estado',estcomuni) r FROM unidad WHERE coduni=$1`,[unidadEfectivoExcedido])),
      {ventas:0,pagos:0,estado:'Disponible'},'el exceso de efectivo revierte la venta y sus pagos');
  });
  await t.test('HU-017 CP-017-18: HU-005 -> HU-006 cuenta el adelanto en efectivo una sola vez',async()=>{
    const unidadAceptada=await nuevaUnidad();await crearSeparacionEfectivo(unidadAceptada,1500);
    const venta=await crearVentaConPagos(unidadAceptada,[pagoVentaEfectivo(500)],randomUUID(),null);
    assert.equal(venta.totalRecibido,2000);assert.equal(venta.pagos.length,1);
    assert.equal(venta.codsep !== null,true);
    const unidadExcedida=await nuevaUnidad();const sep=await crearSeparacionEfectivo(unidadExcedida,1500);
    await assert.rejects(()=>crearVentaConPagos(unidadExcedida,[pagoVentaEfectivo(500.01)],randomUUID(),null),error('PT741'));
    assert.deepEqual(await own(()=>val<{separacion:string;ventas:number;pagos:number;estado:string;recibido:number}>(`SELECT jsonb_build_object(
      'separacion',s.estsep,'ventas',(SELECT count(*)::int FROM venta WHERE coduni=u.coduni),
      'pagos',(SELECT count(*)::int FROM pagoventa pg JOIN venta v USING(codven) WHERE v.coduni=u.coduni),
      'estado',u.estcomuni,'recibido',s.monadesep) r FROM unidad u JOIN separacion s USING(coduni) WHERE u.coduni=$1`,[unidadExcedida])),
      {separacion:'Activa',ventas:0,pagos:0,estado:'Separada',recibido:1500});
    assert.ok(sep.codsep);

    const unidadConDeposito=await nuevaUnidad();
    const rutaDeposito=`separaciones/${unidadConDeposito}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('separaciones-evidencia',$1,$2)",
      [rutaDeposito,IDENTIDADES_PEDIDO[0]]));
    await val(`SELECT public.hu005_crear_separacion($1,1,3,1,1500,'2026-12-04','Depósito',
      'OP-HU017-CONV-SEP-DEPOSITO',$2,NULL,true,$3::uuid,'Por definir',NULL) r`,
      [unidadConDeposito,rutaDeposito,randomUUID()]);
    const conversionDeposito=await crearVentaConPagos(unidadConDeposito,[pagoVentaEfectivo(2000)],randomUUID(),null);
    assert.equal(conversionDeposito.totalRecibido,3500);
    assert.equal(conversionDeposito.codsep!==null,true);
    assert.equal(conversionDeposito.pagos.length,1,'el adelanto bancarizado sigue en separación y no se duplica en pagoventa');
    assert.equal(Number(await own(()=>val<number|string>(`SELECT coalesce(sum(montopagven),0) r FROM pagoventa
      WHERE codven=$1 AND metpagven='Efectivo'`,[conversionDeposito.codven]))),2000);
  });
  await t.test('HU-017 CP-017-18: pedido convertido suma el efectivo heredado y los nuevos pagos de venta',async()=>{
    let p=await crear();p=(await act(p,'adelanto',pago(1500))).pedido;
    const unidadReal=await nuevaUnidad();p=(await act(p,'proponer',{coduni:unidadReal})).pedido;
    const pagos=[pagoVentaEfectivo(500)];const clave=randomUUID();
    const venta=await act(p,'continuar',{destino:'Venta',modalidad:'Crédito',pagos},clave);
    assert.equal(venta.pedido.operacion.venta.recibido,2000);assert.equal(venta.pedido.pagos.length,1);
    const replay=await act(p,'continuar',{destino:'Venta',modalidad:'Crédito',pagos},clave);
    assert.equal(replay.reutilizada,true);assert.equal(replay.pedido.operacion.venta.recibido,2000);
    const excedido=await crear();let propuesta=(await act(excedido,'adelanto',pago(1500))).pedido;
    const otraUnidad=await nuevaUnidad();propuesta=(await act(propuesta,'proponer',{coduni:otraUnidad})).pedido;
    await assert.rejects(()=>act(propuesta,'continuar',{destino:'Venta',modalidad:'Crédito',pagos:[pagoVentaEfectivo(500.01)]}),error('PT741'));
    assert.deepEqual(await own(()=>val<{estadoPedido:string;version:number;ventas:number;separaciones:number;estadoUnidad:string;recibido:number}>(`SELECT jsonb_build_object(
      'estadoPedido',p.estadoped,'version',p.versionped,
      'ventas',(SELECT count(*)::int FROM venta WHERE coduni=$2),
      'separaciones',(SELECT count(*)::int FROM separacion WHERE coduni=$2),
      'estadoUnidad',(SELECT estcomuni FROM unidad WHERE coduni=$2),
      'recibido',(SELECT coalesce(sum(monto),0) FROM pagopedidocliente WHERE codped=p.codped)) r
      FROM pedidocliente p WHERE p.codped=$1`,[propuesta.codped,otraUnidad])),
      {estadoPedido:'Unidad propuesta',version:propuesta.version,ventas:0,separaciones:0,estadoUnidad:'Disponible',recibido:1500});
  });
  await t.test('HU-017 CP-017-18: conversión de adelanto Depósito conserva una sola vez y permite S/ 2000 en efectivo',async()=>{
    let p=await crear();const ruta=`pedidos/${p.codped}/${randomUUID()}.pdf`;
    await own(()=>db.query("INSERT INTO storage.objects(bucket_id,name,owner)VALUES('pedidos-evidencia',$1,$2)",[ruta,IDENTIDADES_PEDIDO[0]]));
    p=(await act(p,'adelanto',{...pago(1500),medioPago:'Depósito',referencia:'OP-HU017-CONV-DEPOSITO',
      rutaEvidencia:ruta,codusuConfirmador:1})).pedido;
    const unidadReal=await nuevaUnidad();p=(await act(p,'proponer',{coduni:unidadReal})).pedido;
    const pagos=[pagoVentaEfectivo(2000)];const key=randomUUID();
    const conversion=await act(p,'continuar',{destino:'Venta',modalidad:'Crédito',pagos},key);
    assert.equal(conversion.pedido.operacion.venta.recibido,3500);
    assert.equal(conversion.pedido.pagos.length,1);assert.equal(conversion.pedido.pagos[0].medioPago,'Depósito');
    assert.equal(await own(()=>val<number>('SELECT count(*)::int r FROM pagoventa WHERE codven=$1',[conversion.pedido.codven])),1);
    const replay=await act(p,'continuar',{destino:'Venta',modalidad:'Crédito',pagos},key);
    assert.equal(replay.reutilizada,true);assert.equal(replay.pedido.operacion.venta.recibido,3500);
    assert.equal(await own(()=>val<number>('SELECT count(*)::int r FROM venta WHERE coduni=$1',[unidadReal])),1);
  });
  await t.test('HU-017 CP-017-18: operaciones históricas sobre el tope siguen siendo consultables',async()=>{
    const p=await crear();await act(p,'adelanto',pago(100));
    await own(async()=>{
      await db.exec('ALTER TABLE public.pagopedidocliente DISABLE TRIGGER hu017_efectivo_pedido');
      await db.query('UPDATE public.pagopedidocliente SET monto=2001 WHERE codped=$1',[p.codped]);
      await db.exec('ALTER TABLE public.pagopedidocliente ENABLE TRIGGER hu017_efectivo_pedido');
    });
    const lectura=await val('SELECT public.hu031_consultar_pedidos($1) r',[p.codped]);
    assert.equal(lectura.totalRecibido,2001);
    assert.equal(lectura.pagos.length,1);
  });
  await t.test('fallo de venta revierte separación temporal y propuesta sin cambios parciales',async()=>{
    let p=await crear();p=(await act(p,'adelanto',pago())).pedido;const u=await nuevaUnidad();p=(await act(p,'proponer',{coduni:u})).pedido;
    await assert.rejects(()=>act(p,'continuar',{destino:'Venta',modalidad:'Crédito',descuento:999999}));
    assert.equal(await own(()=>val('SELECT count(*)::int r FROM separacion WHERE coduni=$1',[u])),0);
    assert.equal(await own(()=>val('SELECT estcomuni r FROM unidad WHERE coduni=$1',[u])),'Disponible');
    assert.equal((await val('SELECT public.hu031_consultar_pedidos($1) r',[p.codped])).totalRecibido,100);
  });
  await t.test('cambio explícito de acuerdo conserva recibos y retira propuesta anterior',async()=>{
    let p=await crear();p=(await act(p,'adelanto',pago())).pedido;const u=await nuevaUnidad();p=(await act(p,'proponer',{coduni:u})).pedido;
    const x=(await act(p,'acuerdo',{codmod:1,codcmo:2,porDefinir:false,techo:{decision:'Sin techo'},motivo:'PRUEBA QA CODEX acuerdo del cliente'})).pedido;
    assert.equal(x.color,'Azul');assert.equal(x.colorPreferencia.estado,'Catalogado');assert.equal(x.coduniPropuesta,null);assert.equal(x.totalRecibido,100);assert.equal(x.estado,'Pendiente de unidad');
  });
  await t.test('cancelación con adelanto conserva recibos y exige tratamiento, sin reembolso',async()=>{
    let p=await crear();p=(await act(p,'adelanto',pago())).pedido;
    await assert.rejects(()=>act(p,'cancelar',{motivo:'PRUEBA QA CODEX cancelación'}),error('PT422'));
    const x=(await act(p,'cancelar',{motivo:'PRUEBA QA CODEX cancelación',observacionDinero:'Pendiente de coordinación externa; no reembolsado'})).pedido;
    assert.equal(x.estado,'Cancelado');assert.equal(x.totalRecibido,100);assert.equal(x.pagos.length,1);
    await assert.rejects(()=>act(x,'adelanto',pago()),error('PT409'));
  });
  await t.test('versión desactualizada devuelve409 y vendedor ajeno no accede a mutaciones',async()=>{
    const p=await crear();await act(p,'adelanto',pago());await assert.rejects(()=>act(p,'adelanto',pago()),error('PT409'));
    await login(3);await assert.rejects(()=>act(p,'cancelar',{motivo:'PRUEBA QA CODEX'}),error('PT404'));await login();
  });
 }finally{await db.close();}
});
