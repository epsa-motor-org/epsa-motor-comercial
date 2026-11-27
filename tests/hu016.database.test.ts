import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const leer = (ruta: string) => readFileSync(ruta, 'utf8');
const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

test('HU016 PostgreSQL: avances comerciales, autoría, alcance por rol e historial append-only', async t => {
  const db = new PGlite();
  const login = async (n: number) => db.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub','${uuid(n)}',false); SET ROLE authenticated;`
  );
  const salir = async () => db.exec('RESET ROLE');
  const registrar = (codlea: number, tipo: string, detalle: string, estado: string | null = null) =>
    db.query<{ data: Record<string, unknown> }>(
      `SELECT public.seguimiento_registrar($1::bigint,$2::text,$3::text,$4::text,NULL::timestamptz) AS data`,
      [codlea, tipo, detalle, estado]
    );
  const fallo = (promesa: Promise<unknown>, codigo: string) =>
    assert.rejects(promesa, (error: { code?: string }) => error.code === codigo);

  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
      GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
    `);
    await db.exec(leer('tests/fixtures/esquema-base.sql'));
    await db.exec(leer('supabase/migrations/202610030001_hu026_ubicaciones.sql'));
    await db.exec(leer('supabase/migrations/202610070001_hu007_permisos_rol.sql'));
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('${uuid(1)}'),('${uuid(2)}'),('${uuid(3)}'),('${uuid(4)}'),('${uuid(5)}');
      INSERT INTO public.rol(codrol,nomrol,estrol) VALUES
        (1,'Gerente',true),(2,'Administradora',true),(3,'Vendedor',true);
      INSERT INTO public.usuario(codusu,uuidusu,codrol,nomusu,apepatusu,corusu,estusu) VALUES
        (1,'${uuid(1)}',1,'Gerente','Prueba','gerente@hu016.test',true),
        (2,'${uuid(2)}',2,'Administradora','Prueba','admin@hu016.test',true),
        (3,'${uuid(3)}',3,'Vendedor','Uno','vendedor1@hu016.test',true),
        (4,'${uuid(4)}',3,'Vendedor','Dos','vendedor2@hu016.test',true),
        (5,'${uuid(5)}',3,'Usuario','Inactivo','inactivo@hu016.test',false);
    `);
    await db.exec(leer('supabase/migrations/202610090001_hu014_registro_lead_manual.sql'));
    await db.exec(leer('supabase/migrations/202610100001_hu014_modelo_publicado.sql'));
    await db.exec(leer('supabase/migrations/202610220001_hu015_asignacion_leads.sql'));
    await db.exec(leer('supabase/migrations/202610310001_hu015_responsable_sin_http_407.sql'));
    await db.exec(`
      INSERT INTO public.lead(codlea,codusu,nomlea,orilea,canlea,estlea) VALUES
        (1,3,'Lead del vendedor uno','Web','Llamada','Nuevo'),
        (2,4,'Lead del vendedor dos','Web','WhatsApp','En seguimiento');
      SELECT pg_catalog.setval(pg_get_serial_sequence('public.lead','codlea'),2,true);
      INSERT INTO public.seguimientolead(codsle,codlea,codusu,fecinisle,horsle,tipsle,dessle)
      VALUES (1,1,4,'2026-11-25 12:00:00+00','07:00:00','Llamada','Avance histórico previo');
      SELECT pg_catalog.setval(pg_get_serial_sequence('public.seguimientolead','codsle'),1,true);

      -- Stubs solo para comprobar que la migration retira permisos anon de las RPC existentes
      -- de HU-003/HU-001 sin redefinir la lógica de esas historias.
      CREATE FUNCTION public.hu003_ubicacion_inicial(bigint,bigint,text)
        RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT '{}'::jsonb $$;
      CREATE FUNCTION public.hu001_series_unidades()
        RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT '[]'::jsonb $$;
    `);
    await db.exec(leer('supabase/migrations/202611270001_hu016_avance_comercial.sql'));

    await t.test('la migration limita EXECUTE a authenticated en las cuatro RPC internas', async () => {
      const firmas = [
        'public.seguimiento_listar()',
        'public.seguimiento_registrar(bigint,text,text,text,timestamp with time zone)',
        'public.hu003_ubicacion_inicial(bigint,bigint,text)',
        'public.hu001_series_unidades()'
      ];
      for (const firma of firmas) {
        assert.equal((await db.query<{ permitido: boolean }>(
          `SELECT has_function_privilege('anon',$1,'EXECUTE') AS permitido`, [firma]
        )).rows[0].permitido, false, `${firma} debe estar denegada a anon`);
        assert.equal((await db.query<{ permitido: boolean }>(
          `SELECT has_function_privilege('authenticated',$1,'EXECUTE') AS permitido`, [firma]
        )).rows[0].permitido, true, `${firma} debe estar disponible para authenticated`);
      }
    });

    await t.test('vendedor registra en lead propio; autor y fecha/hora provienen de la sesión y el servidor', async () => {
      await login(3);
      const antes = (await registrar(1, 'WhatsApp', 'Respondió y solicita cotización', 'En seguimiento')).rows[0].data;
      await salir();

      const fila = (await db.query<{ codusu: string; autor_correcto: boolean; fecha_servidor: boolean; hora_coherente: boolean }>(`
        SELECT codusu::text,
          codusu = 3 AS autor_correcto,
          fecinisle > now() - interval '1 minute' AND fecinisle <= now() + interval '1 second' AS fecha_servidor,
          horsle = (fecinisle AT TIME ZONE 'America/Lima')::time AS hora_coherente
        FROM public.seguimientolead WHERE codsle = $1::bigint`, [antes.codsle]
      )).rows[0];
      assert.equal(fila.codusu, '3');
      assert.equal(fila.autor_correcto, true);
      assert.equal(fila.fecha_servidor, true);
      assert.equal(fila.hora_coherente, true);
      assert.equal(antes.codlea, '1');
      assert.equal(antes.estlea, 'En seguimiento');
    });

    await t.test('vendedor no registra sobre lead asignado a otro responsable y no deja escrituras parciales', async () => {
      const antes = (await db.query<{ cantidad: number; estado: string }>(
        `SELECT count(*)::int AS cantidad, (SELECT estlea FROM public.lead WHERE codlea=2) AS estado
         FROM public.seguimientolead WHERE codlea=2`
      )).rows[0];
      await login(3);
      await fallo(registrar(2, 'Llamada', 'Intento fuera de asignación'), '42501');
      await salir();
      const despues = (await db.query<{ cantidad: number; estado: string }>(
        `SELECT count(*)::int AS cantidad, (SELECT estlea FROM public.lead WHERE codlea=2) AS estado
         FROM public.seguimientolead WHERE codlea=2`
      )).rows[0];
      assert.deepEqual(despues, antes);
    });

    await t.test('Gerente y Administradora pueden registrar en leads de cualquier responsable', async () => {
      await login(1);
      const deGerente = (await registrar(2, 'Visita', 'Revisó opciones de compra')).rows[0].data;
      await salir();
      await login(2);
      const deAdmin = (await registrar(1, 'Nota', 'Envió documentos solicitados')).rows[0].data;
      await salir();
      const filas = (await db.query<{ autor_gerente: boolean; autor_admin: boolean }>(`
        SELECT
          (SELECT codusu=1 FROM public.seguimientolead WHERE codsle=$1::bigint) AS autor_gerente,
          (SELECT codusu=2 FROM public.seguimientolead WHERE codsle=$2::bigint) AS autor_admin`,
        [deGerente.codsle, deAdmin.codsle]
      )).rows[0];
      assert.equal(filas.autor_gerente, true);
      assert.equal(filas.autor_admin, true);
    });

    await t.test('Cotización enviada se registra y aparece en el historial del lead', async () => {
      await login(3);
      await registrar(1, 'Cotización enviada', 'Envió cotización comercial al interesado', 'En seguimiento');
      const listado = (await db.query<{ data: Array<{ codlea: string; historial: Array<{ tipo: string; detalle: string }> }> }>(
        'SELECT public.seguimiento_listar() AS data'
      )).rows[0].data;
      await salir();

      const lead = listado.find(item => item.codlea === '1');
      assert.ok(lead);
      assert.ok(lead.historial.some(item => item.tipo === 'Cotización enviada'
        && item.detalle === 'Envió cotización comercial al interesado'));
    });

    await t.test('cada avance nuevo se agrega al historial y conserva el registro anterior', async () => {
      const rows = (await db.query<{ cantidad: number; anterior: string; tipos: string[] }>(`
        SELECT count(*)::int AS cantidad,
          max(dessle) FILTER (WHERE codsle=1) AS anterior,
          array_agg(tipsle ORDER BY codsle) AS tipos
        FROM public.seguimientolead WHERE codlea=1`
      )).rows[0];
      assert.equal(rows.cantidad, 4);
      assert.equal(rows.anterior, 'Avance histórico previo');
      assert.deepEqual(rows.tipos, ['Llamada', 'WhatsApp', 'Nota', 'Cotización enviada']);
    });

    await t.test('el listado limita vendedores al responsable vigente y muestra historial; gerencia ve todos', async () => {
      await login(3);
      const vendedor = (await db.query<{ data: Array<{ codlea: string; historial: unknown[] }> }>(
        'SELECT public.seguimiento_listar() AS data'
      )).rows[0].data;
      await salir();
      assert.deepEqual(vendedor.map(lead => lead.codlea), ['1']);
      assert.equal(vendedor[0].historial.length, 4);

      await login(1);
      const gerente = (await db.query<{ data: Array<{ codlea: string }> }>(
        'SELECT public.seguimiento_listar() AS data'
      )).rows[0].data;
      await salir();
      assert.deepEqual(new Set(gerente.map(lead => lead.codlea)), new Set(['1', '2']));
    });

    await t.test('rechaza detalle vacío o fuera del límite sin agregar avances', async () => {
      const cantidadAntes = (await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.seguimientolead WHERE codlea=1`
      )).rows[0].n;
      await login(3);
      await fallo(registrar(1, 'Nota', '   '), 'PT400');
      await fallo(registrar(1, 'Nota', 'x'.repeat(1001)), 'PT400');
      await salir();
      const cantidadDespues = (await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM public.seguimientolead WHERE codlea=1`
      )).rows[0].n;
      assert.equal(cantidadDespues, cantidadAntes);
    });

    await t.test('usuario inactivo o rol inactivo no puede registrar avances', async () => {
      await login(5);
      await fallo(registrar(1, 'Nota', 'Perfil inactivo'), '42501');
      await salir();

      await db.exec(`UPDATE public.rol SET estrol=false WHERE codrol=3`);
      await login(3);
      await fallo(registrar(1, 'Nota', 'Rol inactivo'), '42501');
      await salir();
      await db.exec(`UPDATE public.rol SET estrol=true WHERE codrol=3`);
    });

    await t.test('el contrato no acepta identidad de autor enviada como parámetro', async () => {
      const funcion = (await db.query<{ argumentos: string; cantidad: number }>(`
        SELECT pg_catalog.pg_get_function_identity_arguments(p.oid) AS argumentos,
          p.pronargs::int AS cantidad
        FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname='seguimiento_registrar'`
      )).rows[0];
      assert.equal(funcion.argumentos, 'p_codlea bigint, p_tipo text, p_detalle text, p_estado text, p_proximo timestamp with time zone');
      assert.equal(funcion.cantidad, 5);
    });
  } finally {
    await db.close();
  }
});
