import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basePedido, IDENTIDADES_PEDIDO } from './helpers/pedido.fixture';

type Item = {
  codlea: string;
  nomlea: string;
  estlea: string;
  proximo: string | null;
  proximoContacto: string | null;
  versionProximoContacto: number;
  clasificacion: 'Vencido' | 'Para hoy' | 'Próximo' | 'Sin próximo contacto';
  responsable: { codusu: string; nombre: string } | null;
  historial: Array<Record<string, unknown>>;
  historialProximoContacto?: unknown;
};
type Resultado = {
  fechaReferencia: string;
  items: Item[];
  resumen: { vencidos: number; paraHoy: number; proximos: number; sinProximoContacto: number; totalPendientes: number };
};

const fallo = (codigo: string, status?: number) => (error: unknown) => {
  const e = error as { code?: string; message?: string; detail?: string };
  if (e.code === codigo) return status === undefined;
  if (e.code !== 'PGRST') return false;
  try {
    const cuerpo = JSON.parse(e.message ?? '{}') as { code?: string };
    const detalle = JSON.parse(e.detail ?? '{}') as { status?: number };
    return cuerpo.code === codigo && (status === undefined || detalle.status === status);
  } catch { return false; }
};

test('HU019 PostgreSQL: bandeja pendiente, clasificación Lima, permisos, filtros, KPIs e integración HU-017/HU-018', async t => {
  const db = await basePedido();
  const login = async (n = 0) => db.exec(`RESET ROLE; SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${IDENTIDADES_PEDIDO[n]}',false);`);
  const salir = async () => db.exec('RESET ROLE');
  const valor = async <T>(sql: string, args: unknown[] = []) => (await db.query<{ r: T }>(sql, args)).rows[0]!.r;
  const propietario = async <T>(fn: () => Promise<T>): Promise<T> => {
    await salir();
    try { return await fn(); } finally { await login(0); }
  };
  const crearLead = async (nombre: string, responsable: number | null = 3, etapa = 'Nuevo') => propietario(async () =>
    (await db.query<{ codlea: string }>(`INSERT INTO public.lead(codmod,codusu,nomlea,tellea,orilea,canlea,estlea)
      VALUES (1,$1,$2,'987654321','Manual','Llamada',$3) RETURNING codlea::text`, [responsable, nombre, etapa])).rows[0]!.codlea);
  const consultar = async (responsable: number | null = null) =>
    valor<Resultado>('SELECT public.hu019_seguimientos_pendientes($1::bigint) r', [responsable]);
  const comprobarResumen = (r: Resultado) => {
    const esperado = r.items.reduce((acc, item) => {
      if (item.clasificacion === 'Vencido') acc.vencidos++;
      else if (item.clasificacion === 'Para hoy') acc.paraHoy++;
      else if (item.clasificacion === 'Próximo') acc.proximos++;
      else acc.sinProximoContacto++;
      return acc;
    }, { vencidos: 0, paraHoy: 0, proximos: 0, sinProximoContacto: 0, totalPendientes: 0 });
    esperado.totalPendientes = r.items.length;
    assert.deepEqual(r.resumen, esperado);
    assert.equal(r.resumen.totalPendientes,
      r.resumen.vencidos + r.resumen.paraHoy + r.resumen.proximos + r.resumen.sinProximoContacto);
  };

  try {
    await salir();
    await db.exec(readFileSync('supabase/migrations/202612050003_hu019_seguimientos_pendientes.sql', 'utf8'));
    await login(0);

    await t.test('RPC inicia con colecciones y contadores vacíos y usa la fecha de Lima', async () => {
      const r = await consultar();
      const hoy = await propietario(() => valor<string>("SELECT (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date::text r"));
      assert.equal(r.fechaReferencia, hoy);
      assert.deepEqual(r.items, []);
      assert.deepEqual(r.resumen, { vencidos: 0, paraHoy: 0, proximos: 0, sinProximoContacto: 0, totalPendientes: 0 });
    });

    const leads = await propietario(async () => {
      const ids: Record<string, string> = {};
      for (const [key, name, owner, stage] of [
        ['lateOld', 'HU019 vencido antiguo', 3, 'Nuevo'],
        ['lateNew', 'HU019 vencido reciente', 3, 'Contactado'],
        ['todayOld', 'HU019 hoy anterior', 3, 'En seguimiento'],
        ['todayNew', 'HU019 hoy reciente', 3, 'Nuevo'],
        ['noDateOld', 'HU019 sin fecha antiguo', 3, 'Contactado'],
        ['noDateNew', 'HU019 sin fecha reciente', 3, 'Nuevo'],
        ['futureNear', 'HU019 próximo cercano', 3, 'En seguimiento'],
        ['futureFar', 'HU019 próximo lejano', 3, 'Nuevo'],
        ['closed', 'HU019 cerrado excluido', 3, 'Cerrado'],
        ['converted', 'HU019 convertido excluido', 3, 'Convertido']
      ] as const) {
        ids[key] = (await db.query<{ codlea: string }>(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea,estlea)
          VALUES (1,$1,$2,'Manual','Llamada',$3) RETURNING codlea::text`, [owner, name, stage])).rows[0]!.codlea;
      }
      await db.query(`UPDATE public.lead SET
        fecprolea = CASE codlea
          WHEN $1::bigint THEN ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date - 3)
          WHEN $2::bigint THEN ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date - 1)
          WHEN $3::bigint THEN (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date
          WHEN $4::bigint THEN (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date
          WHEN $5::bigint THEN ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 1)
          WHEN $6::bigint THEN ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 3)
          ELSE NULL END
        WHERE codlea = ANY($7::bigint[])`, [ids.lateOld, ids.lateNew, ids.todayOld, ids.todayNew,
        ids.futureNear, ids.futureFar,
        [ids.lateOld, ids.lateNew, ids.todayOld, ids.todayNew, ids.noDateOld, ids.noDateNew, ids.futureNear, ids.futureFar]]);
      await db.query(`UPDATE public.lead SET fecreglea = CASE codlea
        WHEN $1::bigint THEN pg_catalog.clock_timestamp() - interval '4 days'
        WHEN $2::bigint THEN pg_catalog.clock_timestamp() - interval '3 days'
        WHEN $3::bigint THEN pg_catalog.clock_timestamp() - interval '2 days'
        WHEN $4::bigint THEN pg_catalog.clock_timestamp() - interval '1 day'
        ELSE fecreglea END
        WHERE codlea = ANY($5::bigint[])`, [ids.todayOld, ids.todayNew, ids.noDateOld, ids.noDateNew,
        [ids.todayOld, ids.todayNew, ids.noDateOld, ids.noDateNew]]);
      await db.query(`INSERT INTO public.seguimientolead(codlea,codusu,fecinisle,tipsle,dessle) VALUES
        ($1,3,pg_catalog.clock_timestamp() - interval '1 minute','Llamada','Actividad anterior HU019'),
        ($1,3,pg_catalog.clock_timestamp(),'WhatsApp','Actividad compacta HU019')`, [ids.todayNew]);
      return ids;
    });

    await t.test('clasifica por día Lima, excluye cerrados/convertidos y ordena categorías y elementos determinísticamente', async () => {
      const r = await consultar();
      const encontrados = r.items.filter(x => Object.values(leads).includes(x.codlea));
      assert.equal(r.fechaReferencia, await propietario(() => valor<string>("SELECT (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date::text r")));
      assert.deepEqual(encontrados.map(x => x.codlea), [
        leads.lateOld, leads.lateNew,
        leads.todayNew, leads.todayOld,
        leads.noDateOld, leads.noDateNew,
        leads.futureNear, leads.futureFar
      ]);
      assert.deepEqual(encontrados.map(x => x.clasificacion), [
        'Vencido', 'Vencido', 'Para hoy', 'Para hoy',
        'Sin próximo contacto', 'Sin próximo contacto', 'Próximo', 'Próximo'
      ]);
      assert.equal(r.items.some(x => x.codlea === leads.closed || x.codlea === leads.converted), false);
      assert.deepEqual(r.resumen, { vencidos: 2, paraHoy: 2, proximos: 2, sinProximoContacto: 2, totalPendientes: 8 });
      comprobarResumen(r);
      const actividad = r.items.find(x => x.codlea === leads.todayNew)!;
      assert.equal(actividad.historial.length, 1);
      assert.equal(actividad.historial[0]?.detalle, 'Actividad compacta HU019');
      assert.equal('historialProximoContacto' in actividad, false);
      assert.equal(actividad.proximoContacto, actividad.proximo);
      assert.equal(actividad.responsable?.codusu, '3');
    });

    let alcance: { propio: string; ajeno: string; sinResponsable: string };
    alcance = await propietario(async () => ({
      propio: (await db.query<{ codlea: string }>(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea)
        VALUES (1,3,'HU019 vendedor propio','Manual','Llamada') RETURNING codlea::text`)).rows[0]!.codlea,
      ajeno: (await db.query<{ codlea: string }>(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea)
        VALUES (1,4,'HU019 vendedor ajeno','Manual','Llamada') RETURNING codlea::text`)).rows[0]!.codlea,
      sinResponsable: (await db.query<{ codlea: string }>(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea)
        VALUES (1,NULL,'HU019 sin responsable','Manual','Llamada') RETURNING codlea::text`)).rows[0]!.codlea
    }));

    await t.test('Vendedor ve solo leads propios; filtrar su propio codusu se permite y manipular uno ajeno se rechaza', async () => {
      await login(2);
      const todos = await consultar();
      assert.ok(todos.items.some(x => x.codlea === alcance.propio));
      assert.equal(todos.items.some(x => x.codlea === alcance.ajeno || x.codlea === alcance.sinResponsable), false);
      const propio = await consultar(3);
      assert.deepEqual(propio.items.map(x => x.codlea), todos.items.map(x => x.codlea));
      await assert.rejects(consultar(4), fallo('PT751', 403));
      // La RPC recibe llamadas directas de PostgREST; la validación SQL impide ampliar el alcance.
      await assert.rejects(db.query('SELECT public.hu019_seguimientos_pendientes(4) r'), fallo('PT751', 403));
      assert.equal((await consultar()).items.some(x => x.codlea === alcance.ajeno), false);
      comprobarResumen(todos);
    });

    await t.test('Gerente y Administradora ven el universo abierto y filtran responsable con KPIs recalculados', async () => {
      for (const perfil of [0, 1]) {
        await login(perfil);
        const todos = await consultar();
        assert.ok(todos.items.some(x => x.codlea === alcance.propio));
        assert.ok(todos.items.some(x => x.codlea === alcance.ajeno));
        assert.ok(todos.items.some(x => x.codlea === alcance.sinResponsable));
        assert.equal(todos.items.some(x => x.codlea === leads.closed || x.codlea === leads.converted), false);
        comprobarResumen(todos);
        const filtrados = await consultar(4);
        assert.ok(filtrados.items.length > 0);
        assert.ok(filtrados.items.every(x => x.responsable?.codusu === '4'));
        comprobarResumen(filtrados);
        await assert.rejects(consultar(0), fallo('PT750', 400));
        await assert.rejects(consultar(999999), fallo('PT750', 400));
      }
    });

    await t.test('filtros administrativos rechazan responsables inactivos o con rol inactivo', async () => {
      await propietario(() => db.query('UPDATE public.usuario SET estusu = false WHERE codusu = 4'));
      await login(0);
      await assert.rejects(consultar(4), fallo('PT750', 400));
      await propietario(() => db.query('UPDATE public.usuario SET estusu = true WHERE codusu = 4'));
      await propietario(() => db.query('UPDATE public.rol SET estrol = false WHERE codrol = 3'));
      await login(1);
      await assert.rejects(consultar(4), fallo('PT750', 400));
      await propietario(() => db.query('UPDATE public.rol SET estrol = true WHERE codrol = 3'));
      await login(0);
    });

    await t.test('usuario inactivo, rol inactivo y rol no permitido no pueden consultar', async () => {
      await propietario(() => db.query('UPDATE public.usuario SET estusu = false WHERE codusu = 4'));
      await login(3);
      await assert.rejects(consultar(), fallo('PT751', 403));
      await propietario(() => db.query('UPDATE public.usuario SET estusu = true WHERE codusu = 4'));
      await propietario(() => db.query(`UPDATE public.rol SET estrol = false WHERE nomrol = 'Vendedor'`));
      await login(2);
      await assert.rejects(consultar(), fallo('PT751', 403));
      await propietario(() => db.query(`UPDATE public.rol SET estrol = true WHERE nomrol = 'Vendedor'`));

      await propietario(async () => {
        await db.exec(`INSERT INTO auth.users(id) VALUES ('00000000-0000-0000-0000-000000000005');
          INSERT INTO public.rol(nomrol,estrol) VALUES ('Auditor HU019',true);
          INSERT INTO public.usuario(uuidusu,codrol,nomusu,apepatusu,corusu,estusu)
          SELECT '00000000-0000-0000-0000-000000000005',codrol,'HU019','Auditor','auditor@example.test',true
          FROM public.rol WHERE nomrol='Auditor HU019';`);
      });
      await db.exec(`RESET ROLE; SET ROLE authenticated;
        SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',false);`);
      await assert.rejects(consultar(), fallo('PT751', 403));
      await login(0);
    });

    await t.test('HU-018 reprograma un vencido y HU-019 refleja la nueva clase y los conteos en la siguiente consulta', async () => {
      const id = await crearLead('HU019 reprogramación desde HU018', 3);
      const manana = await propietario(() => valor<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 1)::text r"));
      await propietario(() => db.query(`UPDATE public.lead SET fecprolea =
        (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date - 1 WHERE codlea = $1`, [id]));
      await login(2);
      const antes = await consultar();
      assert.equal(antes.items.find(x => x.codlea === id)?.clasificacion, 'Vencido');
      const conteoAntes = antes.resumen;
      await db.query('SELECT public.hu018_programar_proximo_contacto($1::bigint,$2::date,1)', [id, manana]);
      const despues = await consultar();
      assert.equal(despues.items.find(x => x.codlea === id)?.clasificacion, 'Próximo');
      assert.equal(despues.resumen.vencidos, conteoAntes.vencidos - 1);
      assert.equal(despues.resumen.proximos, conteoAntes.proximos + 1);
      assert.equal(despues.resumen.totalPendientes, conteoAntes.totalPendientes);
      comprobarResumen(despues);
    });

    await t.test('HU-017 cerrar un lead pendiente lo excluye y reduce el total', async () => {
      const id = await crearLead('HU019 cierre desde HU017', 3);
      await login(2);
      const antes = await consultar();
      assert.ok(antes.items.some(x => x.codlea === id));
      await db.query("SELECT public.hu017_cambiar_etapa($1,'Cerrado',$2,1)", [id, 'Cierre de prueba HU019']);
      const despues = await consultar();
      assert.equal(despues.items.some(x => x.codlea === id), false);
      assert.equal(despues.resumen.totalPendientes, antes.resumen.totalPendientes - 1);
      comprobarResumen(despues);
    });

    await t.test('RPC no ejecutable por anon y disponible para authenticated', async () => {
      await salir();
      assert.equal(await valor<boolean>("SELECT pg_catalog.has_function_privilege('anon','public.hu019_seguimientos_pendientes(bigint)','EXECUTE') r"), false);
      assert.equal(await valor<boolean>("SELECT pg_catalog.has_function_privilege('authenticated','public.hu019_seguimientos_pendientes(bigint)','EXECUTE') r"), true);
      await db.exec('SET ROLE anon');
      await assert.rejects(db.query('SELECT public.hu019_seguimientos_pendientes(NULL) r'), fallo('42501'));
      await db.exec('RESET ROLE');
      await login(0);
      await consultar();
    });
  } finally {
    await db.close();
  }
});
