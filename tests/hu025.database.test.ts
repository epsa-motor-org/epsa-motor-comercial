import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basePedido, IDENTIDADES_PEDIDO } from './helpers/pedido.fixture';

interface Valor<T> { r: T }
interface ErrorSQL { code?: string; message?: string; detail?: string }
interface Fechas { mes: string; medio: string; siguiente: string; siguienteMedio: string; anterior: string }
interface MetaItem {
  codsed: string;
  sede: string;
  codmet: string | null;
  meta: number | null;
  ventasRegistradas: number;
  porcentajeCumplimiento: number | null;
}
interface RespuestaMetas { mes: string; items: MetaItem[] }
interface VentaCreada { codven: string; importe: number; estado: string }

const leer = (ruta: string) => readFileSync(ruta, 'utf8');
const errorNegocio = (codigo: string, status: number) => (e: unknown): boolean => {
  const error = e as ErrorSQL;
  if (error.code !== 'PGRST') return false;
  try {
    const cuerpo = JSON.parse(error.message ?? '{}') as { code?: string };
    const detalle = JSON.parse(error.detail ?? '{}') as { status?: number };
    return cuerpo.code === codigo && typeof cuerpo.message === 'string'
      && Object.hasOwn(cuerpo, 'details') && Object.hasOwn(cuerpo, 'hint')
      && detalle.status === status;
  } catch { return false; }
};

