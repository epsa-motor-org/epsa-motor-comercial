import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baseConsultaWeb } from './helpers/consulta.web.fixture';

const hu035 = readFileSync('supabase/migrations/202611300001_hu035_reparto_leads_ausencia.sql', 'utf8');
const migrationVendedores = readFileSync('supabase/migrations/202612010001_hu035_consultar_vendedores_sede.sql', 'utf8');
const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

test('HU035 PostgreSQL: consulta de solo lectura devuelve solo vendedores elegibles por sede', async t => {
  const db = await baseConsultaWeb();
  const login = async (n = 1) => db.exec(`RESET ROLE; SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub','${uuid(n)}',false)`);
  const owner = async () => db.exec('RESET ROLE');
  const consulta = async (codsed: number | null = null) =>
    (await db.query<any>('SELECT public.hu035_listar_vendedores_habilitados($1) AS data', [codsed])).rows[0].data;
  const codsed = async (nombre: string) => (await db.query<any>(`SELECT s.codsed FROM sede s JOIN ubicacion u ON u.codubi=s.codubi WHERE u.nomubi=$1`, [nombre])).rows[0].codsed as number;

  try {
    await db.exec(hu035);
    await db.exec(migrationVendedores);
    await db.exec(`INSERT INTO auth.users(id) VALUES('${uuid(4)}'),('${uuid(5)}'),('${uuid(6)}');
      INSERT INTO usuario(uuidusu,codrol,nomusu,apepatusu,apematusu,corusu)
        SELECT id,(SELECT codrol FROM rol WHERE nomrol='Vendedor'),
          CASE WHEN id='${uuid(4)}' THEN 'Elena' WHEN id='${uuid(5)}' THEN 'Patricia' ELSE 'Sin' END,
          'Prueba',NULL,id::text||'@example.test'
        FROM auth.users WHERE id IN ('${uuid(4)}','${uuid(5)}','${uuid(6)}');`);
    const comas = await codsed('Comas');
    const puentePiedra = await codsed('Puente Piedra');
    const ventanilla = await codsed('Ventanilla');
    const codusuario = async (n: number) => (await db.query<any>('SELECT codusu FROM usuario WHERE uuidusu=$1', [uuid(n)])).rows[0].codusu as number;
    const vendedor4 = await codusuario(4);
    const vendedor5 = await codusuario(5);
    const vendedor6 = await codusuario(6);

    await db.exec(`INSERT INTO hu035_vendedor_sede(codusu,codsed,habilitado) VALUES
      (3,${comas},true),(${vendedor4},${puentePiedra},true),(${vendedor5},${comas},false);`);

    await t.test('grants y permisos: anon sin EXECUTE/RLS; authenticated requiere perfil administrativo', async () => {
      const firma = 'public.hu035_listar_vendedores_habilitados(bigint)';
      assert.equal((await db.query<any>(`SELECT has_function_privilege('authenticated','${firma}','EXECUTE') AS ok`)).rows[0].ok, true);
      assert.equal((await db.query<any>(`SELECT has_function_privilege('anon','${firma}','EXECUTE') AS ok`)).rows[0].ok, false);
      await db.exec('RESET ROLE; SET ROLE anon');
      await assert.rejects(consulta(), (e: any) => e.code === '42501');
      await login(3);
      await assert.rejects(consulta(), (e: any) => e.code === '42501');
      await assert.rejects(db.exec('SELECT * FROM hu035_vendedor_sede'), (e: any) => e.code === '42501');
      await login(1);
    });

    await t.test('Gerente y Administradora ven solo usuarios/mappings elegibles y los campos mínimos', async () => {
      for (const actor of [1, 2]) {
        await login(actor);
        const todos = await consulta();
        assert.deepEqual(todos, [
          { codusu: '3', nombreCompleto: 'PRUEBA QA CODEX Sintético', codsed: String(comas), nombreSede: 'Comas' },
          { codusu: String(vendedor4), nombreCompleto: 'Elena Prueba', codsed: String(puentePiedra), nombreSede: 'Puente Piedra' }
        ]);
        assert.ok(todos.every((item: Record<string, unknown>) => Object.keys(item).sort().join(',') ===
          'codsed,codusu,nombreCompleto,nombreSede'));
        assert.ok(!JSON.stringify(todos).match(/uuid|correo|email|corusu/i));
      }
    });

    await t.test('filtro por sede excluye a vendedor vinculado a otra sede; sede válida sin elegibles queda vacía', async () => {
      await login(1);
      assert.deepEqual(await consulta(comas), [
        { codusu: '3', nombreCompleto: 'PRUEBA QA CODEX Sintético', codsed: String(comas), nombreSede: 'Comas' }
      ]);
      assert.deepEqual(await consulta(puentePiedra), [
        { codusu: String(vendedor4), nombreCompleto: 'Elena Prueba', codsed: String(puentePiedra), nombreSede: 'Puente Piedra' }
      ]);
      assert.deepEqual(await consulta(ventanilla), []);
      await assert.rejects(consulta(0), (e: any) => e.code === 'PT400');
      await assert.rejects(consulta(-1), (e: any) => e.code === 'PT400');
    });

    await t.test('usuario inactivo y sede inactiva no se exponen', async () => {
      await owner();
      await db.exec(`UPDATE usuario SET estusu=false WHERE codusu=${vendedor4};
        UPDATE sede SET estsed=false WHERE codsed=${comas}`);
      await login(1);
      assert.deepEqual(await consulta(puentePiedra), []);
      assert.deepEqual(await consulta(comas), []);
      await owner();
      await db.exec(`UPDATE usuario SET estusu=true WHERE codusu=${vendedor4};
        UPDATE sede SET estsed=true WHERE codsed=${comas}`);
    });

    await t.test('rol inactivo impide que sus usuarios aparezcan aunque el mapping siga habilitado', async () => {
      await owner();
      await db.exec("UPDATE rol SET estrol=false WHERE nomrol='Vendedor'");
      await login(1);
      assert.deepEqual(await consulta(), []);
      await owner();
      await db.exec("UPDATE rol SET estrol=true WHERE nomrol='Vendedor'");
      await login(1);
      assert.ok((await consulta()).some((item: { codusu: string }) => item.codusu === String(vendedor6)) === false,
        'vendedor nuevo sin sede asignada no se incluye');
      assert.ok(vendedor5 > 0 && vendedor6 > 0, 'fixtures sintéticos persistidos');
    });
  } finally {
    await db.close();
  }
});
