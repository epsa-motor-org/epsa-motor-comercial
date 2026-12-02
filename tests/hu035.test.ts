import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearApp } from '../src/app';

interface RequestOptions { path?: string; method?: string; body?: unknown; token?: string; }

async function entorno(
  fn: (request: (opciones?: RequestOptions) => Promise<{ status: number; body: any }>, calls: { name: string; args: unknown; token: string }[]) => Promise<void>,
  respuesta: unknown | ((name: string, args: unknown, token: string) => unknown) = { data: {}, error: null }
) {
  const calls: { name: string; args: unknown; token: string }[] = [];
  const fabrica = (token: string) => ({
    auth: { getUser: async () => ({ data: { user: token === 'expired' ? null : { id: token } }, error: null }) },
    rpc: async (name: string, args?: unknown) => {
      if (name === 'hu007_usuario_actual') {
        const perfiles: Record<string, unknown> = {
          Gerente: { codusu: '1', uuidusu: 'Gerente', rol: 'Gerente' },
          Administradora: { codusu: '2', uuidusu: 'Administradora', rol: 'Administradora' },
          Vendedor: { codusu: '3', uuidusu: 'Vendedor', rol: 'Vendedor' }
        };
        return { data: token === 'inactive' ? null : perfiles[token], error: null };
      }
      calls.push({ name, args: args ?? null, token });
      return typeof respuesta === 'function' ? respuesta(name, args, token) : respuesta;
    }
  } as unknown as SupabaseClient);
  const server = crearApp(fabrica).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const port = (server.address() as { port: number }).port;
  const request = async ({ path = '/api/leads/reparto/ausencia', method = 'GET', body, token = 'Gerente' }: RequestOptions = {}) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    return { status: response.status, body: await response.json() };
  };
  try { await fn(request, calls); }
  finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

test('HU035 HTTP: Gerente y Administradora consultan y cambian modo usando RPCs canónicas', async () => entorno(async (request, calls) => {
  for (const token of ['Gerente', 'Administradora']) {
    const get = await request({ token });
    assert.equal(get.status, 200);
    assert.deepEqual(calls.at(-1), { name: 'hu035_consultar_modo_ausencia', args: null, token });
    const put = await request({ method: 'PUT', body: { activo: true }, token });
    assert.equal(put.status, 200);
    assert.deepEqual(calls.at(-1), { name: 'hu035_configurar_modo_ausencia', args: { p_activo: true }, token });
  }
}, (name, _args) => name === 'hu035_consultar_modo_ausencia'
  ? { data: { activo: false, cambiadoPor: null, cambiadoEn: null }, error: null }
  : { data: { activo: true, cambiadoPor: '1', cambiadoEn: '2026-11-30T10:00:00Z', procesados: 2,
    asignados: 2, sinVendedorElegible: 0, sedeNoValida: 0, omitidos: 0 }, error: null }));

test('HU035 HTTP: Vendedor, sesión ausente/vencida y perfil inactivo no acceden al modo', async () => entorno(async (request, calls) => {
  assert.equal((await request({ token: 'Vendedor' })).status, 403);
  assert.equal((await request({ method: 'PUT', body: { activo: false }, token: 'Vendedor' })).status, 403);
  assert.equal((await request({ token: '' })).status, 401);
  assert.equal((await request({ token: 'expired' })).status, 401);
  assert.equal((await request({ token: 'inactive' })).status, 403);
  assert.equal(calls.length, 0);
}));

