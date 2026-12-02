import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baseConsultaWeb } from './helpers/consulta.web.fixture';

const migration = readFileSync('supabase/migrations/202611300001_hu035_reparto_leads_ausencia.sql', 'utf8');
const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

test('HU035 PostgreSQL: configuración, round-robin por sede, pendientes e integración HU011/HU014', async t => {
  const db = await baseConsultaWeb();
  const login = async (n = 1) => db.exec(`RESET ROLE; SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${uuid(n)}',false)`);
  const owner = async () => db.exec('RESET ROLE');
  const fallo = async (sql: string, code: string) => assert.rejects(db.exec(sql), (e: any) => e.code === code);
  const modo = async (activo: boolean) => (await db.query<any>(
    'SELECT public.hu035_configurar_modo_ausencia($1) AS r', [activo]
  )).rows[0].r;
  const crearLead = async (codsed: number | null, sufijo: string, codusu: number | null = null) =>
    (await db.query<any>(`INSERT INTO lead(codmod,codusu,nomlea,tellea,orilea,canlea,estlea,codsed,tipreglea)
      VALUES(1,$1,$2,$3,'Web','Web','Nuevo',$4,'Web') RETURNING codlea::text AS id`,
    [codusu, `Lead QA HU035 ${sufijo}`, `999${String(100000 + Number(sufijo.replace(/\D/g, '') || 1)).slice(-6)}`, codsed])).rows[0].id as string;

  try {
    await db.exec(migration);
    await t.test('estado inicial apagado; autenticación, roles, grants y RLS', async () => {
      assert.deepEqual((await db.query<any>('SELECT activo,cambiado_por,cambiado_en FROM hu035_configuracion_ausencia')).rows[0],
        { activo: false, cambiado_por: null, cambiado_en: null });
      for (const fn of [
        'public.hu035_consultar_modo_ausencia()', 'public.hu035_configurar_modo_ausencia(boolean)',
        'public.hu035_listar_reparto_pendientes(integer,integer)'
      ]) {
        assert.equal((await db.query<any>(`SELECT has_function_privilege('authenticated','${fn}','EXECUTE') AS ok`)).rows[0].ok, true);
        assert.equal((await db.query<any>(`SELECT has_function_privilege('anon','${fn}','EXECUTE') AS ok`)).rows[0].ok, false);
      }
      assert.equal((await db.query<any>(`SELECT has_function_privilege('anon','public.hu035_procesar_lead(bigint)','EXECUTE') AS ok`)).rows[0].ok, false);
      assert.equal((await db.query<any>(`SELECT has_function_privilege('authenticated','public.hu035_procesar_lead(bigint)','EXECUTE') AS ok`)).rows[0].ok, false);
      for (const sql of ['SELECT * FROM hu035_configuracion_ausencia','SELECT * FROM hu035_vendedor_sede',
        'SELECT * FROM hu035_cursor_sede','SELECT * FROM hu035_reparto_pendiente']) {
        await db.exec('RESET ROLE; SET ROLE anon'); await fallo(sql, '42501');
        await db.exec('RESET ROLE; SET ROLE authenticated'); await fallo(sql, '42501');
      }
      await login(1);
      const estado = (await db.query<any>('SELECT hu035_consultar_modo_ausencia() AS r')).rows[0].r;
      assert.deepEqual(estado, { activo: false, cambiadoPor: null, cambiadoEn: null });
      await login(3);
      await fallo('SELECT hu035_consultar_modo_ausencia()', '42501');
      await fallo('SELECT hu035_configurar_modo_ausencia(true)', '42501');
      await login(1);
    });

    await t.test('Gerente y Administradora activan/desactivan; actor y hora del servidor quedan persistidos', async () => {
      const activacion = await modo(true);
      assert.equal(activacion.activo, true);
      assert.equal(activacion.cambiadoPor, '1');
      assert.ok(activacion.cambiadoEn);
      assert.equal(activacion.procesados, 0);
      await owner();
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM hu035_historial_ausencia')).rows[0].n, 1);
      const fecha = (await db.query<any>('SELECT cambiado_en FROM hu035_configuracion_ausencia')).rows[0].cambiado_en;
      assert.ok(Math.abs(Date.now() - new Date(fecha).getTime()) < 60000, 'la BD fija la fecha y hora de transición');
      // Repetir activo no cambia al activador ni agrega un evento, aunque reprocesa pendientes.
      await login(1);
      const replay = await modo(true);
      assert.equal(replay.cambiadoPor, '1');
      await owner();
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM hu035_historial_ausencia')).rows[0].n, 1);
      await login(2);
      const apagado = await modo(false);
      assert.equal(apagado.activo, false);
      assert.equal(apagado.cambiadoPor, '2');
      await owner();
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM hu035_historial_ausencia')).rows[0].n, 2);
      assert.equal((await db.query<any>('SELECT activo FROM hu035_configuracion_ausencia')).rows[0].activo, false,
        'la sesión termina sin alterar el modo persistido');
      await login(1);
      await fallo('SELECT hu035_configurar_modo_ausencia(NULL)', 'PT400');
    });

    await t.test('activación backfill, round-robin independiente por sede, no fallback y razones pendientes', async () => {
      await owner();
      await db.exec(`INSERT INTO auth.users(id) VALUES('${uuid(4)}'),('${uuid(5)}');
        INSERT INTO usuario(uuidusu,codrol,nomusu,apepatusu,corusu)
          SELECT id,(SELECT codrol FROM rol WHERE nomrol='Vendedor'),'Vendedor QA','Sintético',id::text||'@example.test'
          FROM auth.users WHERE id IN ('${uuid(4)}','${uuid(5)}');
        INSERT INTO hu035_vendedor_sede(codusu,codsed)
          SELECT u.codusu,s.codsed FROM usuario u CROSS JOIN sede s JOIN ubicacion ubi ON ubi.codubi=s.codubi
          WHERE u.uuidusu IN ('${uuid(3)}','${uuid(4)}') AND ubi.nomubi IN ('Comas','Puente Piedra');
        INSERT INTO hu035_vendedor_sede(codusu,codsed)
          SELECT 1,s.codsed FROM sede s JOIN ubicacion ubi ON ubi.codubi=s.codubi WHERE ubi.nomubi='Ventanilla';`);
      const codsed = async (nombre: string) => (await db.query<any>(`SELECT s.codsed FROM sede s JOIN ubicacion u ON u.codubi=s.codubi WHERE u.nomubi=$1`, [nombre])).rows[0].codsed as number;
      const comas = await codsed('Comas');
      const puente = await codsed('Puente Piedra');
      const ventanilla = await codsed('Ventanilla');
      const almacen = await codsed('Ancón');
      const ids = [
        await crearLead(comas, '201'), await crearLead(comas, '202'),
        await crearLead(comas, '203'), await crearLead(comas, '204'),
        await crearLead(puente, '205'), await crearLead(ventanilla, '206'),
        await crearLead(almacen, '207'), await crearLead(null, '208')
      ];
      const yaAsignado = await crearLead(comas, '209', 2);
      await login(1);
      const resultado = await modo(true);
      assert.equal(resultado.asignados, 5);
      assert.equal(resultado.sinVendedorElegible, 1);
      assert.equal(resultado.sedeNoValida, 2);
      await owner();
      assert.equal((await db.query<any>(`SELECT codusu::text AS vendedor FROM lead WHERE codlea=ANY($1::bigint[]) ORDER BY codlea`, [ids.slice(0, 4)])).rows.map((r: any) => r.vendedor).join(','), '3,4,3,4');
      assert.equal((await db.query<any>('SELECT codusu::text AS vendedor FROM lead WHERE codlea=$1', [ids[4]])).rows[0].vendedor, '3',
        'el cursor de Puente Piedra comienza independientemente en su primer vendedor elegible');
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [yaAsignado])).rows[0].codusu, 2,
        'no sobrescribe asignaciones existentes');
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead WHERE origen=\'Automatico\' AND codusuaut=1')).rows[0].n, 5);
      assert.equal((await db.query<any>(`SELECT count(*)::int AS n FROM asignacionlead
        WHERE origen='Automatico' AND motale='Reparto automático HU-035' AND codusuant IS NULL`)).rows[0].n, 5);
      const pendientes = (await db.query<any>('SELECT codlea::text,motivo FROM hu035_reparto_pendiente ORDER BY codlea')).rows;
      assert.deepEqual(pendientes, [
        { codlea: ids[5], motivo: 'SIN_VENDEDOR_ELEGIBLE' },
        { codlea: ids[6], motivo: 'SEDE_NO_VALIDA' },
        { codlea: ids[7], motivo: 'SEDE_NO_VALIDA' }
      ]);
      const cursorSinVendedor = (await db.query<any>('SELECT ultimo_codusu FROM hu035_cursor_sede WHERE codsed=$1', [ventanilla])).rows[0];
      assert.equal(cursorSinVendedor.ultimo_codusu, null, 'un intento sin elegible no avanza el cursor');
      const cursorComas = (await db.query<any>('SELECT ultimo_codusu FROM hu035_cursor_sede WHERE codsed=$1', [comas])).rows[0].ultimo_codusu;
      const historialAsignado = (await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead')).rows[0].n;
      assert.equal((await db.query<any>('SELECT hu035_procesar_lead($1) AS r', [yaAsignado])).rows[0].r.estado, 'OMITIDO');
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [yaAsignado])).rows[0].codusu, 2,
        'el helper también omite una asignación manual que ya ganó');
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead')).rows[0].n, historialAsignado);
      assert.equal((await db.query<any>('SELECT ultimo_codusu FROM hu035_cursor_sede WHERE codsed=$1', [comas])).rows[0].ultimo_codusu, cursorComas);
      // Solo Gerente estaba mapeado en Ventanilla: no se usa y no hay fallback a otra sede.
      await owner();
      const vendedores = (await db.query<any>(`SELECT codusu FROM hu035_vendedor_sede WHERE codsed=$1 AND habilitado`, [ventanilla])).rows;
      assert.deepEqual(vendedores, [{ codusu: 1 }], 'el único vínculo es del Gerente y no lo convierte en vendedor elegible');

      // Se habilitan vendedores en esa sede. Repetir PUT activo reintenta únicamente pendientes.
      await db.exec(`INSERT INTO hu035_vendedor_sede(codusu,codsed)
        SELECT u.codusu,${ventanilla} FROM usuario u WHERE u.uuidusu IN ('${uuid(3)}','${uuid(4)}')`);
      await login(1);
      assert.equal((await modo(true)).asignados, 1);
      await owner();
      const siguiente = await crearLead(ventanilla, '210');
      await login(1);
      assert.equal((await modo(true)).asignados, 1);
      await owner();
      assert.deepEqual((await db.query<any>(`SELECT codusu::text AS vendedor FROM lead WHERE codlea=ANY($1::bigint[]) ORDER BY codlea`,
        [[ids[5], siguiente]])).rows.map((r: any) => r.vendedor), ['3', '4'], 'cursor no avanzó en el intento sin elegibles');

      // Usuario inactivo, rol inactivo y mapeo deshabilitado quedan excluidos.
      await owner();
      await db.exec(`UPDATE usuario SET estusu=false WHERE uuidusu='${uuid(3)}';
        UPDATE hu035_vendedor_sede SET habilitado=false WHERE codusu=4 AND codsed=${puente};`);
      await db.exec(`UPDATE rol SET estrol=false WHERE nomrol='Vendedor'`);
      const sinRol = await crearLead(puente, '211');
      await login(1);
      assert.equal((await modo(true)).sinVendedorElegible, 1);
      await owner();
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [sinRol])).rows[0].codusu, null);
      await owner();
      await db.exec(`UPDATE rol SET estrol=true WHERE nomrol='Vendedor';
        UPDATE usuario SET estusu=true WHERE uuidusu='${uuid(3)}';
        UPDATE hu035_vendedor_sede SET habilitado=true WHERE codusu=4 AND codsed=${puente}`);
      await login(1);
      assert.equal((await modo(true)).asignados, 1);

      // Un usuario inactivo no compite aunque mantenga su mapping; solo queda elegible el otro vendedor.
      await owner();
      await db.exec(`UPDATE usuario SET estusu=false WHERE uuidusu='${uuid(3)}';
        UPDATE hu035_cursor_sede SET ultimo_codusu=NULL WHERE codsed=${puente}`);
      const usuarioInactivoLead = await crearLead(puente, '212');
      await login(1);
      assert.equal((await modo(true)).asignados, 1);
      await owner();
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [usuarioInactivoLead])).rows[0].codusu, 4);

      // Un vínculo deshabilitado tampoco participa aunque usuario y rol estén activos.
      await db.exec(`UPDATE usuario SET estusu=true WHERE uuidusu='${uuid(3)}';
        UPDATE hu035_vendedor_sede SET habilitado=false WHERE codusu=3 AND codsed=${puente};
        UPDATE hu035_cursor_sede SET ultimo_codusu=NULL WHERE codsed=${puente}`);
      const mappingDeshabilitadoLead = await crearLead(puente, '213');
      await login(1);
      assert.equal((await modo(true)).asignados, 1);
      await owner();
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [mappingDeshabilitadoLead])).rows[0].codusu, 4);
      await db.exec(`UPDATE hu035_vendedor_sede SET habilitado=true WHERE codusu=3 AND codsed=${puente}`);

      // Apagar y reactivar conserva responsables e historial ya generado.
      await owner();
      const antes = (await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead')).rows[0].n;
      await login(1);
      await modo(false); await modo(true);
      await owner();
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead')).rows[0].n, antes);
      for (const id of [...ids.slice(0, 5), ids[5], siguiente, sinRol]) {
        assert.ok((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [id])).rows[0].codusu);
      }
    });

    await t.test('HU-011 Web y HU-014 manual usan el mismo helper activo; el flujo manual inactivo se conserva', async () => {
      await owner();
      const comas = (await db.query<any>(`SELECT s.codsed FROM sede s JOIN ubicacion u ON u.codubi=s.codubi WHERE u.nomubi='Comas'`)).rows[0].codsed as number;
      const ventanilla = (await db.query<any>(`SELECT s.codsed FROM sede s JOIN ubicacion u ON u.codubi=s.codubi WHERE u.nomubi='Ventanilla'`)).rows[0].codsed as number;
      const seller = (await db.query<any>(`SELECT codusu FROM usuario WHERE uuidusu='${uuid(4)}'`)).rows[0].codusu as number;
      await db.query('INSERT INTO hu035_vendedor_sede(codusu,codsed) VALUES($1,$2) ON CONFLICT (codusu,codsed) DO UPDATE SET habilitado=true', [seller, comas]);
      await db.exec(`UPDATE hu035_vendedor_sede SET habilitado=false WHERE codsed=${ventanilla}`);
      await login(1);
      const activa = await modo(true);
      assert.equal(activa.activo, true);
      await db.exec('RESET ROLE; SET ROLE anon');
      const webArgs = ['Persona QA Web','997654321',1,null,comas,'Consulta de prueba','Cotización',
        '00000000-0000-0000-0000-000000000035',true,'2026-10',''];
      const web = (await db.query<any>(`SELECT web_registrar_interesado($1,$2,$3,$4,$5,$6,$7,$8::uuid,$9,$10,$11) AS r`, webArgs)).rows[0].r;
      await owner();
      const webLead = (await db.query<any>(`SELECT codlea::text,codusu::text,tipreglea FROM lead WHERE tellea='997654321'`)).rows[0];
      assert.equal(web.repetido, false);
      assert.equal(webLead.codusu, '3', 'la secuencia continúa desde el cursor de Comas');
      assert.equal(webLead.tipreglea, 'Web');
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead WHERE codlea=$1', [webLead.codlea])).rows[0].n, 1);
      await db.exec('SET ROLE anon');
      const replay = (await db.query<any>(`SELECT web_registrar_interesado($1,$2,$3,$4,$5,$6,$7,$8::uuid,$9,$10,$11) AS r`, webArgs)).rows[0].r;
      assert.equal(replay.repetido, true);
      await owner();
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead WHERE codlea=$1', [webLead.codlea])).rows[0].n, 1,
        'retry no duplica el historial');

      // HU-011 sigue respondiendo correctamente si no hay vendedor; un replay puede asignar después.
      await db.exec('SET ROLE anon');
      const webPendienteArgs = ['Persona QA Web pendiente','997654325',1,null,ventanilla,'Consulta sin vendedor','Cotización',
        '00000000-0000-0000-0000-000000000037',true,'2026-10',''];
      const webPendiente = (await db.query<any>(`SELECT web_registrar_interesado($1,$2,$3,$4,$5,$6,$7,$8::uuid,$9,$10,$11) AS r`, webPendienteArgs)).rows[0].r;
      assert.equal(webPendiente.repetido, false);
      await owner();
      const leadPendiente = (await db.query<any>(`SELECT codlea::text,codusu FROM lead WHERE tellea='997654325'`)).rows[0];
      assert.equal(leadPendiente.codusu, null);
      assert.equal((await db.query<any>('SELECT motivo FROM hu035_reparto_pendiente WHERE codlea=$1', [leadPendiente.codlea])).rows[0].motivo,
        'SIN_VENDEDOR_ELEGIBLE');

      // HU-015 manual gana mientras espera; no se sobreescribe y se limpia la razón pendiente.
      await login(1);
      await db.query('SELECT hu015_asignar_responsable_lead($1,$2,NULL,NULL)', [leadPendiente.codlea, seller]);
      await owner();
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [leadPendiente.codlea])).rows[0].codusu, seller);
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM hu035_reparto_pendiente WHERE codlea=$1', [leadPendiente.codlea])).rows[0].n, 0);
      assert.equal((await db.query<any>(`SELECT origen FROM asignacionlead WHERE codlea=$1`, [leadPendiente.codlea])).rows[0].origen, 'Manual');

      const webReintentoArgs = ['Persona QA Web reintento','997654326',1,null,ventanilla,'Consulta sin vendedor','Cotización',
        '00000000-0000-0000-0000-000000000038',true,'2026-10',''];
      await db.exec('SET ROLE anon');
      await db.query(`SELECT web_registrar_interesado($1,$2,$3,$4,$5,$6,$7,$8::uuid,$9,$10,$11)`, webReintentoArgs);
      await owner();
      const leadReintento = (await db.query<any>(`SELECT codlea::text,codusu FROM lead WHERE tellea='997654326'`)).rows[0];
      assert.equal(leadReintento.codusu, null);
      await db.query('INSERT INTO hu035_vendedor_sede(codusu,codsed,habilitado) VALUES($1,$2,true) ON CONFLICT (codusu,codsed) DO UPDATE SET habilitado=true', [seller, ventanilla]);
      await db.exec('SET ROLE anon');
      const webPendienteReplay = (await db.query<any>(`SELECT web_registrar_interesado($1,$2,$3,$4,$5,$6,$7,$8::uuid,$9,$10,$11) AS r`, webReintentoArgs)).rows[0].r;
      assert.equal(webPendienteReplay.repetido, true);
      await owner();
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [leadReintento.codlea])).rows[0].codusu, seller);
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead WHERE codlea=$1', [leadReintento.codlea])).rows[0].n, 1);

      await login(3);
      const manual = (await db.query<any>(`SELECT hu014_registrar_lead_manual(
        'Lead manual HU035','997654322',1,'Llamada','Contactado',NULL,NULL,NULL,NULL,$1,NULL,NULL,false) AS r`, [comas])).rows[0].r;
      assert.equal(manual.estlea, 'Nuevo');
      assert.equal(manual.codusu, String(seller));
      await owner();
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM seguimientolead WHERE codlea=$1', [manual.codlea])).rows[0].n, 0,
        'el lead capturado durante ausencia no crea cita/seguimiento inicial');
      await login(1); await modo(false);
      await db.exec('RESET ROLE; SET ROLE anon');
      const webOffArgs = [...webArgs]; webOffArgs[0] = 'Persona QA Web apagado'; webOffArgs[1] = '997654323';
      webOffArgs[7] = '00000000-0000-0000-0000-000000000036';
      await db.query(`SELECT web_registrar_interesado($1,$2,$3,$4,$5,$6,$7,$8::uuid,$9,$10,$11)`, webOffArgs);
      await owner();
      const sinAsignar = (await db.query<any>('SELECT codusu FROM lead WHERE tellea=\'997654323\'')).rows[0];
      assert.equal(sinAsignar.codusu, null, 'HU-011 conserva Nuevo/sin asignar con modo apagado');
      await login(3);
      const manualOff = (await db.query<any>(`SELECT hu014_registrar_lead_manual(
        'Lead HU035 modo apagado','997654324',1,'Llamada','Nuevo',$1,CURRENT_TIMESTAMP+interval '1 day',NULL,NULL,NULL,NULL,NULL,false) AS r`, [seller])).rows[0].r;
      assert.equal(manualOff.codusu, String(seller));
      await owner();
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM seguimientolead WHERE codlea=$1', [manualOff.codlea])).rows[0].n, 1);
      await login(1);
    });

    await t.test('pendientes se consultan por gestión; asignación automática es atómica ante fallo', async () => {
      const listado = (await db.query<any>('SELECT hu035_listar_reparto_pendientes(100,0) AS r')).rows[0].r;
      assert.ok(Array.isArray(listado.items));
      await login(3);
      await fallo('SELECT hu035_listar_reparto_pendientes(100,0)', '42501');
      await login(1);
      await assert.rejects(db.query('SELECT hu035_listar_reparto_pendientes(0,0)'), (e: any) => e.code === 'PT400');

      await owner();
      const sede = (await db.query<any>(`SELECT s.codsed FROM sede s JOIN ubicacion u ON u.codubi=s.codubi WHERE u.nomubi='Comas'`)).rows[0].codsed as number;
      const lead = await crearLead(sede, 'rollback-212');
      const cursorAntes = (await db.query<any>('SELECT ultimo_codusu FROM hu035_cursor_sede WHERE codsed=$1', [sede])).rows[0].ultimo_codusu;
      await db.exec(`CREATE FUNCTION hu035_fallar_historial_qa() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='fallo de prueba'; END $$;
        CREATE TRIGGER hu035_fallar_historial_qa BEFORE INSERT ON asignacionlead
          FOR EACH ROW WHEN (NEW.origen='Automatico') EXECUTE FUNCTION hu035_fallar_historial_qa()`);
      await login(2);
      await owner();
      assert.equal((await db.query<any>('SELECT activo FROM hu035_configuracion_ausencia')).rows[0].activo, false);
      await login(2);
      await assert.rejects(modo(true), (e: any) => e.code === 'P0001');
      await owner();
      assert.equal((await db.query<any>('SELECT activo FROM hu035_configuracion_ausencia')).rows[0].activo, false,
        'el cambio de modo revierte junto con el fallo');
      assert.equal((await db.query<any>('SELECT codusu FROM lead WHERE codlea=$1', [lead])).rows[0].codusu, null);
      assert.equal((await db.query<any>('SELECT ultimo_codusu FROM hu035_cursor_sede WHERE codsed=$1', [sede])).rows[0].ultimo_codusu, cursorAntes,
        'el cursor no avanza por la asignación fallida');
      assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM asignacionlead WHERE codlea=$1', [lead])).rows[0].n, 0);
      await db.exec('DROP TRIGGER hu035_fallar_historial_qa ON asignacionlead; DROP FUNCTION hu035_fallar_historial_qa()');
    });
  } finally {
    await db.close();
  }
});
