import type { SupabaseClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { crearClienteIntegracionSupabase } from '../config/supabase';
import type { ArchivoGuiaEntrega, EstadoEntregaResultado, RegistrarEntregaInput, RegistrarEntregaResultado, ReservaGuiaEntrega } from '../types/entrega.types';

export async function consultarEntrega(db: SupabaseClient, codven: string): Promise<EstadoEntregaResultado> {
  const { data, error } = await db.rpc('hu032_consultar_entrega', { p_codven: codven });
  if (error) throw error;
  return data as EstadoEntregaResultado;
}

export type FabricaClienteStorageGuia = () => SupabaseClient;

function payloadEntrega(datos: RegistrarEntregaInput) {
  return {
    codven: datos.p_codven, coduni: datos.p_coduni, codcli: datos.p_codcli,
    modalidad: datos.p_modalidad, fecha: datos.p_fecha, receptor: datos.p_receptor,
    observacion: datos.p_observacion, documentosPendientes: datos.p_documentos_pendientes,
    observacionDocumentos: datos.p_observacion_documentos, referenciaGuia: datos.p_referencia_guia
  };
}

async function compensarGuia(db: SupabaseClient, storageFactory: FabricaClienteStorageGuia, codres: string) {
  void db;
  const admin = storageFactory();
  const inicio = await admin.rpc('hu032_iniciar_limpieza_guia', { p_codres: codres });
  if (inicio.error || !inicio.data || typeof inicio.data !== 'object') return;
  const limpieza = inicio.data as { eliminar?: boolean; ruta?: string; consumida?: boolean };
  if (!limpieza.eliminar || !limpieza.ruta) return;
  const borrado = await storageFactory().storage.from('entregas-evidencia').remove([limpieza.ruta]);
  if (borrado.error) return; // la reserva queda marcada como limpieza pendiente para reconciliación.
  await admin.rpc('hu032_confirmar_limpieza_guia', { p_codres: codres });
}

export async function registrarEntrega(
  db: SupabaseClient, datos: RegistrarEntregaInput, archivo?: ArchivoGuiaEntrega,
  storageFactory: FabricaClienteStorageGuia = crearClienteIntegracionSupabase,
  codusuActor?: string
): Promise<RegistrarEntregaResultado> {
  if (!archivo) {
    const { data, error } = await db.rpc('hu032_registrar_entrega', { ...datos });
    if (error) throw error;
    return data as RegistrarEntregaResultado;
  }
  if (!codusuActor) throw new Error('No se pudo resolver el actor autenticado de la guía');
  const sha256 = createHash('sha256').update(archivo.buffer).digest('hex');
  const admin = storageFactory();
  const { data: reservaData, error: errorReserva } = await admin.rpc('hu032_reservar_guia_entrega', {
    p_codusu: codusuActor,
    p_codven: datos.p_codven, p_idempotencia: datos.p_idempotencia,
    p_payload: payloadEntrega(datos), p_sha256: sha256, p_nombre: archivo.originalname,
    p_mime: archivo.mimetype, p_tamano: archivo.size
  });
  if (errorReserva) throw errorReserva;
  const reserva = reservaData as ReservaGuiaEntrega;
  if (!reserva || !reserva.codres || !reserva.ruta) throw new Error('Reserva de guía inválida');

  try {
    if (reserva.estado !== 'Consumida' && reserva.estado !== 'Subida') {
      const { error } = await storageFactory().storage.from('entregas-evidencia').upload(reserva.ruta, archivo.buffer, {
        contentType: archivo.mimetype, upsert: true, cacheControl: '0'
      });
      if (error) throw error;
      const { error: errorSubida } = await admin.rpc('hu032_marcar_guia_subida', { p_codres: reserva.codres, p_sha256: sha256 });
      if (errorSubida) throw errorSubida;
    }
    const { data, error } = await db.rpc('hu032_registrar_entrega', { ...datos, p_codresguia: reserva.codres });
    if (error) throw error;
    const resultado = data as RegistrarEntregaResultado;
    if (resultado.conflicto) await compensarGuia(db, storageFactory, reserva.codres);
    return resultado;
  } catch (error) {
    await compensarGuia(db, storageFactory, reserva.codres);
    throw error;
  }
}

export async function crearUrlGuiaEntrega(
  db: SupabaseClient, codven: string, storageFactory: FabricaClienteStorageGuia = crearClienteIntegracionSupabase
): Promise<{ url: string; expiraEnSegundos: number }> {
  const { data, error } = await db.rpc('hu032_consultar_guia_venta', { p_codven: codven });
  if (error) throw error;
  const guia = data as { ruta: string } | null;
  if (!guia?.ruta) throw { code: 'PT710' };
  const { data: url, error: errorUrl } = await storageFactory().storage.from('entregas-evidencia')
    .createSignedUrl(guia.ruta, 60);
  if (errorUrl || !url?.signedUrl) throw { code: 'STORAGE_URL' };
  return { url: url.signedUrl, expiraEnSegundos: 60 };
}
