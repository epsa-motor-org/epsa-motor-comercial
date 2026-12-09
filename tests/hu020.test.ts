import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearApp } from '../src/app';

type Rol = 'Gerente' | 'Administradora' | 'Vendedor';
interface Perfil { codusu: string; uuidusu: string; rol: Rol }
interface Llamada { nombre: string; parametros: unknown; token: string }
interface ErrorRPC { code?: string; message?: string }
interface ResultadoHistorial {
  unidad: { coduni: string; nummotuni: string | null; chauni: string | null };
  items: Array<Record<string, unknown>>;
  total: number;
  limite: number;
  offset: number;
}
interface Respuesta { status: number; body: { ok?: boolean; message?: string; data?: ResultadoHistorial } }
type Resolver = (nombre: string, parametros: unknown, token: string) => { data: unknown; error: ErrorRPC | null } | null;

const perfiles: Record<string, Perfil> = {
  gerente: { codusu: '1', uuidusu: '00000000-0000-0000-0000-000000000001', rol: 'Gerente' },
  admin: { codusu: '2', uuidusu: '00000000-0000-0000-0000-000000000002', rol: 'Administradora' },
  vendedor: { codusu: '3', uuidusu: '00000000-0000-0000-0000-000000000003', rol: 'Vendedor' }
};
const resultado: ResultadoHistorial = {
  unidad: { coduni: '21', nummotuni: 'MOTOR-QA', chauni: 'CHASIS-QA' },
  items: [], total: 0, limite: 50, offset: 0
};

async function entorno(caso: (base: string, llamadas: Llamada[]) => Promise<void>, resolver?: Resolver) {
  const llamadas: Llamada[] = [];
  const fabrica = (token: string) => ({
    auth: { getUser: async () => token === 'vencido'
      ? { data: { user: null }, error: {} }
      : { data: { user: { id: perfiles[token]?.uuidusu ?? '00000000-0000-0000-0000-000000000099' } }, error: null } },
    rpc: async (nombre: string, parametros?: unknown) => {
      if (nombre === 'hu007_usuario_actual')
        return { data: token === 'inactivo' ? null : perfiles[token] ?? null, error: null };
      llamadas.push({ nombre, parametros: parametros ?? {}, token });
      const personalizado = resolver?.(nombre, parametros ?? {}, token);
      return personalizado ?? { data: resultado, error: null };
    }
  } as unknown as SupabaseClient);
  const server = crearApp(fabrica).listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try { await caso(base, llamadas); }
  finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

async function get(base: string, ruta: string, token?: string): Promise<Respuesta> {
  const response = await fetch(`${base}${ruta}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: response.status, body: await response.json() as Respuesta['body'] };
}

test('HU-020 HTTP: roles autorizados reciben unidad, historial y parámetros canónicos desde la RPC', async () => entorno(async (base, llamadas) => {
  for (const token of ['gerente', 'admin', 'vendedor']) {
    const respuesta = await get(base, '/api/unidades/21/historial?categoria=Comercial&limite=25&offset=5', token);
    assert.equal(respuesta.status, 200);
    assert.deepEqual(respuesta.body.data, resultado);
  }
  assert.equal(llamadas.length, 3);
  assert.ok(llamadas.every(llamada => llamada.nombre === 'hu020_consultar_historial'));
  assert.deepEqual(llamadas[0]?.parametros, {
    p_coduni: '21', p_categoria: 'Comercial', p_limite: 25, p_offset: 5
  });
}));

test('HU-020 HTTP: consulta vacía conserva unidad y devuelve 200', async () => entorno(async base => {
  const respuesta = await get(base, '/api/unidades/21/historial', 'gerente');
  assert.equal(respuesta.status, 200);
  assert.deepEqual(respuesta.body.data, resultado);
}));

test('HU-020 HTTP: valida unidad, categoría, límite, offset y parámetros extra antes de RPC', async () => entorno(async (base, llamadas) => {
  const rutas = [
    '/api/unidades/0/historial',
    '/api/unidades/21/historial?categoria=Otra',
    '/api/unidades/21/historial?limite=0',
    '/api/unidades/21/historial?limite=101',
    '/api/unidades/21/historial?offset=-1',
    '/api/unidades/21/historial?offset=1.5',
    '/api/unidades/21/historial?extra=si'
  ];
  for (const ruta of rutas) assert.equal((await get(base, ruta, 'gerente')).status, 400, ruta);
  assert.equal(llamadas.length, 0);
}));

test('HU-020 HTTP: falta de sesión, sesión vencida y perfil inactivo se rechazan antes de consultar', async () => entorno(async (base, llamadas) => {
  assert.equal((await get(base, '/api/unidades/21/historial')).status, 401);
  assert.equal((await get(base, '/api/unidades/21/historial', 'vencido')).status, 401);
  assert.equal((await get(base, '/api/unidades/21/historial', 'inactivo')).status, 403);
  assert.equal(llamadas.length, 0);
}));

test('HU-020 HTTP: mapea unidad inexistente y error interno sin revelar detalles SQL', async () => {
  let intento = 0;
  await entorno(async (base, llamadas) => {
    const inexistente = await get(base, '/api/unidades/21/historial', 'gerente');
    assert.equal(inexistente.status, 404);
    const desconocido = await get(base, '/api/unidades/21/historial', 'gerente');
    assert.equal(desconocido.status, 500);
    assert.equal(JSON.stringify(desconocido.body).includes('detalle secreto'), false);
    assert.equal(llamadas.length, 2);
  }, (_nombre, _parametros, _token) => {
    intento += 1;
    return { data: null, error: intento === 1
      ? { code: 'PT404', message: 'detalle secreto' }
      : { code: 'XX999', message: 'detalle secreto' } };
  });
});