test('HU035 HTTP: PUT rechaza campos de actor/fecha y valores distintos de boolean sin invocar RPC', async () => entorno(async (request, calls) => {
  for (const body of [null, [], {}, { activo: 'true' }, { activo: 1 }, { activo: true, codusu: '1' },
    { activo: false, cambiadoPor: '1' }, { activo: true, cambiadoEn: '2026-11-30' }]) {
    assert.equal((await request({ method: 'PUT', body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await request({ path: '/api/leads/reparto/ausencia?activo=true' })).status, 400);
  assert.equal(calls.length, 0);
}));

test('HU035 HTTP: lista de pendientes es administrativa y valida paginación', async () => entorno(async (request, calls) => {
  const r = await request({ path: '/api/leads/reparto/pendientes?limite=20&offset=5' });
  assert.equal(r.status, 200);
  assert.deepEqual(calls[0], { name: 'hu035_listar_reparto_pendientes', args: { p_limite: 20, p_offset: 5 }, token: 'Gerente' });
  assert.deepEqual(r.body.data, { items: [], total: 0, limite: 20, offset: 5 });
  for (const path of ['/api/leads/reparto/pendientes?limite=0', '/api/leads/reparto/pendientes?limite=201',
    '/api/leads/reparto/pendientes?offset=-1', '/api/leads/reparto/pendientes?rol=Gerente']) {
    assert.equal((await request({ path })).status, 400, path);
  }
  assert.equal((await request({ path: '/api/leads/reparto/pendientes', token: 'Vendedor' })).status, 403);
  assert.equal(calls.length, 1);
}, (name, _args) => name === 'hu035_listar_reparto_pendientes'
  ? { data: { items: [], total: 0, limite: 20, offset: 5 }, error: null }
  : { data: {}, error: null }));

test('HU035 HTTP: vendedores habilitados son solo lectura, administrativos y filtran por sede', async () => entorno(async (request, calls) => {
  const todos = await request({ path: '/api/leads/reparto/vendedores', token: 'Gerente' });
  assert.equal(todos.status, 200);
  assert.deepEqual(calls.at(-1), {
    name: 'hu035_listar_vendedores_habilitados', args: { p_codsed: null }, token: 'Gerente'
  });
  assert.deepEqual(todos.body.data, [{ codusu: '3', nombreCompleto: 'Vendedor QA', codsed: '1', nombreSede: 'Comas' }]);

  const porSede = await request({ path: '/api/leads/reparto/vendedores?codsed=12', token: 'Administradora' });
  assert.equal(porSede.status, 200);
  assert.deepEqual(calls.at(-1), {
    name: 'hu035_listar_vendedores_habilitados', args: { p_codsed: '12' }, token: 'Administradora'
  });
  const conCeros = await request({ path: '/api/leads/reparto/vendedores?codsed=0012' });
  assert.equal(conCeros.status, 200);
  assert.deepEqual(calls.at(-1), {
    name: 'hu035_listar_vendedores_habilitados', args: { p_codsed: '12' }, token: 'Gerente'
  });

  for (const path of ['/api/leads/reparto/vendedores?codsed=abc', '/api/leads/reparto/vendedores?codsed=0',
    '/api/leads/reparto/vendedores?codsed=-1', '/api/leads/reparto/vendedores?codsed=1.2',
    '/api/leads/reparto/vendedores?codsed=9223372036854775808', '/api/leads/reparto/vendedores?codsed=1&extra=x']) {
    assert.equal((await request({ path })).status, 400, path);
  }
  assert.equal((await request({ path: '/api/leads/reparto/vendedores', token: 'Vendedor' })).status, 403);
  assert.equal(calls.length, 3, 'queries inválidas y vendedor no alcanzan la RPC');
}, (name, args) => name === 'hu035_listar_vendedores_habilitados'
  ? { data: (args as { p_codsed: string | null }).p_codsed === null
    ? [{ codusu: '3', nombreCompleto: 'Vendedor QA', codsed: '1', nombreSede: 'Comas' }]
    : [], error: null }
  : { data: {}, error: null }));

test('HU035 HTTP: sede sin vendedores elegibles devuelve lista vacía', async () => entorno(async (request, calls) => {
  const r = await request({ path: '/api/leads/reparto/vendedores?codsed=3' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, data: [] });
  assert.equal(calls.length, 1);
}, { data: [], error: null }));

test('HU035 HTTP: no elegibles es respuesta satisfactoria y errores RPC son controlados', async () => {
  await entorno(async request => {
    const r = await request({ method: 'PUT', body: { activo: true } });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.sinVendedorElegible, 3);
  }, { data: { activo: true, cambiadoPor: '1', cambiadoEn: '2026-11-30T10:00:00Z', procesados: 3,
    asignados: 0, sinVendedorElegible: 3, sedeNoValida: 0, omitidos: 0 }, error: null });

  for (const [code, status] of [['PT400', 400], ['42501', 403], ['40001', 409], ['40P01', 409], ['XX000', 500]] as const) {
    await entorno(async request => {
      const r = await request({ method: 'PUT', body: { activo: false } });
      assert.equal(r.status, status);
      assert.ok(!JSON.stringify(r.body).includes('mensaje SQL interno'));
    }, { data: null, error: { code, message: 'mensaje SQL interno', details: 'secreto' } });
  }
});
