import type { SupabaseClient } from '@supabase/supabase-js';
import { ErrorHttp } from '../utils/errores';

const URL_DNI = 'https://dniruc.apisperu.com/api/v1/dni/';

export async function consultarDniComprador(db: SupabaseClient, dni: string) {
  const { data: cliente, error } = await db.rpc('hu005_buscar_cliente', { p_numdoc: dni });
  if (error) throw error;
  if (cliente) {
    if (String(cliente.codtdo) !== '1' || cliente.activo !== true) {
      throw new ErrorHttp(409, 'Este documento ya figura en EPSA con otro tipo o en un cliente inactivo. Pide a administración que lo revise.');
    }
    const { codcli, nombres, apellidoPaterno, apellidoMaterno, telefono, correo } = cliente;
    return {
      fuente: 'epsa',
      cliente: {
        tipo: 'cliente', codcli, codtdo: '1', numeroDocumento: dni, nombres, apellidoPaterno,
        apellidoMaterno, celular: telefono, correo,
        nombre: [nombres, apellidoPaterno, apellidoMaterno].filter(Boolean).join(' '),
      },
    };
  }

  const token = process.env.APISPERU_DNI_TOKEN?.trim();
  if (!token) throw new ErrorHttp(503, 'La consulta externa no está disponible en este entorno. Puedes completar los datos manualmente.');
  const url = new URL(dni, URL_DNI);
  url.searchParams.set('token', token);

  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
      redirect: 'error',
      cache: 'no-store',
    });
  } catch {
    throw new ErrorHttp(502, 'La consulta de DNI no respondió. Puedes completar los datos manualmente.');
  }
  if (respuesta.status === 429) {
    throw new ErrorHttp(429, 'La consulta de DNI alcanzó su límite. Puedes completar los datos manualmente.');
  }
  if (!respuesta.ok) {
    throw new ErrorHttp(502, 'El proveedor no pudo completar la consulta. Puedes ingresar los datos manualmente.');
  }

  const datos: unknown = await respuesta.json().catch(() => null);
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw new ErrorHttp(502, 'El proveedor devolvió una respuesta inesperada. Puedes completar los datos manualmente.');
  }
  const resultado = datos as Record<string, unknown>;
  const limpiarNombre = (v: unknown) => typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  const nombres = limpiarNombre(resultado.nombres);
  const apellidoPaterno = limpiarNombre(resultado.apellidoPaterno);
  const apellidoMaterno = limpiarNombre(resultado.apellidoMaterno);
  if (resultado.success === false || resultado.dni !== dni || !nombres || !apellidoPaterno) {
    throw new ErrorHttp(422, 'La consulta no devolvió datos utilizables para ese DNI. Revisa el número o completa los datos manualmente.');
  }
  return { fuente: 'apisperu', nombres, apellidoPaterno, apellidoMaterno };
}
