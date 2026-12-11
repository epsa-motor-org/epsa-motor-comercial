import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basePedido, IDENTIDADES_PEDIDO, MIGRACION_PEDIDO } from './helpers/pedido.fixture';

test('HU-031: persistencia, catálogo, permisos e idempotencia sin inventario ficticio', async t => {
  const db = await basePedido();
  const login = async (i:number) => db.exec(`RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${IDENTIDADES_PEDIDO[i]}',false);`);
  const val = async <T=any>(sql:string,args:unknown[]=[]) => (await db.query<{r:T}>(sql,args)).rows[0]!.r;
  const own=async<T>(fn:()=>Promise<T>)=>{await db.exec('RESET ROLE');try{return await fn();}finally{await login(0);}};
  const crear = (datos:Record<string,unknown>,key=randomUUID()) => val('SELECT public.hu031_crear_pedido($1::jsonb,$2::uuid) r',[JSON.stringify(datos),key]);
  const datos = () => ({codcli:1,codmod:1,codusuResponsable:3,codsedAtencion:1,techo:{decision:'Por definir'}});
  const falla = (code:string) => (e:unknown) => {
    const error=e as {code?:string;message?:string};
    if(error.code===code)return true;
    if(error.code==='PGRST'){try{return (JSON.parse(error.message??'{}') as {code?:string}).code===code;}catch{return false;}}
    return false;
  };
  try {
    await login(0);
    await t.test('pedido sin unidad, sin pagos, sin stock y consulta persistida', async () => {
      const r = await crear(datos());
      assert.equal(r.pedido.estado,'Pendiente de unidad'); assert.equal(r.pedido.coduniPropuesta,null);
      assert.equal(r.pedido.techo.decision,'Por definir');assert.equal(r.pedido.precioReferencia.total,18335);
      const leido=await val('SELECT public.hu031_consultar_pedidos($1) r',[r.pedido.codped]);
      assert.equal(leido.codped,r.pedido.codped);assert.equal(leido.historial.length,1);
      await db.exec('RESET ROLE');
      for(const tabla of ['unidad','separacion','venta','pagoventa']) assert.equal(await val(`SELECT count(*)::int r FROM ${tabla}`),0);
      await login(0);
    });
    await t.test('reintento conserva un pedido; misma clave con otro cuerpo da409',async()=>{
      const k=randomUUID();const a=await crear(datos(),k);const b=await crear(datos(),k);
      assert.equal(b.reutilizada,true);assert.equal(a.pedido.codped,b.pedido.codped);assert.equal(b.pedido.historial.length,1);
      await assert.rejects(()=>crear({...datos(),codcmo:2},k),falla('PT409'));
    });
    await t.test('dos pedidos legítimos del mismo comprador no se fusionan',async()=>{
      const a=await crear(datos());const b=await crear(datos());assert.notEqual(a.pedido.codped,b.pedido.codped);
    });
    await t.test('buscar comprador permite selección explícita, sin exponer documento ni crear otro',async()=>{
      await login(0);const c=await val('SELECT public.hu031_buscar_compradores($1) r',['987654323']);
      assert.equal(c.length,1);assert.equal(c[0].codcli,'1');assert.equal(c[0].nombres,'PRUEBA QA CODEX');
      assert.equal(c[0].numdoccli,undefined);
      await assert.rejects(()=>val('SELECT public.hu031_buscar_compradores($1) r',['%']),falla('PT400'));
      assert.deepEqual(await val('SELECT public.hu031_buscar_compradores($1) r',['%%']),[]);
    });
    await t.test('catálogo y adicional no dependen de stock disponible',async()=>{
      const f=await val('SELECT public.hu031_formulario() r');assert.equal(f.modelos[0].codmod,'1');assert.equal(f.sedes.length,1);
      assert.deepEqual(f.modelos[0].colores.map((x:any)=>x.nombre),['Azul','Rojo']);
      const lona=f.tiposTecho.find((x:any)=>x.nombre==='Lona');assert.ok(lona);
      const r=await crear({...datos(),techo:{decision:'Con techo',codtte:Number(lona.codtte)}});
      assert.equal(r.pedido.precioReferencia.adicional,200);assert.equal(r.pedido.precioReferencia.total,18535);
    });
    await t.test('HU-017: wrappers de formulario y consulta funcionan para los tres roles y conservan auth.uid()',async()=>{
      for(const [indice,rol] of [[0,'Gerente'],[1,'Administradora'],[2,'Vendedor']] as const){
        await login(indice);
        const formulario=await val('SELECT public.hu031_formulario() r');
        assert.equal(formulario.usuarioActual.rol,rol);
        assert.equal(formulario.usuarioActual.codusu,String(indice+1));
        assert.ok(formulario.modelos.some((m:any)=>m.colores.some((c:any)=>['Azul','Rojo'].includes(c.nombre))));
        const pedidos=await val('SELECT public.hu031_consultar_pedidos() r');
        assert.ok(Array.isArray(pedidos.items));
      }
      await login(0);
    });
    await t.test('HU-017: los seis wrappers son SECURITY DEFINER; authenticated permitido, PUBLIC/anon y schema privado cerrados',async()=>{
      await login(0);
      const wrappers=await db.query<{proname:string;prosecdef:boolean;owner:string;search_path_vacio:boolean;authenticated:boolean;anon:boolean;publico:boolean}>(`SELECT p.proname,p.prosecdef,
        pg_catalog.pg_get_userbyid(p.proowner) owner,
        coalesce(p.proconfig @> ARRAY['search_path=""']::text[],false) search_path_vacio,
        has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated,
        has_function_privilege('anon',p.oid,'EXECUTE') anon,
        EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) acl
          WHERE acl.grantee=0 AND acl.privilege_type='EXECUTE') publico
        FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname IN ('hu031_buscar_compradores','hu031_formulario','hu031_crear_pedido',
          'hu031_consultar_pedidos','hu031_acceso_evidencia','hu031_actualizar_pedido') ORDER BY p.proname`);
      assert.equal(wrappers.rows.length,6);
      for(const fn of wrappers.rows){
        assert.equal(fn.prosecdef,true);assert.equal(fn.owner,'postgres');
        assert.equal(fn.search_path_vacio,true);
        assert.equal(fn.authenticated,true);assert.equal(fn.anon,false);assert.equal(fn.publico,false);
      }
      assert.equal(await val<boolean>("SELECT has_schema_privilege('authenticated','hu031_privado','USAGE') r"),false);
      assert.equal(await val<boolean>("SELECT has_schema_privilege('anon','hu031_privado','USAGE') r"),false);
      const privados=(await db.query<{cantidad:number;authenticated:boolean;anon:boolean;publico:boolean}>(`SELECT count(*)::int cantidad,
        coalesce(bool_and(NOT has_function_privilege('authenticated',p.oid,'EXECUTE')),true) authenticated,
        coalesce(bool_and(NOT has_function_privilege('anon',p.oid,'EXECUTE')),true) anon,
        coalesce(bool_and(NOT EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) acl
          WHERE acl.grantee=0 AND acl.privilege_type='EXECUTE')),true) publico
        FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='hu031_privado'`)).rows[0]!;
      assert.ok(privados.cantidad>0);
      assert.deepEqual({authenticated:privados.authenticated,anon:privados.anon,publico:privados.publico},
        {authenticated:true,anon:true,publico:true});
      await assert.rejects(()=>val('SELECT * FROM hu031_privado.actor()'),falla('42501'));
      await assert.rejects(()=>val('SELECT hu031_privado.formulario() r'),falla('42501'));
      await assert.rejects(()=>val('SELECT hu031_privado.consultar(NULL,25,0,NULL) r'),falla('42501'));
      await db.exec('RESET ROLE;SET ROLE anon');
      await assert.rejects(()=>val('SELECT public.hu031_formulario() r'),falla('42501'));
      await assert.rejects(()=>val('SELECT public.hu031_consultar_pedidos() r'),falla('42501'));
      await login(0);
    });
    await t.test('HU-031: el wrapper de evidencia mantiene validación por identidad sin USAGE privado',async()=>{
      const pedido=await crear(datos());
      const ruta=`pedidos/${pedido.pedido.codped}/${randomUUID()}.pdf`;
      await login(2);
      assert.equal(await val<boolean>('SELECT public.hu031_acceso_evidencia($1,true) r',[ruta]),true);
      await login(3);
      assert.equal(await val<boolean>('SELECT public.hu031_acceso_evidencia($1,true) r',[ruta]),false);
      assert.equal(await val<boolean>("SELECT has_schema_privilege('authenticated','hu031_privado','USAGE') r"),false);
      await login(0);
    });
    await t.test('vendedor no puede crear a nombre de otro responsable',async()=>{
      await login(2);await assert.rejects(()=>crear({...datos(),codusuResponsable:4}),falla('PT403'));
      const r=await crear(datos());assert.equal(r.pedido.responsable.codusu,'3');
    });
    await t.test('consulta limitada al responsable vigente; gestión ve ambos',async()=>{
      await login(3);const propio=await crear({...datos(),codusuResponsable:4});
      await login(2);await assert.rejects(()=>val('SELECT public.hu031_consultar_pedidos($1) r',[propio.pedido.codped]),falla('PT404'));
      const lista=await val('SELECT public.hu031_consultar_pedidos() r');assert.ok(lista.items.every((x:any)=>x.responsable.codusu==='3'));
      await login(1);assert.equal((await val('SELECT public.hu031_consultar_pedidos($1) r',[propio.pedido.codped])).codped,propio.pedido.codped);
      assert.ok((await val('SELECT public.hu031_consultar_pedidos() r')).items.some((x:any)=>x.codped===propio.pedido.codped));
      await login(0);assert.ok((await val('SELECT public.hu031_consultar_pedidos() r')).items.some((x:any)=>x.codped===propio.pedido.codped));
    });
    await t.test('referencias inválidas y campos inyectados no crean un pedido',async()=>{
      await login(0);
      for(const d of [{...datos(),codcli:99999},{...datos(),codsedAtencion:99999},{...datos(),codmod:99999}])await assert.rejects(()=>crear(d),falla('PT422'));
      await assert.rejects(()=>crear({...datos(),coduni:888}),falla('PT400'));
      await assert.rejects(()=>crear({...datos(),techo:{decision:'Con techo',codtte:99999}}),falla('PT422'));
    });
    await t.test('HU-017: pedido conserva lead; crear/adelantar no lo convierte y el permiso/comprador se revalidan',async()=>{
      const lead=await own(()=>val<string>(`INSERT INTO public.lead(codmod,codusu,codcli,nomlea,orilea,canlea,estlea)
        VALUES(1,3,1,'Lead pedido QA','Manual','Llamada','Nuevo') RETURNING codlea::text r`));
      await own(()=>db.query("INSERT INTO public.cliente(nomcli,apepatcli,telcli) VALUES('Otro comprador QA','Prueba','987654324')"));
      await login(2);
      const k=randomUUID();const creado=await crear({...datos(),codlea:Number(lead)},k);
      assert.deepEqual(creado.pedido.lead,{codlea:lead,etapa:'Nuevo'});
      const reintento=await crear({...datos(),codlea:Number(lead)},k);
      assert.equal(reintento.reutilizada,true);assert.equal(reintento.pedido.codped,creado.pedido.codped);
      await assert.rejects(()=>crear({...datos(),codcli:2,codlea:Number(lead)}),falla('PT745'));
      await login(3);
      await assert.rejects(()=>crear({...datos(),codusuResponsable:4,codlea:Number(lead)}),falla('PT744'));
      await login(0);
      const leadPersistido=await own(()=>val<{etapa:string;cliente:string|null;eventos:number}>(`SELECT jsonb_build_object(
        'etapa',l.estlea,'cliente',l.codcli::text,'eventos',(SELECT count(*)::int FROM historialetapalead h WHERE h.codlea=l.codlea)) r
        FROM public.lead l WHERE codlea=$1`,[lead]));
      assert.deepEqual(leadPersistido,{etapa:'Nuevo',cliente:'1',eventos:0});
      assert.equal(await own(()=>val<number>('SELECT count(*)::int r FROM public.pedidocliente WHERE codlea=$1',[lead])),1);
      const libre=await own(()=>val<string>(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea,estlea)
        VALUES(1,3,'Lead sin comprador QA','Manual','Llamada','En seguimiento') RETURNING codlea::text r`));
      const pedidoLibre=await crear({...datos(),codlea:Number(libre)});
      assert.deepEqual(pedidoLibre.pedido.lead,{codlea:libre,etapa:'En seguimiento'});
      assert.equal(await own(()=>val<string|null>('SELECT codcli::text r FROM public.lead WHERE codlea=$1',[libre])),null);
    });
    await t.test('HU-017: color de pedido distingue catálogo, Por definir, ausente e histórico',async()=>{
      const colores=await own(()=>db.query<{codcmo:string;nomcmo:string}>(
        "SELECT codcmo::text,nomcmo FROM public.colormodelo WHERE codmod=1 ORDER BY codcmo"));
      const [idRojo,idAzul]=[colores.rows[0]!.codcmo,colores.rows[1]!.codcmo];
      const oficial=await crear({...datos(),codcmo:Number(idRojo),porDefinir:false});
      assert.equal(oficial.pedido.color,'Rojo');assert.deepEqual(oficial.pedido.colorPreferencia,{estado:'Catalogado',codcmo:idRojo,nombre:'Rojo'});
      const definido=await crear({...datos(),porDefinir:true});
      assert.equal(definido.pedido.colorPreferencia.estado,'Por definir');assert.equal(definido.pedido.color,'Por definir');
      const ausente=await crear(datos());
      assert.deepEqual(ausente.pedido.colorPreferencia,{estado:'No registrado',codcmo:null,nombre:null});
      const ausenciaModelo=await crear(datos());
      await db.exec('RESET ROLE');
      await db.exec('ALTER TABLE public.pedidocliente DISABLE TRIGGER hu017_validar_color_pedido');
      await db.query("UPDATE public.pedidocliente SET color='Verde legado' WHERE codped=$1",[ausente.pedido.codped]);
      await db.exec('ALTER TABLE public.pedidocliente ENABLE TRIGGER hu017_validar_color_pedido');
      await login(0);
      const historico=await val('SELECT public.hu031_consultar_pedidos($1) r',[ausente.pedido.codped]);
      assert.equal(historico.color,'Verde legado');assert.equal(historico.colorPreferencia.estado,'Historico');
      const otroModelo=await own(()=>val<string>("INSERT INTO modelo(codtmo,nommod,desmod,carmod,premod) VALUES(1,'Otro modelo color QA','QA','QA',12000) RETURNING codmod::text r"));
      const otroColor=await own(()=>val<string>("INSERT INTO colormodelo(codmod,nomcmo,estcmo) VALUES($1,'Negro otro modelo',true) RETURNING codcmo::text r",[otroModelo]));
      const inactivo=await own(()=>val<string>("INSERT INTO colormodelo(codmod,nomcmo,estcmo) VALUES(1,'Color inactivo QA',false) RETURNING codcmo::text r"));
      await assert.rejects(()=>crear({...datos(),codcmo:Number(otroColor),porDefinir:false}),falla('PT742'));
      await assert.rejects(()=>crear({...datos(),codcmo:Number(inactivo),porDefinir:false}),falla('PT742'));
      await assert.rejects(()=>crear({...datos(),color:'Color libre nuevo'}),falla('PT742'));
      const acuerdo={versionEsperada:1,codmod:Number(otroModelo),codcmo:Number(idRojo),porDefinir:false,
        techo:{decision:'Por definir'},motivo:'PRUEBA QA cambio de modelo'};
      await assert.rejects(()=>val('SELECT public.hu031_actualizar_pedido($1,$2,$3::jsonb,$4::uuid) r',
        [oficial.pedido.codped,'acuerdo',JSON.stringify(acuerdo),randomUUID()]),falla('PT742'));
      const conservado=await own(()=>val<{modelo:string;color:string}>(
        'SELECT jsonb_build_object(\'modelo\',codmod::text,\'color\',codcmo::text) r FROM public.pedidocliente WHERE codped=$1',[oficial.pedido.codped]));
      assert.deepEqual(conservado,{modelo:'1',color:idRojo});
      const regularizado=await val('SELECT public.hu031_actualizar_pedido($1,$2,$3::jsonb,$4::uuid) r',
        [ausente.pedido.codped,'acuerdo',JSON.stringify({versionEsperada:1,codmod:Number(otroModelo),porDefinir:true,
          techo:{decision:'Por definir'},motivo:'PRUEBA QA regulariza color legado'}),randomUUID()]);
      assert.equal(regularizado.pedido.colorPreferencia.estado,'Por definir');
      await assert.rejects(()=>own(()=>db.query('UPDATE public.pedidocliente SET codmod=$1,codcmo=$2 WHERE codped=$3',[otroModelo,idAzul,oficial.pedido.codped])),falla('PT742'));
      await assert.rejects(()=>own(()=>db.query('UPDATE public.pedidocliente SET codmod=$1 WHERE codped=$2',[otroModelo,ausenciaModelo.pedido.codped])),falla('PT742'));
      assert.equal(await own(()=>val<string>('SELECT codmod::text r FROM public.pedidocliente WHERE codped=$1',[ausenciaModelo.pedido.codped])),'1');
    });
    await t.test('RLS y privilegios impiden modificar tablas o invocar como anónimo',async()=>{
      await assert.rejects(()=>db.query('SELECT * FROM public.pedidocliente'),falla('42501'));
      await assert.rejects(()=>db.query("INSERT INTO public.pedidocliente DEFAULT VALUES"),falla('42501'));
      await db.exec('RESET ROLE;SET ROLE anon');
      await assert.rejects(()=>val('SELECT public.hu031_formulario() r'),falla('42501'));
      await assert.rejects(()=>val('SELECT public.hu031_consultar_pedidos() r'),falla('42501'));
      await login(0);
    });
    await t.test('usuario desactivado pierde permiso también dentro de RPC',async()=>{
      await db.exec('RESET ROLE; UPDATE usuario SET estusu=false WHERE codusu=4');await login(3);
      await assert.rejects(()=>val('SELECT public.hu031_consultar_pedidos() r'),falla('42501'));
      await assert.rejects(()=>val('SELECT public.hu031_formulario() r'),falla('42501'));
      await db.exec('RESET ROLE; UPDATE usuario SET estusu=true WHERE codusu=4');await login(0);
    });
    await t.test('rol inactivo o no comercial también es rechazado por ambas RPC',async()=>{
      await db.exec('RESET ROLE; UPDATE rol SET estrol=false WHERE codrol=3');await login(2);
      await assert.rejects(()=>val('SELECT public.hu031_formulario() r'),falla('42501'));
      await assert.rejects(()=>val('SELECT public.hu031_consultar_pedidos() r'),falla('42501'));
      await db.exec('RESET ROLE; UPDATE rol SET estrol=true WHERE codrol=3');
      const auxiliar=await own(()=>val<number>("INSERT INTO rol(nomrol,estrol) VALUES('Auxiliar QA',true) RETURNING codrol::int r"));
      await own(()=>db.query('UPDATE usuario SET codrol=$1 WHERE codusu=3',[auxiliar]));await login(2);
      await assert.rejects(()=>val('SELECT public.hu031_formulario() r'),falla('42501'));
      await assert.rejects(()=>val('SELECT public.hu031_consultar_pedidos() r'),falla('42501'));
      await own(()=>db.query('UPDATE usuario SET codrol=3 WHERE codusu=3'));
      await own(()=>db.query('DELETE FROM rol WHERE codrol=$1',[auxiliar]));
      await login(0);
    });
    await t.test('reaplicar migración conserva pedidos, RLS y firmas privadas',async()=>{
      await db.exec('RESET ROLE');const antes=await val('SELECT count(*)::int r FROM public.pedidocliente');
      await db.exec(readFileSync(`supabase/migrations/${MIGRACION_PEDIDO}`,'utf8'));
      await db.exec(readFileSync('supabase/migrations/20261120031744_hu031_adelantos_y_continuidad.sql','utf8'));
      await db.exec(readFileSync('supabase/migrations/202612090001_hu031_rpc_frontera_segura.sql','utf8'));
      assert.equal(await val('SELECT count(*)::int r FROM public.pedidocliente'),antes);
      assert.equal(await val("SELECT count(*)::int r FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'hu031%' AND has_function_privilege('anon',p.oid,'EXECUTE')"),0);
      await login(0);
    });
  } finally {await db.close();}
});