test('HU-025 PostgreSQL: metas mensuales, ventas Lima, permisos y atribución comercial', async t => {
  const db = await basePedido();
  let usuarioActual = 0;
  const login = async (indice = usuarioActual) => {
    usuarioActual = indice;
    await db.exec(`RESET ROLE; SET ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub','${IDENTIDADES_PEDIDO[indice]}',false);`);
  };
  const salir = async () => db.exec('RESET ROLE');
  const propietario = async <T>(fn: () => Promise<T>): Promise<T> => {
    await salir();
    try { return await fn(); } finally { await login(usuarioActual); }
  };
  const escalar = async <T>(sql: string, params: unknown[] = []): Promise<T> =>
    (await db.query<Valor<T>>(sql, params)).rows[0]!.r;
  const fechas = await propietario(() => escalar<Fechas>(`SELECT pg_catalog.jsonb_build_object(
    'mes', pg_catalog.date_trunc('month', pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date::text,
    'medio', (pg_catalog.date_trunc('month', pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 14)::text,
    'siguiente', (pg_catalog.date_trunc('month', pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + interval '1 month')::date::text,
    'siguienteMedio', ((pg_catalog.date_trunc('month', pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + interval '1 month')::date + 14)::text,
    'anterior', (pg_catalog.date_trunc('month', pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date - 1)::text
  ) r`));
  const consultar = (mes: string, codsed: string | null = null) =>
    escalar<RespuestaMetas>('SELECT public.hu025_consultar_metas($1::date,$2::bigint) r', [mes, codsed]);
  const crearMeta = (codsed: string, mes: string | null, meta: number | null) =>
    escalar<Record<string, unknown>>('SELECT public.hu025_crear_meta($1::bigint,$2::date,$3::integer) r', [codsed, mes, meta]);
  const editarMeta = (codmet: string, meta: number | null) =>
    escalar<Record<string, unknown>>('SELECT public.hu025_editar_meta($1::bigint,$2::integer) r', [codmet, meta]);
  const eliminarMeta = (codmet: string) =>
    escalar<Record<string, unknown>>('SELECT public.hu025_eliminar_meta($1::bigint) r', [codmet]);
  const esperarError = async (fn: () => Promise<unknown>, codigo: string, status: number) =>
    assert.rejects(fn, errorNegocio(codigo, status));

  let correlativo = 0;
  const crearSede = async (nombre: string): Promise<{ codsed: string; codubi: string }> => propietario(async () => {
    const codubi = await escalar<string>(
      "INSERT INTO public.ubicacion(nomubi,tipubi,estubi) VALUES($1,'Sede',true) RETURNING codubi::text r", [nombre]);
    const codsed = await escalar<string>(
      'INSERT INTO public.sede(codubi,estsed) VALUES($1,true) RETURNING codsed::text r', [codubi]);
    return { codsed, codubi };
  });
  const crearUnidad = async (codubi: string | null = null): Promise<string> => propietario(async () => {
    const n = ++correlativo;
    const codcom = await escalar<string>(
      "INSERT INTO public.compra(codmod,codusu,colcom,cancom) VALUES(1,1,'Rojo',1) RETURNING codcom::text r");
    await db.query(`INSERT INTO public.factura_compra(codcom,emisor,numero,fecha_emision,cantidad_motos,codusu)
      VALUES($1,'HU025', $2, CURRENT_DATE, 1, 1)`, [codcom, `HU025-${n}`]);
    const coduni = await escalar<string>(`INSERT INTO public.unidad(codcom,codmod,codubi,nummotuni,chauni,coluni)
      VALUES($1,1,$2,$3,$4,'Rojo') RETURNING coduni::text r`,
    [codcom, codubi, `HU025-MOTOR-${n}`, `HU025-CHASIS-${n}`]);
    await db.query("UPDATE public.unidad SET estcomuni='Disponible' WHERE coduni=$1", [coduni]);
    return coduni;
  });
  // La base aislada evita depender de HU-017: llama al contrato HTTP de 18 argumentos.
  const crearVenta = async (coduni: string, opciones: Partial<{
    codsed: string; fecha: string; entrega: string | null; decision: 'Sin techo' | 'Por definir';
  }> = {}): Promise<VentaCreada> => escalar<VentaCreada>(
    `SELECT public.hu006_crear_venta_http(
      $1::bigint,1,3,$2::bigint,$3::date,'Crédito',0,$4::bigint,'[]'::jsonb,$5::jsonb,
      NULL,NULL,NULL,$6::uuid,0,NULL,NULL,false
    ) r`,
    [coduni, opciones.codsed ?? sede1.codsed, opciones.fecha ?? fechas.mes,
      opciones.entrega ?? null, JSON.stringify({ decision: opciones.decision ?? 'Sin techo' }), randomUUID()]);
  const registrarEntregaFixture = (venta: VentaCreada, coduni: string, sedeAcordada: string, sedeEfectiva: string) => propietario(() => db.query(
    `INSERT INTO public.hu032_entrega(
      codven,coduni,codcli,modalidad,codsedacordada,codsedefectiva,fechaentrega,receptor,codusu,
      decisiontecho,idempotencia,payload
    ) VALUES($1,$2,1,'Embalada',$3,$4,CURRENT_DATE,'Recepción HU-025',1,
      'Sin techo',$5::uuid,'{}'::jsonb)`,
    [venta.codven, coduni, sedeAcordada, sedeEfectiva, randomUUID()]));

  let sede1 = { codsed: '', codubi: '' };
  let sede2 = { codsed: '', codubi: '' };
  let sede3 = { codsed: '', codubi: '' };
  let sedeSinMetaVenta = { codsed: '', codubi: '' };
  let sedeSinMetaVacia = { codsed: '', codubi: '' };
  let sedeMetaCeroVentas = { codsed: '', codubi: '' };
  let metaSede1 = '';
  let metaSede2 = '';
  let metaSede3 = '';
  let metaCeroVentas = '';
  let ventaA: VentaCreada;
  let ventaB: VentaCreada;
  let ventaC: VentaCreada;
  let ventaD: VentaCreada;

  try {
    await salir();
    // La tabla imagenunidad se instala históricamente mediante SQL operativo fuera de migrations.
    await db.exec(leer('docs/supabase-fotos-unidad.sql'));
    await db.exec(leer('supabase/migrations/202612050001_ux_inventario_color_techo_precio.sql'));
    await db.exec(leer('supabase/migrations/202612050002_ux_vendedor_stock_epsa_techo.sql'));
    await db.exec(leer('supabase/migrations/202612050003_ux_inventario_ficha_equipamiento_costos.sql'));
    await db.exec(leer('supabase/migrations/202612050004_ux_proveedores_fibraser_fibras_vilchez.sql'));
    await db.exec(leer('supabase/migrations/202612050005_ux_motos_vendidas_panel_gerencial.sql'));
    await db.exec(leer('supabase/migrations/202612050006_ux_venta_precios_yape_leads_clientes.sql'));
    await db.exec(leer('supabase/migrations/202612050007_ux_cliente_ubigeo_peru.sql'));
    await db.exec(leer('supabase/migrations/202612050008_ux_inventario_permisos_vendedor.sql'));
    await db.exec(leer('supabase/migrations/202612060001_ux_venta_editable_pagos_documentos.sql'));
    await db.exec(leer('supabase/migrations/202612060002_bitacora_actividad_gerente.sql'));
    await db.exec(leer('supabase/migrations/20261211023001_hu025_metas_mensuales.sql'));
    await t.test('La prueba contractual detecta el helper original sin headers antes de la migration correctiva', async () => {
      let capturado: ErrorSQL | undefined;
      await assert.rejects(
        () => db.query('SELECT public.hu025_error_http($1,$2)', ['PT759', 'Mensaje de prueba']),
        (error: unknown) => {
          capturado = error as ErrorSQL;
          return capturado.code === 'PGRST';
        }
      );
      assert.ok(capturado);
      const detalle = JSON.parse(capturado.detail ?? '{}') as { status?: number };
      assert.deepEqual(detalle, { status: 403 });
      assert.throws(
        () => assert.deepEqual(detalle, { status: 403, headers: {} }),
        (error: unknown) => (error as Error).name === 'AssertionError',
        'la misma aserción de contrato usada abajo falla con la migration original'
      );
    });
    await db.exec(leer('supabase/migrations/20261211023002_hu025_error_http_postgrest.sql'));
    await login(0);

    const sedeExistente = await propietario(() => escalar<{ codsed: string; codubi: string }>(
      `SELECT pg_catalog.jsonb_build_object('codsed',s.codsed::text,'codubi',s.codubi::text) r
       FROM public.sede s JOIN public.ubicacion u ON u.codubi=s.codubi
       WHERE u.nomubi='Comas EPSA-TEST'`));
    sede1 = sedeExistente;
    sede2 = await crearSede('Ventanilla HU025');
    sede3 = await crearSede('Sede histórica HU025');
    sedeSinMetaVenta = await crearSede('Sede sin meta con venta HU025');
    sedeSinMetaVacia = await crearSede('Sede sin meta ni venta HU025');
    sedeMetaCeroVentas = await crearSede('Sede con meta sin ventas HU025');

    await t.test('Migration: constraints de mes/rango, RLS y funciones de fecha Lima', async () => {
      const fns = await propietario(() => escalar<{ crear: string; editar: string }>(`SELECT pg_catalog.jsonb_build_object(
        'crear', pg_catalog.pg_get_functiondef('public.hu006_crear_venta_base(bigint,bigint,bigint,bigint,date,text,numeric,bigint,jsonb,jsonb,text,date,text,uuid)'::regprocedure),
        'editar', pg_catalog.pg_get_functiondef('public.ux_editar_venta_pendiente(bigint,jsonb)'::regprocedure)
      ) r`));
      assert.match(fns.crear, /p_fecven::timestamp AT TIME ZONE 'America\/Lima'/);
      assert.match(fns.editar, /v_fecha::timestamp AT TIME ZONE 'America\/Lima'/);
      const acl = await propietario(() => escalar<{ anon: boolean[]; authenticated: boolean[] }>(`SELECT pg_catalog.jsonb_build_object(
        'anon', pg_catalog.jsonb_build_array(
          pg_catalog.has_function_privilege('anon','public.hu025_consultar_metas(date,bigint)','EXECUTE'),
          pg_catalog.has_function_privilege('anon','public.hu025_crear_meta(bigint,date,integer)','EXECUTE'),
          pg_catalog.has_function_privilege('anon','public.hu025_editar_meta(bigint,integer)','EXECUTE'),
          pg_catalog.has_function_privilege('anon','public.hu025_eliminar_meta(bigint)','EXECUTE')
        ),
        'authenticated', pg_catalog.jsonb_build_array(
          pg_catalog.has_function_privilege('authenticated','public.hu025_consultar_metas(date,bigint)','EXECUTE'),
          pg_catalog.has_function_privilege('authenticated','public.hu025_crear_meta(bigint,date,integer)','EXECUTE'),
          pg_catalog.has_function_privilege('authenticated','public.hu025_editar_meta(bigint,integer)','EXECUTE'),
          pg_catalog.has_function_privilege('authenticated','public.hu025_eliminar_meta(bigint)','EXECUTE')
        )
      ) r`));
      assert.deepEqual(acl.anon, [false, false, false, false]);
      assert.deepEqual(acl.authenticated, [true, true, true, true]);
      await assert.rejects(() => propietario(() => db.query(
        `INSERT INTO public.metamensual(codsed,mes,meta,codusucrea) VALUES($1,$2::date,1,1)`,
        [sede1.codsed, fechas.mes === '2026-12-01' ? '2026-12-02' : `${fechas.mes.slice(0,8)}02`])),
      (e: unknown) => (e as ErrorSQL).code === '23514');
      await login(0);
      await assert.rejects(() => db.query('SELECT * FROM public.metamensual'),
        (e: unknown) => (e as ErrorSQL).code === '42501');
    });

    await t.test('Errores HU-025: MESSAGE y DETAIL son JSON válidos con status/mensaje esperados', async () => {
      const casos = [
        ['PT755', 422], ['PT756', 404], ['PT757', 422], ['PT758', 409],
        ['PT759', 403], ['PT760', 400], ['PT761', 401], ['XX000', 500]
      ] as const;
      for (const [codigo, status] of casos) {
        let capturado: ErrorSQL | undefined;
        await assert.rejects(
          () => propietario(() => db.query('SELECT public.hu025_error_http($1,$2)', [codigo, 'Mensaje "JSON" de prueba'])),
          (error: unknown) => {
            capturado = error as ErrorSQL;
            return capturado.code === 'PGRST';
          }, codigo
        );
        assert.ok(capturado);
        const cuerpo = JSON.parse(capturado.message ?? '{}') as { code?: string; message?: string; details?: unknown; hint?: unknown };
        const detalle = JSON.parse(capturado.detail ?? '{}') as { status?: number; headers?: Record<string, unknown> };
        assert.deepEqual(cuerpo, {
          code: codigo,
          message: status === 500 ? 'Error interno al procesar Metas' : 'Mensaje "JSON" de prueba',
          details: null,
          hint: null
        });
        assert.deepEqual(detalle, { status, headers: {} });
        assert.doesNotMatch(capturado.message ?? '', /PGRST121/);
      }
      const seguridad = await propietario(() => escalar<{ owner: string; securityDefiner: boolean; anon: boolean; authenticated: boolean; def: string }>(
        `SELECT pg_catalog.jsonb_build_object(
          'owner', pg_catalog.pg_get_userbyid(p.proowner), 'securityDefiner', p.prosecdef,
          'anon', pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE'),
          'authenticated', pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'),
          'def', pg_catalog.pg_get_functiondef(p.oid)
        ) r FROM pg_catalog.pg_proc p
        WHERE p.oid='public.hu025_error_http(text,text)'::regprocedure`));
      assert.equal(seguridad.owner, 'postgres');
      assert.equal(seguridad.securityDefiner, true);
      assert.equal(seguridad.anon, false);
      assert.equal(seguridad.authenticated, false);
      assert.match(seguridad.def, /SET search_path TO ''/);
    });

    await t.test('CRUD: Gerente y Administradora crean; fecha se normaliza; sede+mes es única', async () => {
      await login(0);
      const primera = await crearMeta(sede1.codsed, fechas.medio, 10);
      metaSede1 = String(primera.codmet);
      assert.equal(primera.mes, fechas.mes.slice(0, 7));
      assert.equal(primera.codusucrea, '1');

      await login(1);
      const segunda = await crearMeta(sede2.codsed, fechas.medio, 10);
      metaSede2 = String(segunda.codmet);
      assert.equal(segunda.codusucrea, '2');

      await login(0);
      const tercera = await crearMeta(sede3.codsed, fechas.mes, 5);
      metaSede3 = String(tercera.codmet);
      await esperarError(() => crearMeta(sede1.codsed, fechas.mes, 8), 'PT758', 409);
      assert.ok(await crearMeta(sede1.codsed, fechas.siguienteMedio, 1));
      const sinVentas = await crearMeta(sedeMetaCeroVentas.codsed, fechas.mes, 500);
      metaCeroVentas = String(sinVentas.codmet);

      const antes = await propietario(() => escalar<number>('SELECT pg_catalog.count(*)::int r FROM public.venta'));
      const eliminable = await crearMeta(sedeSinMetaVenta.codsed, fechas.siguiente, 5);
      const eliminacion = await eliminarMeta(String(eliminable.codmet));
      assert.equal(eliminacion.eliminada, true);
      assert.equal(await propietario(() => escalar<number>('SELECT pg_catalog.count(*)::int r FROM public.venta')), antes);
    });

    await t.test('Tres altas simultáneas sede/mes: una persiste y las dos colisiones son PT758/409', async () => {
      const mes = fechas.siguienteMedio;
      await login(0);
      const resultados = await Promise.allSettled([
        crearMeta(sedeMetaCeroVentas.codsed, mes, 11),
        crearMeta(sedeMetaCeroVentas.codsed, mes, 12),
        crearMeta(sedeMetaCeroVentas.codsed, mes, 13)
      ]);
      assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
      const rechazados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      assert.equal(rechazados.length, 2);
      for (const rechazo of rechazados) assert.equal(errorNegocio('PT758', 409)(rechazo.reason), true);
      assert.equal(await propietario(() => escalar<number>(
        'SELECT pg_catalog.count(*)::int r FROM public.metamensual WHERE codsed=$1 AND mes=pg_catalog.date_trunc(\'month\',$2::date)::date',
        [sedeMetaCeroVentas.codsed, mes])), 1);
    });

    await t.test('Rango y validaciones de alta/edición', async () => {
      await login(0);
      const maximo = await crearMeta(sedeSinMetaVacia.codsed, fechas.siguiente, 500);
      assert.equal(maximo.meta, 500);
      await esperarError(() => crearMeta(sede1.codsed, fechas.siguienteMedio, 0), 'PT755', 422);
      await esperarError(() => crearMeta(sede1.codsed, fechas.siguienteMedio, 501), 'PT755', 422);
      await esperarError(() => crearMeta(sede1.codsed, fechas.siguienteMedio, -1), 'PT755', 422);
      await esperarError(() => crearMeta(sede1.codsed, fechas.siguienteMedio, null), 'PT755', 422);
      await assert.rejects(() => db.query('SELECT public.hu025_crear_meta($1::bigint,$2::date,$3::integer)',
        [sede1.codsed, fechas.anterior, '1.5']), (e: unknown) => (e as ErrorSQL).code === '22P02');
      assert.equal(await propietario(() => escalar<number>(
        'SELECT pg_catalog.count(*)::int r FROM public.metamensual WHERE codsed=$1 AND mes=$2::date',
        [sede1.codsed, fechas.anterior])), 0, 'el decimal no debe persistirse');
      await assert.rejects(() => db.query('SELECT public.hu025_consultar_metas($1::date,NULL)', ['mes-invalido']),
        (e: unknown) => (e as ErrorSQL).code === '22007' || (e as ErrorSQL).code === '22008');
      await esperarError(() => crearMeta(sede1.codsed, fechas.mes, null), 'PT755', 422);
      await esperarError(() => crearMeta('999999', fechas.mes, 1), 'PT756', 404);
      await esperarError(() => crearMeta(sede1.codsed, null, 1), 'PT760', 400);

      const editada = await editarMeta(metaSede1, 20);
      assert.equal(editada.meta, 20);
      assert.equal(editada.codusumod, '1');
      assert.equal((await consultar(fechas.mes)).items.find(i => i.codsed === sede1.codsed)?.meta, 20);
      await esperarError(() => editarMeta('999999', 20), 'PT756', 404);
      await esperarError(() => editarMeta(metaSede1, 0), 'PT755', 422);
      await esperarError(() => eliminarMeta('999999'), 'PT756', 404);
      await esperarError(() => consultar(fechas.mes, '0'), 'PT760', 400);
      await esperarError(() => consultar(null as unknown as string), 'PT760', 400);
      await editarMeta(metaSede1, 10);
    });

    await t.test('Sede inactiva: no admite meta nueva y conserva la meta histórica en consulta', async () => {
      await propietario(() => db.query('UPDATE public.sede SET estsed=false WHERE codsed=$1', [sede3.codsed]));
      await login(0);
      await esperarError(() => crearMeta(sede3.codsed, fechas.siguiente, 5), 'PT757', 422);
      const consulta = await consultar(fechas.mes);
      const historica = consulta.items.find(i => i.codsed === sede3.codsed);
      assert.ok(historica);
      assert.equal(historica.meta, 5);
      assert.equal(historica.ventasRegistradas, 0);
      assert.equal(historica.porcentajeCumplimiento, 0);
    });

    await t.test('Ventas vigentes, sede de atención, entrega y no-duplicación por pagos', async () => {
      await login(2);
      const unidadA = await crearUnidad();
      const unidadB = await crearUnidad();
      const unidadC = await crearUnidad();
      const unidadD = await crearUnidad();
      ventaA = await crearVenta(unidadA, { codsed: sede1.codsed, entrega: sede2.codsed, fecha: fechas.mes });
      ventaB = await crearVenta(unidadB, { codsed: sede1.codsed, fecha: fechas.medio });
      ventaC = await crearVenta(unidadC, { codsed: sede2.codsed, entrega: sede1.codsed, fecha: fechas.medio });
      ventaD = await crearVenta(unidadD, { codsed: sede1.codsed, entrega: sede2.codsed, fecha: fechas.medio });
      await registrarEntregaFixture(ventaC, unidadC, sede1.codsed, sede3.codsed);
      await registrarEntregaFixture(ventaD, unidadD, sede2.codsed, sede3.codsed);

      await propietario(async () => {
        await db.query(`INSERT INTO public.pagoventa(
          codven,nropagven,codusuautorpag,montopagven,fecpagven,metpagven,obspagven,
          ingconfpag,codusuconfpag,fecconfpag
        ) VALUES($1,1,1,50,CURRENT_DATE,'Efectivo','Abono 1',true,1,pg_catalog.clock_timestamp()),
                ($1,2,1,50,CURRENT_DATE,'Efectivo','Abono 2',true,1,pg_catalog.clock_timestamp())`, [ventaA.codven]);
      });

      const unidadSolo = await crearUnidad();
      const unidadSeparada = await crearUnidad();
      await login(2);
      const fechaPago = await propietario(() => escalar<string>(
        "SELECT (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date::text r"));
      await escalar('SELECT public.hu005_crear_separacion($1::bigint,1,3,NULL,100,$2::date,\'Efectivo\',NULL,NULL,\'Recepción caja HU025\',true,$3::uuid,\'Por definir\',NULL) r',
        [unidadSeparada, fechaPago, randomUUID()]);
      await propietario(() => db.query(
        `INSERT INTO public.venta(coduni,codcli,codusu,fecven,modcomven,estven,codsedatencion)
         VALUES($1,1,1,$2::date::timestamptz,'Contado','Registrada',NULL)`, [unidadSolo, fechas.mes]));

      await login(0);
      const antesCancelar = await consultar(fechas.mes);
      assert.equal(antesCancelar.items.find(i => i.codsed === sede1.codsed)?.ventasRegistradas, 3);
      assert.equal(antesCancelar.items.find(i => i.codsed === sede2.codsed)?.ventasRegistradas, 1);
      assert.equal(antesCancelar.items.find(i => i.codsed === sede1.codsed)?.porcentajeCumplimiento, 30);

      await propietario(() => db.query(
        `UPDATE public.venta SET estven='Cancelada' WHERE codven=$1`, [ventaD.codven]));
      const despuesCancelar = await consultar(fechas.mes);
      assert.equal(despuesCancelar.items.find(i => i.codsed === sede1.codsed)?.ventasRegistradas, 2);
      assert.equal(despuesCancelar.items.find(i => i.codsed === sede1.codsed)?.porcentajeCumplimiento, 20);
      assert.equal(despuesCancelar.items.find(i => i.codsed === sede2.codsed)?.ventasRegistradas, 1);
      assert.equal(await propietario(() => escalar<number>(
        'SELECT pg_catalog.count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [ventaD.codven])), 1);
    });

    await t.test('Corrección HU-022 no cambia sede de atención ni atribución; sobrecumplimiento y filtro', async () => {
      const unidadDestino = await crearUnidad(sede3.codubi);
      await login(0);
      await escalar('SELECT public.hu022_corregir_venta($1::bigint,NULL,$2::bigint,1,$3,$4::uuid) r',
        [ventaA.codven, unidadDestino, 'Corrección de unidad para HU025', randomUUID()]);

      for (let i = 0; i < 10; i++) {
        const unidad = await crearUnidad();
        await login(2);
        await crearVenta(unidad, { codsed: sede1.codsed, fecha: fechas.medio });
      }
      const unidadNoMeta = await crearUnidad();
      await login(2);
      await crearVenta(unidadNoMeta, { codsed: sedeSinMetaVenta.codsed, fecha: fechas.medio });

      await login(0);
      const resultado = await consultar(fechas.medio);
      const s1 = resultado.items.find(i => i.codsed === sede1.codsed)!;
      const s2 = resultado.items.find(i => i.codsed === sede2.codsed)!;
      const sinMetaConVenta = resultado.items.find(i => i.codsed === sedeSinMetaVenta.codsed)!;
      const sinMetaVacia = resultado.items.find(i => i.codsed === sedeSinMetaVacia.codsed)!;
      const metaSinVentas = resultado.items.find(i => i.codsed === sedeMetaCeroVentas.codsed)!;
      assert.equal(s1.meta, 10);
      assert.equal(s1.ventasRegistradas, 12);
      assert.equal(s1.porcentajeCumplimiento, 120);
      assert.equal(s2.ventasRegistradas, 1);
      assert.equal(sinMetaConVenta.meta, null);
      assert.equal(sinMetaConVenta.ventasRegistradas, 1);
      assert.equal(sinMetaConVenta.porcentajeCumplimiento, null);
      assert.equal(sinMetaVacia.meta, null);
      assert.equal(sinMetaVacia.ventasRegistradas, 0);
      assert.equal(sinMetaVacia.porcentajeCumplimiento, null);
      assert.equal(metaSinVentas.meta, 500);
      assert.equal(metaSinVentas.ventasRegistradas, 0);
      assert.equal(metaSinVentas.porcentajeCumplimiento, 0);
      assert.deepEqual((await consultar(fechas.mes, sede2.codsed)).items.map(i => i.codsed), [sede2.codsed]);
      await esperarError(() => consultar(fechas.mes, '999999'), 'PT756', 404);
      const relacion = await propietario(() => escalar<{ coduni: string; codsedatencion: string }>(
        `SELECT pg_catalog.jsonb_build_object('coduni',coduni::text,'codsedatencion',codsedatencion::text) r
         FROM public.venta WHERE codven=$1`, [ventaA.codven]));
      assert.equal(relacion.coduni, unidadDestino);
      assert.equal(relacion.codsedatencion, sede1.codsed);
    });

    await t.test('Flujo real p_fecven y límites de mes de Lima', async () => {
      await salir();
      await db.exec("SET TIME ZONE 'UTC'");
      await login(2);
      const unidadFecha = await crearUnidad();
      const ventaFecha = await crearVenta(unidadFecha, { codsed: sedeSinMetaVacia.codsed, fecha: fechas.mes });
      const guardada = await propietario(() => escalar<{ utc: string; lima: string }>(`SELECT pg_catalog.jsonb_build_object(
        'utc', (v.fecven AT TIME ZONE 'UTC')::date::text,
        'lima', (v.fecven AT TIME ZONE 'America/Lima')::date::text
        ) r FROM public.venta v WHERE v.codven=$1`, [ventaFecha.codven]));
      assert.equal(guardada.utc, fechas.mes);
      assert.equal(guardada.lima, fechas.mes);

      await login(0);
      const fechaEditada = fechas.medio;
      await escalar('SELECT public.ux_editar_venta_pendiente($1::bigint,$2::jsonb) r',
        [ventaFecha.codven, JSON.stringify({ fechaVenta: fechaEditada })]);
      const editada = await propietario(() => escalar<string>(
        "SELECT (fecven AT TIME ZONE 'America/Lima')::date::text r FROM public.venta WHERE codven=$1", [ventaFecha.codven]));
      assert.equal(editada, fechaEditada);

      const unidadBordeAnterior = await crearUnidad();
      const unidadBordeInicio = await crearUnidad();
      await login(2);
      const ventaBordeAnterior = await crearVenta(unidadBordeAnterior, { codsed: sedeSinMetaVacia.codsed, fecha: fechas.mes });
      const ventaBordeInicio = await crearVenta(unidadBordeInicio, { codsed: sedeSinMetaVacia.codsed, fecha: fechas.mes });
      await propietario(async () => {
        await db.query(`UPDATE public.venta SET fecven =
          ((($2::date)::timestamp AT TIME ZONE 'America/Lima') - interval '1 millisecond') WHERE codven=$1`,
        [ventaBordeAnterior.codven, fechas.mes]);
        await db.query(`UPDATE public.venta SET fecven =
          ($2::date)::timestamp AT TIME ZONE 'America/Lima' WHERE codven=$1`,
        [ventaBordeInicio.codven, fechas.mes]);
      });
      const utcVsLima = await propietario(() => escalar<{ utc: string; lima: string }>(`SELECT pg_catalog.jsonb_build_object(
        'utc', (fecven AT TIME ZONE 'UTC')::date::text,
        'lima', (fecven AT TIME ZONE 'America/Lima')::date::text
        ) r FROM public.venta WHERE codven=$1`, [ventaBordeAnterior.codven]));
      assert.notEqual(utcVsLima.utc, utcVsLima.lima);
      await login(0);
      const delMesActual = await consultar(fechas.mes, sedeSinMetaVacia.codsed);
      assert.equal(delMesActual.items[0]?.ventasRegistradas, 2, 'solo fechaVenta editada y primer instante Lima');
      const delMesAnterior = await consultar(fechas.anterior, sedeSinMetaVacia.codsed);
      assert.equal(delMesAnterior.items[0]?.ventasRegistradas, 1, 'último instante Lima pertenece al mes anterior');
    });

    await t.test('Permisos directos: Gerente/Administradora autorizados; Vendedor, inactivos y anon bloqueados', async () => {
      await login(1);
      assert.ok((await consultar(fechas.mes)).items.length > 0);
      assert.ok(await crearMeta(sedeSinMetaVenta.codsed, fechas.siguienteMedio, 4));
      await login(2);
      await esperarError(() => consultar(fechas.mes), 'PT759', 403);
      await esperarError(() => crearMeta(sede1.codsed, fechas.siguienteMedio, 4), 'PT759', 403);
      await esperarError(() => editarMeta(metaSede1, 12), 'PT759', 403);
      await esperarError(() => eliminarMeta(metaSede1), 'PT759', 403);

      await propietario(() => db.query('UPDATE public.usuario SET estusu=false WHERE codusu=1'));
      await login(0);
      await esperarError(() => consultar(fechas.mes), 'PT759', 403);
      await propietario(() => db.query('UPDATE public.usuario SET estusu=true WHERE codusu=1'));

      await propietario(() => db.query('UPDATE public.rol SET estrol=false WHERE codrol=2'));
      await login(1);
      await esperarError(() => consultar(fechas.mes), 'PT759', 403);
      await propietario(() => db.query('UPDATE public.rol SET estrol=true WHERE codrol=2'));

      const rolAjeno = await propietario(() => escalar<string>(
        "INSERT INTO public.rol(nomrol,estrol) VALUES('HU025 Invitado',true) RETURNING codrol::text r"));
      await propietario(() => db.query('UPDATE public.usuario SET codrol=$1 WHERE codusu=2', [rolAjeno]));
      await login(1);
      await esperarError(() => consultar(fechas.mes), 'PT759', 403);
      await propietario(() => db.query('UPDATE public.usuario SET codrol=2 WHERE codusu=2'));

      await db.exec(`RESET ROLE; SET ROLE authenticated;
        SELECT set_config('request.jwt.claim.sub','',false);`);
      await esperarError(() => consultar(fechas.mes), 'PT761', 401);
      await db.exec('RESET ROLE; SET ROLE anon');
      const llamadasAnon = [
        () => db.query('SELECT public.hu025_consultar_metas($1::date,NULL)', [fechas.mes]),
        () => db.query('SELECT public.hu025_crear_meta(NULL,NULL,NULL)'),
        () => db.query('SELECT public.hu025_editar_meta(NULL,NULL)'),
        () => db.query('SELECT public.hu025_eliminar_meta(NULL)')
      ];
      for (const invocar of llamadasAnon) {
        await assert.rejects(invocar, (e: unknown) => (e as ErrorSQL).code === '42501');
      }
      await login(1);
    });
  } finally {
    await db.close();
  }
});
