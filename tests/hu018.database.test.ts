import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basePedido, IDENTIDADES_PEDIDO } from './helpers/pedido.fixture';

const leer = (ruta: string) => readFileSync(ruta, 'utf8');

test('HU018 PostgreSQL: programación, versionado, Lima, cierres, compatibilidad y permisos', async t => {
  const db = await basePedido(false);
  const login = async (i: number) => db.exec(`RESET ROLE; SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${IDENTIDADES_PEDIDO[i]}',false);`);
  const salir = async () => db.exec('RESET ROLE');
  const valor = async <T>(sql: string, args: unknown[] = []) => (await db.query<{ r: T }>(sql, args)).rows[0]!.r;
  const propietario = async <T>(fn: () => Promise<T>): Promise<T> => {
    await salir();
    try { return await fn(); } finally { await login(0); }
  };
  const falla = (codigo: string, status?: number) => (error: unknown) => {
    const e = error as { code?: string; message?: string; detail?: string };
    if (e.code === codigo) return status === undefined;
    if (e.code !== 'PGRST') return false;
    try {
      const cuerpo = JSON.parse(e.message ?? '{}') as { code?: string };
      const detalle = JSON.parse(e.detail ?? '{}') as { status?: number };
      return cuerpo.code === codigo && (status === undefined || detalle.status === status);
    } catch { return false; }
  };
  const crearLead = (nombre: string, responsable = 3, etapa = 'Nuevo') => propietario(async () =>
    (await db.query<{ codlea: string }>(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea,estlea)
      VALUES (1,$1,$2,'Manual','Llamada',$3) RETURNING codlea::text`, [responsable, nombre, etapa])).rows[0]!.codlea);
  const programar = (codlea: string, fecha: string | null, version: number) =>
    valor<Record<string, unknown>>('SELECT public.hu018_programar_proximo_contacto($1::bigint,$2::date,$3::integer) r',
      [codlea, fecha, version]);
  const hoy = await valor<string>("SELECT (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date::text r");
  const manana = await valor<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 1)::text r");

  try {
    const legado = await propietario(async () => {
      const ids: string[] = [];
      for (const [nombre, etapa] of [['Legado visible', 'En seguimiento'], ['Última fila nula', 'Nuevo'], ['Legado cerrado', 'Cerrado']]) {
        ids.push((await db.query<{ codlea: string }>(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea,estlea)
          VALUES (1,3,$1,'Manual','Llamada',$2) RETURNING codlea::text`, [nombre, etapa])).rows[0]!.codlea);
      }
      await db.query(`INSERT INTO public.seguimientolead(codlea,codusu,fecinisle,tipsle,dessle,fecprosle) VALUES
        ($1,3,'2026-12-03 20:00:00+00','Llamada','Anterior','2026-12-04 05:30:00+00'),
        ($1,3,'2026-12-03 21:00:00+00','Nota','Última','2026-12-05 04:30:00+00'),
        ($2,3,'2026-12-03 20:00:00+00','Llamada','Fecha anterior','2026-12-09 05:30:00+00'),
        ($2,3,'2026-12-03 21:00:00+00','Nota','Última nula',NULL),
        ($3,3,'2026-12-03 21:00:00+00','Nota','Cerrado','2026-12-09 05:30:00+00')`, ids);
      return ids;
    });

    await salir();
    await db.exec(leer('supabase/migrations/202612040004_hu018_proximo_contacto.sql'));

    await t.test('backfill toma la última fila exacta, convierte a día Lima y no activa cerrados', async () => {
      const actual = await propietario(() => valor<Array<{ codlea: string; fecha: string | null; version: number }>>(
        `SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('codlea',codlea::text,
          'fecha',fecprolea::text,'version',versionprolea) ORDER BY codlea) r
         FROM public.lead WHERE codlea = ANY($1::bigint[])`, [legado]));
      assert.deepEqual(actual, [
        { codlea: legado[0], fecha: '2026-12-04', version: 1 },
        { codlea: legado[1], fecha: null, version: 1 },
        { codlea: legado[2], fecha: null, version: 1 }
      ]);
      assert.equal(await propietario(() => valor<number>(
        'SELECT count(*)::int r FROM public.historialproximocontacto WHERE codlea=ANY($1::bigint[])', [legado])), 0,
      'el backfill no inventa historial ni autoría');
    });

    await t.test('hoy Lima, mañana y fecha futura mayor a un año se guardan como DATE en ambas proyecciones', async () => {
      const codlea = await crearLead('HU018 programación visible');
      await login(2);
      const inicial = await programar(codlea, hoy, 1);
      assert.equal(inicial.proximoContacto, hoy);
      assert.equal(inicial.versionProximoContacto, 2);
      const replayInicial = await programar(codlea, hoy, 1);
      assert.equal(replayInicial.cambio, false);
      assert.equal(replayInicial.proximoContacto, hoy);
      assert.equal(replayInicial.versionProximoContacto, 2);
      const fechaManana = await programar(codlea, manana, 2);
      assert.equal(fechaManana.proximoContacto, manana);
      assert.equal(fechaManana.versionProximoContacto, 3);
      const replayManana = await programar(codlea, manana, 2);
      assert.equal(replayManana.cambio, false);
      assert.equal(replayManana.proximoContacto, manana);
      assert.equal(replayManana.versionProximoContacto, 3);
      const fechaLarga = await valor<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 400)::text r");
      await assert.rejects(programar(codlea, fechaLarga, 2), falla('PT754', 409));
      const trasConflictoObsoleto = await propietario(() => valor<{ fecha: string | null; version: number; eventos: number }>(
        `SELECT pg_catalog.jsonb_build_object('fecha',fecprolea::text,'version',versionprolea,
          'eventos',(SELECT count(*)::int FROM public.historialproximocontacto WHERE codlea=$1)) r
         FROM public.lead WHERE codlea=$1`, [codlea]));
      assert.deepEqual(trasConflictoObsoleto, { fecha: manana, version: 3, eventos: 2 });
      await login(2);
      const reprogramada = await programar(codlea, fechaLarga, 3);
      assert.equal(reprogramada.proximoContacto, fechaLarga);
      assert.equal(reprogramada.versionProximoContacto, 4);
      const noOp = await programar(codlea, fechaLarga, 4);
      assert.equal(noOp.cambio, false);
      assert.equal(noOp.versionProximoContacto, 4);
      const filasHistorial = await propietario(() => valor<Array<{ fecant: string | null; fecnue: string; codusu: string; tipo: string; fechaServidor: boolean }>>(
        `SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('fecant',fecant::text,
          'fecnue',fecnue::text,'codusu',codusu::text,'tipo',tiphpc,
          'fechaServidor',fechpc > pg_catalog.clock_timestamp()-interval '1 minute'
            AND fechpc <= pg_catalog.clock_timestamp()+interval '1 second') ORDER BY codhpc) r
         FROM public.historialproximocontacto WHERE codlea=$1`, [codlea]));
      assert.deepEqual(filasHistorial, [
        { fecant: null, fecnue: hoy, codusu: '3', tipo: 'Programacion', fechaServidor: true },
        { fecant: hoy, fecnue: manana, codusu: '3', tipo: 'Reprogramacion', fechaServidor: true },
        { fecant: manana, fecnue: fechaLarga, codusu: '3', tipo: 'Reprogramacion', fechaServidor: true }
      ]);
      const resultadoConsulta = await valor<Array<Record<string, unknown>>>('SELECT public.hu015_listar_leads(100,0) r');
      const desdeLeads = resultadoConsulta.find(lead => lead.codlea === codlea);
      assert.equal(desdeLeads?.proximoContacto, fechaLarga);
      assert.equal(desdeLeads?.versionProximoContacto, 4);
      const seguimiento = await valor<Array<Record<string, unknown>>>('SELECT public.seguimiento_listar() r');
      const desdeSeguimiento = seguimiento.find(lead => lead.codlea === codlea);
      assert.equal(desdeSeguimiento?.proximo, fechaLarga);
      assert.equal(desdeSeguimiento?.proximoContacto, fechaLarga);
      assert.equal(desdeSeguimiento?.versionProximoContacto, 4);
      const hist = desdeSeguimiento?.historialProximoContacto as Array<Record<string, unknown>>;
      assert.equal(hist.length, 3);
      assert.deepEqual(hist.map(e => [e.fechaAnterior, e.fechaNueva, e.tipo, e.actor]), [
        [manana, fechaLarga, 'Reprogramacion', '3'], [hoy, manana, 'Reprogramacion', '3'], [null, hoy, 'Programacion', '3']
      ]);
      await salir();
      const col = await valor<{ tipo: string; fecha: string }>(
        `SELECT pg_catalog.jsonb_build_object('tipo',pg_catalog.format_type(a.atttypid,a.atttypmod),
          'fecha',l.fecprolea::text) r
         FROM pg_catalog.pg_attribute a JOIN public.lead l ON l.codlea=$1
         WHERE a.attrelid='public.lead'::regclass AND a.attname='fecprolea'`, [codlea]);
      assert.equal(col.tipo, 'date');
      assert.equal(col.fecha, fechaLarga);
    });

    await t.test('dos solicitudes lógicas con la misma fecha producen una escritura y un no-op', async () => {
      const codlea = await crearLead('HU018 replay mismo estado');
      await login(2);
      const primera = await programar(codlea, manana, 1);
      const segunda = await programar(codlea, manana, 1);
      assert.equal(primera.cambio, true);
      assert.equal(primera.versionProximoContacto, 2);
      assert.equal(segunda.cambio, false);
      assert.equal(segunda.versionProximoContacto, 2);
      const snapshot = await propietario(() => valor<{ fecha: string | null; version: number; eventos: number }>(
        `SELECT pg_catalog.jsonb_build_object('fecha',fecprolea::text,'version',versionprolea,
          'eventos',(SELECT count(*)::int FROM public.historialproximocontacto WHERE codlea=$1)) r
         FROM public.lead WHERE codlea=$1`, [codlea]));
      assert.deepEqual(snapshot, { fecha: manana, version: 2, eventos: 1 });
    });

    await t.test('fecha pasada, NULL, versión obsoleta y lead inexistente rechazan sin escrituras parciales', async () => {
      const codlea = await crearLead('HU018 validaciones');
      const futuro = manana;
      await login(2);
      const ayer = await valor<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date - 1)::text r");
      await assert.rejects(programar(codlea, ayer, 1), falla('PT750', 400));
      await assert.rejects(programar(codlea, null, 1), falla('PT750', 400));
      await assert.rejects(db.query(`SELECT public.hu018_programar_proximo_contacto(
        p_codlea => $1::bigint,p_version_esperada => 1)`, [codlea]), falla('PT750', 400));
      await assert.rejects(db.query('SELECT public.hu018_programar_proximo_contacto($1::bigint,$2::date,1)',
        [codlea, 'fecha-invalida']), (error: unknown) => ['22007', '22008'].includes((error as { code?: string }).code ?? ''));
      await programar(codlea, futuro, 1);
      await assert.rejects(programar(codlea, hoy, 1), falla('PT754', 409));
      await assert.rejects(programar('999999', futuro, 1), falla('PT752', 404));
      const snapshot = await propietario(() => valor<{ fecha: string | null; version: number; eventos: number }>(
        `SELECT pg_catalog.jsonb_build_object('fecha',fecprolea::text,'version',versionprolea,
          'eventos',(SELECT count(*)::int FROM public.historialproximocontacto WHERE codlea=$1)) r
         FROM public.lead WHERE codlea=$1`, [codlea]));
      assert.deepEqual(snapshot, { fecha: futuro, version: 2, eventos: 1 });
    });

    await t.test('permisos se validan con responsable vigente después de reasignar', async () => {
      const codlea = await crearLead('HU018 reasignación', 3);
      await login(3);
      await assert.rejects(programar(codlea, manana, 1), falla('PT751', 403), 'otro vendedor no programa');
      await login(1);
      await db.query('SELECT public.hu015_asignar_responsable_lead($1::bigint,4::bigint,3::bigint,$2::text)', [codlea, 'Reasignación HU018']);
      await login(2);
      await assert.rejects(programar(codlea, manana, 1), falla('PT751', 403), 'el vendedor anterior pierde acceso tras reasignación');
      const antes = await propietario(() => valor<{ fecha: string | null; version: number; eventos: number }>(
        `SELECT pg_catalog.jsonb_build_object('fecha',fecprolea::text,'version',versionprolea,
          'eventos',(SELECT count(*)::int FROM public.historialproximocontacto WHERE codlea=$1)) r
         FROM public.lead WHERE codlea=$1`, [codlea]));
      assert.deepEqual(antes, { fecha: null, version: 1, eventos: 0 });
      await login(3);
      await programar(codlea, manana, 1);
      await login(1);
      const otro = await crearLead('HU018 alcance admin', 4);
      await login(1);
      await programar(otro, manana, 1);
      await login(1);
      const tercero = await crearLead('HU018 alcance gerente', 4);
      await programar(tercero, manana, 1);

      const perfilInactivo = await crearLead('HU018 usuario inactivo', 3);
      await propietario(() => db.query('UPDATE public.usuario SET estusu=false WHERE codusu=3'));
      await login(2);
      await assert.rejects(programar(perfilInactivo, manana, 1), falla('PT751', 403));
      await propietario(() => db.query('UPDATE public.usuario SET estusu=true WHERE codusu=3'));
      await propietario(() => db.query('UPDATE public.rol SET estrol=false WHERE codrol=3'));
      await login(2);
      await assert.rejects(programar(perfilInactivo, manana, 1), falla('PT751', 403));
      await propietario(() => db.query('UPDATE public.rol SET estrol=true WHERE codrol=3'));
      assert.deepEqual(await propietario(() => valor<{ fecha: string | null; version: number; eventos: number }>(
        `SELECT pg_catalog.jsonb_build_object('fecha',fecprolea::text,'version',versionprolea,
          'eventos',(SELECT count(*)::int FROM public.historialproximocontacto WHERE codlea=$1)) r
         FROM public.lead WHERE codlea=$1`, [perfilInactivo])), { fecha: null, version: 1, eventos: 0 });
    });

    await t.test('cerrar con fecha agrega Cierre e invalida; reabrir no restaura; sin fecha también incrementa versión', async () => {
      const conFecha = await crearLead('HU018 cierre');
      await login(2);
      await programar(conFecha, manana, 1);
      await db.query('SELECT public.hu017_cambiar_etapa($1,\'Cerrado\',$2,1)', [conFecha, 'Cierre de prueba']);
      const cerrado = await propietario(() => valor<{ etapa: string; fecha: string | null; version: number; eventos: number }>(
        `SELECT pg_catalog.jsonb_build_object('etapa',estlea,'fecha',fecprolea::text,'version',versionprolea,
          'eventos',(SELECT count(*)::int FROM public.historialproximocontacto WHERE codlea=$1)) r
         FROM public.lead WHERE codlea=$1`, [conFecha]));
      assert.deepEqual(cerrado, { etapa: 'Cerrado', fecha: null, version: 3, eventos: 2 });
      await assert.rejects(programar(conFecha, manana, 3), falla('PT753', 409));
      const listadoCerrado = await valor<Array<Record<string, unknown>>>('SELECT public.seguimiento_listar() r');
      assert.equal(listadoCerrado.find(lead => lead.codlea === conFecha)?.proximoContacto, null);
      await db.query('SELECT public.hu017_cambiar_etapa($1,\'En seguimiento\',$2,2)', [conFecha, 'Reapertura']);
      assert.equal(await propietario(() => valor<string | null>('SELECT fecprolea::text r FROM public.lead WHERE codlea=$1', [conFecha])), null);

      const sinFecha = await crearLead('HU018 cierre sin programación');
      await db.query('SELECT public.hu017_cambiar_etapa($1,\'Cerrado\',$2,1)', [sinFecha, 'Cierre sin fecha']);
      const version = await propietario(() => valor<{ version: number; eventos: number }>(
        `SELECT pg_catalog.jsonb_build_object('version',versionprolea,
          'eventos',(SELECT count(*)::int FROM public.historialproximocontacto WHERE codlea=$1)) r
         FROM public.lead WHERE codlea=$1`, [sinFecha]));
      assert.deepEqual(version, { version: 2, eventos: 0 });
    });

    await t.test('HU-016 conserva su firma: NULL no borra y una fecha delega al calendario canónico', async () => {
      const codlea = await crearLead('HU018 compatibilidad HU016');
      await login(2);
      await programar(codlea, manana, 1);
      await db.query(`SELECT public.seguimiento_registrar($1,'Llamada','Actividad sin nueva fecha','En seguimiento',NULL::timestamptz)`, [codlea]);
      assert.equal(await propietario(() => valor<string>('SELECT fecprolea::text r FROM public.lead WHERE codlea=$1', [codlea])), manana);
      const fechaRemota = await valor<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 500)::text r");
      await db.query(`SELECT public.seguimiento_registrar($1,'WhatsApp','Actividad con fecha',NULL,
        (($2::date::timestamp + time '12:00') AT TIME ZONE 'America/Lima'))`, [codlea, fechaRemota]);
      const estado = await propietario(() => valor<{ fecha: string; version: number; ultimoLegado: string | null }>(
        `SELECT pg_catalog.jsonb_build_object('fecha',fecprolea::text,'version',versionprolea,
          'ultimoLegado',(SELECT fecprosle FROM public.seguimientolead WHERE codlea=$1 ORDER BY codsle DESC LIMIT 1)) r
         FROM public.lead WHERE codlea=$1`, [codlea]));
      assert.deepEqual(estado, { fecha: fechaRemota, version: 3, ultimoLegado: null });
    });

    await t.test('HU-014 manual proyecta la primera fecha y conserva el historial estructurado', async () => {
      await propietario(() => db.query("UPDATE public.modelo SET estmod='Publicado' WHERE codmod=1"));
      const fecha = await valor<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 5)::text r");
      await login(2);
      const creado = await valor<{ codlea: string }>(`SELECT public.hu014_registrar_lead_manual(
        'Lead HU018 inicial','987654321',1,'Llamada','Nuevo',3,
        (($1::date::timestamp + time '12:00') AT TIME ZONE 'America/Lima'),NULL,NULL,NULL,NULL,'Consulta inicial',false) r`, [fecha]);
      const projection = await propietario(() => valor<{ fecha: string; tipo: string; autor: string }>(
        `SELECT pg_catalog.jsonb_build_object('fecha',l.fecprolea::text,'tipo',h.tiphpc,'autor',h.codusu::text) r
         FROM public.lead l JOIN public.historialproximocontacto h ON h.codlea=l.codlea WHERE l.codlea=$1`, [creado.codlea]));
      assert.deepEqual(projection, { fecha, tipo: 'Programacion', autor: '3' });
    });

    await t.test('RPC e historial no admiten anon ni escritura directa authenticated; historial es inmutable', async () => {
      for (const [rol, id] of [['authenticated', 2], ['anon', null]] as const) {
        await salir();
        if (id === null) await db.exec('SET ROLE anon');
        else await login(id - 1);
        if (rol === 'anon') {
          await assert.rejects(valor('SELECT public.hu018_programar_proximo_contacto(1,$1::date,1) r', [manana]), falla('42501'));
        }
        await assert.rejects(db.query("INSERT INTO public.historialproximocontacto(codlea,fecnue,codusu,tiphpc) VALUES (1,$1,1,'Programacion')", [manana]), falla('42501'));
        await assert.rejects(db.query('SELECT * FROM public.historialproximocontacto'), falla('42501'));
        await assert.rejects(db.query('UPDATE public.historialproximocontacto SET tiphpc=tiphpc WHERE codhpc=1'), falla('42501'));
        await assert.rejects(db.query('DELETE FROM public.historialproximocontacto WHERE codhpc=1'), falla('42501'));
      }
      await salir();
      assert.equal(await valor<boolean>("SELECT has_function_privilege('anon','public.hu018_programar_proximo_contacto(bigint,date,integer)','EXECUTE') r"), false);
      assert.equal(await valor<boolean>("SELECT has_function_privilege('authenticated','public.hu018_programar_proximo_contacto(bigint,date,integer)','EXECUTE') r"), true);
      await login(0);
      await assert.rejects(propietario(() => db.query('UPDATE public.historialproximocontacto SET tiphpc=tiphpc WHERE codhpc=1')), falla('42501'));
      await assert.rejects(propietario(() => db.query('DELETE FROM public.historialproximocontacto WHERE codhpc=1')), falla('42501'));
    });
  } finally {
    await db.close();
  }
});
