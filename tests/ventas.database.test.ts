import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

interface Valor<T> { r: T }
interface ErrorSQL { code?: string; message?: string; detail?: string }
interface PayloadGuiaPrueba {
  codven: string; coduni: string; codcli: string; modalidad: string; fecha: string; receptor: string;
  observacion: string | null; documentosPendientes: boolean; observacionDocumentos: string | null;
  referenciaGuia: string | null; clave: string;
}
interface VentaSQL {
  codven: string; coduni: string; codcli: string; codsep: string | null; importe: number;
  precioBaseAcordado: number | null; adicionalTechoReferencial: number | null; adicionalTechoAcordado: number | null;
  importeAntesDescuento: number | null; descuento: number | null; motivoDescuento: string | null;
  codusuAutorizadorDescuento: string | null; confirmacionTelefonicaRecibida: boolean | null;
  fechaConfirmacionTelefonica: string | null;
  totalRecibido: number; saldo: number; estado: string; reutilizada: boolean;
  modalidad: string; techo: { decision: string; codtte: string | null };
  pagos: Array<{ monto: number; medioPago: string; confirmadoPor: string; rutaEvidencia: string | null }>;
}

const leer = (ruta: string) => readFileSync(ruta, 'utf8');
const fechaHoyLima = () => {
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date()).map(parte => [parte.type, parte.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
};
const UUIDS = [1, 2, 3, 4, 5, 6].map(n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`);
const migracionesPrevias = [
  '202610030001_hu026_ubicaciones.sql',
  '202610040001_hu034_compra_pendiente.sql',
  '202610060001_hu002_identificacion_unidades.sql',
  '202610070001_hu007_permisos_rol.sql',
  '202610070002_hu012_modelos_publicados.sql',
  '202610080001_hu004_configuracion_techo.sql',
  '202610080002_hu009_ficha_modelo.sql',
  '202610190001_hu003_movimientos_ubicacion.sql',
  '202610210001_hu001_consulta_inventario.sql',
  '202610280003_hu033_preparacion_unidad.sql',
  '202610100003_hu012_admin_modelos.sql',
  '202610280004_hu001_preparacion_operativa.sql',
  '202611050001_hu005_separacion_moto.sql',
  '202611060001_hu005_confirmador_transferencia.sql',
  '202611070001_hu005_comprador_evidencia.sql',
  '202611080001_hu005_techo_y_venta.sql',
  '202611080002_hu005_decision_techo_y_tope.sql',
  '202611080003_hu005_comprador_sin_documento.sql',
  '202611090001_hu005_decision_techo_y_precio_integracion.sql',
  '202611090002_hu005_buscar_leads.sql',
  '202611090003_hu005_compatibilidad_techo_instalado.sql'
];

test('HU-006 PostgreSQL: venta, pagos, conversión, techo, idempotencia y seguridad', async t => {
  const db = new PGlite();
  let usuarioActual = 1;
  let fixtureSaldoHU020: { coduni: string; codven: string } | null = null;
  const login = async (numero = usuarioActual) => {
    usuarioActual = numero;
    await db.exec(`RESET ROLE; SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','${UUIDS[numero - 1]}',false)`);
  };
  const propietario = async <T>(fn: () => Promise<T>): Promise<T> => {
    await db.exec('RESET ROLE');
    try { return await fn(); } finally { await login(usuarioActual); }
  };
  const servicioInterno = async <T>(fn: () => Promise<T>): Promise<T> => {
    await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claim.role','service_role',false)");
    try { return await fn(); } finally { await login(usuarioActual); }
  };
  const conClaimsGuia = async <T>(rolAntiguo: string, claims: string, fn: () => Promise<T>): Promise<T> => {
    await db.exec('RESET ROLE; SET ROLE service_role');
    await db.query("SELECT set_config('request.jwt.claim.role',$1,false),set_config('request.jwt.claims',$2,false)",
      [rolAntiguo, claims]);
    try { return await fn(); } finally {
      await db.exec('RESET ROLE');
      await db.query("SELECT set_config('request.jwt.claim.role','',false),set_config('request.jwt.claims','',false)");
      await login(usuarioActual);
    }
  };
  const escalar = async <T>(sql: string, params: unknown[] = []): Promise<T> =>
    (await db.query<Valor<T>>(sql, params)).rows[0]!.r;
  const jsonError = (valor?: string): Record<string, unknown> | null => {
    if (!valor) return null;
    try {
      const resultado: unknown = JSON.parse(valor);
      return typeof resultado === 'object' && resultado !== null
        ? resultado as Record<string, unknown> : null;
    } catch { return null; }
  };
  const error = (codigo: string) => (e: unknown) => {
    const valor = e as ErrorSQL;
    if (valor.code === codigo) return true;
    return valor.code === 'PGRST' && jsonError(valor.message)?.code === codigo;
  };
  const errorHttp = (codigo: string, status: number,
    mensaje500 = 'Error interno al procesar la corrección de la venta') => (e: unknown) => {
    const valor = e as ErrorSQL;
    const mensaje = valor.code === 'PGRST' ? jsonError(valor.message) : null;
    const detalle = jsonError(valor.detail);
    return mensaje?.code === codigo && mensaje.details === null && mensaje.hint === null
      && detalle?.status === status
      && (status !== 500 || mensaje.message === mensaje500);
  };
  const errorHttpGuia = (codigo: string, status: number) => (e: unknown) => {
    const valor = e as ErrorSQL;
    const mensaje = valor.code === 'PGRST' ? jsonError(valor.message) : null;
    const detalle = jsonError(valor.detail);
    return mensaje?.code === codigo && mensaje.details === null && mensaje.hint === null
      && detalle?.status === status && JSON.stringify(detalle.headers) === '{}';
  };
  const claveNueva = () => randomUUID();
  const ventaParams = (coduni: string, opciones: Partial<{
    codcli: number; codlea: number | null; responsable: number; sede: number; fecha: string; modalidad: string;
    adicional: number | null; entrega: number | null; pagos: unknown[]; techo: unknown;
    refcomp: string | null; feccomp: string | null; observacion: string | null; clave: string;
    descuento: number; motivoDescuento: string | null; codusuAutorizadorDescuento: number | null;
    confirmacionTelefonicaRecibida: boolean;
  }> = {}) => [
    coduni, opciones.codcli ?? 1, opciones.responsable ?? 3, opciones.sede ?? 1,
    opciones.fecha ?? '2026-11-09', opciones.modalidad ?? 'Crédito', opciones.adicional ?? null,
    opciones.entrega ?? null, JSON.stringify(opciones.pagos ?? []),
    opciones.techo === undefined ? JSON.stringify({ decision: 'Por definir' })
      : opciones.techo === null ? null : JSON.stringify(opciones.techo),
    opciones.refcomp ?? null, opciones.feccomp ?? null, opciones.observacion ?? null,
    opciones.clave ?? claveNueva(), opciones.descuento ?? 0, opciones.motivoDescuento ?? null,
    opciones.codusuAutorizadorDescuento ?? null, opciones.confirmacionTelefonicaRecibida ?? false,
    opciones.codlea ?? null
  ];
  const crearVenta = (coduni: string, opciones: Parameters<typeof ventaParams>[1] = {}) =>
    escalar<VentaSQL>('SELECT public.hu006_crear_venta($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14::uuid,$15,$16,$17,$18,$19) r',
      ventaParams(coduni, opciones));
  const crearVentaHttp = (coduni: string, opciones: Parameters<typeof ventaParams>[1] = {}) =>
    escalar<VentaSQL>('SELECT public.hu006_crear_venta_http($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12,$13,$14::uuid,$15,$16,$17,$18,$19) r',
      ventaParams(coduni, opciones));
  const crearLeadHU017 = (responsable = 3, estado = 'Nuevo', codmod = 1, codcli: number | null = null) => propietario(() => escalar<string>(
    `INSERT INTO public.lead(codmod,codusu,codcli,nomlea,orilea,canlea,estlea)
     VALUES ($1,$2,$3,'Lead HU-017 QA','Manual','Llamada',$4) RETURNING codlea::text r`, [codmod, responsable, codcli, estado]));
  const cambiarEtapaHU017 = (codlea: string, etapa: string | null, motivo: string | null, version: number) =>
    escalar<Record<string, unknown>>('SELECT public.hu017_cambiar_etapa($1,$2,$3,$4) r', [codlea, etapa, motivo, version]);
  const programarProximoHU018 = (codlea: string, fecha: string, version: number) =>
    escalar<Record<string, unknown>>('SELECT public.hu018_programar_proximo_contacto($1::bigint,$2::date,$3::integer) r',
      [codlea, fecha, version]);
  const guardarColorHU017 = (codlea: string, codcmo: string | null, porDefinir = false) =>
    escalar<Record<string, unknown>>('SELECT public.hu017_guardar_color_lead($1,$2,$3) r', [codlea, codcmo, porDefinir]);
  const crearVentaHistorica = (
    coduni: string, decision: 'Por definir' | 'Sin techo' | 'Con techo', codtte: number | null = null, heredarTecho = false
  ) =>
    escalar<{ codven: string }>(
      'SELECT public.hu006_crear_venta($1,1,3,1,$2,\'Crédito\',$3,NULL,\'[]\'::jsonb,$4::jsonb,NULL,NULL,NULL,$5::uuid) r',
      [coduni, '2026-11-09', 18335,
        heredarTecho ? null : JSON.stringify(decision === 'Con techo' ? { decision, codtte } : { decision }), claveNueva()]);
  const guardarTechoVenta = (codven: string, decision: string, codtte: number | null, adicional: number | null = null) =>
    escalar<{ codven: string; decision: string; codtte: string | null; precioBaseAcordado: number;
      adicionalTechoReferencial: number; adicionalTechoAcordado: number; importe: number;
      totalRecibido?: number; saldo?: number; guardado: boolean; reutilizada: boolean }>(
      'SELECT public.hu006_guardar_techo_venta($1,$2,$3,$4) r', [codven, decision, codtte, adicional]);
  const guardarComprobante = (codven: string, referencia: string, fecha = '2026-11-10') =>
    escalar<{ codven: string; comprobanteExterno: { referencia: string; fecha: string }; guardado: boolean; reutilizada: boolean }>(
      'SELECT public.hu006_guardar_comprobante_venta($1,$2,$3::date) r', [codven, referencia, fecha]);
  const crearSeparacion = async (
    coduni: string, codcli = 1, decision: 'Por definir' | 'Sin techo' | 'Con techo' = 'Por definir',
    codtte: number | null = null, monto = 200, fecha = fechaHoyLima()
  ) => {
    const separacion = await escalar<{ codsep: string }>(
      'SELECT public.hu005_crear_separacion($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) r',
      [coduni, codcli, 3, null, monto, fecha, 'Efectivo', null, null, 'Recepción en caja', true, claveNueva(), decision, codtte]);
    if (decision !== 'Por definir')
      await escalar('SELECT public.hu005_guardar_techo_separacion($1,$2,$3) r', [separacion.codsep, decision, codtte]);
    return separacion.codsep;
  };
  const asegurarEvidenciaVenta = (coduni: string, ruta: string) => propietario(() => db.query(
    "INSERT INTO storage.objects(bucket_id,name,owner) VALUES ('ventas-evidencia',$1,auth.uid())", [ruta]));
  let correlativoUnidadHU021 = 0;
  const crearUnidadHU021 = async (): Promise<string> => propietario(async () => {
    const correlativo = ++correlativoUnidadHU021;
    const compraNueva = await escalar<string>(
      "INSERT INTO public.compra(codmod,codusu,colcom,cancom) VALUES (1,1,'Azul',1) RETURNING codcom::text r"
    );
    await db.query(`INSERT INTO public.factura_compra(codcom,emisor,numero,fecha_emision,cantidad_motos,codusu)
      VALUES ($1,'QA','HU021-FAC-${correlativo}','2026-11-12',1,1)`, [compraNueva]);
    return escalar<string>(`INSERT INTO public.unidad(codcom,codmod,nummotuni,chauni,coluni)
      VALUES ($1,1,$2,$3,'Azul') RETURNING coduni::text r`,
      [compraNueva, `HU021-MOTOR-${correlativo}`, `HU021-CHASIS-${correlativo}`]);
  });
  const cancelarSeparacion = (codsep: string, motivo: string, observacion: string | null, clave = claveNueva()) =>
    escalar<Record<string, unknown>>('SELECT public.hu021_cancelar_separacion($1,$2,$3,$4::uuid) r',
      [codsep, motivo, observacion, clave]);
  const cancelarVentaHU021 = (codven: string, motivo: string, observacion: string | null, clave = claveNueva()) =>
    escalar<Record<string, unknown>>('SELECT public.hu021_cancelar_venta($1,$2,$3,$4::uuid) r',
      [codven, motivo, observacion, clave]);
  const corregirVentaHU022 = (
    codven: string, codcliNuevo: string | null, coduniNuevo: string | null, version: number, clave = claveNueva()
  ) => escalar<Record<string, unknown>>(
    'SELECT public.hu022_corregir_venta($1,$2,$3,$4,$5,$6::uuid) r',
    [codven, codcliNuevo, coduniNuevo, version, 'Corrección de prueba HU-032', clave]);
  const corregirVentaLeadHU022 = (
    codven: string, codcliNuevo: string | null, coduniNuevo: string | null, version: number,
    actualizarLead: boolean, codleaNuevo: string | null, motivo = 'Corrección HU-017', clave = claveNueva()
  ) => escalar<Record<string, unknown>>(
    'SELECT public.hu022_corregir_venta($1,$2,$3,$4,$5,$6::uuid,$7,$8) r',
    [codven, codcliNuevo, coduniNuevo, version, motivo, clave, actualizarLead, codleaNuevo]);
  const registrarEntrega = (
    codven: string, coduni: string, codcli = '1', modalidad: 'Armada' | 'Embalada' = 'Armada',
    opciones: Partial<{ fecha: string; receptor: string; observacion: string | null; pendientes: boolean;
      observacionDocumentos: string | null; referenciaGuia: string | null; clave: string }> = {}
  ) => escalar<Record<string, unknown>>(
    'SELECT public.hu032_registrar_entrega($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11::uuid) r',
    [codven, coduni, codcli, modalidad, opciones.fecha ?? '2026-11-14', opciones.receptor ?? 'Persona receptora QA',
      opciones.observacion ?? null, opciones.pendientes ?? false, opciones.observacionDocumentos ?? null,
      opciones.referenciaGuia ?? null, opciones.clave ?? claveNueva()]);
  const datosPayloadGuia = (codven: string, coduni: string, codcli = '1', clave = claveNueva()): PayloadGuiaPrueba => ({
    codven, coduni, codcli, modalidad: 'Embalada', fecha: '2026-11-14', receptor: 'Persona receptora QA',
    observacion: null, documentosPendientes: true, observacionDocumentos: 'Tarjeta y placa pendientes',
    referenciaGuia: null, clave
  });
  const hashGuia = (contenido = 'guia-sintetica-hu032') => createHash('sha256').update(contenido).digest('hex');
  const reservarGuia = (codusu: string, payload: PayloadGuiaPrueba, sha256 = hashGuia(), nombre = 'guia.pdf') =>
    servicioInterno(() => escalar<{ codres: string; ruta: string; estado: string }>(
      'SELECT public.hu032_reservar_guia_entrega($1,$2,$3::uuid,$4::jsonb,$5,$6,$7,$8) r',
      [codusu, payload.codven, payload.clave, JSON.stringify({
        codven: payload.codven, coduni: payload.coduni, codcli: payload.codcli, modalidad: payload.modalidad,
        fecha: payload.fecha, receptor: payload.receptor, observacion: payload.observacion,
        documentosPendientes: payload.documentosPendientes, observacionDocumentos: payload.observacionDocumentos,
        referenciaGuia: payload.referenciaGuia
      }), sha256, nombre, 'application/pdf', 100]));
  const marcarGuiaSubida = (codres: string, sha256: string) => servicioInterno(() => escalar<Record<string, unknown>>(
    'SELECT public.hu032_marcar_guia_subida($1,$2) r', [codres, sha256]));
  const registrarEntregaConGuia = (payload: PayloadGuiaPrueba, codres: string) =>
    escalar<Record<string, unknown>>(
      'SELECT public.hu032_registrar_entrega($1,$2,$3,$4,$5::date,$6,$7,$8,$9,$10,$11::uuid,$12) r',
      [payload.codven, payload.coduni, payload.codcli, payload.modalidad, payload.fecha, payload.receptor,
        payload.observacion, payload.documentosPendientes, payload.observacionDocumentos, payload.referenciaGuia,
        payload.clave, codres]);
  const registrarRetorno = (
    codven: string, opciones: Partial<{ fecha: string | null; codubi: string; condicion: string | null;
      observacion: string | null; clave: string }> = {}
  ) => escalar<Record<string, unknown>>(
    'SELECT public.hu021_registrar_retorno($1,$2::date,$3,$4,$5,$6::uuid) r',
    [codven, opciones.fecha === undefined ? '2026-11-18' : opciones.fecha,
      opciones.codubi ?? '2', opciones.condicion === undefined ? 'Sin daños visibles' : opciones.condicion,
      opciones.observacion === undefined ? 'Retorno recibido en sede' : opciones.observacion,
      opciones.clave ?? claveNueva()]);
  const prepararUnidadEntrega = (
    coduni: string, opciones: Partial<{ codubi: string; codtte: string | null; armado: string; techo: string }> = {}
  ) => propietario(async () => {
    if (Object.prototype.hasOwnProperty.call(opciones, 'codtte'))
      await db.query('UPDATE public.unidad SET codubi=$2,codtte=$3 WHERE coduni=$1',
        [coduni, opciones.codubi ?? '2', opciones.codtte]);
    else await db.query('UPDATE public.unidad SET codubi=$2 WHERE coduni=$1', [coduni, opciones.codubi ?? '2']);
    await db.query(`INSERT INTO public.preparacionunidad(coduni,estarmado,esttecho)
      VALUES ($1,$2,$3) ON CONFLICT (coduni) DO UPDATE
      SET estarmado=EXCLUDED.estarmado,esttecho=EXCLUDED.esttecho`,
      [coduni, opciones.armado ?? 'Terminado', opciones.techo ?? 'No requiere']);
  });
  const crearVentaConAcuerdoEntrega = (
    coduni: string, modalidad: 'Armada' | 'Embalada' = 'Armada',
    opciones: Partial<{ decision: 'Por definir' | 'Sin techo' | 'Con techo'; codtte: number | null;
      responsable: number; adicional: number | null }> = {}
  ) => crearVenta(coduni, {
    responsable: opciones.responsable ?? 3,
    fecha: '2026-11-14',
    entrega: 2,
    adicional: opciones.adicional ?? null,
    techo: opciones.decision === 'Con techo'
      ? { decision: 'Con techo', codtte: opciones.codtte }
      : { decision: opciones.decision ?? 'Sin techo' },
    observacion: `Entrega pactada (pendiente): se entregará ${modalidad.toLowerCase()} en Ventanilla HU006.`,
    clave: claveNueva()
  });
  const crearTransferenciaSeparacion = async (coduni: string, responsable = 3) => {
    const ruta = `separaciones/${coduni}/hu021-voucher.pdf`;
    await propietario(() => db.query(
      "INSERT INTO storage.objects(bucket_id,name,owner) VALUES ('separaciones-evidencia',$1,$2)", [ruta, UUIDS[2]]));
    return escalar<{ codsep: string; estado: string }>(
      'SELECT public.hu005_crear_separacion($1,1,$2,1,100,\'2026-11-12\',\'Transferencia\',\'OP-HU021\',$3,\'Adelanto recibido\',true,$4::uuid,\'Por definir\',NULL) r',
      [coduni, responsable, ruta, claveNueva()]);
  };
  const crearSeparacionHU021 = async (coduni: string, responsable = 3) => {
    const resultado = await escalar<{ codsep: string }>(
      'SELECT public.hu005_crear_separacion($1,1,$2,NULL,100,\'2026-11-12\',\'Efectivo\',NULL,NULL,\'Recepción en caja\',true,$3::uuid,\'Por definir\',NULL) r',
      [coduni, responsable, claveNueva()]);
    return resultado.codsep;
  };
  const crearSeparacionComercialResidualHU021 = (coduni: string) => propietario(() => escalar<string>(
    `INSERT INTO public.separacion(
       coduni,codcli,codusu,codusuresp,monadesep,fecpagsep,metpagsep,obssep,
       ingconfsep,codusuconfsep,fecconfsep,idempotenciasep,estsep)
     VALUES ($1,1,3,3,100,'2026-11-12','Efectivo','Compromiso comercial activo',
       TRUE,3,pg_catalog.clock_timestamp(),$2,'Activa') RETURNING codsep::text r`, [coduni, claveNueva()]));
  const crearMovimientoActivoHU021 = async (coduni: string, estado: 'Pendiente' | 'En transito') => propietario(async () => {
    const ubicaciones = await db.query<{ codubi: string; nomubi: string }>(
      "SELECT codubi::text,nomubi FROM public.ubicacion WHERE nomubi IN ('Ventanilla','Ventanilla HU006','Comas HU006')");
    const origen = ubicaciones.rows.find(fila => fila.nomubi === 'Ventanilla' || fila.nomubi === 'Ventanilla HU006')!.codubi;
    const destino = ubicaciones.rows.find(fila => fila.nomubi === 'Comas HU006')!.codubi;
    await db.query('UPDATE public.unidad SET codubi=$1 WHERE coduni=$2', [origen, coduni]);
    await db.query(`INSERT INTO public.movimientoubicacion(coduni,codubiori,codubides,codusu,obsmub,estmub)
      VALUES ($1,$2,$3,1,'Movimiento de prueba HU-021',$4)`, [coduni, origen, destino, estado]);
  });
  const snapshotFisicoMovimientoHU021 = (coduni: string) => propietario(() => escalar<Record<string, unknown>>(
    `SELECT jsonb_build_object(
      'ubicacion',u.codubi::text,'techo',u.codtte::text,'proveedor',u.codpro::text,
      'detalleTecho',u.dettecuni,
      'preparacion',(SELECT pg_catalog.to_jsonb(p)-'coduni' FROM public.preparacionunidad p WHERE p.coduni=u.coduni),
      'movimientos',COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m)-'coduni' ORDER BY m.codmub)
        FROM public.movimientoubicacion m WHERE m.coduni=u.coduni),'[]'::jsonb)) r
     FROM public.unidad u WHERE u.coduni=$1`, [coduni]));
  const estadoComercialHU021 = (coduni: string) => propietario(() => escalar<string>(
    'SELECT estcomuni r FROM public.unidad WHERE coduni=$1', [coduni]));

  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false,
      file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id),
      name text NOT NULL, owner uuid, UNIQUE(bucket_id,name));
    CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
      $$ SELECT (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
    GRANT SELECT,INSERT ON storage.objects TO authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;`);
  await db.exec(leer('tests/fixtures/esquema-base.sql'));
  for (const migration of migracionesPrevias) await db.exec(leer(`supabase/migrations/${migration}`));
  await db.exec('ALTER TABLE public.separacion ENABLE ROW LEVEL SECURITY; ALTER TABLE public.venta ENABLE ROW LEVEL SECURITY; GRANT ALL ON public.separacion,public.venta TO authenticated; GRANT USAGE,SELECT ON SEQUENCE public.separacion_codsep_seq TO authenticated;');
  await db.exec(leer('supabase/migrations/202611100001_hu006_venta_cliente_unidad.sql'));
  await db.exec(`INSERT INTO auth.users(id) VALUES ${UUIDS.map(id => `('${id}')`).join(',')};
    INSERT INTO public.rol(nomrol,estrol) VALUES ('Gerente',true),('Administradora',true),('Vendedor',true),('Auxiliar',true);
    INSERT INTO public.usuario(uuidusu,codrol,nomusu,apepatusu,corusu,estusu)
      VALUES ('${UUIDS[0]}',1,'Gerente','QA','gerente@qa.test',true),
             ('${UUIDS[1]}',2,'Admin','QA','admin@qa.test',true),
             ('${UUIDS[2]}',3,'Vendedor','QA','vendedor@qa.test',true),
             ('${UUIDS[3]}',4,'Auxiliar','QA','auxiliar@qa.test',true),
             ('${UUIDS[4]}',2,'Integracion','Facturas','integracion.facturas@epsa.internal',true),
             ('${UUIDS[5]}',3,'Vendedor','Interno','vendedor@epsa.internal',true);
    INSERT INTO public.tipomotocar(nomtmo) VALUES ('Motocar QA');
    INSERT INTO public.modelo(codtmo,nommod,desmod,carmod,premod) VALUES (1,'Torito QA','Modelo sintético','Características',10000);
    INSERT INTO public.tipodocumento(nomtdo) VALUES ('DNI QA');
    INSERT INTO public.cliente(nomcli,estcli) VALUES ('Comprador Uno',true),('Comprador Dos',true),('Comprador Inactivo',false);
    INSERT INTO public.tipotecho(nomtte,reqprotte,reqinsttte,esttte)
      VALUES ('Sin techo QA',false,false,true),('Lona QA',true,true,true),
        ('Techo inactivo QA',true,true,false),('Fibra distinta QA',false,true,true);
    INSERT INTO public.proveedor(nompro) VALUES ('Proveedor QA');
    INSERT INTO public.estadopreparacion(nomepr) VALUES ('Preparación QA');
    INSERT INTO public.ubicacion(nomubi,tipubi) VALUES ('Comas HU006','Sede'),('Ventanilla HU006','Sede'),('Ancón HU006','Almacen');
    INSERT INTO public.sede(codubi,telsed,horsed,estsed) VALUES (1,'999999999','9-6',true),(2,'999999998','9-6',true);
  `);

  const unidades = Array.from({ length: 42 }, (_, i) => ({
    nummotuni: `HU006-M-${i + 1}`, chauni: `HU006-C-${i + 1}`, codmod: '1', coluni: 'Azul'
  }));
  const compra = await propietario(async () => {
    const r = await db.query<{ codcom: string }>("INSERT INTO compra(codmod,codusu,colcom,cancom) VALUES (1,1,'Azul',42) RETURNING codcom::text");
    await db.query("INSERT INTO factura_compra(codcom,emisor,numero,fecha_emision,cantidad_motos,codusu) VALUES ($1,'QA','HU006-FAC','2026-11-09',42,1)", [r.rows[0]!.codcom]);
    return r.rows[0]!.codcom;
  });
  await login(1);
  await escalar('SELECT public.hu002_identificar_unidades($1,$2::jsonb) r', [compra, JSON.stringify(unidades)]);
  const codunis = await propietario(async () => (await db.query<{ coduni: string }>(
    "SELECT coduni::text FROM public.unidad WHERE nummotuni LIKE 'HU006-M-%' ORDER BY public.unidad.coduni"
  )).rows.map(r => r.coduni));
  const tiposHistoricos = await propietario(async () => Object.fromEntries((await db.query<{
    nomtte: string; codtte: string
  }>("SELECT nomtte,codtte::text FROM public.tipotecho WHERE nomtte IN ('Sin techo','Lona','Techo clásico de fibra')"))
    .rows.map(fila => [fila.nomtte, fila.codtte])));

  // Se crean antes de HU-006 desglose para probar el backfill sobre importes viejos.
  await propietario(() => db.query(
    "INSERT INTO public.tipotecho(nomtte,reqprotte,reqinsttte,esttte) VALUES ('Techo histórico incompleto QA',false,true,true)"));
  const tipoIncompleto = await propietario(() => escalar<string>(
    "SELECT codtte::text r FROM public.tipotecho WHERE nomtte='Techo histórico incompleto QA'"));
  await login(3);
  const separacionHistoricaFibra = await crearSeparacion(
    codunis[40]!, 1, 'Con techo', Number(tiposHistoricos['Techo clásico de fibra']), 100);
  const ventasHistoricas = {
    porDefinir: await crearVentaHistorica(codunis[37]!, 'Por definir'),
    sinTecho: await crearVentaHistorica(codunis[38]!, 'Sin techo'),
    lona: await crearVentaHistorica(codunis[39]!, 'Con techo', Number(tiposHistoricos.Lona)),
    fibra: await crearVentaHistorica(codunis[40]!, 'Con techo', Number(tiposHistoricos['Techo clásico de fibra']), true),
    incompleta: await crearVentaHistorica(codunis[41]!, 'Con techo', Number(tipoIncompleto))
  };

  const migrationDesglose = leer('supabase/migrations/202611120001_hu006_desglose_precio_techo.sql');
  await db.exec('RESET ROLE');
  let errorMigration: ErrorSQL | null = null;
  try { await db.exec(migrationDesglose); } catch (e) { errorMigration = e as ErrorSQL; }
  await db.exec('ROLLBACK');
  await login(3);
  assert.equal(errorMigration?.code, 'PT623',
    `debe fallar controladamente si una venta Con techo no tiene adicional referencial; error recibido: ${JSON.stringify(errorMigration)}`);
  const migracionFallida = await propietario(() => escalar<{ columnas: number; importe: number }>(
    `SELECT jsonb_build_object(
      'columnas',(SELECT count(*)::int FROM information_schema.columns
        WHERE table_schema='public' AND table_name='venta' AND column_name IN ('prebaseven','adicionalrefven','adicionalacordadoven')),
      'importe',(SELECT impven FROM public.venta WHERE codven=$1)) r`, [ventasHistoricas.incompleta.codven]));
  assert.deepEqual(migracionFallida, { columnas: 0, importe: 18335 },
    'el fallo revierte la migration completa y no altera la venta histórica');
  await propietario(async () => {
    await db.query('DELETE FROM public.venta WHERE codven=$1', [ventasHistoricas.incompleta.codven]);
    await db.query("UPDATE public.unidad SET estcomuni='Disponible' WHERE coduni=$1", [codunis[41]]);
  });
  await propietario(async () => {
    await db.exec(migrationDesglose);
    await db.query(`UPDATE public.tipotecho SET adicionalref=CASE nomtte
      WHEN 'Sin techo QA' THEN 0 WHEN 'Lona QA' THEN 200
      WHEN 'Techo inactivo QA' THEN 100 WHEN 'Fibra distinta QA' THEN 1700 END
      WHERE nomtte IN ('Sin techo QA','Lona QA','Techo inactivo QA','Fibra distinta QA')`);
    await db.exec(leer('supabase/migrations/202611120002_hu006_listar_ventas.sql'));
    await db.exec(leer('supabase/migrations/202611120003_hu005_adelanto_minimo.sql'));
    await db.exec(leer('supabase/migrations/202611120004_hu021_cancelaciones.sql'));
    await db.exec(leer('supabase/migrations/202611130001_hu005_hu006_techo_configurado_y_catalogo.sql'));
    await db.exec(leer('supabase/migrations/202611130002_hu022_correccion_relacion_venta.sql'));
    await db.exec(leer('supabase/migrations/202611130003_hu022_estado_unidad_movimiento_activo.sql'));
    await db.exec(leer('supabase/migrations/202611140001_hu005_techo_solo_instalado.sql'));
    await db.exec(leer('supabase/migrations/202611140002_hu006_descuento_comercial.sql'));
    await db.exec(leer('supabase/migrations/202611140003_hu021_cancelacion_estado_e_inmutabilidad.sql'));
    await db.exec(leer('supabase/migrations/202611140004_hu022_techo_instalado_e_historial.sql'));
    await db.exec(leer('supabase/migrations/202611140005_movimiento_situacion_fisica_comercial.sql'));
  await db.exec(leer('supabase/migrations/202611150002_hu005_hu006_reglas_po.sql'));
  try {
    await db.exec(leer('supabase/migrations/202611150003_hu032_entrega_moto_vendida.sql'));
    // El historial canónico debe poder reconstruirse también si el runner la reintenta.
    await db.exec(leer('supabase/migrations/202611150003_hu032_entrega_moto_vendida.sql'));
    await db.exec(leer('supabase/migrations/202611190001_hu021_retorno_fisico.sql'));
    await db.exec(leer('supabase/migrations/202611190002_hu022_transporte_errores_postgrest.sql'));
    await db.exec(leer('supabase/migrations/20261120031745_hu021_transporte_errores_postgrest.sql'));
    await db.exec(leer('supabase/migrations/20261120030916_hu031_pedidos_sin_unidad.sql'));
    await db.exec(leer('supabase/migrations/20261120031744_hu031_adelantos_y_continuidad.sql'));
    await db.exec(leer('supabase/migrations/202610090001_hu014_registro_lead_manual.sql'));
    await db.exec(leer('supabase/migrations/202610100001_hu014_modelo_publicado.sql'));
    await db.exec(leer('supabase/migrations/202611270001_hu016_avance_comercial.sql'));
    await db.exec('ALTER TABLE public.lead DROP CONSTRAINT IF EXISTS chk_hu014_color');
    await db.query(`INSERT INTO public.lead(codmod,codusu,nomlea,orilea,canlea,collea,estlea)
      VALUES (1,3,'Lead legado HU-017','Manual','Llamada','Azul petróleo','Nuevo')`);
    await db.exec(leer('supabase/migrations/202612040001_hu017_etapas_venta_color.sql'));
    await db.exec(leer('supabase/migrations/202612040002_hu017_cancelacion_correccion.sql'));
    await db.exec(leer('supabase/migrations/202612040003_hu017_pedido_efectivo.sql'));
    await db.exec(leer('supabase/migrations/202612040004_hu018_proximo_contacto.sql'));
    await db.query(`INSERT INTO public.modelo(codtmo,nommod,desmod,carmod,premod)
      VALUES (1,'Torito 250 4V GLP','Modelo HU-030 fixture','QA',10000)`);
    await db.exec(leer('supabase/migrations/202610240001_hu030_modelo_documental.sql'));
    await db.exec(leer('supabase/migrations/202612080001_hu032_guia_adjunto.sql'));
    await conClaimsGuia('', '{"role":"service_role"}', async () => {
      const llamadas = [
        ['SELECT public.hu032_reservar_guia_entrega($1,$2,$3::uuid,$4::jsonb,$5,$6,$7,$8) r',
          [1, 1, claveNueva(), '{}', hashGuia(), 'guia.pdf', 'application/pdf', 100]],
        ['SELECT public.hu032_marcar_guia_subida($1,$2) r', [1, hashGuia()]],
        ['SELECT public.hu032_iniciar_limpieza_guia($1) r', [1]],
        ['SELECT public.hu032_confirmar_limpieza_guia($1) r', [1]]
      ] as const;
      for (const [sql, params] of llamadas)
        await assert.rejects(escalar(sql, [...params]), error('42501'),
          'la versión anterior rechaza el claim JSON moderno aun bajo service_role');
    });
    await db.exec('RESET ROLE');
    await db.exec(leer('supabase/migrations/202612080002_hu020_historial_unidad.sql'));
    const precioModelo = await propietario(() => escalar<number>('SELECT premod r FROM public.modelo WHERE codmod=1'));
    await propietario(() => db.query('UPDATE public.modelo SET premod=17600 WHERE codmod=1'));
    const unidadSaldo = await crearUnidadHU021();
    const fechaSaldo = fechaHoyLima();
    await login(3);
    await crearSeparacion(unidadSaldo, 1, 'Por definir', null, 2000, fechaSaldo);
    const ventaSaldo = await crearVenta(unidadSaldo, { fecha: fechaSaldo, techo: null, clave: claveNueva() });
    await propietario(() => db.query('UPDATE public.modelo SET premod=$1 WHERE codmod=1', [precioModelo]));
    const saldoAnterior = await escalar<{ items: Array<{ tipo: string; detalle: Record<string, unknown> }> }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [unidadSaldo]);
    const ventaAnterior = saldoAnterior.items.find(item => item.tipo === 'VENTA_REGISTRADA'
      && item.detalle.codven === ventaSaldo.codven);
    assert.ok(ventaAnterior, 'el historial original debe incluir la venta sintética antes del fix');
    assert.equal(ventaAnterior.detalle.saldo, 17600,
      'reproduce la fórmula anterior: no descontaba el adelanto de separación');
    fixtureSaldoHU020 = { coduni: unidadSaldo, codven: ventaSaldo.codven };
    await assert.rejects(escalar('SELECT public.hu032_consultar_guia_venta(999999999) r'), error('PT695'));
    await assert.rejects(escalar('SELECT public.hu032_consultar_guia_venta($1::bigint) r', [ventaSaldo.codven]),
      error('PT710'), 'la migration anterior todavía emitía PT710 directo');
    await propietario(() => db.exec(leer('supabase/migrations/202612100002_hu020_saldo_adelanto.sql')));
    await propietario(() => db.exec(leer('supabase/migrations/202612100003_hu032_guia_error_http.sql')));
    await propietario(() => db.exec(leer('supabase/migrations/202612100004_hu032_claims_guia.sql')));
    await assert.rejects(escalar('SELECT public.hu032_consultar_guia_venta(999999999) r'),
      errorHttpGuia('PT695', 404));
    await assert.rejects(escalar('SELECT public.hu032_consultar_guia_venta($1::bigint) r', [ventaSaldo.codven]),
      errorHttpGuia('PT710', 404));
    const saldoCorregido = await escalar<{ items: Array<{ tipo: string; detalle: Record<string, unknown> }> }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [unidadSaldo]);
    const ventaCorregida = saldoCorregido.items.find(item => item.tipo === 'VENTA_REGISTRADA'
      && item.detalle.codven === ventaSaldo.codven);
    assert.ok(ventaCorregida);
    assert.equal(ventaCorregida.detalle.saldo, 15600,
      'la migration incremental debe hacer coincidir el saldo con HU-006 sin cambiar datos');
  } catch (error) {
    await db.exec('ROLLBACK');
    throw new Error(`HU-032 migration failed: ${(error as Error).message} ${JSON.stringify(error)}`);
  }
  });

  const tipos = await propietario(async () => (await db.query<{ codtte: string }>(
    "SELECT codtte::text FROM public.tipotecho WHERE nomtte='Lona QA'"
  )).rows[0]!.codtte);
  const tiposCanonicos = await propietario(async () => Object.fromEntries((await db.query<{
    nomtte: string; codtte: string; adicionalref: number
  }>("SELECT nomtte,codtte::text,adicionalref FROM public.tipotecho WHERE nomtte IN "
    + "('Sin techo','Lona','Techo clásico de fibra','Fibra clásica equipada','Techo de fibra deportiva')"
  )).rows.map(fila => [fila.nomtte, { codtte: fila.codtte, adicionalref: Number(fila.adicionalref) }])));

  const codmodColorOtro = await propietario(() => escalar<string>(
    "INSERT INTO public.modelo(codtmo,nommod,desmod,carmod,premod) VALUES (1,'Modelo Color HU017','Prueba','QA',1) RETURNING codmod::text r"));
  const coloresHU017 = await propietario(async () => {
    const primero = await db.query<{ codcmo: string }>(
      "INSERT INTO public.colormodelo(codmod,nomcmo,estcmo) VALUES (1,'Naranja HU017',true) RETURNING codcmo::text");
    const otroModelo = await db.query<{ codcmo: string }>(
      "INSERT INTO public.colormodelo(codmod,nomcmo,estcmo) VALUES ($1,'Naranja de otro modelo HU017',true) RETURNING codcmo::text",
      [codmodColorOtro]);
    const inactivo = await db.query<{ codcmo: string }>(
      "INSERT INTO public.colormodelo(codmod,nomcmo,estcmo) VALUES (1,'Color inactivo HU017',false) RETURNING codcmo::text");
    return { primero: primero.rows[0]!.codcmo, otroModelo: otroModelo.rows[0]!.codcmo, inactivo: inactivo.rows[0]!.codcmo };
  });

  await t.after(() => db.close());

  await t.test('HU-018: HU-006 y HU-022 cierran el contacto atómicamente; HU-021 no lo restaura', async () => {
    const fecha = await escalar<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 20)::text r");
    const leadVenta = await crearLeadHU017(3, 'Nuevo', 1, 1);
    await login(3);
    await programarProximoHU018(leadVenta, fecha, 1);
    const unidadVenta = await crearUnidadHU021();
    const venta = await crearVenta(unidadVenta, { codlea: Number(leadVenta), clave: claveNueva() });
    const trasVenta = await propietario(() => escalar<{ etapa: string; fecha: string | null; version: number; cierres: number }>(
      `SELECT jsonb_build_object('etapa',l.estlea,'fecha',l.fecprolea::text,'version',l.versionprolea,
        'cierres',(SELECT count(*)::int FROM historialproximocontacto h WHERE h.codlea=l.codlea AND h.tiphpc='Cierre')) r
       FROM public.lead l WHERE l.codlea=$1`, [leadVenta]));
    assert.deepEqual(trasVenta, { etapa: 'Convertido', fecha: null, version: 3, cierres: 1 });

    await login(1);
    await cancelarVentaHU021(venta.codven, 'Prueba HU018 sin entrega', null);
    const trasCancelacion = await propietario(() => escalar<{ etapa: string; fecha: string | null; version: number; cierres: number }>(
      `SELECT jsonb_build_object('etapa',l.estlea,'fecha',l.fecprolea::text,'version',l.versionprolea,
        'cierres',(SELECT count(*)::int FROM historialproximocontacto h WHERE h.codlea=l.codlea AND h.tiphpc='Cierre')) r
       FROM public.lead l WHERE l.codlea=$1`, [leadVenta]));
    assert.deepEqual(trasCancelacion, { etapa: 'En seguimiento', fecha: null, version: 3, cierres: 1 });

    const leadOrigen = await crearLeadHU017(3, 'Nuevo', 1, 1);
    const leadDestino = await crearLeadHU017(3, 'Nuevo', 1, 1);
    await login(3);
    await programarProximoHU018(leadDestino, fecha, 1);
    const unidadCorreccion = await crearUnidadHU021();
    const ventaCorreccion = await crearVenta(unidadCorreccion, { codlea: Number(leadOrigen), clave: claveNueva() });
    const versionVenta = await propietario(() => escalar<number>(
      'SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [ventaCorreccion.codven]));
    await login(1);
    await corregirVentaLeadHU022(ventaCorreccion.codven, null, null, versionVenta, true, leadDestino);
    const trasCorreccion = await propietario(() => escalar<{ etapa: string; fecha: string | null; version: number; cierres: number }>(
      `SELECT jsonb_build_object('etapa',l.estlea,'fecha',l.fecprolea::text,'version',l.versionprolea,
        'cierres',(SELECT count(*)::int FROM historialproximocontacto h WHERE h.codlea=l.codlea AND h.tiphpc='Cierre')) r
       FROM public.lead l WHERE l.codlea=$1`, [leadDestino]));
    assert.deepEqual(trasCorreccion, { etapa: 'Convertido', fecha: null, version: 3, cierres: 1 });
  });

  await t.test('HU-018: un fallo al escribir Cierre revierte venta, etapa, fecha y versión', async () => {
    const fecha = await escalar<string>("SELECT ((pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date + 25)::text r");
    const codlea = await crearLeadHU017(3, 'Nuevo', 1, 1);
    await login(3);
    await programarProximoHU018(codlea, fecha, 1);
    const unidad = await crearUnidadHU021();
    await propietario(() => db.exec(`
      CREATE FUNCTION public.hu018_test_fallar_cierre() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.tiphpc='Cierre' THEN RAISE EXCEPTION USING ERRCODE='PT777',MESSAGE='falla controlada';END IF;RETURN NEW;END $$;
      CREATE TRIGGER hu018_test_fallar_cierre BEFORE INSERT ON public.historialproximocontacto
        FOR EACH ROW EXECUTE FUNCTION public.hu018_test_fallar_cierre();`));
    await assert.rejects(crearVenta(unidad, { codlea: Number(codlea), clave: claveNueva() }));
    await propietario(() => db.exec(`DROP TRIGGER hu018_test_fallar_cierre ON public.historialproximocontacto;
      DROP FUNCTION public.hu018_test_fallar_cierre();`));
    const trasFallo = await propietario(() => escalar<{ etapa: string; fecha: string; version: number; ventas: number; unidad: string; eventos: number }>(
      `SELECT jsonb_build_object('etapa',l.estlea,'fecha',l.fecprolea::text,'version',l.versionprolea,
        'ventas',(SELECT count(*)::int FROM public.venta WHERE codlea=l.codlea),
        'unidad',(SELECT estcomuni FROM public.unidad WHERE coduni=$2),
        'eventos',(SELECT count(*)::int FROM historialproximocontacto WHERE codlea=l.codlea)) r
       FROM public.lead l WHERE l.codlea=$1`, [codlea, unidad]));
    assert.deepEqual(trasFallo, { etapa: 'Nuevo', fecha, version: 2, ventas: 0, unidad: 'Disponible', eventos: 1 });
  });

  await t.test('HU-017 CP-017-01: cambio manual registra versión, motivo, autor y hora en historial append-only', async () => {
    const codlea = await crearLeadHU017(3);
    await login(3);
    await assert.rejects(cambiarEtapaHU017(codlea, null, null, 1), error('PT730'));
    const cambio = await cambiarEtapaHU017(codlea, 'En seguimiento', null, 1);
    assert.deepEqual([cambio.etapaAnterior, cambio.etapa, cambio.versionEtapa, cambio.actor, cambio.cambio],
      ['Nuevo', 'En seguimiento', 2, '3', true]);
    const fila = await propietario(() => escalar<{ estant: string; estnue: string; codusu: string;
      motivo: string | null; fecha_servidor: boolean; version: number; cantidad: number }>(
      `SELECT pg_catalog.jsonb_build_object('estant',h.estant,'estnue',h.estnue,'codusu',h.codusu::text,
        'motivo',h.motivo,'fecha_servidor',h.fecha > now()-interval '1 minute' AND h.fecha <= now()+interval '1 second',
        'version',l.versionetlea,'cantidad',(SELECT count(*)::int FROM public.historialetapalead WHERE codlea=$1)) r
       FROM public.historialetapalead h JOIN public.lead l ON l.codlea=h.codlea
       WHERE h.codlea=$1 AND h.origen='Manual'`, [codlea]));
    assert.deepEqual(fila, { estant: 'Nuevo', estnue: 'En seguimiento', codusu: '3', motivo: null,
      fecha_servidor: true, version: 2, cantidad: 1 });
    const repetida = await cambiarEtapaHU017(codlea, 'En seguimiento', null, 2);
    assert.equal(repetida.cambio, false);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.historialetapalead WHERE codlea=$1', [codlea])), 1);
    await assert.rejects(cambiarEtapaHU017(codlea, 'Contactado', null, 1), error('PT734'));
    await assert.rejects(cambiarEtapaHU017(codlea, 'Cerrado', null, 2), error('PT730'));
    const cerrado = await cambiarEtapaHU017(codlea, 'Cerrado', 'No responde tras varios intentos', 2);
    assert.equal(cerrado.etapa, 'Cerrado');
    await assert.rejects(cambiarEtapaHU017(codlea, 'En seguimiento', null, 3), error('PT730'));
    await assert.rejects(propietario(() => db.query('UPDATE public.historialetapalead SET motivo=\'alterado\' WHERE codlea=$1', [codlea])), error('42501'));
  });

  await t.test('HU-017 CP-017-08: vendedor solo cambia responsable vigente; gerente y administradora operan administrativamente', async () => {
    const leadPropio = await crearLeadHU017(3);
    const leadAjeno = await crearLeadHU017(4);
    await login(3);
    await cambiarEtapaHU017(leadPropio, 'Contactado', null, 1);
    await assert.rejects(cambiarEtapaHU017(leadAjeno, 'Contactado', null, 1), error('PT731'));
    const reasignado = await crearLeadHU017(3);
    await propietario(() => db.query('UPDATE public.lead SET codusu=4 WHERE codlea=$1', [reasignado]));
    await assert.rejects(cambiarEtapaHU017(reasignado, 'Contactado', null, 1), error('PT731'));
    await login(1);
    await cambiarEtapaHU017(leadAjeno, 'Contactado', null, 1);
    const leadAdmin = await crearLeadHU017(4);
    await login(2);
    await cambiarEtapaHU017(leadAdmin, 'En seguimiento', null, 1);
    const historial = await propietario(() => escalar<{ autores: number; estado: string }>(
      `SELECT pg_catalog.jsonb_build_object('autores',count(*)::int,
        'estado',(SELECT estlea FROM public.lead WHERE codlea=$1)) r
       FROM public.historialetapalead WHERE codlea=$1`, [leadAdmin]));
    assert.deepEqual(historial, { autores: 1, estado: 'En seguimiento' });
  });

  await t.test('HU-017 CP-017-15: Convertido y tipo Venta no pueden simular una venta; venta vigente protege la etapa', async () => {
    const codlea = await crearLeadHU017(3);
    await login(3);
    await assert.rejects(cambiarEtapaHU017(codlea, 'Convertido', null, 1), error('PT730'));
    await assert.rejects(escalar('SELECT public.seguimiento_registrar($1,\'Venta\',\'Venta de prueba\',NULL,NULL) r', [codlea]), error('PT738'));
    await assert.rejects(escalar('SELECT public.seguimiento_registrar($1,\'Llamada\',\'Registro\',\'Convertido\',NULL) r', [codlea]), error('PT738'));
    const unidad = await crearUnidadHU021();
    const venta = await crearVenta(unidad, { codlea: Number(codlea), clave: claveNueva() });
    assert.equal(venta.codven !== undefined, true);
    await assert.rejects(cambiarEtapaHU017(codlea, 'En seguimiento', 'Cambio manual', 2), error('PT733'));
    const estado = await propietario(() => escalar<{ etapa: string; ventas: number; historial: number }>(
      `SELECT pg_catalog.jsonb_build_object('etapa',l.estlea,
        'ventas',(SELECT count(*)::int FROM public.venta WHERE codlea=l.codlea AND estven IS DISTINCT FROM 'Cancelada'),
        'historial',(SELECT count(*)::int FROM public.historialetapalead WHERE codlea=l.codlea AND origen='Venta')) r
       FROM public.lead l WHERE l.codlea=$1`, [codlea]));
    assert.deepEqual(estado, { etapa: 'Convertido', ventas: 1, historial: 1 });
  });

  await t.test('HU-017 CP-017-03/04/08/09: venta sin lead, vínculo explícito, permiso vigente y replay idempotente', async () => {
    await login(3);
    const unidadSinLead = await crearUnidadHU021();
    const sinLead = await crearVenta(unidadSinLead, { clave: claveNueva() });
    assert.equal(sinLead.lead, null);
    const codlea = await crearLeadHU017(3);
    const codleaOtro = await crearLeadHU017(3);
    const unidad = await crearUnidadHU021();
    const clave = claveNueva();
    const opciones = { codlea: Number(codlea), clave };
    const creada = await crearVenta(unidad, opciones);
    assert.deepEqual(creada.lead, { codlea, etapa: 'Convertido' });
    const replay = await crearVenta(unidad, opciones);
    assert.deepEqual([replay.codven, replay.reutilizada, replay.lead], [creada.codven, true, creada.lead]);
    await assert.rejects(crearVenta(unidad, { codlea: Number(codleaOtro), clave }), error('PT611'));
    const persistido = await propietario(() => escalar<{ codlea: string; etapa: string; versiones: number; eventos: number; pagos: number }>(
      `SELECT pg_catalog.jsonb_build_object('codlea',v.codlea::text,'etapa',l.estlea,'versiones',l.versionetlea,
        'eventos',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codven=v.codven),
        'pagos',(SELECT count(*)::int FROM public.pagoventa p WHERE p.codven=v.codven)) r
       FROM public.venta v JOIN public.lead l ON l.codlea=v.codlea WHERE v.codven=$1`, [creada.codven]));
    assert.deepEqual(persistido, { codlea, etapa: 'Convertido', versiones: 2, eventos: 1, pagos: 0 });
    const fichaUnidad = await escalar<{ lead: { codlea: string; etapa: string } }>(
      'SELECT public.hu006_venta_de_unidad($1) r', [unidad]);
    assert.deepEqual(fichaUnidad.lead, { codlea, etapa: 'Convertido' });
    const listado = await escalar<{ items: Array<{ codven: string; lead: { codlea: string; etapa: string } | null }> }>(
      'SELECT public.hu006_listar_ventas(NULL,100,0) r');
    assert.deepEqual(listado.items.find(item => item.codven === creada.codven)?.lead,
      { codlea, etapa: 'Convertido' });
    await propietario(() => db.query('UPDATE public.lead SET codusu=4 WHERE codlea=$1', [codlea]));
    await login(3);
    await assert.rejects(crearVenta(unidad, opciones), error('42501'));

    const leadAjeno = await crearLeadHU017(4);
    const unidadAjena = await crearUnidadHU021();
    await assert.rejects(crearVenta(unidadAjena, { codlea: Number(leadAjeno), clave: claveNueva() }), error('42501'));
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.venta WHERE coduni=$1', [unidadAjena])), 0);

    const leadGerente = await crearLeadHU017(4);
    const unidadGerente = await crearUnidadHU021();
    await login(1);
    const ventaGerente = await crearVenta(unidadGerente, { codlea: Number(leadGerente), clave: claveNueva() });
    assert.equal(ventaGerente.lead?.codlea, leadGerente);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT codusu r FROM public.lead WHERE codlea=$1', [leadGerente])), 4,
    'gerencia vincula la venta, pero no reasigna el lead');

    const leadAdmin = await crearLeadHU017(4);
    const unidadAdmin = await crearUnidadHU021();
    await login(2);
    const ventaAdmin = await crearVenta(unidadAdmin, { codlea: Number(leadAdmin), clave: claveNueva() });
    assert.equal(ventaAdmin.lead?.codlea, leadAdmin);
  });

  await t.test('HU-017: comprador del lead debe coincidir; codcli NULL sigue sin asociación automática', async () => {
    await login(3);
    const leadCoincidente = await crearLeadHU017(3, 'Nuevo', 1, 1);
    const unidadCoincidente = await crearUnidadHU021();
    const ventaCoincidente = await crearVenta(unidadCoincidente, {
      codcli: 1, codlea: Number(leadCoincidente), clave: claveNueva()
    });
    assert.equal(ventaCoincidente.codcli, '1');
    assert.deepEqual(ventaCoincidente.lead, { codlea: leadCoincidente, etapa: 'Convertido' });

    const leadIncompatible = await crearLeadHU017(3, 'Nuevo', 1, 1);
    const unidadIncompatible = await crearUnidadHU021();
    const opcionesIncompatibles = { codcli: 2, codlea: Number(leadIncompatible), clave: claveNueva(),
      pagos: [{ monto: 100, fecha: '2026-12-04', medioPago: 'Efectivo', referencia: null,
        rutaEvidencia: null, observacion: 'Pago de prueba', ingresoConfirmado: true, codusuConfirmador: null }] };

    await login(3);
    await assert.rejects(crearVenta(unidadIncompatible, opcionesIncompatibles), error('PT627'));
    await login(1);
    await assert.rejects(crearVentaHttp(unidadIncompatible, opcionesIncompatibles), e => {
      const errorSQL = e as ErrorSQL;
      const mensaje = jsonError(errorSQL.message);
      const detalle = jsonError(errorSQL.detail);
      return errorSQL.code === 'PGRST' && mensaje?.code === 'PT627'
        && mensaje.message === 'El lead seleccionado está vinculado a otro comprador'
        && detalle?.status === 409;
    });
    await login(2);
    await assert.rejects(crearVenta(unidadIncompatible, opcionesIncompatibles), error('PT627'));

    const resultado = await propietario(() => escalar<{ ventas: number; pagos: number; eventos: number;
      etapa: string; version: number; unidad: string; codcli: string }>(
      `SELECT pg_catalog.jsonb_build_object(
        'ventas',(SELECT count(*)::int FROM public.venta WHERE coduni=$1),
        'pagos',(SELECT count(*)::int FROM public.pagoventa p JOIN public.venta v ON v.codven=p.codven WHERE v.coduni=$1),
        'eventos',(SELECT count(*)::int FROM public.historialetapalead WHERE codlea=$2),
        'etapa',(SELECT estlea FROM public.lead WHERE codlea=$2),
        'version',(SELECT versionetlea FROM public.lead WHERE codlea=$2),
        'unidad',(SELECT estcomuni FROM public.unidad WHERE coduni=$1),
        'codcli',(SELECT codcli::text FROM public.lead WHERE codlea=$2)) r`, [unidadIncompatible, leadIncompatible]));
    assert.deepEqual(resultado, { ventas: 0, pagos: 0, eventos: 0, etapa: 'Nuevo', version: 1,
      unidad: 'Disponible', codcli: '1' });

    const leadSinComprador = await crearLeadHU017(3);
    const unidadSinComprador = await crearUnidadHU021();
    const ventaSinComprador = await crearVenta(unidadSinComprador, {
      codcli: 1, codlea: Number(leadSinComprador), clave: claveNueva()
    });
    assert.deepEqual(ventaSinComprador.lead, { codlea: leadSinComprador, etapa: 'Convertido' });
    assert.equal(await propietario(() => escalar<string | null>(
      'SELECT codcli::text r FROM public.lead WHERE codlea=$1', [leadSinComprador])), null,
    'HU-017 no inventa ni escribe la asociación del comprador en el lead');
  });

  await t.test('HU-017: constraint de historial relaciona Manual sin venta y los demás orígenes con venta', async () => {
    await login(3);
    const codlea = await crearLeadHU017(3);
    const unidad = await crearUnidadHU021();
    const venta = await crearVenta(unidad, { codlea: Number(codlea), clave: claveNueva() });
    const insertar = (origen: string, codven: string | null, motivo: string) => propietario(() => db.query(
      `INSERT INTO public.historialetapalead(codlea,estant,estnue,motivo,codusu,origen,codven)
       VALUES ($1,'Nuevo','Cerrado',$2,3,$3,$4)`, [codlea, motivo, origen, codven]));

    await assert.rejects(insertar('Manual', venta.codven, 'Manual con operación'), error('23514'));
    await assert.rejects(insertar('Venta', null, 'Venta sin operación'), error('23514'));
    await assert.rejects(insertar('Cancelacion', null, 'Cancelación sin operación'), error('23514'));
    await assert.rejects(insertar('Correccion', null, 'Corrección sin operación'), error('23514'));

    await propietario(async () => {
      await db.exec('BEGIN');
      try {
        for (const [origen, codven] of [['Manual', null], ['Venta', venta.codven],
          ['Cancelacion', venta.codven], ['Correccion', venta.codven]] as const) {
          await db.query(`INSERT INTO public.historialetapalead(codlea,estant,estnue,motivo,codusu,origen,codven)
            VALUES ($1,'Nuevo','Cerrado','Fixture constraint HU-017',3,$2,$3)`, [codlea, origen, codven]);
        }
        assert.equal(await escalar<number>(`SELECT count(*)::int r FROM public.historialetapalead
          WHERE codlea=$1 AND motivo='Fixture constraint HU-017'`, [codlea]), 4);
      } finally {
        await db.exec('ROLLBACK');
      }
    });
  });

  await t.test('HU-017 CP-017-05: fallo al registrar historial revierte venta, pagos, vínculo, lead y unidad', async () => {
    const codlea = await crearLeadHU017(3);
    const unidad = await crearUnidadHU021();
    await propietario(() => db.exec(`
      CREATE FUNCTION public.hu017_test_fallar_historial_venta() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.origen='Venta' THEN RAISE EXCEPTION USING ERRCODE='PT604', MESSAGE='fallo inyectado'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER hu017_test_fallar_historial_venta BEFORE INSERT ON public.historialetapalead
      FOR EACH ROW EXECUTE FUNCTION public.hu017_test_fallar_historial_venta();`));
    await login(3);
    await assert.rejects(crearVenta(unidad, {
      codlea: Number(codlea), clave: claveNueva(), pagos: [{ monto: 100, fecha: '2026-12-04',
        medioPago: 'Efectivo', referencia: null, rutaEvidencia: null, observacion: 'Pago de prueba',
        ingresoConfirmado: true, codusuConfirmador: null }]
    }), error('PT604'));
    await propietario(async () => {
      await db.exec('DROP TRIGGER hu017_test_fallar_historial_venta ON public.historialetapalead; DROP FUNCTION public.hu017_test_fallar_historial_venta()');
    });
    const estado = await propietario(() => escalar<{ ventas: number; pagos: number; eventos: number; etapa: string; unidad: string }>(
      `SELECT pg_catalog.jsonb_build_object(
        'ventas',(SELECT count(*)::int FROM public.venta WHERE coduni=$1),
        'pagos',(SELECT count(*)::int FROM public.pagoventa p JOIN public.venta v ON v.codven=p.codven WHERE v.coduni=$1),
        'eventos',(SELECT count(*)::int FROM public.historialetapalead WHERE codlea=$2),
        'etapa',(SELECT estlea FROM public.lead WHERE codlea=$2),
        'unidad',(SELECT estcomuni FROM public.unidad WHERE coduni=$1)) r`, [unidad, codlea]));
    assert.deepEqual(estado, { ventas: 0, pagos: 0, eventos: 0, etapa: 'Nuevo', unidad: 'Disponible' });
  });

  await t.test('HU-017 CP-017-16: ventas antiguas siguen accesibles sin vínculo ni backfill', async () => {
    const legado = await propietario(() => escalar<{ sin_vinculo: number; visible: number }>(
      `SELECT pg_catalog.jsonb_build_object('sin_vinculo',count(*) FILTER (WHERE codlea IS NULL)::int,
        'visible',pg_catalog.jsonb_array_length((public.hu006_listar_ventas(NULL,100,0))->'items')) r
       FROM public.venta`));
    assert.ok(legado.sin_vinculo > 0);
    assert.ok(legado.visible > 0);
  });

  await t.test('HU-017 CP-017-17 backend: color catálogo del modelo, Por definir e histórico libre', async () => {
    const codlea = await crearLeadHU017(3);
    const codleaLegado = await propietario(() => escalar<string>(
      "SELECT codlea::text r FROM public.lead WHERE nomlea='Lead legado HU-017'"));
    await login(3);
    const color = await guardarColorHU017(codlea, coloresHU017.primero);
    assert.deepEqual([color.codcmo, color.color, color.estadoColor], [coloresHU017.primero, 'Naranja HU017', 'Catalogado']);
    const preferencia = await propietario(() => escalar<{ codcmo: string; texto: string | null }>(
      "SELECT pg_catalog.jsonb_build_object('codcmo',codcmo::text,'texto',collea) r FROM public.lead WHERE codlea=$1", [codlea]));
    assert.deepEqual(preferencia, { codcmo: coloresHU017.primero, texto: null });
    await assert.rejects(guardarColorHU017(codlea, coloresHU017.otroModelo), error('PT735'));
    await assert.rejects(guardarColorHU017(codlea, coloresHU017.inactivo), error('PT735'));
    const definido = await guardarColorHU017(codlea, null, true);
    assert.deepEqual([definido.codcmo, definido.color, definido.estadoColor], [null, 'Por definir', 'Por definir']);
    const historico = (await db.query<{ data: Array<{ codlea: string; collea: string; colorPreferencia: { estado: string } }> }>(
      'SELECT public.seguimiento_listar() data')).rows[0]!.data.find(item => item.codlea === codleaLegado);
    assert.deepEqual([historico?.collea, historico?.colorPreferencia.estado], ['Azul petróleo', 'Historico']);
    await login(4);
    await assert.rejects(guardarColorHU017(codlea, coloresHU017.primero), error('PT731'));
  });

  await t.test('HU-017 las RPC de etapa/color y la tabla de historial no son accesibles por anon', async () => {
    for (const firma of [
      'public.hu017_cambiar_etapa(bigint,text,text,integer)',
      'public.hu017_guardar_color_lead(bigint,bigint,boolean)'
    ]) {
      assert.equal((await db.query<{ permitido: boolean }>(
        "SELECT has_function_privilege('anon',$1,'EXECUTE') permitido", [firma])).rows[0]!.permitido, false, firma);
      assert.equal((await db.query<{ permitido: boolean }>(
        "SELECT has_function_privilege('authenticated',$1,'EXECUTE') permitido", [firma])).rows[0]!.permitido, true, firma);
    }
    assert.equal((await db.query<{ permitido: boolean }>(
      "SELECT has_table_privilege('anon','public.historialetapalead','SELECT') permitido")).rows[0]!.permitido, false);
  });

  await t.test('HU-021 PostgREST: las RPC públicas adaptan PT sin exponer implementaciones internas', async () => {
    const nombres = [
      'hu021_cancelar_separacion', 'hu021_cancelar_venta',
      'hu021_consultar_cancelacion_separacion', 'hu021_consultar_cancelacion_venta',
      'hu021_registrar_retorno'
    ];
    const funciones = await propietario(async () => (await db.query<{ proname: string; prosrc: string }>(
      `SELECT p.proname,p.prosrc FROM pg_catalog.pg_proc p
       JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
       WHERE n.nspname='public' AND p.proname IN (${nombres.map(n => `'${n}'`).join(',')})`
    )).rows);
    assert.equal(funciones.length, nombres.length);
    for (const funcion of funciones) {
      assert.match(funcion.prosrc,
        funcion.proname === 'hu021_cancelar_venta'
          ? /hu021_cancelar_venta_hu017_negocio\s*\(/
          : new RegExp(`${funcion.proname}_negocio\\s*\\(`), funcion.proname);
      assert.doesNotMatch(funcion.prosrc,
        /RAISE\s+EXCEPTION\s+USING\s+ERRCODE\s*=\s*'PT\d{3}'|RAISE\s+SQLSTATE\s+'PT\d{3}'/i,
        `${funcion.proname} no debe devolver un SQLSTATE PT directamente`);
    }
    await login(1);
    await assert.rejects(db.query('SELECT public.hu021_cancelar_venta_negocio(1,NULL,NULL,NULL)'), error('42501'),
      'authenticated no puede invocar la implementación interna');
    await assert.rejects(propietario(() => db.query(
      "SELECT public.hu021_lanzar_error_http('PT699','mensaje interno no exponer')"
    )), errorHttp('PT699', 500, 'Error interno al procesar una operación HU-021'),
    'un PT no catalogado conserva su código pero lleva status 500 y mensaje genérico');
    await assert.rejects(propietario(() => db.query(
      "SELECT public.hu021_lanzar_error_http('PT657','compromiso vigente')"
    )), errorHttp('PT657', 409), 'el mapper reserva PT657 como conflicto aunque la RPC vigente no lo emita');
  });

  await t.test('HU-021 PostgreSQL: códigos iniciales y consultas conservan HTTP estándar', async () => {
    await login(1);
    await assert.rejects(escalar('SELECT public.hu021_cancelar_separacion(0,\'motivo\',NULL,$1::uuid) r', [claveNueva()]),
      errorHttp('PT650', 400));
    await assert.rejects(cancelarSeparacion('999999', 'No existe', 'Observación válida'), errorHttp('PT651', 404));
    await assert.rejects(escalar('SELECT public.hu021_cancelar_venta(999999,$1,NULL,$2::uuid) r',
      ['x'.repeat(251), claveNueva()]), errorHttp('PT655', 422));
    await assert.rejects(escalar('SELECT public.hu021_consultar_cancelacion_venta(0) r'), errorHttp('PT650', 400));
    await assert.rejects(escalar('SELECT public.hu021_consultar_cancelacion_venta(999999) r'), errorHttp('PT651', 404));
  });

  await t.test('HU-006 concilia snapshots históricos usando el importe antiguo como base', async () => {
    await login(1);
    const casos = [
      { venta: ventasHistoricas.porDefinir, esperados: [18335, 0, 0, 18335, 0, 18335] },
      { venta: ventasHistoricas.sinTecho, esperados: [18335, 0, 0, 18335, 0, 18335] },
      { venta: ventasHistoricas.lona, esperados: [18335, 200, 200, 18535, 0, 18535] },
      { venta: ventasHistoricas.fibra, esperados: [18335, 1700, 1700, 20035, 100, 19935] }
    ] as const;
    for (const { venta, esperados } of casos) {
      const snapshot = await propietario(() => escalar<{
        precioBaseAcordado: number; adicionalTechoReferencial: number;
        adicionalTechoAcordado: number; importe: number;
      }>(`SELECT jsonb_build_object('precioBaseAcordado',prebaseven,
        'adicionalTechoReferencial',adicionalrefven,'adicionalTechoAcordado',adicionalacordadoven,
        'importe',impven) r FROM public.venta WHERE codven=$1`, [venta.codven]));
      assert.deepEqual([snapshot.precioBaseAcordado, snapshot.adicionalTechoReferencial,
        snapshot.adicionalTechoAcordado, snapshot.importe], esperados.slice(0, 4));

      const proyeccion = await propietario(() => escalar<{ importe: number; totalRecibido: number; saldo: number }>(
        'SELECT public.hu006_proyectar_venta($1) r', [venta.codven]));
      assert.deepEqual([proyeccion.importe, proyeccion.totalRecibido, proyeccion.saldo],
        [esperados[3], esperados[4], esperados[5]]);
    }
    const adelantoConservado = await propietario(() => escalar<{ codsep: string; monto: number; estado: string }>(
      `SELECT jsonb_build_object('codsep',v.codsep::text,'monto',s.monadesep,'estado',s.estsep) r
      FROM public.venta v JOIN public.separacion s USING(codsep) WHERE v.codven=$1`, [ventasHistoricas.fibra.codven]));
    assert.deepEqual(adelantoConservado, { codsep: separacionHistoricaFibra,
      monto: 100, estado: 'Convertida' });
  });

  await t.test('Venta directa crea venta y no exige pagos para Crédito ni Contado', async () => {
    await login(3);
    const credit = await crearVenta(codunis[0]!, { clave: claveNueva() });
    assert.equal(credit.codsep, null);
    assert.equal(credit.estado, 'Registrada');
    assert.equal(credit.modalidad, 'Crédito');
    assert.equal(credit.saldo, 10000);
    assert.equal(credit.techo.decision, 'Por definir');
    const cashSale = await crearVenta(codunis[1]!, { modalidad: 'Contado', clave: claveNueva() });
    assert.equal(cashSale.modalidad, 'Contado');
    assert.equal(cashSale.saldo, 10000, 'no se impone una regla de saldo cero para Contado');
  });

  await t.test('Venta convierte una separación del mismo comprador y no duplica el adelanto', async () => {
    const unidad = codunis[2]!;
    const lona = Number(tipos);
    await login(1);
    const codubi = await propietario(() => escalar<string>("SELECT codubi::text r FROM public.ubicacion WHERE nomubi='Comas HU006'"));
    await propietario(async () => {
      await db.query('UPDATE unidad SET codubi=$1,codtte=$2,codpro=1,dettecuni=$3 WHERE coduni=$4',
        [codubi, lona, 'Configuración previa a conversión', unidad]);
      await db.query("UPDATE preparacionunidad SET estarmado='Terminado',esttecho='En proceso' WHERE coduni=$1", [unidad]);
      await db.query("INSERT INTO movimientoubicacion(coduni,codubiori,codubides,codusu,estmub) VALUES ($1,2,$2,1,'En transito')", [unidad, codubi]);
    });
    await login(3);
    const codsep = await crearSeparacion(unidad, 1, 'Sin techo');
    const antes = await propietario(() => escalar<{ fisica: unknown; preparacion: unknown; movimiento: unknown }>(
      `SELECT jsonb_build_object(
        'fisica',jsonb_build_object('codubi',u.codubi::text,'codtte',u.codtte::text,'codpro',u.codpro::text,'detalle',u.dettecuni),
        'preparacion',(SELECT pg_catalog.to_jsonb(p)-'coduni' FROM public.preparacionunidad p WHERE p.coduni=u.coduni),
        'movimiento',(SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m)-'coduni' ORDER BY m.codmub)
          FROM public.movimientoubicacion m WHERE m.coduni=u.coduni)) r
      FROM public.unidad u WHERE u.coduni=$1`, [unidad]));
    const r = await crearVenta(unidad, { pagos: [
      { monto: 300, fecha: '2026-11-09', medioPago: 'Efectivo', referencia: null,
        rutaEvidencia: null, observacion: 'Caja', ingresoConfirmado: true, codusuConfirmador: null }
    ], techo: null, clave: claveNueva() });
    assert.equal(r.codsep, codsep);
    assert.equal(r.totalRecibido, 500);
    assert.equal(r.saldo, 9500);
    assert.equal(r.pagos.length, 1);
    const despues = await propietario(() => escalar<{ fisica: unknown; preparacion: unknown; movimiento: unknown;
      unidad: string; separacion: string; comprador: string; montoAdelanto: number; decisionSep: string; decisionVenta: string;
      venta: string; pagos: number }>(
      `SELECT jsonb_build_object(
        'fisica',jsonb_build_object('codubi',u.codubi::text,'codtte',u.codtte::text,'codpro',u.codpro::text,'detalle',u.dettecuni),
        'preparacion',(SELECT pg_catalog.to_jsonb(p)-'coduni' FROM public.preparacionunidad p WHERE p.coduni=u.coduni),
        'movimiento',(SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(m)-'coduni' ORDER BY m.codmub)
          FROM public.movimientoubicacion m WHERE m.coduni=u.coduni),
        'unidad',u.estcomuni,'separacion',s.estsep,'comprador',s.codcli::text,'montoAdelanto',s.monadesep,
        'decisionSep',s.dectechosep,'decisionVenta',v.dectechoven,'venta',v.estven,
        'pagos',(SELECT count(*)::int FROM pagoventa p WHERE p.codven=v.codven)) r
      FROM venta v JOIN unidad u ON u.coduni=v.coduni JOIN separacion s ON s.codsep=v.codsep WHERE s.codsep=$1`, [codsep]));
    assert.deepEqual({ fisica: despues.fisica, preparacion: despues.preparacion, movimiento: despues.movimiento }, antes);
    assert.deepEqual({ unidad: despues.unidad, separacion: despues.separacion, comprador: despues.comprador,
      montoAdelanto: despues.montoAdelanto, decisionSep: despues.decisionSep, decisionVenta: despues.decisionVenta,
      venta: despues.venta, pagos: despues.pagos }, {
      unidad: 'Vendida', separacion: 'Convertida', comprador: '1', montoAdelanto: 200,
      decisionSep: 'Sin techo', decisionVenta: 'Sin techo', venta: 'Registrada', pagos: 1
    });
  });

  await t.test('Separación de otro comprador rechaza sin cambiar separación ni unidad', async () => {
    const unidad = codunis[3]!;
    await login(3);
    const codsep = await crearSeparacion(unidad, 1);
    await assert.rejects(crearVenta(unidad, { codcli: 2, clave: claveNueva() }), error('PT605'));
    const estado = await propietario(() => escalar<{ estcomuni: string; estsep: string; codcli: string }>(
      'SELECT jsonb_build_object(\'estcomuni\',u.estcomuni,\'estsep\',s.estsep,\'codcli\',s.codcli::text) r FROM unidad u JOIN separacion s ON s.coduni=u.coduni WHERE s.codsep=$1', [codsep]));
    assert.deepEqual(estado, { estcomuni: 'Separada', estsep: 'Activa', codcli: '1' });
  });

  await t.test('Transferencia valida gerente, referencia y evidencia; pago y adelanto se suman una sola vez', async () => {
    const unidad = codunis[4]!;
    const ruta = `ventas/${unidad}/transferencia.pdf`;
    await asegurarEvidenciaVenta(unidad, ruta);
    await login(3);
    const r = await crearVenta(unidad, { pagos: [{ monto: 250, fecha: '2026-11-09',
      medioPago: 'Transferencia', referencia: 'OP-HU006-01', rutaEvidencia: ruta,
      observacion: 'Confirmada por llamada', ingresoConfirmado: true, codusuConfirmador: 1 }], clave: claveNueva() });
    assert.equal(r.totalRecibido, 250);
    assert.equal(r.pagos[0]!.confirmadoPor, '1');
    assert.equal(r.pagos[0]!.rutaEvidencia, ruta);
    assert.equal(r.saldo, 9750);
  });

  await t.test('Transferencia sin confirmación, gerente o evidencia se rechaza sin escritura', async () => {
    const sinConfirmacion = codunis[5]!;
    await login(3);
    await assert.rejects(crearVenta(sinConfirmacion, { pagos: [{ monto: 100, fecha: '2026-11-09', medioPago: 'Transferencia',
      referencia: 'OP-1', rutaEvidencia: `ventas/${sinConfirmacion}/a.pdf`, observacion: null,
      ingresoConfirmado: false, codusuConfirmador: 1 }], clave: claveNueva() }), error('PT609'));
    const sinGerente = codunis[6]!;
    await assert.rejects(crearVenta(sinGerente, { pagos: [{ monto: 100, fecha: '2026-11-09', medioPago: 'Transferencia',
      referencia: 'OP-2', rutaEvidencia: `ventas/${sinGerente}/a.pdf`, observacion: null,
      ingresoConfirmado: true, codusuConfirmador: 3 }], clave: claveNueva() }), error('PT617'));
    const sinEvidencia = codunis[7]!;
    await assert.rejects(crearVenta(sinEvidencia, { pagos: [{ monto: 100, fecha: '2026-11-09', medioPago: 'Transferencia',
      referencia: 'OP-3', rutaEvidencia: `ventas/${sinEvidencia}/missing.pdf`, observacion: null,
      ingresoConfirmado: true, codusuConfirmador: 1 }], clave: claveNueva() }), error('PT615'));
    const rollback = await propietario(() => escalar<{ ventas: number; pagos: number; estado: string }>(
      `SELECT jsonb_build_object('ventas',(SELECT count(*)::int FROM venta WHERE coduni=u.coduni),
        'pagos',(SELECT count(*)::int FROM pagoventa p JOIN venta v USING(codven) WHERE v.coduni=u.coduni),
        'estado',u.estcomuni) r FROM unidad u WHERE u.coduni=$1`, [sinEvidencia]));
    assert.deepEqual(rollback, { ventas: 0, pagos: 0, estado: 'Disponible' });
  });

  await t.test('Efectivo registra confirmador autenticado y requiere observación', async () => {
    await login(3);
    const unidad = codunis[8]!;
    const r = await crearVenta(unidad, { pagos: [{ monto: 100, fecha: '2026-11-09', medioPago: 'Efectivo',
      referencia: null, rutaEvidencia: null, observacion: 'Recibido en caja', ingresoConfirmado: true, codusuConfirmador: null }], clave: claveNueva() });
    assert.equal(r.totalRecibido, 100);
    assert.equal(r.pagos[0]!.confirmadoPor, '3');
    await assert.rejects(crearVenta(codunis[9]!, { pagos: [{ monto: 100, fecha: '2026-11-09', medioPago: 'Efectivo',
      referencia: null, rutaEvidencia: null, observacion: null, ingresoConfirmado: true, codusuConfirmador: null }], clave: claveNueva() }), error('PT609'));
  });

  await t.test('Comprobante externo se conserva si existe y permanece nulo si no existe', async () => {
    await login(2);
    const con = await crearVenta(codunis[10]!, { refcomp: 'F001-889', feccomp: '2026-11-09', clave: claveNueva() });
    const sin = await crearVenta(codunis[11]!, { clave: claveNueva() });
    assert.deepEqual(con.comprobanteExterno, { referencia: 'F001-889', fecha: '2026-11-09' });
    assert.equal(sin.comprobanteExterno, null);
    await assert.rejects(crearVenta(codunis[12]!, { refcomp: 'F001-890', feccomp: null, clave: claveNueva() }), error('PT616'));

    await login(3);
    const comprobante = await guardarComprobante(sin.codven, ' F001-001234 ');
    assert.deepEqual(comprobante, { codven: sin.codven,
      comprobanteExterno: { referencia: 'F001-001234', fecha: '2026-11-10' }, guardado: true, reutilizada: false });
    const replay = await guardarComprobante(sin.codven, 'F001-001234');
    assert.equal(replay.reutilizada, true);
    await assert.rejects(guardarComprobante(sin.codven, 'F001-009999'), error('PT618'));
    await assert.rejects(guardarComprobante(sin.codven, 'F001-001234', '2026-11-11'), error('PT618'));
    await assert.rejects(guardarComprobante('999999', 'F001-001234'), error('PT601'));
    await assert.rejects(guardarComprobante(sin.codven, '   '), error('PT600'));
    const persistido = await propietario(() => escalar<{ refcompven: string; feccompven: string; estado: string;
      coduni: string; modalidad: string; importe: number }>(
      `SELECT jsonb_build_object('refcompven',v.refcompven,'feccompven',v.feccompven,
        'estado',v.estven,'coduni',v.coduni::text,'modalidad',v.modcomven,'importe',v.impven) r
      FROM venta v WHERE v.codven=$1`, [sin.codven]));
    assert.deepEqual(persistido, { refcompven: 'F001-001234', feccompven: '2026-11-10',
      estado: 'Registrada', coduni: codunis[11], modalidad: 'Crédito', importe: 10000 });
    assert.equal((await guardarComprobante(con.codven, 'F001-889', '2026-11-09')).reutilizada, true);
    await assert.rejects(guardarComprobante(con.codven, 'F001-otro'), error('PT618'));
  });

  await t.test('HU-006 catálogo referencial: guarda snapshot separado del adicional acordado', async () => {
    await login(3);
    assert.deepEqual(Object.fromEntries(Object.entries(tiposCanonicos).map(([nombre, tipo]) => [nombre, tipo.adicionalref])), {
      'Sin techo': 0,
      'Lona': 200,
      'Techo clásico de fibra': 1700,
      'Fibra clásica equipada': 3200,
      'Techo de fibra deportiva': 4000
    });
    const nombres = ['Lona', 'Techo clásico de fibra', 'Fibra clásica equipada', 'Techo de fibra deportiva'];
    for (const [indice, nombre] of nombres.entries()) {
      const tipo = tiposCanonicos[nombre]!;
      const r = await crearVenta(codunis[25 + indice]!, {
        techo: { decision: 'Con techo', codtte: Number(tipo.codtte) },
        adicional: tipo.adicionalref,
        clave: claveNueva()
      });
      assert.equal(r.precioBaseAcordado, 10000);
      assert.equal(r.adicionalTechoReferencial, tipo.adicionalref);
      assert.equal(r.adicionalTechoAcordado, tipo.adicionalref);
      assert.equal(r.importe, 10000 + tipo.adicionalref);
    }
    const acordadoDistinto = await crearVenta(codunis[29]!, {
      techo: { decision: 'Con techo', codtte: Number(tiposCanonicos.Lona!.codtte) },
      adicional: 175,
      clave: claveNueva()
    });
    assert.equal(acordadoDistinto.adicionalTechoReferencial, 200);
    assert.equal(acordadoDistinto.adicionalTechoAcordado, 175);
    assert.equal(acordadoDistinto.importe, 10175);
    const sinTecho = await crearVenta(codunis[30]!, {
      techo: { decision: 'Sin techo' }, clave: claveNueva()
    });
    assert.equal(sinTecho.adicionalTechoReferencial, 0);
    assert.equal(sinTecho.adicionalTechoAcordado, 0);
    assert.equal(sinTecho.importe, 10000);
    const pendiente = await crearVenta(codunis[31]!, {
      techo: { decision: 'Por definir' }, clave: claveNueva()
    });
    assert.deepEqual([pendiente.adicionalTechoReferencial, pendiente.adicionalTechoAcordado, pendiente.importe], [0, 0, 10000]);
    await propietario(() => db.query('UPDATE public.modelo SET premod=11699 WHERE codmod=1'));
    const totalSobre130Porciento = await crearVenta(codunis[35]!, {
      techo: { decision: 'Con techo', codtte: Number(tiposCanonicos['Techo de fibra deportiva']!.codtte) },
      adicional: 4000,
      clave: claveNueva()
    });
    assert.equal(totalSobre130Porciento.precioBaseAcordado, 11699);
    assert.equal(totalSobre130Porciento.importe, 15699);
    await propietario(() => db.query('UPDATE public.modelo SET premod=10000 WHERE codmod=1'));
  });

  await t.test('HU-006 RPC de consulta devuelve ventas persistidas y busca por motor/comprobante', async () => {
    await login(2);
    const motorBuscado = await propietario(() => escalar<string>(
      'SELECT nummotuni r FROM public.unidad WHERE coduni=$1', [codunis[25]]));
    const chasisBuscado = await propietario(() => escalar<string>(
      'SELECT chauni r FROM public.unidad WHERE coduni=$1', [codunis[25]]));
    const porMotor = await escalar<{ items: Array<{
      unidad: { motor: string; chasis: string }; comprador: { nombre: string; celular: string | null };
      precioBaseAcordado: number; adicionalTechoReferencial: number; adicionalTechoAcordado: number;
      total: number; totalRecibido: number; saldo: number; estado: string;
    }>; total: number; limite: number; offset: number }>(
      'SELECT public.hu006_listar_ventas($1,10,0) r', [motorBuscado]);
    assert.deepEqual([porMotor.total, porMotor.limite, porMotor.offset], [1, 10, 0]);
    assert.deepEqual([porMotor.items[0]!.unidad.motor, porMotor.items[0]!.unidad.chasis,
      porMotor.items[0]!.comprador.nombre, porMotor.items[0]!.precioBaseAcordado,
      porMotor.items[0]!.adicionalTechoReferencial, porMotor.items[0]!.adicionalTechoAcordado,
      porMotor.items[0]!.total, porMotor.items[0]!.totalRecibido, porMotor.items[0]!.saldo,
      porMotor.items[0]!.estado],
    [motorBuscado, chasisBuscado, 'Comprador Uno', 10000, 200, 200, 10200, 0, 10200, 'Registrada']);
    const porComprobante = await escalar<{ items: Array<{ comprobanteExterno: { referencia: string; fecha: string } | null }>; total: number }>(
      "SELECT public.hu006_listar_ventas('F001-001234',10,0) r");
    assert.equal(porComprobante.total, 1);
    assert.deepEqual(porComprobante.items[0]!.comprobanteExterno, { referencia: 'F001-001234', fecha: '2026-11-10' });
    await assert.rejects(escalar("SELECT public.hu006_listar_ventas(NULL,101,0) r"), error('PT622'));
    await login(4);
    await assert.rejects(escalar("SELECT public.hu006_listar_ventas(NULL,50,0) r"), error('42501'));
  });

  await t.test('Importe y techo: permite las decisiones comerciales aunque el techo esté instalado', async () => {
    await login(3);
    const lona = Number(tipos);
    const sin = await crearVenta(codunis[13]!, { techo: { decision: 'Sin techo' }, clave: claveNueva() });
    const con = await crearVenta(codunis[14]!, { techo: { decision: 'Con techo', codtte: lona }, adicional: 200, clave: claveNueva() });
    assert.equal(sin.techo.decision, 'Sin techo');
    assert.equal(con.techo.decision, 'Con techo');
    assert.equal(con.techo.codtte, String(lona));
    await login(1);
    await propietario(async () => {
      await db.query('UPDATE unidad SET codtte=$1 WHERE coduni=$2', [lona, codunis[15]]);
      await db.query("UPDATE preparacionunidad SET esttecho='Instalado' WHERE coduni=$1", [codunis[15]]);
    });
    await login(3);
    const compatible = await crearVenta(codunis[15]!, { techo: { decision: 'Con techo', codtte: lona }, adicional: 200, clave: claveNueva() });
    assert.equal(compatible.techo.decision, 'Con techo');
    await login(1);
    await propietario(async () => {
      await db.query('UPDATE unidad SET codtte=$1 WHERE coduni=$2', [lona, codunis[16]]);
      await db.query("UPDATE preparacionunidad SET esttecho='Instalado' WHERE coduni=$1", [codunis[16]]);
    });
    await login(3);
    const sinTechoConFisicoInstalado = await crearVenta(codunis[16]!, {
      techo: { decision: 'Sin techo' }, clave: claveNueva()
    });
    assert.equal(sinTechoConFisicoInstalado.techo.decision, 'Sin techo');
    await login(1);
    await propietario(async () => {
      await db.query('UPDATE unidad SET codtte=$1 WHERE coduni=$2', [lona, codunis[17]]);
      await db.query("UPDATE preparacionunidad SET esttecho='Instalado' WHERE coduni=$1", [codunis[17]]);
    });
    await login(3);
    const pendienteConTechoInstalado = await crearVenta(codunis[17]!, { techo: { decision: 'Por definir' }, clave: claveNueva() });
    assert.equal(pendienteConTechoInstalado.techo.decision, 'Por definir');
    const incompatible = await propietario(() => escalar<string>(
      "SELECT codtte::text r FROM public.tipotecho WHERE nomtte='Fibra distinta QA'"));
    await login(1);
    await propietario(async () => {
      await db.query('UPDATE unidad SET codtte=$1 WHERE coduni=$2', [lona, codunis[32]]);
      await db.query("UPDATE preparacionunidad SET esttecho='Instalado' WHERE coduni=$1", [codunis[32]]);
    });
    await login(3);
    const otroTipoConFisicoInstalado = await crearVenta(codunis[32]!, {
      techo: { decision: 'Con techo', codtte: Number(incompatible) }, adicional: 1700, clave: claveNueva()
    });
    assert.equal(otroTipoConFisicoInstalado.techo.decision, 'Con techo');
    assert.equal(otroTipoConFisicoInstalado.techo.codtte, incompatible);
    await assert.rejects(crearVenta(codunis[33]!, {
      techo: { decision: 'Con techo', codtte: lona }, adicional: -1, clave: claveNueva()
    }), error('PT620'));
  });

  await t.test('Por definir se resuelve en venta y una elección final distinta es inmutable', async () => {
    await login(3);
    const inicial = await crearVenta(codunis[18]!, { techo: { decision: 'Por definir' }, clave: claveNueva() });
    const guardado = await guardarTechoVenta(inicial.codven, 'Sin techo', null);
    assert.equal(guardado.decision, 'Sin techo');
    assert.equal(guardado.guardado, true);
    assert.equal(guardado.importe, 10000);
    const repetido = await guardarTechoVenta(inicial.codven, 'Sin techo', null);
    assert.equal(repetido.reutilizada, true);
    await assert.rejects(guardarTechoVenta(inicial.codven, 'Por definir', null), error('PT614'));

    const tipoLona = Number(tipos);
    const conTecho = await crearVenta(codunis[34]!, {
      techo: { decision: 'Por definir' },
      pagos: [{ monto: 500, fecha: '2026-11-09', medioPago: 'Efectivo', referencia: null,
        rutaEvidencia: null, observacion: 'Pago parcial', ingresoConfirmado: true, codusuConfirmador: null }],
      clave: claveNueva()
    });
    const resuelta = await guardarTechoVenta(conTecho.codven, 'Con techo', tipoLona, 175);
    assert.deepEqual([resuelta.decision, resuelta.codtte, resuelta.adicionalTechoReferencial,
      resuelta.adicionalTechoAcordado, resuelta.importe, resuelta.totalRecibido, resuelta.saldo],
    ['Con techo', String(tipoLona), 200, 175, 10175, 500, 9675]);
    const replay = await guardarTechoVenta(conTecho.codven, 'Con techo', tipoLona, 175);
    assert.equal(replay.reutilizada, true);
    await assert.rejects(guardarTechoVenta(conTecho.codven, 'Con techo', tipoLona, 176), error('PT614'));
    const pagos = await propietario(() => escalar<number>('SELECT count(*)::int r FROM pagoventa WHERE codven=$1', [conTecho.codven]));
    assert.equal(pagos, 1, 'resolver el techo conserva el pago existente sin duplicarlo');

    const sobrepago = await crearVenta(codunis[33]!, { techo: { decision: 'Por definir' }, clave: claveNueva() });
    const rutaSobrepago = `ventas/${codunis[33]}/sobrepago-hu006.pdf`;
    await asegurarEvidenciaVenta(codunis[33]!, rutaSobrepago);
    await propietario(() => db.query(`INSERT INTO public.pagoventa(
      codven,nropagven,codusuautorpag,montopagven,fecpagven,metpagven,refpagven,rutavoucherven,obspagven,
      ingconfpag,codusuconfpag,fecconfpag
    ) VALUES ($1,1,3,10001,'2026-11-09','Transferencia','REF-SOBREPAGO',$2,'Pago histórico de control',true,1,CURRENT_TIMESTAMP)`,
      [sobrepago.codven, rutaSobrepago]));
    await assert.rejects(guardarTechoVenta(sobrepago.codven, 'Sin techo', null), error('PT621'));
    const techoTrasRechazo = await propietario(() => escalar<{ decision: string; total: number }>(
      `SELECT jsonb_build_object('decision',dectechoven,'total',impven) r FROM public.venta WHERE codven=$1`, [sobrepago.codven]));
    assert.deepEqual(techoTrasRechazo, { decision: 'Por definir', total: 10000 });
  });

  await t.test('HU-006 resolución de techo conserva el adelanto de una separación convertida', async () => {
    await login(3);
    const codsep = await crearSeparacion(codunis[36]!, 1, 'Por definir');
    const venta = await crearVenta(codunis[36]!, { techo: null, clave: claveNueva() });
    assert.equal(venta.codsep, codsep);
    assert.equal(venta.totalRecibido, 200);
    assert.equal(venta.importe, 10000);
    const resuelta = await guardarTechoVenta(venta.codven, 'Con techo', Number(tipos), 175);
    assert.deepEqual([resuelta.importe, resuelta.totalRecibido, resuelta.saldo], [10175, 200, 9975]);
    assert.equal(Number(await propietario(() => escalar<string>(
      "SELECT monadesep::text r FROM public.separacion WHERE codsep=$1", [codsep]))), 200);
    assert.equal(await propietario(() => escalar<string>(
      "SELECT estsep r FROM public.separacion WHERE codsep=$1", [codsep])), 'Convertida');
  });

  await t.test('La conversión de separación Con techo hereda el tipo y requiere adicionalTechoAcordado', async () => {
    const unidad = codunis[41]!;
    const codtte = Number(tipos);
    await login(3);
    const codsep = await crearSeparacion(unidad, 1, 'Con techo', codtte);
    const venta = await crearVenta(unidad, { techo: null, adicional: 175, clave: claveNueva() });
    assert.equal(venta.codsep, codsep);
    assert.deepEqual([venta.techo.decision, venta.techo.codtte, venta.precioBaseAcordado,
      venta.adicionalTechoReferencial, venta.adicionalTechoAcordado, venta.importe,
      venta.totalRecibido, venta.saldo],
    ['Con techo', String(codtte), 10000, 200, 175, 10175, 200, 9975]);
    const persistido = await propietario(() => escalar<{ decision: string; codtte: string;
      adicionalAcordado: number; separacion: string }>(
      `SELECT jsonb_build_object('decision',v.dectechoven,'codtte',v.codtteven::text,
        'adicionalAcordado',v.adicionalacordadoven,'separacion',s.estsep) r
      FROM public.venta v JOIN public.separacion s USING(codsep) WHERE v.codven=$1`, [venta.codven]));
    assert.deepEqual(persistido, { decision: 'Con techo', codtte: String(codtte),
      adicionalAcordado: 175, separacion: 'Convertida' });
  });

  await t.test('Idempotencia replay no duplica venta ni pagos; payload distinto devuelve conflicto', async () => {
    await login(3);
    const unidad = codunis[19]!;
    const clave = claveNueva();
    const opts = { adicional: 200, techo: { decision: 'Con techo', codtte: Number(tipos) },
      pagos: [{ monto: 100, fecha: '2026-11-09', medioPago: 'Efectivo', referencia: null,
        rutaEvidencia: null, observacion: 'Caja', ingresoConfirmado: true, codusuConfirmador: null }], clave };
    const primera = await crearVenta(unidad, opts);
    const replay = await crearVenta(unidad, opts);
    assert.equal(replay.codven, primera.codven);
    assert.equal(replay.reutilizada, true);
    assert.deepEqual([primera.adicionalTechoAcordado, replay.adicionalTechoAcordado, replay.importe], [200, 200, 10200]);
    assert.equal(await propietario(() => escalar<number>('SELECT count(*)::int r FROM venta WHERE coduni=$1', [unidad])), 1);
    assert.equal(await propietario(() => escalar<number>('SELECT count(*)::int r FROM pagoventa WHERE codven=$1', [primera.codven])), 1);
    await assert.rejects(crearVenta(unidad, { ...opts, adicional: 201 }), error('PT611'));
    await assert.rejects(crearVenta(unidad, { ...opts, pagos: [{ ...opts.pagos[0], monto: 101 }] }), error('PT611'));
  });

  await t.test('Pago que excede el importe y operación fallida no dejan venta ni cambian la unidad', async () => {
    await login(3);
    const unidad = codunis[20]!;
    await assert.rejects(crearVenta(unidad, { pagos: [{ monto: 10001, fecha: '2026-11-09',
      medioPago: 'Efectivo', referencia: null, rutaEvidencia: null, observacion: 'Caja',
      ingresoConfirmado: true, codusuConfirmador: null }], clave: claveNueva() }), error('PT612'));
    const estado = await propietario(() => escalar<{ ventas: number; estado: string }>(
      `SELECT jsonb_build_object('ventas',(SELECT count(*)::int FROM venta WHERE coduni=u.coduni),
        'estado',u.estcomuni) r FROM unidad u WHERE u.coduni=$1`, [unidad]));
    assert.deepEqual(estado, { ventas: 0, estado: 'Disponible' });
  });

  await t.test('Vender en Ancón y tránsito conserva ubicación, movimiento, preparación y techo', async () => {
    const unidad = codunis[21]!;
    const codubiAncon = await propietario(() => escalar<string>(
      "SELECT codubi::text r FROM ubicacion WHERE nomubi='Ancón HU006'"));
    const lona = Number(tipos);
    await login(1);
    await propietario(async () => {
      await db.query('UPDATE unidad SET codubi=$1, codtte=$2, codpro=1, dettecuni=$3 WHERE coduni=$4',
        [codubiAncon, lona, 'Configuración comercial y física ya asignada', unidad]);
      await db.query("UPDATE preparacionunidad SET estarmado='Terminado', esttecho='En proceso' WHERE coduni=$1", [unidad]);
      await db.query(`INSERT INTO movimientoubicacion(coduni,codubiori,codubides,codusu,estmub)
        VALUES ($1,1,$2,1,'En transito')`, [unidad, codubiAncon]);
    });
    await login(3);
    const antes = await propietario(() => escalar<{ ubicacion: string; estadoMovimiento: string;
      armado: string; techoFisico: string; codtte: string; proveedor: string; detalle: string }>(
      `SELECT jsonb_build_object('ubicacion',u.codubi::text,'estadoMovimiento',m.estmub,
        'armado',p.estarmado,'techoFisico',p.esttecho,'codtte',u.codtte::text,
        'proveedor',u.codpro::text,'detalle',u.dettecuni) r
      FROM unidad u JOIN preparacionunidad p USING(coduni)
      JOIN movimientoubicacion m USING(coduni) WHERE u.coduni=$1`, [unidad]));
    const venta = await crearVenta(unidad, {
      techo: { decision: 'Con techo', codtte: lona }, adicional: 200, clave: claveNueva()
    });
    assert.equal(venta.estado, 'Registrada');
    const despues = await propietario(() => escalar<typeof antes & { comercial: string }>(
      `SELECT jsonb_build_object('ubicacion',u.codubi::text,'estadoMovimiento',m.estmub,
        'armado',p.estarmado,'techoFisico',p.esttecho,'codtte',u.codtte::text,
        'proveedor',u.codpro::text,'detalle',u.dettecuni,'comercial',u.estcomuni) r
      FROM unidad u JOIN preparacionunidad p USING(coduni)
      JOIN movimientoubicacion m USING(coduni) WHERE u.coduni=$1`, [unidad]));
    assert.deepEqual({ ubicacion: despues.ubicacion, estadoMovimiento: despues.estadoMovimiento,
      armado: despues.armado, techoFisico: despues.techoFisico, codtte: despues.codtte,
      proveedor: despues.proveedor, detalle: despues.detalle }, antes);
    assert.equal(despues.comercial, 'Vendida');
  });

  await t.test('La conversión también aplica compatibilidad con un techo instalado después de separar', async () => {
    const unidad = codunis[22]!;
    await login(3);
    const codsep = await crearSeparacion(unidad, 1, 'Sin techo');
    await login(1);
    const lona = Number(tipos);
    await assert.rejects(propietario(() => db.query('UPDATE unidad SET codtte=$1 WHERE coduni=$2', [lona, unidad])), error('PT423'),
      'no se configura físicamente un techo que contradice la decisión final Sin techo');
    await login(3);
    const convertida = await crearVenta(unidad, { techo: null, clave: claveNueva() });
    assert.equal(convertida.codsep, codsep);
    assert.equal(convertida.techo.decision, 'Sin techo');
    const estado = await propietario(() => escalar<{ ventas: number; separacion: string; comercial: string; codtte: string | null }>(
      `SELECT jsonb_build_object('ventas',(SELECT count(*)::int FROM venta WHERE coduni=u.coduni),
        'separacion',s.estsep,'comercial',u.estcomuni,'codtte',u.codtte::text) r FROM unidad u
      JOIN separacion s USING(coduni) WHERE u.coduni=$1`, [unidad]));
    assert.deepEqual(estado, { ventas: 1, separacion: 'Convertida', comercial: 'Vendida', codtte: null });
    assert.ok(lona > 0);
  });

  await t.test('Perfiles comerciales permitidos; rol ajeno rechazado y acceso directo a tablas bloqueado', async () => {
    await login(1);
    const gerente = await crearVenta(codunis[20]!, { responsable: 6, clave: claveNueva() });
    assert.equal(gerente.autor.codusu, '1');
    assert.equal(gerente.responsable.codusu, '6', 'un responsable comercial no se rechaza solo por usar el dominio interno');
    await login(4);
    await assert.rejects(escalar("SELECT public.hu006_guardar_techo_venta($1,'Sin techo',NULL,NULL) r", [gerente.codven]), error('42501'));
    await assert.rejects(guardarComprobante(gerente.codven, 'F001-AUXILIAR'), error('42501'));
    await assert.rejects(crearVenta(codunis[21]!, { clave: claveNueva() }), error('42501'));
    await login(1);
    const unidadResponsableTecnico = await crearUnidadHU021();
    await assert.rejects(crearVenta(unidadResponsableTecnico, { responsable: 5, clave: claveNueva() }), error('PT607'),
      'la cuenta técnica de integración no se puede asignar como responsable comercial');
    const responsableInternoValido = await crearVenta(unidadResponsableTecnico, { responsable: 6, clave: claveNueva() });
    assert.equal(responsableInternoValido.responsable.codusu, '6');
    await login(3);
    const unidadVendedor = await crearUnidadHU021();
    await assert.rejects(crearVenta(unidadVendedor, { responsable: 6, clave: claveNueva() }), error('PT626'),
      'el vendedor no puede asignar a otro usuario aunque tenga rol comercial');
    const ventaPropia = await crearVenta(unidadVendedor, { responsable: 3, clave: claveNueva() });
    assert.equal(ventaPropia.responsable.codusu, '3');
    await assert.rejects(db.query('SELECT * FROM public.venta'), error('42501'));
    await assert.rejects(db.query('SELECT * FROM public.pagoventa'), error('42501'));
    await assert.rejects(db.query(`INSERT INTO public.venta(coduni,codcli,codusu,fecven,modcomven,estven)
      VALUES ($1,1,3,CURRENT_TIMESTAMP,'Contado','Registrada')`, [codunis[22]]), error('42501'));
  });

  await t.test('Dos solicitudes simultáneas con claves distintas no generan dos ventas efectivas', async () => {
    await login(3);
    const unidad = codunis[23]!;
    // PGlite comparte una conexión: verifica el resultado de negocio concurrente, no el lock entre sesiones independientes.
    const resultados = await Promise.allSettled([
      crearVenta(unidad, { clave: claveNueva() }),
      crearVenta(unidad, { clave: claveNueva() })
    ]);
    assert.equal(resultados.filter(resultado => resultado.status === 'fulfilled').length, 1);
    const rechazo = resultados.find(resultado => resultado.status === 'rejected') as PromiseRejectedResult;
    assert.ok(['PT604', '23505'].includes((rechazo.reason as ErrorSQL).code ?? ''));
    assert.equal(await propietario(() => escalar<number>('SELECT count(*)::int r FROM venta WHERE coduni=$1', [unidad])), 1);
  });

  await t.test('HU-021 Gerente/Administradora cancelan; vendedor solo si es responsable comercial actual', async () => {
    const gerenteUnidad = await crearUnidadHU021();
    await login(3);
    const sepGerente = await crearSeparacionHU021(gerenteUnidad);
    await login(1);
    const porGerente = await cancelarSeparacion(sepGerente, 'Comprador desistió', 'Adelanto se conserva');
    assert.equal(porGerente.estado, 'Cancelada');
    assert.equal(porGerente.cancelador, '1');

    const adminUnidad = await crearUnidadHU021();
    await login(3);
    const sepAdmin = await crearSeparacionHU021(adminUnidad);
    await login(2);
    assert.equal((await cancelarSeparacion(sepAdmin, 'Solicitud de anulación', 'Adelanto retenido')).estado, 'Cancelada');

    const autorUnidad = await crearUnidadHU021();
    await login(3);
    const sepAutor = await crearSeparacionHU021(autorUnidad, 3);
    await propietario(() => db.query('UPDATE public.separacion SET codusuresp=6 WHERE codsep=$1', [sepAutor]));
    await assert.rejects(cancelarSeparacion(sepAutor, 'Autor no vigente', 'No devolver hasta conciliar'), errorHttp('PT652', 403));
    await login(6);
    const claveSep = claveNueva();
    assert.equal((await cancelarSeparacion(sepAutor, 'Responsable reasignado', 'No devolver hasta conciliar', claveSep)).estado, 'Cancelada');
    await propietario(() => db.query('UPDATE public.separacion SET codusuresp=3 WHERE codsep=$1', [sepAutor]));
    await assert.rejects(cancelarSeparacion(sepAutor, 'Responsable reasignado', 'No devolver hasta conciliar', claveSep), errorHttp('PT652', 403),
      'el replay también verifica el responsable vigente después del lock');

    const responsableUnidad = await crearUnidadHU021();
    await login(1);
    const sepResponsable = await crearSeparacionHU021(responsableUnidad, 3);
    await login(3);
    assert.equal((await cancelarSeparacion(sepResponsable, 'Responsable asignado', 'Adelanto observado')).estado, 'Cancelada');
  });

  await t.test('HU-021 vendedor ajeno y auxiliar no cancelan; separación Convertida no se cancela aisladamente', async () => {
    const unidadAjena = await crearUnidadHU021();
    await login(1);
    const separacionAjena = await crearSeparacionHU021(unidadAjena, 2);
    await login(3);
    await assert.rejects(cancelarSeparacion(separacionAjena, 'Intento ajeno', 'Observación'), errorHttp('PT652', 403));
    const antes = await propietario(() => escalar<{ estado: string; comercial: string }>(
      `SELECT jsonb_build_object('estado',s.estsep,'comercial',u.estcomuni) r
       FROM public.separacion s JOIN public.unidad u USING(coduni) WHERE s.codsep=$1`, [separacionAjena]));
    assert.deepEqual(antes, { estado: 'Activa', comercial: 'Separada' });
    await login(4);
    await assert.rejects(cancelarSeparacion(separacionAjena, 'Sin permiso', 'Observación'), error('42501'));

    const unidadConvertida = await crearUnidadHU021();
    await login(3);
    const codsep = await crearSeparacionHU021(unidadConvertida);
    const venta = await crearVenta(unidadConvertida, { clave: claveNueva() });
    await assert.rejects(cancelarSeparacion(codsep, 'No aplica', 'Adelanto se mantiene'), errorHttp('PT653', 409));
    const estados = await propietario(() => escalar<{ sep: string; ven: string; eventos: number }>(
      `SELECT jsonb_build_object('sep',(SELECT estsep FROM public.separacion WHERE codsep=$1),
        'ven',(SELECT estven FROM public.venta WHERE codven=$2),
        'eventos',(SELECT count(*)::int FROM public.historialcancelacion WHERE codsep=$1)) r`, [codsep, venta.codven]));
    assert.deepEqual(estados, { sep: 'Convertida', ven: 'Registrada', eventos: 0 });
  });

  await t.test('HU-021 separación conserva adelanto/evidencia y no cambia ubicación, techo, preparación ni proveedor', async () => {
    const unidad = await crearUnidadHU021();
    const tipo = await propietario(() => escalar<string>(
      "SELECT codtte::text r FROM public.tipotecho WHERE nomtte='Lona QA'"));
    await login(1);
    await propietario(async () => {
      await db.query('UPDATE public.unidad SET codubi=1,codtte=$1,codpro=1,dettecuni=$2 WHERE coduni=$3',
        [tipo, 'Configuración física preservada', unidad]);
      await db.query("UPDATE public.preparacionunidad SET estarmado='Terminado',esttecho='Instalado' WHERE coduni=$1", [unidad]);
    });
    await login(3);
    const separacion = await crearTransferenciaSeparacion(unidad);
    const fisicoAntes = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('codubi',u.codubi,'codtte',u.codtte,'codpro',u.codpro,
        'detalle',u.dettecuni,'armado',p.estarmado,'techo',p.esttecho,'version',p.versionprep) r
       FROM public.unidad u JOIN public.preparacionunidad p USING(coduni) WHERE u.coduni=$1`, [unidad]));
    await assert.rejects(cancelarSeparacion(separacion.codsep, 'Comprador desistió', null), errorHttp('PT656', 422));
    const salida = await cancelarSeparacion(separacion.codsep, 'Comprador desistió', 'Adelanto queda pendiente de conciliación');
    assert.equal((salida.finanzasConservadas as Record<string, unknown>).adelanto, 100);
    assert.equal((salida.finanzasConservadas as Record<string, unknown>).evidenciaConservada, true);
    const conservacion = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('físico',jsonb_build_object('codubi',u.codubi,'codtte',u.codtte,'codpro',u.codpro,
        'detalle',u.dettecuni,'armado',p.estarmado,'techo',p.esttecho,'version',p.versionprep),
        'estado',s.estsep,'monto',s.monadesep,'evidencia',s.rutavouchersep,'referencia',s.refsep,
        'medio',s.metpagsep,'observacion',s.obssep) r
       FROM public.unidad u JOIN public.preparacionunidad p USING(coduni)
       JOIN public.separacion s USING(coduni) WHERE u.coduni=$1 AND s.codsep=$2`, [unidad, separacion.codsep]));
    assert.deepEqual(conservacion.físico, fisicoAntes);
    assert.deepEqual([conservacion.estado, conservacion.monto, conservacion.evidencia,
      conservacion.referencia, conservacion.medio, conservacion.observacion],
      ['Cancelada', 100, `separaciones/${unidad}/hu021-voucher.pdf`, 'OP-HU021', 'Transferencia', 'Adelanto recibido']);
  });

  await t.test('HU-021 venta conserva pagos, adelanto y separación Convertida, exige observación financiera y no altera datos físicos', async () => {
    const unidad = await crearUnidadHU021();
    const codtte = await propietario(() => escalar<string>("SELECT codtte::text r FROM public.tipotecho WHERE nomtte='Lona QA'"));
    await login(1);
    await propietario(async () => {
      await db.query('UPDATE public.unidad SET codubi=2,codtte=$1,codpro=1,dettecuni=$2 WHERE coduni=$3',
        [codtte, 'Ajuste de techo conservado', unidad]);
      await db.query("UPDATE public.preparacionunidad SET estarmado='Terminado',esttecho='Instalado' WHERE coduni=$1", [unidad]);
    });
    await login(3);
    const codsep = await crearSeparacionHU021(unidad);
    const venta = await crearVenta(unidad, { pagos: [{ monto: 150, fecha: '2026-11-12', medioPago: 'Efectivo',
      referencia: null, rutaEvidencia: null, observacion: 'Pago en caja', ingresoConfirmado: true, codusuConfirmador: null }] });
    const fisicoAntes = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('codubi',u.codubi,'codtte',u.codtte,'codpro',u.codpro,
        'detalle',u.dettecuni,'armado',p.estarmado,'techo',p.esttecho,'version',p.versionprep) r
       FROM public.unidad u JOIN public.preparacionunidad p USING(coduni) WHERE u.coduni=$1`, [unidad]));
    await assert.rejects(cancelarVentaHU021(venta.codven, 'Comprador desistió', null), errorHttp('PT656', 422));
    const cancelada = await cancelarVentaHU021(venta.codven, 'Comprador desistió', 'Mantener saldo para conciliación');
    assert.equal(cancelada.estado, 'Cancelada');
    assert.equal(cancelada.estadoComercialUnidad, 'Disponible');
    assert.deepEqual(cancelada.finanzasConservadas, {
      importe: 10000, adelantoSeparacion: 100, pagosVenta: 150, cantidadPagos: 1,
      totalRecibido: 250, saldo: 9750, comprobanteExternoConservado: false,
      estadoSeparacionVinculada: 'Convertida'
    });
    const estado = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('venta',v.estven,'feccancelacion',v.feccanven IS NOT NULL,
        'motivo',v.motcanven,'cancelador',v.codusucanven::text,'obsdinero',v.obscancelaciondinero,
        'pagos',(SELECT count(*)::int FROM public.pagoventa p WHERE p.codven=v.codven),
        'separacion',s.estsep,'adelanto',s.monadesep,'comprobante',v.refcompven,
        'comercial',u.estcomuni,'físico',jsonb_build_object('codubi',u.codubi,'codtte',u.codtte,
          'codpro',u.codpro,'detalle',u.dettecuni,'armado',p.estarmado,'techo',p.esttecho,'version',p.versionprep)) r
       FROM public.venta v JOIN public.separacion s ON s.codsep=v.codsep
       JOIN public.unidad u ON u.coduni=v.coduni JOIN public.preparacionunidad p ON p.coduni=u.coduni
       WHERE v.codven=$1`, [venta.codven]));
    assert.deepEqual(estado.físico, fisicoAntes);
    assert.deepEqual([estado.venta, estado.feccancelacion, estado.motivo, estado.cancelador,
      estado.obsdinero, estado.pagos, estado.separacion, estado.adelanto, estado.comprobante, estado.comercial],
      ['Cancelada', true, 'Comprador desistió', '3', 'Mantener saldo para conciliación', 1,
        'Convertida', 100, null, 'Disponible']);
  });

  await t.test('HU-021 Gerente/Admin cancelan; vendedor autor requiere ser el responsable comercial actual', async () => {
    const autorUnidad = await crearUnidadHU021();
    await login(3);
    const ventaAutor = await crearVenta(autorUnidad, { responsable: 3, clave: claveNueva() });
    await propietario(() => db.query('UPDATE public.venta SET codusuresp=6 WHERE codven=$1', [ventaAutor.codven]));
    await assert.rejects(cancelarVentaHU021(ventaAutor.codven, 'Autor ya no asignado', null), errorHttp('PT652', 403));
    await login(6);
    const claveVenta = claveNueva();
    const canceladaPorResponsable = await cancelarVentaHU021(ventaAutor.codven, 'Responsable reasignado', null, claveVenta);
    assert.equal(canceladaPorResponsable.estado, 'Cancelada');
    const replayResponsable = await cancelarVentaHU021(ventaAutor.codven, 'Responsable reasignado', null, claveVenta);
    assert.equal(replayResponsable.reutilizada, true,
      'el replay autorizado por el responsable vigente recupera la cancelación sin reescribir una venta histórica');

    const responsableUnidad = await crearUnidadHU021();
    await login(1);
    const ventaResponsable = await crearVenta(responsableUnidad, { responsable: 3, clave: claveNueva() });
    await login(3);
    assert.equal((await cancelarVentaHU021(ventaResponsable.codven, 'Responsable asignado', null)).estado, 'Cancelada');

    const gerenteUnidad = await crearUnidadHU021();
    await login(3);
    const ventaGerente = await crearVenta(gerenteUnidad, { clave: claveNueva() });
    await login(1);
    assert.equal((await cancelarVentaHU021(ventaGerente.codven, 'Revisión de gerente', null)).cancelador, '1');

    const adminUnidad = await crearUnidadHU021();
    await login(3);
    const ventaAdmin = await crearVenta(adminUnidad, { clave: claveNueva() });
    await login(2);
    assert.equal((await cancelarVentaHU021(ventaAdmin.codven, 'Revisión administrativa', null)).cancelador, '2');

    const ajenaUnidad = await crearUnidadHU021();
    await login(1);
    const ventaAjena = await crearVenta(ajenaUnidad, { responsable: 2, clave: claveNueva() });
    await login(3);
    await assert.rejects(cancelarVentaHU021(ventaAjena.codven, 'Intento ajeno', null), errorHttp('PT652', 403));
    assert.equal(await propietario(() => escalar<string>('SELECT estven r FROM public.venta WHERE codven=$1', [ventaAjena.codven])), 'Registrada');
  });

  await t.test('HU-021 venta histórica sin codusuresp no autoriza vendedores; Gerente y Administradora conservan acceso', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const venta = await crearVenta(unidad, { responsable: 3, clave: claveNueva() });
    await propietario(() => db.query(`UPDATE public.venta SET codusuresp=NULL,
      idempotenciaven=NULL,payloadidempotenciaven=NULL WHERE codven=$1`, [venta.codven]));
    await assert.rejects(cancelarVentaHU021(venta.codven, 'Autor sin asignación vigente', null), errorHttp('PT652', 403));
    await login(6);
    await assert.rejects(cancelarVentaHU021(venta.codven, 'Otro vendedor sin asignación', null), errorHttp('PT652', 403));
    await login(1);
    assert.equal((await cancelarVentaHU021(venta.codven, 'Cancelación por gerente', null)).estado, 'Cancelada');

    const unidadAdmin = await crearUnidadHU021();
    await login(3);
    const ventaAdmin = await crearVenta(unidadAdmin, { responsable: 3, clave: claveNueva() });
    await propietario(() => db.query(`UPDATE public.venta SET codusuresp=NULL,
      idempotenciaven=NULL,payloadidempotenciaven=NULL WHERE codven=$1`, [ventaAdmin.codven]));
    await login(2);
    const cancelacionAdmin = await cancelarVentaHU021(ventaAdmin.codven, 'Cancelación por administradora', null);
    assert.equal(cancelacionAdmin.estado, 'Cancelada');
    assert.equal(cancelacionAdmin.cancelador, '2');

    const nulabilidad = await propietario(() => escalar<string>(
      `SELECT is_nullable r FROM information_schema.columns
       WHERE table_schema='public' AND table_name='separacion' AND column_name='codusuresp'`));
    assert.equal(nulabilidad, 'NO', 'separacion.codusuresp permanece NOT NULL según la migration HU-005 aplicada');
  });

  await t.test('HU-021 venta conserva pago con voucher, comprobante externo y comprobante financiero', async () => {
    const unidad = await crearUnidadHU021();
    const ruta = `ventas/${unidad}/hu021-transferencia.pdf`;
    await login(3);
    await asegurarEvidenciaVenta(unidad, ruta);
    const venta = await crearVenta(unidad, {
      pagos: [{ monto: 125, fecha: '2026-11-12', medioPago: 'Transferencia', referencia: 'OP-HU021-VENTA',
        rutaEvidencia: ruta, observacion: 'Ingreso confirmado por gerente', ingresoConfirmado: true, codusuConfirmador: 1 }],
      refcomp: 'F001-HU021', feccomp: '2026-11-12'
    });
    const resultado = await cancelarVentaHU021(venta.codven, 'Venta duplicada en sistema externo', 'Pago queda pendiente de conciliación');
    assert.equal((resultado.finanzasConservadas as Record<string, unknown>).comprobanteExternoConservado, true);
    const conservado = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('estado',v.estven,'referencia',v.refcompven,'fechaComprobante',v.feccompven,
        'pagos',(SELECT count(*)::int FROM public.pagoventa p WHERE p.codven=v.codven),
        'ruta',(SELECT p.rutavoucherven FROM public.pagoventa p WHERE p.codven=v.codven),
        'referenciaPago',(SELECT p.refpagven FROM public.pagoventa p WHERE p.codven=v.codven)) r
       FROM public.venta v WHERE v.codven=$1`, [venta.codven]));
    assert.deepEqual(conservado, { estado: 'Cancelada', referencia: 'F001-HU021', fechaComprobante: '2026-11-12',
      pagos: 1, ruta, referenciaPago: 'OP-HU021-VENTA' });
  });

  await t.test('HU-021 replay de venta con la misma key no agrega otro evento y una segunda cancelación entra en conflicto', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const venta = await crearVenta(unidad, { clave: claveNueva() });
    const key = claveNueva();
    const primera = await cancelarVentaHU021(venta.codven, 'Corrección comercial', null, key);
    assert.equal(primera.reutilizada, false);
    assert.equal((await cancelarVentaHU021(venta.codven, 'Corrección comercial', null, key)).reutilizada, true);
    await assert.rejects(cancelarVentaHU021(venta.codven, 'Motivo diferente', null, key), errorHttp('PT658', 409));
    await assert.rejects(cancelarVentaHU021(venta.codven, 'Corrección comercial', null, claveNueva()), errorHttp('PT654', 409));
    const lectura = await escalar<Record<string, unknown>>(
      'SELECT public.hu021_consultar_cancelacion_venta($1) r', [venta.codven]);
    assert.equal(lectura.tipoOperacion, 'Venta');
    assert.equal(lectura.codOperacion, venta.codven);
    assert.equal(lectura.estadoAnterior, 'Registrada');
    assert.equal(lectura.estadoResultante, 'Cancelada');
    assert.ok(!('payload' in lectura) && !('resultado' in lectura));
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.historialcancelacion WHERE codven=$1', [venta.codven])), 1);
  });

  await t.test('HU-021 replay con misma key no duplica log; payload distinto y segunda cancelación entran en conflicto', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const codsep = await crearSeparacionHU021(unidad);
    const key = claveNueva();
    const argumentos = [codsep, 'Solicitud cancelada', 'Adelanto retenido', key] as const;
    const primera = await cancelarSeparacion(...argumentos);
    const replay = await cancelarSeparacion(...argumentos);
    assert.equal(primera.reutilizada, false);
    assert.equal(replay.reutilizada, true);
    await assert.rejects(cancelarSeparacion(codsep, 'Solicitud distinta', 'Adelanto retenido', key), errorHttp('PT658', 409));
    await assert.rejects(cancelarSeparacion(codsep, 'Solicitud cancelada', 'Adelanto retenido', claveNueva()), errorHttp('PT659', 409));
    const auditoria = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('cantidad',(SELECT count(*)::int FROM public.historialcancelacion WHERE codsep=$1),
        'tipo',h.tipoperacion,'accion',h.accion,'actor',h.codusu::text,'motivo',h.motivo,
        'observacion',h.observaciondinero,'anterior',h.estadoanterior,'resultado',h.estadoresultante,
        'comercial',h.estcomuniresultante,'fecha',h.fecaccion IS NOT NULL) r
       FROM public.historialcancelacion h WHERE h.codsep=$1`, [codsep]));
    assert.deepEqual(auditoria, { cantidad: 1, tipo: 'Separacion', accion: 'Cancelacion', actor: '3',
      motivo: 'Solicitud cancelada', observacion: 'Adelanto retenido', anterior: 'Activa',
      resultado: 'Cancelada', comercial: 'Disponible', fecha: true });
    const lectura = await escalar<Record<string, unknown>>(
      'SELECT public.hu021_consultar_cancelacion_separacion($1) r', [codsep]);
    assert.deepEqual(lectura, {
      tipoOperacion: 'Separacion', codOperacion: codsep, accion: 'Cancelacion',
      actor: { codusu: '3', nombre: 'Vendedor QA' },
      fecha: lectura.fecha, motivo: 'Solicitud cancelada', observacionFinanciera: 'Adelanto retenido',
      estadoAnterior: 'Activa', estadoResultante: 'Cancelada', estadoComercialResultante: 'Disponible'
    });
    assert.ok(!('payload' in lectura) && !('resultado' in lectura));
    await login(6);
    await assert.rejects(escalar('SELECT public.hu021_consultar_cancelacion_separacion($1) r', [codsep]), error('42501'));
    await login(3);
    await assert.rejects(db.query('SELECT * FROM public.historialcancelacion'), error('42501'));
  });

  await t.test('HU-021 doble solicitud local con la misma key genera una sola cancelación y un solo evento', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const codsep = await crearSeparacionHU021(unidad);
    const key = claveNueva();
    // PGlite usa una conexión compartida; esto comprueba replay y resultado de negocio,
    // no reemplaza una prueba de bloqueo con dos sesiones PostgreSQL independientes.
    const resultados = await Promise.all([
      cancelarSeparacion(codsep, 'Prueba de doble solicitud', 'Adelanto conservado', key),
      cancelarSeparacion(codsep, 'Prueba de doble solicitud', 'Adelanto conservado', key)
    ]);
    assert.deepEqual(resultados.map(resultado => resultado.reutilizada).sort(), [false, true]);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.historialcancelacion WHERE codsep=$1', [codsep])), 1);
  });

  await t.test('HU-021 un fallo al insertar auditoría revierte estado comercial y cancelación', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const codsep = await crearSeparacionHU021(unidad);
    await propietario(() => db.exec(`CREATE FUNCTION public.hu021_test_rechazar_log() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fallo QA al escribir log'; END $$;
      CREATE TRIGGER hu021_test_rechazar_log BEFORE INSERT ON public.historialcancelacion
      FOR EACH ROW EXECUTE FUNCTION public.hu021_test_rechazar_log()`));
    await assert.rejects(cancelarSeparacion(codsep, 'Debe revertirse', 'Adelanto conservado'));
    await propietario(async () => {
      await db.exec('DROP TRIGGER hu021_test_rechazar_log ON public.historialcancelacion; DROP FUNCTION public.hu021_test_rechazar_log()');
      const estado = await escalar<{ sep: string; comercial: string; eventos: number }>(
        `SELECT jsonb_build_object('sep',s.estsep,'comercial',u.estcomuni,
          'eventos',(SELECT count(*)::int FROM public.historialcancelacion WHERE codsep=s.codsep)) r
         FROM public.separacion s JOIN public.unidad u USING(coduni) WHERE s.codsep=$1`, [codsep]);
      assert.deepEqual(estado, { sep: 'Activa', comercial: 'Separada', eventos: 0 });
    });
  });

  await t.test('HU-021 venta Cancelada deja liberar la unidad y crear una nueva venta; venta vigente sigue bloqueando', async () => {
    const unidadReventa = await crearUnidadHU021();
    await login(3);
    const ventaAnterior = await crearVenta(unidadReventa, { clave: claveNueva() });
    const cancelada = await cancelarVentaHU021(ventaAnterior.codven, 'Error de registro', null);
    assert.equal(cancelada.unidadLiberada, true);
    assert.equal(await escalar<unknown | null>('SELECT public.hu006_venta_de_unidad($1) r', [unidadReventa]), null,
      'si solo hay ventas canceladas, la consulta de venta vigente devuelve null');
    const ventaNueva = await crearVenta(unidadReventa, { clave: claveNueva() });
    assert.notEqual(ventaNueva.codven, ventaAnterior.codven);
    const ventaVigente = await escalar<{ codven: string; estado: string }>(
      `SELECT jsonb_build_object('codven',r->>'codven','estado',r->>'estado') r
       FROM (SELECT public.hu006_venta_de_unidad($1) r) consulta`, [unidadReventa]);
    assert.deepEqual(ventaVigente, { codven: ventaNueva.codven, estado: 'Registrada' },
      'con una venta cancelada anterior y otra registrada, solo se proyecta la actual');
    const filas = await propietario(() => escalar<{ cantidad: number; estados: string[] }>(
      `SELECT jsonb_build_object('cantidad',count(*)::int,'estados',array_agg(estven ORDER BY codven)) r
       FROM public.venta WHERE coduni=$1`, [unidadReventa]));
    assert.deepEqual(filas, { cantidad: 2, estados: ['Cancelada', 'Registrada'] });
    await assert.rejects(crearVenta(unidadReventa, { clave: claveNueva() }), error('PT604'));
    await assert.rejects(crearSeparacionHU021(unidadReventa), error('PT430'));

    const unidadSeparacion = await crearUnidadHU021();
    const venta = await crearVenta(unidadSeparacion, { clave: claveNueva() });
    await cancelarVentaHU021(venta.codven, 'Liberar para separar', null);
    const sep = await crearSeparacionHU021(unidadSeparacion);
    assert.ok(Number(sep) > 0);
    const estadoUnidad = await propietario(() => escalar<string>(
      'SELECT estcomuni r FROM public.unidad WHERE coduni=$1', [unidadSeparacion]));
    assert.equal(estadoUnidad, 'Separada');
  });

  await t.test('HU-021 no libera la unidad si permanece otra separación activa', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const codsep = await crearSeparacionHU021(unidad);
    const codven = await propietario(async () => {
      const resultado = await db.query<{ codven: string }>(`INSERT INTO public.venta(
        coduni,codcli,codusu,fecven,modcomven,estven
      ) VALUES ($1,1,1,CURRENT_TIMESTAMP,'Contado','Registrada') RETURNING codven::text`, [unidad]);
      await db.query("UPDATE public.unidad SET estcomuni='Vendida' WHERE coduni=$1", [unidad]);
      return resultado.rows[0]!.codven;
    });
    await login(1);
    const resultado = await cancelarVentaHU021(codven, 'Conflicto de datos conciliado', null);
    assert.equal(resultado.unidadLiberada, false);
    assert.equal(resultado.estadoComercialUnidad, 'Separada');
    const estado = await propietario(() => escalar<{ venta: string; separacion: string; unidad: string }>(
      `SELECT jsonb_build_object('venta',v.estven,'separacion',s.estsep,'unidad',u.estcomuni) r
       FROM public.venta v JOIN public.unidad u ON u.coduni=v.coduni
       JOIN public.separacion s ON s.coduni=u.coduni AND s.estsep='Activa' WHERE v.codven=$1`, [codven]));
    assert.deepEqual(estado, { venta: 'Cancelada', separacion: 'Activa', unidad: 'Separada' });
    assert.ok(Number(codsep) > 0);
  });

  await t.test('HU-006 descuento: cálculo neto, autorizador validado, replay y proyecciones', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const opciones = {
      descuento: 500, motivoDescuento: 'Campaña autorizada por llamada',
      codusuAutorizadorDescuento: 1, confirmacionTelefonicaRecibida: true, clave: claveNueva()
    };
    const creada = await crearVenta(unidad, opciones);
    assert.deepEqual([creada.autor.codusu, creada.codusuAutorizadorDescuento, creada.descuento,
      creada.importeAntesDescuento, creada.importe, creada.totalRecibido, creada.saldo],
    ['3', '1', 500, 10000, 9500, 0, 9500]);
    assert.equal(creada.confirmacionTelefonicaRecibida, true);
    assert.ok(creada.fechaConfirmacionTelefonica);
    const replay = await crearVenta(unidad, opciones);
    assert.deepEqual([replay.codven, replay.importe, replay.descuento, replay.reutilizada],
      [creada.codven, 9500, 500, true]);
    await assert.rejects(crearVenta(unidad, { ...opciones, descuento: 400 }), error('PT611'));
    await assert.rejects(crearVenta(unidad, { ...opciones, codusuAutorizadorDescuento: 2 }), error('PT611'));

    const datos = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('operador',codusu::text,'descuento',descuentoven,
        'motivo',motivodescuentoven,'autorizador',codusuautorizadesc::text,
        'confirmacion',conftelefonicadesc,'fecha',fecconftelefonicadesc IS NOT NULL,
        'base',prebaseven,'adicional',adicionalacordadoven,'total',impven) r
       FROM venta WHERE codven=$1`, [creada.codven]));
    assert.deepEqual(datos, { operador: '3', descuento: 500, motivo: opciones.motivoDescuento,
      autorizador: '1', confirmacion: true, fecha: true, base: 10000, adicional: 0, total: 9500 });

    const ficha = await escalar<Record<string, unknown>>('SELECT public.hu006_venta_de_unidad($1) r', [unidad]);
    assert.deepEqual([ficha.descuento, ficha.importeAntesDescuento, ficha.importe], [500, 10000, 9500]);
    const lista = await escalar<{ items: Array<Record<string, unknown>> }>('SELECT public.hu006_listar_ventas(NULL,100,0) r');
    const item = lista.items.find(fila => fila.codven === creada.codven)!;
    assert.deepEqual([item.descuento, item.importeAntesDescuento, item.total], [500, 10000, 9500]);
  });

  await t.test('HU-006 descuento: cero explícito; máximo permitido sin dinero recibido; validaciones PostgreSQL', async () => {
    await login(3);
    const unidadCero = await crearUnidadHU021();
    const sinDescuento = await crearVenta(unidadCero, { descuento: 0, clave: claveNueva() });
    assert.deepEqual([sinDescuento.descuento, sinDescuento.motivoDescuento,
      sinDescuento.codusuAutorizadorDescuento, sinDescuento.confirmacionTelefonicaRecibida,
      sinDescuento.fechaConfirmacionTelefonica], [0, null, null, false, null]);

    const unidadCeroTotal = await crearUnidadHU021();
    const totalCero = await crearVenta(unidadCeroTotal, { descuento: 10000,
      motivoDescuento: 'Descuento total declarado', codusuAutorizadorDescuento: 2,
      confirmacionTelefonicaRecibida: true, clave: claveNueva() });
    assert.deepEqual([totalCero.importeAntesDescuento, totalCero.importe, totalCero.totalRecibido, totalCero.saldo],
      [10000, 0, 0, 0]);

    const sinDinero = await crearUnidadHU021();
    await assert.rejects(crearVenta(sinDinero, { descuento: 10000.01,
      motivoDescuento: 'No superar el precio', codusuAutorizadorDescuento: 1,
      confirmacionTelefonicaRecibida: true, clave: claveNueva() }), error('PT624'));
    const conAdelanto = await crearUnidadHU021();
    const codsep = await crearSeparacionHU021(conAdelanto);
    await assert.rejects(crearVenta(conAdelanto, { techo: null, descuento: 10000,
      motivoDescuento: 'El total cero no cubre el adelanto', codusuAutorizadorDescuento: 1,
      confirmacionTelefonicaRecibida: true, clave: claveNueva() }), error('PT612'));
    const separacionIntacta = await propietario(() => escalar<{ ventas: number; estado: string; separacion: string }>(
      `SELECT jsonb_build_object('ventas',(SELECT count(*)::int FROM venta WHERE coduni=u.coduni),
        'estado',u.estcomuni,'separacion',s.estsep) r FROM unidad u JOIN separacion s USING(coduni) WHERE u.coduni=$1`, [conAdelanto]));
    assert.deepEqual(separacionIntacta, { ventas: 0, estado: 'Separada', separacion: 'Activa' });
    assert.ok(Number(codsep) > 0);
    const autorNoExiste = await crearUnidadHU021();
    await assert.rejects(crearVenta(autorNoExiste, { descuento: 1, motivoDescuento: 'Campaña',
      codusuAutorizadorDescuento: 9999, confirmacionTelefonicaRecibida: true, clave: claveNueva() }), error('PT625'));
    const autorVendedor = await crearUnidadHU021();
    await assert.rejects(crearVenta(autorVendedor, { descuento: 1, motivoDescuento: 'Campaña',
      codusuAutorizadorDescuento: 3, confirmacionTelefonicaRecibida: true, clave: claveNueva() }), error('PT625'));
    const autorInactivo = await crearUnidadHU021();
    await propietario(() => db.query('UPDATE public.usuario SET estusu=false WHERE codusu=2'));
    await assert.rejects(crearVenta(autorInactivo, { descuento: 1, motivoDescuento: 'Campaña',
      codusuAutorizadorDescuento: 2, confirmacionTelefonicaRecibida: true, clave: claveNueva() }), error('PT625'));
    await propietario(() => db.query('UPDATE public.usuario SET estusu=true WHERE codusu=2'));
    const rolInactivo = await crearUnidadHU021();
    await propietario(() => db.query("UPDATE public.rol SET estrol=false WHERE nomrol='Administradora'"));
    await assert.rejects(crearVenta(rolInactivo, { descuento: 1, motivoDescuento: 'Campaña',
      codusuAutorizadorDescuento: 2, confirmacionTelefonicaRecibida: true, clave: claveNueva() }), error('PT625'));
    await propietario(() => db.query("UPDATE public.rol SET estrol=true WHERE nomrol='Administradora'"));
    for (const unidad of [sinDinero, autorNoExiste, autorVendedor, autorInactivo, rolInactivo]) {
      assert.equal(await propietario(() => escalar<number>('SELECT count(*)::int r FROM public.venta WHERE coduni=$1', [unidad])), 0);
      assert.equal(await propietario(() => escalar<string>('SELECT estcomuni r FROM public.unidad WHERE coduni=$1', [unidad])), 'Disponible');
    }
    assert.equal(await propietario(() => escalar<string>('SELECT estcomuni r FROM public.unidad WHERE coduni=$1', [conAdelanto])), 'Separada');
  });

  await t.test('HU-006 descuento en conversión y resolución de Por definir conserva adelanto y acuerdo', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const codsep = await crearSeparacion(unidad, 1, 'Por definir');
    const opciones = { techo: null, descuento: 500, motivoDescuento: 'Autorizado por llamada',
      codusuAutorizadorDescuento: 1, confirmacionTelefonicaRecibida: true, clave: claveNueva() };
    const venta = await crearVenta(unidad, opciones);
    assert.equal(venta.codsep, codsep);
    assert.deepEqual([venta.importeAntesDescuento, venta.descuento, venta.importe, venta.totalRecibido, venta.saldo],
      [10000, 500, 9500, 200, 9300]);
    const resuelta = await guardarTechoVenta(venta.codven, 'Con techo', Number(tipos), 175);
    assert.deepEqual([resuelta.importeAntesDescuento, resuelta.descuento, resuelta.importe,
      resuelta.totalRecibido, resuelta.saldo, resuelta.motivoDescuento,
      resuelta.codusuAutorizadorDescuento, resuelta.confirmacionTelefonicaRecibida],
    [10175, 500, 9675, 200, 9475, 'Autorizado por llamada', '1', true]);
    const repetida = await guardarTechoVenta(venta.codven, 'Con techo', Number(tipos), 175);
    assert.deepEqual([repetida.importe, repetida.descuento, repetida.totalRecibido, repetida.saldo], [9675, 500, 200, 9475]);
    const persistido = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('ventas',(SELECT count(*)::int FROM venta WHERE coduni=$1),
        'separacion',s.estsep,'adelanto',s.monadesep,'descuento',v.descuentoven,
        'autorizador',v.codusuautorizadesc::text,'confirmacion',v.conftelefonicadesc,
        'total',v.impven,'pagos',(SELECT count(*)::int FROM pagoventa WHERE codven=v.codven)) r
       FROM venta v JOIN separacion s ON s.codsep=v.codsep WHERE v.codven=$2`, [unidad, venta.codven]));
    assert.deepEqual(persistido, { ventas: 1, separacion: 'Convertida', adelanto: 200,
      descuento: 500, autorizador: '1', confirmacion: true, total: 9675, pagos: 0 });
  });

  await t.test('HU-021 cancela venta con descuento preservando total neto, adelanto, pagos y evidencia', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const codsep = await crearSeparacionHU021(unidad);
    const ruta = `ventas/${unidad}/hu021-descuento.pdf`;
    await asegurarEvidenciaVenta(unidad, ruta);
    const venta = await crearVenta(unidad, { descuento: 500, motivoDescuento: 'Autorizado por llamada',
      codusuAutorizadorDescuento: 1, confirmacionTelefonicaRecibida: true,
      techo: null,
      pagos: [{ monto: 150, fecha: '2026-11-12', medioPago: 'Transferencia', referencia: 'OP-HU021-DESC',
        rutaEvidencia: ruta, observacion: 'Pago conciliado', ingresoConfirmado: true, codusuConfirmador: 1 }],
      clave: claveNueva() });
    assert.equal(venta.codsep, codsep);
    const snapshotFinanciero = () => propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object(
        'base',v.prebaseven,'adicionalReferencial',v.adicionalrefven,'adicionalAcordado',v.adicionalacordadoven,
        'descuento',v.descuentoven,'motivoDescuento',v.motivodescuentoven,
        'autorizador',v.codusuautorizadesc::text,'confirmacion',v.conftelefonicadesc,
        'fechaConfirmacion',v.fecconftelefonicadesc,'total',v.impven,
        'adelanto',jsonb_build_object('monto',s.monadesep,'estado',s.estsep,'confirmado',s.ingconfsep),
        'pagos',(SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'monto',p.montopagven,'medio',p.metpagven,'referencia',p.refpagven,'evidencia',p.rutavoucherven,
          'observacion',p.obspagven,'ingresoConfirmado',p.ingconfpag,'autor',p.codusuautorpag::text,
          'confirmador',p.codusuconfpag::text,'fechaConfirmacion',p.fecconfpag) ORDER BY p.nropagven),'[]'::jsonb)
          FROM public.pagoventa p WHERE p.codven=v.codven)) r
       FROM public.venta v JOIN public.separacion s ON s.codsep=v.codsep WHERE v.codven=$1`, [venta.codven]));
    const antes = await snapshotFinanciero();
    const cancelada = await cancelarVentaHU021(venta.codven, 'Corrección de venta descontada',
      'Conservar lo cobrado para conciliación');
    assert.deepEqual(cancelada.finanzasConservadas, {
      importe: 9500, adelantoSeparacion: 100, pagosVenta: 150, cantidadPagos: 1,
      totalRecibido: 250, saldo: 9250, comprobanteExternoConservado: false,
      estadoSeparacionVinculada: 'Convertida'
    });
    assert.deepEqual(await snapshotFinanciero(), antes,
      'la cancelación conserva los snapshots financieros, adelanto, pago y evidencia exactamente');
    const lista = await escalar<{ items: Array<Record<string, unknown>> }>(
      'SELECT public.hu006_listar_ventas(NULL,100,0) r');
    const item = lista.items.find(fila => fila.codven === venta.codven)!;
    assert.deepEqual([
      item.precioBaseAcordado, item.adicionalTechoReferencial, item.adicionalTechoAcordado,
      item.importeAntesDescuento, item.descuento, item.motivoDescuento,
      item.codusuAutorizadorDescuento, item.confirmacionTelefonicaRecibida,
      item.fechaConfirmacionTelefonica, item.total, item.adelanto, item.totalRecibido, item.saldo, item.estado
    ], [10000, 0, 0, 10000, 500, 'Autorizado por llamada', '1', true,
      antes.fechaConfirmacion, 9500, 100, 250, 9250, 'Cancelada']);
  });

  await t.test('HU-021: un movimiento activo no bloquea la disponibilidad comercial después de cancelar', async movementTest => {
    const casos = [
      { operacion: 'separación', movimiento: 'Pendiente' as const },
      { operacion: 'separación', movimiento: 'En transito' as const },
      { operacion: 'venta', movimiento: 'Pendiente' as const },
      { operacion: 'venta', movimiento: 'En transito' as const }
    ];
    for (const caso of casos) await movementTest.test(`${caso.operacion}, movimiento ${caso.movimiento}`, async () => {
      const unidad = await crearUnidadHU021();
      await login(3);
      let codsep: string | null = null;
      let codven: string | null = null;
      if (caso.operacion === 'separación') codsep = await crearSeparacionHU021(unidad);
      else codven = (await crearVenta(unidad, { clave: claveNueva() })).codven;
      await crearMovimientoActivoHU021(unidad, caso.movimiento);
      const antes = await snapshotFisicoMovimientoHU021(unidad);
      const resultado = codsep !== null
        ? await cancelarSeparacion(codsep, 'Prueba de movimiento activo', 'Adelanto conservado')
        : await cancelarVentaHU021(codven!, 'Prueba de movimiento activo', null);
      assert.equal(resultado.estadoComercialUnidad, 'Disponible');
      assert.equal(await propietario(() => escalar<string>(
        'SELECT estcomuni r FROM public.unidad WHERE coduni=$1', [unidad])), 'Disponible');
      assert.deepEqual(await snapshotFisicoMovimientoHU021(unidad), antes,
        'ubicación, preparación y movimiento siguen intactos');
    });
  });

  await t.test('HU-021 conserva otros compromisos comerciales aunque la unidad tenga un movimiento activo', async () => {
    const unidadConOtraSeparacion = await crearUnidadHU021();
    await login(3);
    const venta = await crearVenta(unidadConOtraSeparacion, { clave: claveNueva() });
    const sepVigente = await crearSeparacionComercialResidualHU021(unidadConOtraSeparacion);
    await crearMovimientoActivoHU021(unidadConOtraSeparacion, 'En transito');
    const fisicoAntes = await snapshotFisicoMovimientoHU021(unidadConOtraSeparacion);
    const cancelacionVenta = await cancelarVentaHU021(venta.codven, 'Cancelar sin liberar separación', null);
    assert.equal(cancelacionVenta.estadoComercialUnidad, 'Separada');
    assert.equal(await estadoComercialHU021(unidadConOtraSeparacion), 'Separada');
    assert.equal(await propietario(() => escalar<string>(
      'SELECT estsep r FROM public.separacion WHERE codsep=$1', [sepVigente])), 'Activa');
    assert.deepEqual(await snapshotFisicoMovimientoHU021(unidadConOtraSeparacion), fisicoAntes);

    const unidadConOtraVenta = await crearUnidadHU021();
    await login(3);
    const sepAEliminar = await crearSeparacionHU021(unidadConOtraVenta);
    const ventaVigente = await crearVenta(unidadConOtraVenta, { clave: claveNueva() });
    const sepIndependiente = await crearSeparacionComercialResidualHU021(unidadConOtraVenta);
    await crearMovimientoActivoHU021(unidadConOtraVenta, 'Pendiente');
    const fisicoAntesCancelacion = await snapshotFisicoMovimientoHU021(unidadConOtraVenta);
    const cancelacionSep = await cancelarSeparacion(sepIndependiente, 'Cancelar separación independiente', 'Venta vigente');
    assert.equal(cancelacionSep.estadoComercialUnidad, 'Vendida');
    assert.equal(await estadoComercialHU021(unidadConOtraVenta), 'Vendida');
    assert.equal(await propietario(() => escalar<string>(
      'SELECT estven r FROM public.venta WHERE codven=$1', [ventaVigente.codven])), 'Registrada');
    assert.deepEqual(await snapshotFisicoMovimientoHU021(unidadConOtraVenta), fisicoAntesCancelacion);
    assert.equal(await propietario(() => escalar<string>(
      'SELECT estsep r FROM public.separacion WHERE codsep=$1', [sepAEliminar])), 'Convertida');
  });

  await t.test('HU-005/HU-006 permiten una nueva operación comercial sobre unidad Disponible en tránsito', async () => {
    const unidadParaSeparar = await crearUnidadHU021();
    await crearMovimientoActivoHU021(unidadParaSeparar, 'En transito');
    const fisicoAntesSeparacion = await snapshotFisicoMovimientoHU021(unidadParaSeparar);
    await login(3);
    const codsep = await crearSeparacionHU021(unidadParaSeparar);
    assert.ok(codsep);
    assert.equal(await estadoComercialHU021(unidadParaSeparar), 'Separada');
    assert.deepEqual(await snapshotFisicoMovimientoHU021(unidadParaSeparar), fisicoAntesSeparacion);

    const unidadParaVender = await crearUnidadHU021();
    await crearMovimientoActivoHU021(unidadParaVender, 'En transito');
    const fisicoAntesVenta = await snapshotFisicoMovimientoHU021(unidadParaVender);
    await login(3);
    const venta = await crearVenta(unidadParaVender, { clave: claveNueva() });
    assert.ok(venta.codven);
    assert.equal(await estadoComercialHU021(unidadParaVender), 'Vendida');
    assert.deepEqual(await snapshotFisicoMovimientoHU021(unidadParaVender), fisicoAntesVenta);
  });

  await t.test('HU-021: sin otro compromiso ni movimiento activo la unidad vuelve a Disponible', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const venta = await crearVenta(unidad, { clave: claveNueva() });
    const resultado = await cancelarVentaHU021(venta.codven, 'Liberar unidad sin traslado', null);
    assert.equal(resultado.estadoComercialUnidad, 'Disponible');
    const compromisos = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('estado',u.estcomuni,
        'ventas',(SELECT count(*)::int FROM public.venta v WHERE v.coduni=u.coduni AND v.estven<>'Cancelada'),
        'separaciones',(SELECT count(*)::int FROM public.separacion s WHERE s.coduni=u.coduni AND s.estsep='Activa'),
        'movimientos',(SELECT count(*)::int FROM public.movimientoubicacion m
          WHERE m.coduni=u.coduni AND m.estmub IN ('Pendiente','En transito'))) r
       FROM public.unidad u WHERE u.coduni=$1`, [unidad]));
    assert.deepEqual(compromisos, { estado: 'Disponible', ventas: 0, separaciones: 0, movimientos: 0 });
  });

  await t.test('HU-021: cualquier cambio de techo o comprobante en venta cancelada devuelve PT623', async () => {
    const unidadConComprobante = await crearUnidadHU021();
    await login(3);
    const conComprobante = await crearVenta(unidadConComprobante, {
      techo: { decision: 'Sin techo' }, descuento: 500, motivoDescuento: 'Autorizado por llamada',
      codusuAutorizadorDescuento: 1, confirmacionTelefonicaRecibida: true, clave: claveNueva()
    });
    const comprobante = await guardarComprobante(conComprobante.codven, 'F001-HU021-623');
    assert.equal(comprobante.reutilizada, false);
    await cancelarVentaHU021(conComprobante.codven, 'Venta cancelada para PT623', null);
    const antes = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('estado',estven,'decision',dectechoven,'codtte',codtteven::text,
        'importe',impven,'base',prebaseven,'adicionalRef',adicionalrefven,'adicionalAcordado',adicionalacordadoven,
        'descuento',descuentoven,'comprobante',refcompven,'fechaComprobante',feccompven) r
       FROM public.venta WHERE codven=$1`, [conComprobante.codven]));
    const codtte = Number(tipos);
    await assert.rejects(guardarTechoVenta(conComprobante.codven, 'Sin techo', null, 0), error('PT623'), 'mismo techo');
    await assert.rejects(guardarTechoVenta(conComprobante.codven, 'Con techo', codtte, 200), error('PT623'), 'otro techo');
    await assert.rejects(guardarTechoVenta(conComprobante.codven, 'Decisión inválida', null), error('PT623'),
      'venta cancelada antes de validar la decisión');
    await assert.rejects(guardarComprobante(conComprobante.codven, 'F001-HU021-623'), error('PT623'), 'mismo comprobante');
    await assert.rejects(guardarComprobante(conComprobante.codven, 'F001-HU021-OTRO'), error('PT623'), 'otro comprobante');
    await assert.rejects(guardarComprobante(conComprobante.codven, ' '), error('PT623'),
      'venta cancelada antes de validar la referencia');
    assert.deepEqual(await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('estado',estven,'decision',dectechoven,'codtte',codtteven::text,
        'importe',impven,'base',prebaseven,'adicionalRef',adicionalrefven,'adicionalAcordado',adicionalacordadoven,
        'descuento',descuentoven,'comprobante',refcompven,'fechaComprobante',feccompven) r
       FROM public.venta WHERE codven=$1`, [conComprobante.codven])), antes);

    const unidadSinComprobante = await crearUnidadHU021();
    const sinComprobante = await crearVenta(unidadSinComprobante, { clave: claveNueva() });
    await cancelarVentaHU021(sinComprobante.codven, 'Venta cancelada sin comprobante', null);
    await assert.rejects(guardarComprobante(sinComprobante.codven, 'F001-HU021-NUEVO'), error('PT623'),
      'nuevo comprobante en venta cancelada sin comprobante previo');
    assert.equal(await propietario(() => escalar<string>(
      'SELECT refcompven r FROM public.venta WHERE codven=$1', [sinComprobante.codven])), null);
  });

  await t.test('HU-032: entrega armada, idempotencia, HU-022 y cancelación conservan la entrega', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const venta = await crearVentaConAcuerdoEntrega(unidad, 'Armada');
    await prepararUnidadEntrega(unidad, { codubi: '2', armado: 'Terminado', techo: 'No requiere' });
    const snapshot = () => propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('unidad',jsonb_build_object('codubi',u.codubi::text,'codtte',u.codtte::text,
        'estado',u.estcomuni,'preparacion',(SELECT to_jsonb(p)-'coduni' FROM public.preparacionunidad p WHERE p.coduni=u.coduni),
        'movimientos',(SELECT count(*)::int FROM public.movimientoubicacion m WHERE m.coduni=u.coduni)),
        'venta',jsonb_build_object('codcli',v.codcli::text,'coduni',v.coduni::text,'importe',v.impven,
          'descuento',v.descuentoven,'estado',v.estven,'responsable',v.codusuresp::text,
          'pagos',(SELECT count(*)::int FROM public.pagoventa p WHERE p.codven=v.codven))) r
       FROM public.venta v JOIN public.unidad u ON u.coduni=v.coduni WHERE v.codven=$1`, [venta.codven]));
    const antes = await snapshot();
    const key = claveNueva();
    const estadoLista = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [venta.codven]);
    assert.equal(estadoLista.estado, 'Lista para entrega');
    await login(3);
    const primera = await registrarEntrega(venta.codven, unidad, '1', 'Armada', { clave: key });
    assert.equal(primera.conflicto, false);
    assert.equal(primera.reutilizada, false);
    assert.equal(primera.estado, 'Entregada');
    const idPrimero = (primera.entrega as Record<string, unknown>).codentrega;
    const proyeccionHU022 = await propietario(() => escalar<Record<string, unknown>>(
      'SELECT public.hu022_proyectar_venta($1) r', [venta.codven]));
    assert.equal((proyeccionHU022.entrega as Record<string, unknown>).codentrega, idPrimero,
      'la ficha/proyección HU-022 obtiene la entrega desde la fuente HU-032');
    const replay = await registrarEntrega(venta.codven, unidad, '1', 'Armada', { clave: key });
    assert.equal(replay.reutilizada, true);
    assert.equal((replay.entrega as Record<string, unknown>).codentrega, idPrimero);
    await assert.rejects(registrarEntrega(venta.codven, unidad, '1', 'Armada', {
      clave: key, receptor: 'Otro receptor'
    }), error('PT698'));
    const conflicto = await registrarEntrega(venta.codven, unidad, '1', 'Armada', { clave: claveNueva() });
    assert.equal(conflicto.conflicto, true);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [venta.codven])), 1);
    assert.deepEqual(await snapshot(), antes, 'registrar la entrega no modifica ventas, ubicación, techo, movimientos ni preparación');

    await login(1);
    await assert.rejects(corregirVentaHU022(venta.codven, '2', null, 1), errorHttp('PT700', 409),
      'HU-022 debe bloquear también la corrección solo de comprador tras una entrega');
    const unidadIntercambio = await crearUnidadHU021();
    const ventaIntercambio = await crearVentaConAcuerdoEntrega(unidadIntercambio, 'Embalada');
    const versiones = await propietario(() => escalar<{ a: number; b: number }>(
      `SELECT jsonb_build_object('a',(SELECT hu022_versionrelacion FROM public.venta WHERE codven=$1),
        'b',(SELECT hu022_versionrelacion FROM public.venta WHERE codven=$2)) r`, [venta.codven, ventaIntercambio.codven]));
    await assert.rejects(escalar(
      `SELECT public.hu022_intercambiar_ventas($1,NULL,$2,$3,$4,NULL,$5,$6,'Intercambio tras entrega',$7::uuid) r`,
      [venta.codven, unidadIntercambio, versiones.a, ventaIntercambio.codven, unidad, versiones.b, claveNueva()]), errorHttp('PT700', 409),
      'HU-022 debe bloquear el intercambio si cualquiera de las ventas tiene entrega efectiva');
    const cancelada = await cancelarVentaHU021(venta.codven, 'Cancelación posterior a entrega', null);
    assert.equal(cancelada.entregaConservada, true);
    assert.equal(cancelada.fechaEntrega, '2026-11-14');
    assert.equal(cancelada.unidadLiberada, false);
    assert.equal(cancelada.estadoComercialUnidad, 'Vendida');
    assert.equal(await estadoComercialHU021(unidad), 'Vendida');
    const consulta = await escalar<Record<string, unknown>>('SELECT public.hu032_consultar_entrega($1) r', [venta.codven]);
    assert.equal(consulta.estado, 'Entregada');
    assert.ok(consulta.entrega);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [venta.codven])), 1);
  });

  await t.test('HU-032: intentos simultáneos de entrega conservan una sola fila (PGlite, una sesión)', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const venta = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await prepararUnidadEntrega(unidad, { codubi: '2' });
    const intentos = await Promise.allSettled([
      registrarEntrega(venta.codven, unidad, '1', 'Embalada', { clave: claveNueva() }),
      registrarEntrega(venta.codven, unidad, '1', 'Embalada', { clave: claveNueva() })
    ]);
    const resultados = intentos.filter((item): item is PromiseFulfilledResult<Record<string, unknown>> => item.status === 'fulfilled')
      .map(item => item.value);
    assert.equal(resultados.length, 2);
    assert.equal(resultados.filter(item => item.conflicto === false).length, 1);
    assert.equal(resultados.filter(item => item.conflicto === true).length, 1);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [venta.codven])), 1);
  });

  await t.test('HU-032: tabla de entregas no se consulta directamente por anon ni authenticated', async () => {
    await db.exec('RESET ROLE; SET ROLE anon');
    await assert.rejects(db.query('SELECT * FROM public.hu032_entrega'), error('42501'));
    await login(1);
    await assert.rejects(db.query('SELECT * FROM public.hu032_entrega'), error('42501'));
  });

  await t.test('HU-032: recepción, modalidad y techo físico se revalidan en PostgreSQL', async () => {
    const sedeVent = await propietario(() => escalar<string>(
      "SELECT codubi::text r FROM public.ubicacion WHERE nomubi='Ventanilla HU006'"));
    const sedeComas = await propietario(() => escalar<string>(
      "SELECT codubi::text r FROM public.ubicacion WHERE nomubi='Comas HU006'"));
    const almacen = await propietario(() => escalar<string>(
      "SELECT codubi::text r FROM public.ubicacion WHERE nomubi='Ancón HU006'"));

    const nuevaVenta = async (modalidad: 'Armada' | 'Embalada', decision: 'Por definir' | 'Sin techo' | 'Con techo' = 'Sin techo', codtte?: number) => {
      const unidad = await crearUnidadHU021();
      await login(1);
      const venta = await crearVentaConAcuerdoEntrega(unidad, modalidad, { decision, codtte });
      return { unidad, venta };
    };
    const intentar = async (caso: string, config: (unidad: string, venta: VentaSQL) => Promise<void>,
      modalidad: 'Armada' | 'Embalada' = 'Armada', decision: 'Por definir' | 'Sin techo' | 'Con techo' = 'Sin techo', codtte?: number) => {
      const { unidad, venta } = await nuevaVenta(modalidad, decision, codtte);
      await config(unidad, venta);
      await login(3);
      await assert.rejects(registrarEntrega(venta.codven, unidad, '1', modalidad), error(caso));
    };

    await intentar('PT696', async unidad => prepararUnidadEntrega(unidad, { codubi: almacen }), 'Embalada');
    await intentar('PT696', async unidad => {
      await prepararUnidadEntrega(unidad, { codubi: sedeVent });
      await crearMovimientoActivoHU021(unidad, 'En transito');
    });
    await intentar('PT696', async unidad => prepararUnidadEntrega(unidad, { codubi: sedeComas }));
    await intentar('PT696', async unidad => prepararUnidadEntrega(unidad, { codubi: sedeVent, armado: 'Pendiente' }));
    await intentar('PT696', async unidad => prepararUnidadEntrega(unidad, { codubi: sedeVent }), 'Armada', 'Por definir');
    await intentar('PT696', async unidad => prepararUnidadEntrega(unidad, { codubi: sedeVent }), 'Embalada', 'Por definir');
    const sinIdentificacion = await nuevaVenta('Embalada');
    await prepararUnidadEntrega(sinIdentificacion.unidad, { codubi: sedeVent });
    await propietario(async () => {
      // Simula una ficha histórica/incompleta sin desactivar la guarda para otras pruebas.
      await db.exec('ALTER TABLE public.unidad DISABLE TRIGGER hu002_guardar_unidad');
      try {
        await db.query("UPDATE public.unidad SET nummotuni='' WHERE coduni=$1", [sinIdentificacion.unidad]);
      } finally {
        await db.exec('ALTER TABLE public.unidad ENABLE TRIGGER hu002_guardar_unidad');
      }
    });
    await login(3);
    await assert.rejects(registrarEntrega(sinIdentificacion.venta.codven, sinIdentificacion.unidad, '1', 'Embalada'), error('PT696'));
    const sedeFecha = await nuevaVenta('Embalada');
    await prepararUnidadEntrega(sedeFecha.unidad, { codubi: sedeVent });
    await login(3);
    await assert.rejects(registrarEntrega(sedeFecha.venta.codven, sedeFecha.unidad, '1', 'Embalada',
      { fecha: '2099-01-01' }), error('PT694'));
    await assert.rejects(registrarEntrega(sedeFecha.venta.codven, sedeFecha.unidad, '2', 'Embalada'), error('PT696'),
      'el comprador debe coincidir con la venta');
    await assert.rejects(registrarEntrega(sedeFecha.venta.codven, '99999999', '1', 'Embalada'), error('PT696'),
      'la unidad indicada debe coincidir con la venta');
    await assert.rejects(registrarEntrega(sedeFecha.venta.codven, sedeFecha.unidad, '1', 'Embalada',
      { pendientes: true }), error('PT696'), 'documentos pendientes requieren observación y referencia de guía');

    const ventaCancelada = await nuevaVenta('Embalada');
    await prepararUnidadEntrega(ventaCancelada.unidad, { codubi: sedeVent });
    await login(3);
    await cancelarVentaHU021(ventaCancelada.venta.codven, 'Cancelada antes de entrega', null);
    await assert.rejects(registrarEntrega(ventaCancelada.venta.codven, ventaCancelada.unidad, '1', 'Embalada'), error('PT696'));

    const ventaCorregida = await nuevaVenta('Embalada');
    await prepararUnidadEntrega(ventaCorregida.unidad, { codubi: sedeVent });
    await login(1);
    await corregirVentaHU022(ventaCorregida.venta.codven, '2', null, 1);
    await login(3);
    await assert.rejects(registrarEntrega(ventaCorregida.venta.codven, ventaCorregida.unidad, '1', 'Embalada'), error('PT696'),
      'la solicitud que conserva el comprador anterior no puede entregar una venta ya corregida');
  });

  await t.test('HU-032: venta a crédito y entrega embalada con referencia de guía no altera preparación', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const venta = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await prepararUnidadEntrega(unidad, { codubi: '2', armado: 'Pendiente', techo: 'Pendiente' });
    const entrega = await registrarEntrega(venta.codven, unidad, '1', 'Embalada', {
      pendientes: true, observacionDocumentos: 'Tarjeta y placa pendientes', referenciaGuia: 'GR-REFERENCIA-QA'
    });
    assert.equal(entrega.conflicto, false);
    const item = entrega.entrega as Record<string, unknown>;
    assert.equal(item.modalidad, 'Embalada');
    assert.equal(item.referenciaGuia, 'GR-REFERENCIA-QA');
    const fisico = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object('ubicacion',u.codubi::text,'estado',u.estcomuni,
        'preparacion',(SELECT to_jsonb(p)-'coduni' FROM public.preparacionunidad p WHERE p.coduni=u.coduni),
        'techo',u.codtte::text,'importe',v.impven,'adelanto',
          (SELECT s.monadesep FROM public.separacion s WHERE s.codsep=v.codsep)) r
       FROM public.unidad u JOIN public.venta v ON v.coduni=u.coduni WHERE v.codven=$1`, [venta.codven]));
    assert.equal((fisico.preparacion as Record<string, unknown>).estarmado, 'Pendiente');
    assert.equal((fisico.preparacion as Record<string, unknown>).esttecho, 'Pendiente');
    assert.equal(fisico.ubicacion, '2');
    assert.equal(fisico.estado, 'Vendida');
    assert.equal(Number(fisico.importe), Number(venta.importe));
  });

  await t.test('HU-032: vendedor debe ser responsable vigente; gerente y administradora pueden registrar', async () => {
    const unidadVendedor = await crearUnidadHU021();
    await login(1);
    const ventaVendedor = await crearVentaConAcuerdoEntrega(unidadVendedor, 'Embalada', { responsable: 6 });
    await prepararUnidadEntrega(unidadVendedor, { codubi: '2' });
    await login(3);
    await assert.rejects(registrarEntrega(ventaVendedor.codven, unidadVendedor, '1', 'Embalada'), error('PT697'));
    await login(6);
    assert.equal((await registrarEntrega(ventaVendedor.codven, unidadVendedor, '1', 'Embalada')).conflicto, false);

    const unidadAdmin = await crearUnidadHU021();
    await login(1);
    const ventaAdmin = await crearVentaConAcuerdoEntrega(unidadAdmin, 'Embalada');
    await prepararUnidadEntrega(unidadAdmin, { codubi: '2' });
    await login(2);
    assert.equal((await registrarEntrega(ventaAdmin.codven, unidadAdmin, '1', 'Embalada')).conflicto, false);

    const unidadInactiva = await crearUnidadHU021();
    await login(1);
    const ventaInactiva = await crearVentaConAcuerdoEntrega(unidadInactiva, 'Embalada');
    await prepararUnidadEntrega(unidadInactiva, { codubi: '2' });
    await propietario(() => db.query('UPDATE public.usuario SET estusu=false WHERE codusu=3'));
    await login(3);
    await assert.rejects(registrarEntrega(ventaInactiva.codven, unidadInactiva, '1', 'Embalada'), error('42501'));
    await propietario(() => db.query('UPDATE public.usuario SET estusu=true WHERE codusu=3'));
  });

  await t.test('HU-032: techo Con techo requiere tipo exacto instalado; modalidad requiere acuerdo explícito', async () => {
    const lona = Number(tiposCanonicos['Lona']!.codtte);
    const fibra = Number(tiposCanonicos['Techo clásico de fibra']!.codtte);
    const adicionalLona = Number(tiposCanonicos['Lona']!.adicionalref);
    const unidadExacta = await crearUnidadHU021();
    await login(1);
    await propietario(() => db.query('UPDATE public.unidad SET codtte=$2 WHERE coduni=$1', [unidadExacta, lona]));
    const ventaExacta = await crearVentaConAcuerdoEntrega(unidadExacta, 'Armada', { decision: 'Por definir' });
    await guardarTechoVenta(ventaExacta.codven, 'Con techo', lona, adicionalLona);
    await prepararUnidadEntrega(unidadExacta, { codubi: '2', codtte: String(lona), armado: 'Terminado', techo: 'Instalado' });
    await login(1);
    assert.equal((await registrarEntrega(ventaExacta.codven, unidadExacta, '1', 'Armada')).conflicto, false);

    const unidadNoInstalada = await crearUnidadHU021();
    await login(1);
    await propietario(() => db.query('UPDATE public.unidad SET codtte=$2 WHERE coduni=$1', [unidadNoInstalada, lona]));
    const ventaNoInstalada = await crearVentaConAcuerdoEntrega(unidadNoInstalada, 'Armada', { decision: 'Por definir' });
    await guardarTechoVenta(ventaNoInstalada.codven, 'Con techo', lona, adicionalLona);
    await prepararUnidadEntrega(unidadNoInstalada, { codubi: '2', armado: 'Terminado', techo: 'Pendiente' });
    await assert.rejects(registrarEntrega(ventaNoInstalada.codven, unidadNoInstalada, '1', 'Armada'), error('PT696'));

    const unidadFisicaDistinta = await crearUnidadHU021();
    await login(1);
    await propietario(() => db.query('UPDATE public.unidad SET codtte=$2 WHERE coduni=$1', [unidadFisicaDistinta, fibra]));
    const ventaFisicaDistinta = await crearVentaConAcuerdoEntrega(unidadFisicaDistinta, 'Armada', { decision: 'Por definir' });
    await guardarTechoVenta(ventaFisicaDistinta.codven, 'Con techo', lona, adicionalLona);
    await prepararUnidadEntrega(unidadFisicaDistinta, { codubi: '2', armado: 'Terminado', techo: 'Instalado' });
    await assert.rejects(registrarEntrega(ventaFisicaDistinta.codven, unidadFisicaDistinta, '1', 'Armada'), error('PT696'));

    const unidadSinAcuerdo = await crearUnidadHU021();
    await login(1);
    const ventaSinAcuerdo = await crearVenta(unidadSinAcuerdo, {
      responsable: 3, fecha: '2026-11-14', entrega: 2, techo: { decision: 'Sin techo' }, clave: claveNueva()
    });
    await prepararUnidadEntrega(unidadSinAcuerdo, { codubi: '2' });
    await assert.rejects(registrarEntrega(ventaSinAcuerdo.codven, unidadSinAcuerdo, '1', 'Embalada'), error('PT696'));
  });

  await t.test('HU-032: Sin techo armado requiere compatibilidad física y GET refleja la misma regla; Embalada conserva excepción', async () => {
    const lona = Number(tiposCanonicos['Lona']!.codtte);

    const unidadSinTecho = await crearUnidadHU021();
    await login(1);
    const ventaSinTecho = await crearVentaConAcuerdoEntrega(unidadSinTecho, 'Armada', { decision: 'Sin techo' });
    await prepararUnidadEntrega(unidadSinTecho, { codubi: '2', armado: 'Terminado', techo: 'No requiere' });
    const listaSinTecho = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [ventaSinTecho.codven]);
    assert.equal(listaSinTecho.estado, 'Lista para entrega');
    await login(3);
    assert.equal((await registrarEntrega(ventaSinTecho.codven, unidadSinTecho, '1', 'Armada')).conflicto, false);

    const unidadConTechoAnterior = await crearUnidadHU021();
    await login(1);
    await propietario(() => db.query('UPDATE public.unidad SET codtte=$2 WHERE coduni=$1', [unidadConTechoAnterior, lona]));
    const ventaSinTechoConAnterior = await crearVentaConAcuerdoEntrega(
      unidadConTechoAnterior, 'Armada', { decision: 'Sin techo' });
    await prepararUnidadEntrega(unidadConTechoAnterior, {
      codubi: '2', codtte: String(lona), armado: 'Terminado', techo: 'Instalado'
    });

    const noLista = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [ventaSinTechoConAnterior.codven]);
    assert.equal(noLista.estado, 'Vendida pendiente de entrega');
    assert.ok((noLista.condicionesFaltantes as string[]).some(condicion => condicion.includes('techo físicamente instalado')));
    await login(3);
    await assert.rejects(registrarEntrega(ventaSinTechoConAnterior.codven, unidadConTechoAnterior, '1', 'Armada'), error('PT696'));

    await login(1);
    const versionTecho = Number(await propietario(() => escalar<string>(
      'SELECT versionprep::text r FROM public.preparacionunidad WHERE coduni=$1', [unidadConTechoAnterior])));
    await escalar('SELECT public.hu033_actualizar_preparacion_unidad($1,$2,$3,$4,$5,$6,$7) r', [
      unidadConTechoAnterior, 'Techo', 'Pendiente', versionTecho,
      'Retiro físico del techo anterior confirmado', 'Interno', claveNueva()
    ]);
    const listaTrasRetiro = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [ventaSinTechoConAnterior.codven]);
    assert.equal(listaTrasRetiro.estado, 'Lista para entrega');
    await login(3);
    assert.equal((await registrarEntrega(
      ventaSinTechoConAnterior.codven, unidadConTechoAnterior, '1', 'Armada'
    )).conflicto, false);

    const unidadEmbalada = await crearUnidadHU021();
    await login(1);
    await propietario(() => db.query('UPDATE public.unidad SET codtte=$2 WHERE coduni=$1', [unidadEmbalada, lona]));
    const ventaEmbaladaSinTecho = await crearVentaConAcuerdoEntrega(
      unidadEmbalada, 'Embalada', { decision: 'Sin techo' });
    await prepararUnidadEntrega(unidadEmbalada, {
      codubi: '2', codtte: String(lona), armado: 'Pendiente', techo: 'Pendiente'
    });
    const listaEmbalada = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [ventaEmbaladaSinTecho.codven]);
    assert.equal(listaEmbalada.estado, 'Lista para entrega embalada');
    await login(3);
    assert.equal((await registrarEntrega(
      ventaEmbaladaSinTecho.codven, unidadEmbalada, '1', 'Embalada'
    )).conflicto, false);
  });

  await t.test('HU-021: retorno real conserva entrega, cancelación, finanzas y preparación; habilita reventa y segunda entrega', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const venta1 = await crearVentaConAcuerdoEntrega(unidad, 'Armada');
    await prepararUnidadEntrega(unidad, { codubi: '2', armado: 'Terminado', techo: 'No requiere' });
    await login(3);
    const entrega1 = await registrarEntrega(venta1.codven, unidad, '1', 'Armada');
    assert.equal(entrega1.conflicto, false);
    await login(1);
    const cancelacion = await cancelarVentaHU021(venta1.codven, 'Cancelación posterior a entrega', null);
    assert.equal(cancelacion.unidadLiberada, false);
    assert.equal(await estadoComercialHU021(unidad), 'Vendida');

    const antes = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object(
        'codubi',u.codubi::text,'codtte',u.codtte::text,
        'preparacion',(SELECT pg_catalog.to_jsonb(p)-'coduni' FROM public.preparacionunidad p WHERE p.coduni=u.coduni),
        'importe',v.impven,'base',v.prebaseven,'adicional',v.adicionalacordadoven,'descuento',v.descuentoven,
        'pagos',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)-'codven'),'[]'::jsonb)
          FROM public.pagoventa p WHERE p.codven=v.codven),
        'estadoVenta',v.estven,
        'cancelaciones',(SELECT count(*)::int FROM public.historialcancelacion h WHERE h.codven=v.codven),
        'entregas',(SELECT count(*)::int FROM public.hu032_entrega e WHERE e.codven=v.codven)) r
       FROM public.unidad u JOIN public.venta v ON v.coduni=u.coduni WHERE v.codven=$1`, [venta1.codven]));
    assert.equal(antes.estadoVenta, 'Cancelada');
    assert.equal(antes.entregas, 1);
    assert.equal(antes.cancelaciones, 1);

    const key = claveNueva();
    const retorno = await registrarRetorno(venta1.codven, { clave: key });
    assert.equal(retorno.estado, 'Retornada');
    assert.equal(retorno.estadoComercialUnidad, 'Disponible');
    assert.equal(retorno.reutilizada, false);
    const eventoRetorno = retorno.retorno as Record<string, unknown>;
    assert.equal(eventoRetorno.fechaRetorno, '2026-11-18');
    assert.equal(eventoRetorno.estadoComercialResultante, 'Disponible');
    assert.equal((eventoRetorno.registradoPor as Record<string, unknown>).codusu, '1');
    assert.equal((eventoRetorno.ubicacion as Record<string, unknown>).codubi, '2');
    assert.equal(await estadoComercialHU021(unidad), 'Disponible');
    const despues = await propietario(() => escalar<Record<string, unknown>>(
      `SELECT jsonb_build_object(
        'codubi',u.codubi::text,'codtte',u.codtte::text,
        'preparacion',(SELECT pg_catalog.to_jsonb(p)-'coduni' FROM public.preparacionunidad p WHERE p.coduni=u.coduni),
        'importe',v.impven,'base',v.prebaseven,'adicional',v.adicionalacordadoven,'descuento',v.descuentoven,
        'pagos',(SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p)-'codven'),'[]'::jsonb)
          FROM public.pagoventa p WHERE p.codven=v.codven),
        'estadoVenta',v.estven,
        'cancelaciones',(SELECT count(*)::int FROM public.historialcancelacion h WHERE h.codven=v.codven),
        'entregas',(SELECT count(*)::int FROM public.hu032_entrega e WHERE e.codven=v.codven),
        'retornos',(SELECT count(*)::int FROM public.hu021_retorno r WHERE r.codven=v.codven)) r
       FROM public.unidad u JOIN public.venta v ON v.coduni=u.coduni WHERE v.codven=$1`, [venta1.codven]));
    assert.deepEqual(despues, { ...antes, codubi: '2', retornos: 1 },
      'el retorno solo cambia la ubicación y el estado comercial; no altera la venta, dinero, cancelación, entrega ni preparación/techo');

    const consultaEntrega = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [venta1.codven]);
    assert.equal(consultaEntrega.estado, 'Retornada');
    assert.equal(consultaEntrega.estadoVenta, 'Cancelada');
    assert.ok(consultaEntrega.entrega, 'la entrega histórica continúa visible');
    assert.ok(consultaEntrega.retorno, 'la consulta expone el retorno');
    assert.equal(consultaEntrega.estadoComercialUnidad, 'Disponible');
    assert.equal((consultaEntrega.ubicacionActual as Record<string, unknown>).codubi, '2');
    const consultaCancelacion = await escalar<Record<string, unknown>>(
      'SELECT public.hu021_consultar_cancelacion_venta($1) r', [venta1.codven]);
    assert.ok(consultaCancelacion.entrega);
    assert.ok(consultaCancelacion.retorno);
    assert.equal(consultaCancelacion.estadoComercialUnidad, 'Disponible');

    const replay = await registrarRetorno(venta1.codven, { clave: key });
    assert.equal(replay.reutilizada, true);
    assert.equal((replay.retorno as Record<string, unknown>).codretorno, eventoRetorno.codretorno);
    await assert.rejects(registrarRetorno(venta1.codven, { clave: key, observacion: 'Payload distinto' }), errorHttp('PT704', 409));
    await assert.rejects(registrarRetorno(venta1.codven, { clave: key, codubi: '999999' }), errorHttp('PT704', 409),
      'la clave se compara antes de revalidar una ubicación modificada');
    await assert.rejects(registrarRetorno(venta1.codven), errorHttp('PT705', 409));
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu021_retorno WHERE codven=$1', [venta1.codven])), 1);
    await assert.rejects(db.query('SELECT * FROM public.hu021_retorno'), error('42501'),
      'authenticated no puede leer directamente la tabla de retornos');
    await db.exec('RESET ROLE; SET ROLE anon');
    await assert.rejects(db.query('SELECT * FROM public.hu021_retorno'), error('42501'),
      'anon tampoco puede leer directamente la tabla de retornos');
    await login(1);
    await assert.rejects(propietario(() => db.query(
      "UPDATE public.hu021_retorno SET observacion='edición no permitida' WHERE codven=$1", [venta1.codven]
    )), error('42501'), 'el evento de retorno es append-only');

    await login(1);
    const venta2 = await crearVentaConAcuerdoEntrega(unidad, 'Armada');
    await prepararUnidadEntrega(unidad, { codubi: '2', armado: 'Terminado', techo: 'No requiere' });
    await login(3);
    const entrega2 = await registrarEntrega(venta2.codven, unidad, '1', 'Armada');
    assert.equal(entrega2.conflicto, false, 'se permite entregar una reventa sin borrar la entrega histórica anterior');
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE coduni=$1', [unidad])), 2);
    const consultaVenta1 = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [venta1.codven]);
    assert.equal(consultaVenta1.estado, 'Retornada');
    assert.equal(consultaVenta1.estadoComercialUnidad, 'Vendida',
      'la proyección conserva el retorno histórico y muestra el compromiso comercial actual');
  });

  await t.test('HU-021: permisos, estados, datos inválidos e idempotencia del retorno se validan en PostgreSQL', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const ventaActiva = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await prepararUnidadEntrega(unidad, { codubi: '2' });
    await assert.rejects(registrarRetorno(ventaActiva.codven), errorHttp('PT703', 409), 'una venta todavía activa no se retorna');
    await cancelarVentaHU021(ventaActiva.codven, 'Cancelada sin entrega', null);
    await assert.rejects(registrarRetorno(ventaActiva.codven), errorHttp('PT703', 409), 'cancelación sin entrega no acredita retorno');
    await assert.rejects(registrarRetorno('999999'), errorHttp('PT702', 404), 'venta inexistente');
    await assert.rejects(registrarRetorno(ventaActiva.codven, { fecha: null }), errorHttp('PT701', 400));
    await assert.rejects(registrarRetorno(ventaActiva.codven, { condicion: '  ' }), errorHttp('PT701', 400));
    await assert.rejects(registrarRetorno(ventaActiva.codven, { observacion: null }), errorHttp('PT701', 400));
    const ventaEntregada = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    const entrega = await registrarEntrega(ventaEntregada.codven, unidad, '1', 'Embalada');
    assert.equal(entrega.conflicto, false);
    await cancelarVentaHU021(ventaEntregada.codven, 'Cancelada después de entrega', null);
    const almacenActivo = await propietario(() => escalar<string>(
      "SELECT codubi::text r FROM public.ubicacion WHERE tipubi='Almacen' AND estubi IS TRUE LIMIT 1"));
    const proveedorActivo = await propietario(() => escalar<string>(
      "SELECT codubi::text r FROM public.ubicacion WHERE tipubi='Proveedor' AND estubi IS TRUE LIMIT 1"));
    const almacenInactivo = await propietario(() => escalar<string>(
      "INSERT INTO public.ubicacion(nomubi,tipubi,estubi) VALUES ('HU021 Retorno Inactivo QA','Almacen',false) RETURNING codubi::text r"));
    assert.ok(almacenActivo);
    assert.ok(proveedorActivo);
    await assert.rejects(registrarRetorno(ventaEntregada.codven, { codubi: proveedorActivo }), errorHttp('PT701', 400),
      'una ubicación Proveedor no es una ubicación EPSA para retornar la unidad');
    await assert.rejects(registrarRetorno(ventaEntregada.codven, { codubi: almacenInactivo }), errorHttp('PT701', 400),
      'un Almacen inactivo no es válido para el retorno');
    await assert.rejects(registrarRetorno(ventaEntregada.codven, { codubi: '999999' }), errorHttp('PT701', 400),
      'una ubicación inexistente no es válida para retorno');
    await login(2);
    await assert.rejects(registrarRetorno(ventaEntregada.codven), error('42501'), 'Administradora no puede registrar retorno');
    await login(3);
    await assert.rejects(registrarRetorno(ventaEntregada.codven), error('42501'), 'Vendedor no puede registrar retorno');
    await db.exec('RESET ROLE; SET ROLE anon');
    await assert.rejects(registrarRetorno(ventaEntregada.codven), error('42501'), 'anon no puede ejecutar la RPC');
    await login(1);
    const resultado = await registrarRetorno(ventaEntregada.codven, { codubi: almacenActivo });
    assert.equal(resultado.estado, 'Retornada');
    assert.equal((resultado.ubicacionActual as Record<string, unknown>).codubi, almacenActivo,
      'un Almacen activo también se acepta como ubicación física de retorno');
    assert.equal(((resultado.retorno as Record<string, unknown>).ubicacion as Record<string, unknown>).tipo, 'Almacen');
  });

  await t.test('HU-021: retorno conserva estado Separada si existe otra separación activa', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const venta = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await prepararUnidadEntrega(unidad, { codubi: '2' });
    await registrarEntrega(venta.codven, unidad, '1', 'Embalada');
    await cancelarVentaHU021(venta.codven, 'Cancelada después de entrega', null);
    await crearSeparacionComercialResidualHU021(unidad);
    const resultado = await registrarRetorno(venta.codven);
    assert.equal(resultado.estadoComercialUnidad, 'Separada');
    assert.equal(await estadoComercialHU021(unidad), 'Separada');
  });

  await t.test('HU-017 CP-017-10: cancelar la última venta reconcilia lead una vez y conserva finanzas', async () => {
    const codlea = await crearLeadHU017(3, 'Nuevo', 1, 1); const unidad = await crearUnidadHU021();
    await login(1);
    const venta = await crearVenta(unidad, { codcli: 1, codlea: Number(codlea), clave: claveNueva(), pagos: [{
      monto: 100, fecha: '2026-12-04', medioPago: 'Efectivo', referencia: null, rutaEvidencia: null,
      observacion: 'Pago conservado', ingresoConfirmado: true, codusuConfirmador: null
    }] });
    const key = claveNueva();
    const primera = await cancelarVentaHU021(venta.codven, 'Desistimiento confirmado', 'Pago conservado', key);
    assert.deepEqual(primera.lead, { codlea, etapa: 'En seguimiento' });
    assert.equal((await cancelarVentaHU021(venta.codven, 'Desistimiento confirmado', 'Pago conservado', key)).reutilizada, true);
    await assert.rejects(cancelarVentaHU021(venta.codven, 'Otro motivo', null), errorHttp('PT654', 409));
    const estado = await propietario(() => escalar<{ estado: string; etapa: string; version: number; cancelaciones: number;
      transiciones: number; codven: string; motivo: string; actor: string; fechaServidor: boolean;
      importe: number; pagos: number; pagado: number; unidad: string }>(
      `SELECT pg_catalog.jsonb_build_object('estado',v.estven,'etapa',l.estlea,'version',l.versionetlea,
        'cancelaciones',(SELECT count(*)::int FROM public.historialcancelacion c WHERE c.codven=v.codven),
        'transiciones',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Cancelacion'),
        'codven',(SELECT h.codven::text FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Cancelacion'),
        'motivo',(SELECT h.motivo FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Cancelacion'),
        'actor',(SELECT h.codusu::text FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Cancelacion'),
        'fechaServidor',(SELECT h.fecha > now()-interval '1 minute' FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Cancelacion'),
        'importe',v.impven,'pagos',(SELECT count(*)::int FROM public.pagoventa p WHERE p.codven=v.codven),
        'pagado',(SELECT sum(montopagven) FROM public.pagoventa p WHERE p.codven=v.codven),'unidad',u.estcomuni) r
       FROM public.venta v JOIN public.lead l ON l.codlea=v.codlea JOIN public.unidad u ON u.coduni=v.coduni
       WHERE v.codven=$1`, [venta.codven]));
    assert.deepEqual(estado, { estado: 'Cancelada', etapa: 'En seguimiento', version: 3,
      cancelaciones: 1, transiciones: 1, codven: venta.codven, motivo: 'Desistimiento confirmado',
      actor: '1', fechaServidor: true, importe: venta.importe, pagos: 1, pagado: 100, unidad: 'Disponible' });
  });

  await t.test('HU-017 CP-017-11: una venta restante mantiene Convertido hasta cancelar la última', async () => {
    const codlea = await crearLeadHU017(3, 'Nuevo', 1, 1); const unidadA = await crearUnidadHU021();
    const unidadB = await crearUnidadHU021(); await login(1);
    const a = await crearVenta(unidadA, { codcli: 1, codlea: Number(codlea), clave: claveNueva() });
    const b = await crearVenta(unidadB, { codcli: 1, codlea: Number(codlea), clave: claveNueva() });
    const keyA = claveNueva();
    await cancelarVentaHU021(a.codven, 'Cancelar una', null, keyA);
    await cancelarVentaHU021(a.codven, 'Cancelar una', null, keyA);
    const intermedio = await propietario(() => escalar<{ etapa: string; version: number; transiciones: number; vigentes: number }>(
      `SELECT pg_catalog.jsonb_build_object('etapa',l.estlea,'version',l.versionetlea,
        'transiciones',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Cancelacion'),
        'vigentes',(SELECT count(*)::int FROM public.venta v WHERE v.codlea=l.codlea AND v.estven<>'Cancelada')) r
       FROM public.lead l WHERE l.codlea=$1`, [codlea]));
    assert.deepEqual(intermedio, { etapa: 'Convertido', version: 2, transiciones: 0, vigentes: 1 });
    await cancelarVentaHU021(b.codven, 'Cancelar última', null);
    const final = await propietario(() => escalar<{ etapa: string; version: number; transiciones: number }>(
      `SELECT pg_catalog.jsonb_build_object('etapa',estlea,'version',versionetlea,
        'transiciones',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=lead.codlea AND h.origen='Cancelacion')) r
       FROM public.lead WHERE codlea=$1`, [codlea]));
    assert.deepEqual(final, { etapa: 'En seguimiento', version: 3, transiciones: 1 });
  });

  await t.test('HU-017 HU-021: fallo de historial revierte cancelación, unidad y auditorías en conjunto', async () => {
    const codlea = await crearLeadHU017(3, 'Nuevo', 1, 1); const unidad = await crearUnidadHU021(); await login(1);
    const venta = await crearVenta(unidad, { codcli: 1, codlea: Number(codlea), clave: claveNueva() });
    const key = claveNueva();
    await propietario(() => db.exec(`
      CREATE FUNCTION public.hu017_test_fallar_cancelacion() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.origen='Cancelacion' THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='fallo inyectado'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER hu017_test_fallar_cancelacion BEFORE INSERT ON public.historialetapalead
      FOR EACH ROW EXECUTE FUNCTION public.hu017_test_fallar_cancelacion();`));
    await assert.rejects(cancelarVentaHU021(venta.codven, 'Cancelar con fallo', null, key), error('P0001'));
    await propietario(() => db.exec('DROP TRIGGER hu017_test_fallar_cancelacion ON public.historialetapalead; DROP FUNCTION public.hu017_test_fallar_cancelacion()'));
    const estado = await propietario(() => escalar<{ venta: string; unidad: string; etapa: string; version: number;
      logCancelacion: number; historialEtapa: number; fecha: string | null }>(
      `SELECT pg_catalog.jsonb_build_object('venta',v.estven,'unidad',u.estcomuni,'etapa',l.estlea,'version',l.versionetlea,
        'logCancelacion',(SELECT count(*)::int FROM public.historialcancelacion c WHERE c.idempotencia=$2::uuid),
        'historialEtapa',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Cancelacion'),
        'fecha',v.feccanven::text) r
       FROM public.venta v JOIN public.unidad u ON u.coduni=v.coduni JOIN public.lead l ON l.codlea=v.codlea WHERE v.codven=$1`,
      [venta.codven, key]));
    assert.deepEqual(estado, { venta: 'Registrada', unidad: 'Vendida', etapa: 'Convertido', version: 2,
      logCancelacion: 0, historialEtapa: 0, fecha: null });
  });

  await t.test('HU-017 CP-017-12: corrección de moto e intercambio conservan lead, etapa, pagos y versión', async () => {
    const leadA = await crearLeadHU017(3, 'Nuevo', 1, 1); const leadB = await crearLeadHU017(3, 'Nuevo', 1, 1);
    const unidadA = await crearUnidadHU021(); const unidadB = await crearUnidadHU021(); const unidadLibre = await crearUnidadHU021();
    await login(1);
    const ventaA = await crearVenta(unidadA, { codcli: 1, codlea: Number(leadA), clave: claveNueva() });
    const ventaB = await crearVenta(unidadB, { codcli: 1, codlea: Number(leadB), clave: claveNueva() });
    const antes = await propietario(() => escalar<{ versionA: number; versionB: number; eventosA: number; eventosB: number;
      importe: number; pagos: number }>(
      `SELECT pg_catalog.jsonb_build_object('versionA',(SELECT versionetlea FROM public.lead WHERE codlea=$2),
        'versionB',(SELECT versionetlea FROM public.lead WHERE codlea=$3),
        'eventosA',(SELECT count(*)::int FROM public.historialetapalead WHERE codlea=$2),
        'eventosB',(SELECT count(*)::int FROM public.historialetapalead WHERE codlea=$3),
        'importe',(SELECT impven FROM public.venta WHERE codven=$1),
        'pagos',(SELECT count(*)::int FROM public.pagoventa WHERE codven=$1)) r`, [ventaA.codven, leadA, leadB]));
    const verA = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [ventaA.codven]));
    await corregirVentaHU022(ventaA.codven, null, unidadLibre, verA);
    const trasCambio = await propietario(() => escalar<{ codlea: string; etapa: string; version: number; eventos: number;
      importe: number; pagos: number }>(
      `SELECT pg_catalog.jsonb_build_object('codlea',v.codlea::text,'etapa',l.estlea,'version',l.versionetlea,
        'eventos',(SELECT count(*)::int FROM public.historialetapalead WHERE codlea=l.codlea),
        'importe',v.impven,'pagos',(SELECT count(*)::int FROM public.pagoventa WHERE codven=v.codven)) r
       FROM public.venta v JOIN public.lead l ON l.codlea=v.codlea WHERE v.codven=$1`, [ventaA.codven]));
    assert.deepEqual(trasCambio, { codlea: leadA, etapa: 'Convertido', version: antes.versionA,
      eventos: antes.eventosA, importe: antes.importe, pagos: antes.pagos });
    const verAIntercambio = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [ventaA.codven]));
    const verBIntercambio = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [ventaB.codven]));
    await escalar('SELECT public.hu022_intercambiar_ventas($1,NULL,$2,$3,$4,NULL,$5,$6,$7,$8::uuid) r',
      [ventaA.codven, unidadB, verAIntercambio, ventaB.codven, unidadLibre, verBIntercambio,
        'Intercambio de moto sin alterar leads', claveNueva()]);
    const despuesIntercambio = await propietario(() => escalar<{ leads: string[]; versiones: number[]; eventos: number[] }>(
      `SELECT pg_catalog.jsonb_build_object(
        'leads',ARRAY(SELECT codlea::text FROM public.venta WHERE codven IN ($1,$2) ORDER BY codven),
        'versiones',ARRAY(SELECT versionetlea FROM public.lead WHERE codlea IN ($3,$4) ORDER BY codlea),
        'eventos',ARRAY(SELECT (SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=l.codlea)
          FROM public.lead l WHERE l.codlea IN ($3,$4) ORDER BY l.codlea)) r`, [ventaA.codven, ventaB.codven, leadA, leadB]));
    assert.deepEqual(despuesIntercambio, { leads: [leadA, leadB], versiones: [antes.versionA, antes.versionB],
      eventos: [antes.eventosA, antes.eventosB] });
  });

  await t.test('HU-017 CP-017-13: mover venta a otro lead registra ambas transiciones y replay no duplica', async () => {
    const leadA = await crearLeadHU017(3, 'Nuevo', 1, 1); const leadB = await crearLeadHU017(3, 'Nuevo', 1, 1);
    const unidad = await crearUnidadHU021(); await login(1);
    const venta = await crearVenta(unidad, { codcli: 1, codlea: Number(leadA), clave: claveNueva() });
    const preview = await escalar<{ venta: { lead: { codlea: string; etapa: string } | null } }>(
      'SELECT public.hu022_preview_correccion_venta($1) r', [venta.codven]);
    assert.deepEqual(preview.venta.lead, { codlea: leadA, etapa: 'Convertido' });
    const ver = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [venta.codven]));
    const clave = claveNueva(); const motivo = 'Corrección del lead vinculado';
    const resultado = await corregirVentaLeadHU022(venta.codven, null, null, ver, true, leadB, motivo, clave);
    assert.deepEqual((resultado.operaciones as Array<Record<string, unknown>>)[0]?.lead, { codlea: leadB, etapa: 'Convertido' });
    assert.equal((await corregirVentaLeadHU022(venta.codven, null, null, ver, true, leadB, motivo, clave)).reutilizada, true);
    await assert.rejects(corregirVentaLeadHU022(venta.codven, null, null, ver, true, null, motivo, clave), errorHttp('PT687', 409));
    const leadC = await crearLeadHU017(3, 'Nuevo', 1, 1);
    await assert.rejects(corregirVentaLeadHU022(venta.codven, null, null, ver, true, leadC, motivo, clave), errorHttp('PT687', 409));
    const historial = await propietario(() => escalar<{ codlea: string; etapaA: string; verA: number; etapaB: string;
      verB: number; a: number; b: number; actorA: string; actorB: string; motivoA: string; motivoB: string }>(
      `SELECT pg_catalog.jsonb_build_object('codlea',v.codlea::text,'etapaA',a.estlea,'verA',a.versionetlea,
        'etapaB',b.estlea,'verB',b.versionetlea,
        'a',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=a.codlea AND h.origen='Correccion'),
        'b',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=b.codlea AND h.origen='Correccion'),
        'actorA',(SELECT codusu::text FROM public.historialetapalead h WHERE h.codlea=a.codlea AND h.origen='Correccion'),
        'actorB',(SELECT codusu::text FROM public.historialetapalead h WHERE h.codlea=b.codlea AND h.origen='Correccion'),
        'motivoA',(SELECT motivo FROM public.historialetapalead h WHERE h.codlea=a.codlea AND h.origen='Correccion'),
        'motivoB',(SELECT motivo FROM public.historialetapalead h WHERE h.codlea=b.codlea AND h.origen='Correccion')) r
       FROM public.venta v JOIN public.lead a ON a.codlea=$2 JOIN public.lead b ON b.codlea=$3 WHERE v.codven=$1`,
      [venta.codven, leadA, leadB]));
    assert.deepEqual(historial, { codlea: leadB, etapaA: 'En seguimiento', verA: 3, etapaB: 'Convertido', verB: 2,
      a: 1, b: 1, actorA: '1', actorB: '1', motivoA: motivo, motivoB: motivo });
  });

  await t.test('HU-017: otra venta conserva Convertido al mover vínculo y codleaNuevo null lo elimina', async () => {
    const leadA = await crearLeadHU017(3, 'Nuevo', 1, 1); const leadB = await crearLeadHU017(3, 'Nuevo', 1, 1);
    const unidadA = await crearUnidadHU021(); const unidadOtra = await crearUnidadHU021(); await login(1);
    const a = await crearVenta(unidadA, { codcli: 1, codlea: Number(leadA), clave: claveNueva() });
    await crearVenta(unidadOtra, { codcli: 1, codlea: Number(leadA), clave: claveNueva() });
    const verA = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [a.codven]));
    await corregirVentaLeadHU022(a.codven, null, null, verA, true, leadB, 'Mover una de dos ventas');
    const viejo = await propietario(() => escalar<{ etapa: string; version: number; eventos: number; ventasVigentes: number }>(
      `SELECT pg_catalog.jsonb_build_object('etapa',estlea,'version',versionetlea,
        'eventos',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=lead.codlea AND h.origen='Correccion'),
        'ventasVigentes',(SELECT count(*)::int FROM public.venta v WHERE v.codlea=lead.codlea AND v.estven<>'Cancelada')) r
       FROM public.lead WHERE codlea=$1`, [leadA]));
    assert.deepEqual(viejo, { etapa: 'Convertido', version: 2, eventos: 0, ventasVigentes: 1 });
    const verB = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [a.codven]));
    const quitado = await corregirVentaLeadHU022(a.codven, null, null, verB, true, null, 'Quitar vínculo');
    assert.equal((quitado.operaciones as Array<Record<string, unknown>>)[0]?.lead, null);
    assert.equal(await propietario(() => escalar<string | null>('SELECT codlea::text r FROM public.venta WHERE codven=$1', [a.codven])), null);
    assert.equal(await propietario(() => escalar<string>('SELECT estlea r FROM public.lead WHERE codlea=$1', [leadA])), 'Convertido');
  });

  await t.test('HU-017: buyer-lead incompatible rechaza; lead sin comprador permite cambio de comprador', async () => {
    const lead = await crearLeadHU017(3, 'Nuevo', 1, 1); const unidad = await crearUnidadHU021(); await login(1);
    const venta = await crearVenta(unidad, { codcli: 1, codlea: Number(lead), clave: claveNueva() });
    const ver = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [venta.codven]));
    await assert.rejects(corregirVentaLeadHU022(venta.codven, '2', null, ver, false, null), errorHttp('PT740', 409));
    await assert.rejects(corregirVentaLeadHU022(venta.codven, '2', null, ver, true, lead), errorHttp('PT740', 409));
    const intacta = await propietario(() => escalar<{ codcli: string; codlea: string; estado: string; etapa: string; eventos: number }>(
      `SELECT pg_catalog.jsonb_build_object('codcli',v.codcli::text,'codlea',v.codlea::text,'estado',u.estcomuni,
        'etapa',l.estlea,'eventos',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.codlea=l.codlea AND h.origen='Correccion')) r
       FROM public.venta v JOIN public.unidad u ON u.coduni=v.coduni JOIN public.lead l ON l.codlea=v.codlea WHERE v.codven=$1`, [venta.codven]));
    assert.deepEqual(intacta, { codcli: '1', codlea: lead, estado: 'Vendida', etapa: 'Convertido', eventos: 0 });
    const sinVinculo = await corregirVentaLeadHU022(venta.codven, '2', null, ver, true, null, 'Cambio de cliente sin lead');
    assert.equal((sinVinculo.operaciones as Array<Record<string, unknown>>)[0]?.lead, null);
    assert.equal(await propietario(() => escalar<string>('SELECT estlea r FROM public.lead WHERE codlea=$1', [lead])), 'En seguimiento');

    const leadSinCliente = await crearLeadHU017(3, 'Nuevo', 1, null); const unidadNueva = await crearUnidadHU021();
    await login(2);
    const ventaAdmin = await crearVenta(unidadNueva, { codcli: 1, codlea: Number(leadSinCliente), clave: claveNueva() });
    const verAdmin = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [ventaAdmin.codven]));
    const admin = await corregirVentaLeadHU022(ventaAdmin.codven, '2', null, verAdmin, true, leadSinCliente,
      'Mantener lead sin comprador asociado');
    assert.deepEqual((admin.operaciones as Array<Record<string, unknown>>)[0]?.lead,
      { codlea: leadSinCliente, etapa: 'Convertido' });
    assert.equal(await propietario(() => escalar<string | null>('SELECT codcli::text r FROM public.lead WHERE codlea=$1', [leadSinCliente])), null);

    const leadCompradorNuevo = await crearLeadHU017(3, 'Nuevo', 1, 2);
    const leadNeutro = await crearLeadHU017(3, 'Nuevo', 1, null); const unidadCompradorNuevo = await crearUnidadHU021();
    await login(1);
    const ventaConLeadNeutro = await crearVenta(unidadCompradorNuevo, { codcli: 1,
      codlea: Number(leadNeutro), clave: claveNueva() });
    const verNeutro = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [ventaConLeadNeutro.codven]));
    const cambioACompradorLead = await corregirVentaLeadHU022(ventaConLeadNeutro.codven, '2', null, verNeutro,
      true, leadCompradorNuevo, 'Seleccionar lead del comprador nuevo');
    assert.deepEqual((cambioACompradorLead.operaciones as Array<Record<string, unknown>>)[0]?.lead,
      { codlea: leadCompradorNuevo, etapa: 'Convertido' });
  });

  await t.test('HU-017: lead destino inexistente y seguridad de la nueva firma HU-022', async () => {
    const codlea = await crearLeadHU017(3, 'Nuevo', 1, 1); const unidad = await crearUnidadHU021(); await login(1);
    const venta = await crearVenta(unidad, { codcli: 1, codlea: Number(codlea), clave: claveNueva() });
    const ver = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [venta.codven]));
    await assert.rejects(corregirVentaLeadHU022(venta.codven, null, null, ver, true, '999999', 'Lead no encontrado'), errorHttp('PT739', 404));
    assert.equal(await propietario(() => escalar<string>('SELECT codlea::text r FROM public.venta WHERE codven=$1', [venta.codven])), codlea);
    const permisos = await propietario(() => escalar<{ anon: boolean; authenticated: boolean; interno: boolean }>(
      `SELECT pg_catalog.jsonb_build_object(
        'anon',has_function_privilege('anon','public.hu022_corregir_venta(bigint,bigint,bigint,integer,text,uuid,boolean,bigint)','EXECUTE'),
        'authenticated',has_function_privilege('authenticated','public.hu022_corregir_venta(bigint,bigint,bigint,integer,text,uuid,boolean,bigint)','EXECUTE'),
        'interno',has_function_privilege('authenticated','public.hu022_corregir_venta_hu017_negocio(bigint,bigint,bigint,integer,text,uuid,boolean,bigint)','EXECUTE')) r`));
    assert.deepEqual(permisos, { anon: false, authenticated: true, interno: false });
  });

  await t.test('HU-017 HU-022: fallo al guardar transición de lead revierte relación y auditoría de corrección', async () => {
    const leadA = await crearLeadHU017(3, 'Nuevo', 1, 1); const leadB = await crearLeadHU017(3, 'Nuevo', 1, 1);
    const unidad = await crearUnidadHU021(); await login(1);
    const venta = await crearVenta(unidad, { codcli: 1, codlea: Number(leadA), clave: claveNueva() });
    const ver = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [venta.codven]));
    await propietario(() => db.exec(`
      CREATE FUNCTION public.hu017_test_fallar_correccion() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.origen='Correccion' THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='fallo inyectado'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER hu017_test_fallar_correccion BEFORE INSERT ON public.historialetapalead
      FOR EACH ROW EXECUTE FUNCTION public.hu017_test_fallar_correccion();`));
    await assert.rejects(corregirVentaLeadHU022(venta.codven, null, null, ver, true, leadB, 'Forzar rollback'), error('P0001'));
    await propietario(() => db.exec('DROP TRIGGER hu017_test_fallar_correccion ON public.historialetapalead; DROP FUNCTION public.hu017_test_fallar_correccion()'));
    const estado = await propietario(() => escalar<{ lead: string; etapaA: string; etapaB: string; verA: number; verB: number;
      correcciones: number; codcor: number }>(
      `SELECT pg_catalog.jsonb_build_object('lead',v.codlea::text,'etapaA',a.estlea,'etapaB',b.estlea,
        'verA',a.versionetlea,'verB',b.versionetlea,
        'correcciones',(SELECT count(*)::int FROM public.historialetapalead h WHERE h.origen='Correccion' AND h.codven=v.codven),
        'codcor',(SELECT count(*)::int FROM public.hu022_correccion_relacion_detalle d WHERE d.codven=v.codven)) r
       FROM public.venta v JOIN public.lead a ON a.codlea=$2 JOIN public.lead b ON b.codlea=$3 WHERE v.codven=$1`,
      [venta.codven, leadA, leadB]));
    assert.deepEqual(estado, { lead: leadA, etapaA: 'Convertido', etapaB: 'Nuevo', verA: 2, verB: 1,
      correcciones: 0, codcor: 0 });
  });

  await t.test('HU-021: solicitudes locales simultáneas de retorno no duplican el evento (PGlite, una sesión)', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const venta = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await prepararUnidadEntrega(unidad, { codubi: '2' });
    await registrarEntrega(venta.codven, unidad, '1', 'Embalada');
    await cancelarVentaHU021(venta.codven, 'Cancelada para retorno', null);
    const intentos = await Promise.allSettled([
      registrarRetorno(venta.codven), registrarRetorno(venta.codven)
    ]);
    assert.equal(intentos.filter(item => item.status === 'fulfilled').length, 1);
    const fallido = intentos.find(item => item.status === 'rejected') as PromiseRejectedResult;
    assert.ok(errorHttp('PT705', 409)(fallido.reason), 'el segundo intento mantiene PT705 dentro del sobre HTTP 409');
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu021_retorno WHERE codven=$1', [venta.codven])), 1);
  });

  await t.test('HU-020: historial cronológico agregado, paginación, filtros y redacción HU-022 para vendedor', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const venta = await crearVenta(unidad, { codcli: 1, clave: claveNueva() });
    await login(1);
    const version = await propietario(() => escalar<number>('SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [venta.codven]));
    await corregirVentaHU022(venta.codven, '2', null, version);
    const admin = await escalar<Record<string, unknown>>(
      "SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r", [unidad]);
    const items = admin.items as Array<Record<string, unknown>>;
    assert.ok(items.some(item => item.tipo === 'COMPRA_REGISTRADA'));
    assert.ok(items.some(item => item.tipo === 'FACTURA_COMPRA_REGISTRADA'));
    assert.ok(items.some(item => item.tipo === 'UNIDAD_IDENTIFICADA'));
    const correccion = items.find(item => item.tipo === 'CORRECCION_RELACION');
    assert.ok(correccion);
    assert.equal((correccion.detalle as Record<string, unknown>).compradorAnterior &&
      ((correccion.detalle as Record<string, unknown>).compradorAnterior as Record<string, unknown>).codcli, '1');
    assert.equal(admin.total, items.length);
    assert.deepEqual(admin.unidad, {
      coduni: unidad,
      nummotuni: await propietario(() => escalar<string>('SELECT nummotuni r FROM public.unidad WHERE coduni=$1', [unidad])),
      chauni: await propietario(() => escalar<string>('SELECT chauni r FROM public.unidad WHERE coduni=$1', [unidad]))
    });
    assert.equal(items[0]?.fechaHora !== null, true);
    assert.equal((items[0]?.id as string).length > 0, true);
    assert.equal((correccion.tipo as string), 'CORRECCION_RELACION');
    assert.equal((correccion.resumen as string), 'Se realizó una corrección de relación');
    assert.ok('autor' in correccion && 'referencias' in correccion);

    await login(2);
    const adminResult = await escalar<Record<string, unknown>>(
      "SELECT public.hu020_consultar_historial($1::bigint,'Comercial',100,0) r", [unidad]);
    const eventoAdmin = (adminResult.items as Array<Record<string, unknown>>)
      .find(item => item.tipo === 'CORRECCION_RELACION');
    assert.ok(eventoAdmin);
    assert.deepEqual(eventoAdmin.detalle, correccion.detalle);
    assert.ok(eventoAdmin.autor);
    assert.ok(eventoAdmin.referencias);

    const pagina = await escalar<Record<string, unknown>>(
      "SELECT public.hu020_consultar_historial($1::bigint,'Comercial',1,0) r", [unidad]);
    assert.equal(pagina.limite, 1);
    assert.equal(pagina.total, (items.filter(item => item.categoria === 'Comercial')).length);
    assert.equal((pagina.items as unknown[]).length, 1);

    await login(3);
    const vendedor = await escalar<Record<string, unknown>>(
      "SELECT public.hu020_consultar_historial($1::bigint,'Comercial',100,0) r", [unidad]);
    const eventoVendedor = (vendedor.items as Array<Record<string, unknown>>)
      .find(item => item.tipo === 'CORRECCION_RELACION');
    assert.ok(eventoVendedor);
    assert.deepEqual(eventoVendedor.detalle, {});
    assert.equal(eventoVendedor.referencias, null);
    assert.equal(eventoVendedor.autor, null);
    assert.equal(eventoVendedor.resumen, 'Se realizó una corrección de relación');
    assert.doesNotMatch(JSON.stringify(eventoVendedor), /compradorAnterior|compradorNuevo|motivo|codven|coduni|codcor/);
    assert.doesNotMatch(JSON.stringify(eventoVendedor), /Comprador Uno|Comprador Dos/);

    const permisos = await propietario(() => escalar<{ anon: boolean; auth: boolean }>(
      `SELECT jsonb_build_object('anon',has_function_privilege('anon','public.hu020_consultar_historial(bigint,text,integer,integer)','EXECUTE'),
        'auth',has_function_privilege('authenticated','public.hu020_consultar_historial(bigint,text,integer,integer)','EXECUTE')) r`));
    assert.deepEqual(permisos, { anon: false, auth: true });
  });

  await t.test('HU-020 HU-022: una corrección de unidad A a B conserva la atribución temporal y redacta para vendedor', async () => {
    const unidadA = await crearUnidadHU021();
    const unidadB = await crearUnidadHU021();
    await login(3);
    const venta = await crearVenta(unidadA, {
      codcli: 1,
      responsable: 3,
      fecha: '2026-12-09',
      pagos: [{ monto: 100, fecha: '2026-12-09', medioPago: 'Efectivo', referencia: null,
        rutaEvidencia: null, observacion: 'Pago previo a corrección', ingresoConfirmado: true, codusuConfirmador: null }],
      clave: claveNueva()
    });

    const consultar = async (coduni: string) => escalar<{ items: Array<Record<string, unknown>>; total: number }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [coduni]);
    const antesA = await consultar(unidadA);
    const antesB = await consultar(unidadB);
    assert.ok((antesA.items).some(item => item.tipo === 'VENTA_REGISTRADA'));
    assert.ok((antesA.items).some(item => item.tipo === 'PAGO_REGISTRADO'));
    assert.equal(antesB.items.some(item => item.tipo === 'VENTA_REGISTRADA'), false);
    assert.equal(antesB.items.some(item => item.tipo === 'PAGO_REGISTRADO'), false);

    await login(1);
    const version = await propietario(() => escalar<number>(
      'SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [venta.codven]));
    await corregirVentaHU022(venta.codven, null, unidadB, version);
    await propietario(() => db.query(`INSERT INTO public.pagoventa(
      codven,nropagven,codusuautorpag,montopagven,fecpagven,metpagven,refpagven,rutavoucherven,obspagven,
      ingconfpag,codusuconfpag,fecconfpag
    ) VALUES ($1,2,1,50,'2026-12-09','Efectivo',NULL,NULL,'Pago posterior a la corrección',true,1,
      (SELECT c.feccor+interval '1 second' FROM public.hu022_correccion_relacion c
       JOIN public.hu022_correccion_relacion_detalle d USING(codcor) WHERE d.codven=$1))`, [venta.codven]));

    for (const coduni of [unidadA, unidadB]) {
      for (const rol of [1, 2]) {
        await login(rol);
        const historial = await consultar(coduni);
        const correcciones = historial.items.filter(item => item.tipo === 'CORRECCION_RELACION');
        assert.equal(correcciones.length, 1, `una corrección debe aparecer una vez en ${coduni}`);
        const correccion = correcciones[0]!;
        assert.equal(correccion.resumen, 'Se realizó una corrección de relación');
        assert.equal((correccion.detalle as Record<string, unknown>).codven, venta.codven);
        assert.ok(correccion.autor);
        assert.ok(correccion.referencias);
        assert.equal(historial.items.some(item => item.tipo === 'VENTA_REGISTRADA'), coduni === unidadA,
          'la venta permanece atribuida solo a la unidad que tenía al registrarse');
        const pagos = historial.items.filter(item => item.tipo === 'PAGO_REGISTRADO');
        assert.equal(pagos.length, 1, 'cada unidad muestra solo los pagos ocurridos mientras la venta le correspondía');
        assert.equal((pagos[0]!.detalle as Record<string, unknown>).monto, coduni === unidadA ? 100 : 50);
      }
    }

    for (const coduni of [unidadA, unidadB]) {
      await login(3);
      const historial = await consultar(coduni);
      const correccion = historial.items.find(item => item.tipo === 'CORRECCION_RELACION');
      assert.ok(correccion, `el vendedor debe ver el marcador neutro en ${coduni}`);
      assert.equal(correccion.resumen, 'Se realizó una corrección de relación');
      assert.deepEqual(correccion.detalle, {});
      assert.equal(correccion.autor, null);
      assert.equal(correccion.referencias, null);
      assert.doesNotMatch(JSON.stringify(correccion), /comprador|unidadAnterior|unidadNueva|motivo|codven|codcor/i);
      assert.equal(historial.items.some(item => item.tipo === 'VENTA_REGISTRADA'), coduni === unidadA);
      const pagos = historial.items.filter(item => item.tipo === 'PAGO_REGISTRADO');
      assert.equal(pagos.length, 1);
      assert.equal((pagos[0]!.detalle as Record<string, unknown>).monto, coduni === unidadA ? 100 : 50);
    }
  });

  await t.test('HU-020: consolida fuentes reales, ciclos de venta, filtros, fechas y paginación estable', async () => {
    const unidad = await crearUnidadHU021();
    await prepararUnidadEntrega(unidad, { codubi: '2', armado: 'Terminado', techo: 'No requiere' });

    const doc = await propietario(() => escalar<string>(
      `INSERT INTO public.documentocompra(tipdoc,iddoc,serdoc,numdoc,estdoc)
       VALUES ('01','HU020-DOC-DEDUP','F020','0001','Importado') RETURNING coddoc::text r`));
    await propietario(async () => {
      const lineas = await db.query<{ codlin: string }>(
        `INSERT INTO public.lineadocumentocompra(coddoc,numlinea,codext,deslin,canlin,claext,estlin)
         VALUES ($1,'1','B3-4TLPGUG4V','Unidad QA',1,'Vehiculo','Procesada'),
                ($1,'2','B3-4TLPGUG4V','Unidad QA',1,'Vehiculo','Procesada') RETURNING codlin::text`, [doc]);
      for (const linea of lineas.rows) await db.query(
        `INSERT INTO public.vehiculodocumento(codlin,ordveh,coduni,estvehdoc)
         VALUES ($1,1,$2,'Procesado')`, [linea.codlin, unidad]);
      await db.query(`INSERT INTO public.historialpreparacionunidad(
        coduni,etapaprep,estadoanterior,estadonuevo,versionesperada,codusu,fecprep,
        obspreparacion,fuente,idempotencia)
        VALUES ($1,'Armado','Pendiente','Terminado',1,1,'2026-12-03 13:15:00+00',
          'Armado finalizado para QA','Interno',$2),
               ($1,'Techo','Pendiente','No requiere',2,1,'2026-12-03 14:15:00+00',
          'Sin techo','Interno',$3)`, [unidad, claveNueva(), claveNueva()]);
      await db.query(`UPDATE public.unidad SET codubi=1 WHERE coduni=$1`, [unidad]);
      await db.query(`INSERT INTO public.movimientoubicacion(
        coduni,codubiori,codubides,codusu,fecmub,hormub,obsmub,estmub,codusurec,fecrecmub,horrecmub)
        VALUES ($1,1,2,1,'2026-12-01','10:00:00','Traslado de prueba','Finalizado',1,'2026-12-02','11:30:00')`, [unidad]);
      await db.query(`INSERT INTO public.movimientoubicacion(
        coduni,codubiori,codubides,codusu,fecmub,hormub,obsmub,estmub)
        VALUES ($1,1,2,1,'2026-11-14','00:00:00','Empate técnico con fecha de entrega','Finalizado')`, [unidad]);
      await db.query(`UPDATE public.unidad SET codubi=2 WHERE coduni=$1`, [unidad]);
    });

    const crearPedido = () => propietario(() => escalar<string>(
      `INSERT INTO public.pedidocliente(codcli,codmod,codusu,codusuresp,codsedatencion,codsedentregaprevista,
        decisiontecho,preciobase,adicionaltecho,estadoped,codunipropuesta,idempotencia,payloadinicial)
       VALUES (1,1,1,3,1,2,'Sin techo',10000,0,'Vinculado',$1,$2,'{}'::jsonb)
       RETURNING codped::text r`, [unidad, claveNueva()]));
    const pedidoVinculado = await crearPedido();
    const pedidoCancelado = await crearPedido();
    await propietario(async () => {
      const detalles = [
        [pedidoVinculado, 'Pedido creado', { solicitud: { coduni: unidad } }, '2026-12-01T08:00:00Z'],
        [pedidoVinculado, 'proponer', { antes: { unidad: null }, solicitud: { coduni: unidad } }, '2026-12-01T09:00:00Z'],
        [pedidoVinculado, 'continuar', { antes: { unidad }, solicitud: { coduni: unidad } }, '2026-12-04T09:00:00Z'],
        [pedidoCancelado, 'Pedido creado', { solicitud: { coduni: unidad } }, '2026-12-02T08:00:00Z'],
        [pedidoCancelado, 'cancelar', { antes: { unidad }, solicitud: {} }, '2026-12-02T09:00:00Z']
      ] as const;
      for (const [codped, tipo, detalle, fecha] of detalles) await db.query(
        `INSERT INTO public.pedidoclienteevento(codped,codusu,fecha,tipo,detalle)
         VALUES ($1,1,$2::timestamptz,$3,$4::jsonb)`, [codped, fecha, tipo, JSON.stringify(detalle)]);
    });

    await login(3);
    const codsep = await crearSeparacion(unidad, 1, 'Sin techo');
    await login(1);
    await cancelarSeparacion(codsep, 'Separación de prueba cancelada',
      'Adelanto de prueba conservado; sin reembolso ni ajuste financiero');
    await login(3);
    const ventaA = await crearVenta(unidad, {
      codcli: 1, responsable: 3, entrega: 2, fecha: '2026-11-14', modalidad: 'Crédito',
      techo: { decision: 'Sin techo' }, observacion: 'Entrega pactada (pendiente): se entregará armada en Ventanilla HU006.',
      pagos: [{ monto: 100, fecha: '2026-11-14', medioPago: 'Efectivo', referencia: null,
        rutaEvidencia: null, observacion: 'Pago inicial QA', ingresoConfirmado: true, codusuConfirmador: null }],
      clave: claveNueva()
    });
    await registrarEntrega(ventaA.codven, unidad, '1', 'Armada');
    await login(1);
    await cancelarVentaHU021(ventaA.codven, 'Venta entregada cancelada para retorno QA',
      'Pago parcial de QA conservado; sin reembolso ni ajuste financiero');
    await registrarRetorno(ventaA.codven);

    const ventaB = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await propietario(() => db.query(
      `UPDATE public.pedidocliente SET codven=$2,estadoped='Vinculado' WHERE codped=$1`, [pedidoVinculado, ventaB.codven]));
    await registrarEntrega(ventaB.codven, unidad, '1', 'Embalada');

    const todo = await escalar<Record<string, unknown>>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [unidad]);
    const items = todo.items as Array<Record<string, unknown>>;
    const tipos = new Set(items.map(item => item.tipo as string));
    for (const tipo of [
      'COMPRA_REGISTRADA','FACTURA_COMPRA_REGISTRADA','DOCUMENTO_COMPRA_IMPORTADO','UNIDAD_IDENTIFICADA',
      'MOVIMIENTO_INICIADO','RECEPCION_CONFIRMADA','PREPARACION_ARMADO_ACTUALIZADA','PREPARACION_TECHO_ACTUALIZADA',
      'PEDIDO_CREADO','PEDIDO_UNIDAD_PROPUESTA','PEDIDO_VINCULADO','PEDIDO_CANCELADO',
      'SEPARACION_REGISTRADA','DECISION_TECHO_SEPARACION','SEPARACION_CANCELADA','VENTA_REGISTRADA',
      'DECISION_TECHO_VENTA','PAGO_REGISTRADO','VENTA_CANCELADA','ENTREGA_REGISTRADA','RETORNO_FISICO_REGISTRADO'
    ]) assert.ok(tipos.has(tipo), `falta proyectar ${tipo}`);

    assert.equal(items.filter(item => item.tipo === 'DOCUMENTO_COMPRA_IMPORTADO').length, 1,
      'un documento con varias líneas/unidades enlazadas aparece una sola vez');
    assert.equal(items.filter(item => item.tipo === 'VENTA_REGISTRADA').length, 2, 'ambos ciclos de venta permanecen');
    assert.equal(items.filter(item => item.tipo === 'ENTREGA_REGISTRADA').length, 2, 'ambas entregas históricas permanecen');
    assert.equal(items.filter(item => item.tipo === 'RETORNO_FISICO_REGISTRADO').length, 1);
    const pago = items.find(item => item.tipo === 'PAGO_REGISTRADO')!;
    assert.equal((pago.detalle as Record<string, unknown>).codven, ventaA.codven,
      'el pago de A no se atribuye a la reventa B');
    assert.equal(items.filter(item => item.tipo === 'PAGO_REGISTRADO').length, 1);
    for (const item of items.filter(item => item.tipo === 'ENTREGA_REGISTRADA' || item.tipo === 'RETORNO_FISICO_REGISTRADO')) {
      assert.equal(item.hora, null);
      assert.equal(item.fechaHora, null, 'la fuente date-only no debe recibir una hora inventada');
      assert.equal(item.zonaHoraria, 'Solo fecha');
    }
    const factura = items.find(item => item.tipo === 'FACTURA_COMPRA_REGISTRADA')!;
    assert.equal(factura.zonaHoraria, 'America/Lima');
    assert.match(factura.fechaHora as string, /-05:00$/);
    const movimientoEmpatado = await propietario(() => escalar<string>(
      "SELECT codmub::text r FROM public.movimientoubicacion WHERE coduni=$1 AND fecmub='2026-11-14' AND hormub='00:00:00'", [unidad]));
    const indiceEntregaEmpatada = items.findIndex(item => item.tipo === 'ENTREGA_REGISTRADA'
      && item.fecha === '2026-11-14');
    const indiceMovimientoEmpatado = items.findIndex(item => item.id === `movimiento-salida-${movimientoEmpatado}`);
    assert.ok(indiceEntregaEmpatada >= 0 && indiceMovimientoEmpatado > indiceEntregaEmpatada,
      'cuando timestamps empatan se aplica la prioridad técnica de categoría');
    assert.doesNotMatch(JSON.stringify(items), /rutaxml|rutapdf|rutaguia|sha256|idempotencia|ventas\/\d+\/entregas/);

    const paginaCompleta50 = await escalar<{ items: Array<{ id: string }>; total: number }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,50,0) r', [unidad]);
    assert.equal(paginaCompleta50.items.length, Math.min(50, paginaCompleta50.total));
    const paginaCompleta100 = await escalar<{ items: Array<{ id: string }> }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [unidad]);
    const idsPagina0 = (await escalar<{ items: Array<{ id: string }> }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,1,0) r', [unidad])).items.map(item => item.id);
    const idsPagina1 = (await escalar<{ items: Array<{ id: string }> }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,1,1) r', [unidad])).items.map(item => item.id);
    assert.deepEqual([idsPagina0[0], ...idsPagina1], paginaCompleta100.items.slice(0,2).map(item => item.id),
      'las páginas consecutivas conservan el orden, sin duplicados ni saltos');
    const idsReplay = (await escalar<{ items: Array<{ id: string }> }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [unidad])).items.map(item => item.id);
    assert.deepEqual(idsReplay, paginaCompleta100.items.map(item => item.id), 'los empates mantienen un orden reproducible');
    const comercial = await escalar<{ items: Array<Record<string, unknown>>; total: number }>(
      "SELECT public.hu020_consultar_historial($1::bigint,'Comercial',100,0) r", [unidad]);
    const logistica = await escalar<{ items: Array<Record<string, unknown>>; total: number }>(
      "SELECT public.hu020_consultar_historial($1::bigint,'Logística/Preparación',100,0) r", [unidad]);
    const entregas = await escalar<{ items: Array<Record<string, unknown>>; total: number }>(
      "SELECT public.hu020_consultar_historial($1::bigint,'Entregas/Retornos',100,0) r", [unidad]);
    assert.equal(comercial.total, comercial.items.length);
    assert.equal(logistica.total, logistica.items.length);
    assert.equal(entregas.total, entregas.items.length);
    assert.equal(comercial.total + logistica.total + entregas.total, todo.total);
    assert.ok(comercial.items.every(item => item.categoria === 'Comercial'));
    assert.ok(logistica.items.every(item => item.categoria === 'Logística/Preparación'));
    assert.ok(entregas.items.every(item => item.categoria === 'Entregas/Retornos'));
    assert.equal((await escalar<{ items: unknown[] }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [unidad])).items.length, todo.total);
    await assert.rejects(escalar('SELECT public.hu020_consultar_historial($1::bigint,NULL,101,0) r', [unidad]), error('PT400'));
  });

  await t.test('HU-020: saldo vigente resta adelanto confirmado y pagos una sola vez', async () => {
    const saldoEvento = async (coduni: string, codven: string) => {
      const historial = await escalar<{ items: Array<{ tipo: string; detalle: Record<string, unknown> }> }>(
        'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [coduni]);
      const evento = historial.items.find(item => item.tipo === 'VENTA_REGISTRADA'
        && item.detalle.codven === codven);
      assert.ok(evento, `falta el evento de venta ${codven}`);
      return evento.detalle;
    };

    assert.ok(fixtureSaldoHU020, 'la regresión exacta 17,600 - 2,000 debe existir desde el baseline anterior');
    assert.equal((await saldoEvento(fixtureSaldoHU020.coduni, fixtureSaldoHU020.codven)).saldo, 15600,
      'la separación convertida aporta el adelanto una sola vez');

    const fecha = fechaHoyLima();
    const unidadDirecta = await crearUnidadHU021();
    await login(3);
    const ventaDirecta = await crearVenta(unidadDirecta, { fecha, clave: claveNueva() });
    assert.equal((await saldoEvento(unidadDirecta, ventaDirecta.codven)).saldo, ventaDirecta.importe,
      'venta directa sin adelanto ni pagos conserva saldo igual al importe');

    const unidadCredito = await crearUnidadHU021();
    await login(3);
    await crearSeparacion(unidadCredito, 1, 'Por definir', null, 2000, fecha);
    const ventaCredito = await crearVenta(unidadCredito, { fecha, techo: null, clave: claveNueva() });
    assert.equal((await saldoEvento(unidadCredito, ventaCredito.codven)).saldo, 8000,
      'el crédito con adelanto y saldo pendiente conserva saldo positivo');

    const precioOriginal = await propietario(() => escalar<number>('SELECT premod r FROM public.modelo WHERE codmod=1'));
    await propietario(() => db.query('UPDATE public.modelo SET premod=17600 WHERE codmod=1'));
    const conPagoUnidad = await crearUnidadHU021();
    const pagoUnidad = await crearUnidadHU021();
    try {
      const prepararTransferencia = async (coduni: string, monto: number, referencia: string) => {
        const ruta = `ventas/${coduni}/hu020-${randomUUID()}.pdf`;
        await asegurarEvidenciaVenta(coduni, ruta);
        return [{ monto, fecha, medioPago: 'Transferencia', referencia, rutaEvidencia: ruta,
          observacion: 'Transferencia sintética confirmada', ingresoConfirmado: true, codusuConfirmador: 1 }];
      };

      await login(3);
      await crearSeparacion(conPagoUnidad, 1, 'Por definir', null, 2000, fecha);
      const ventaConPago = await crearVenta(conPagoUnidad, { fecha, techo: null,
        pagos: await prepararTransferencia(conPagoUnidad, 500, 'HU020-PAGO-500'), clave: claveNueva() });
      assert.equal((await saldoEvento(conPagoUnidad, ventaConPago.codven)).saldo, 15100,
        '17,600 - 2,000 de adelanto - 500 pagado = 15,100');

      await login(3);
      await crearSeparacion(pagoUnidad, 1, 'Por definir', null, 2000, fecha);
      const ventaSaldoCero = await crearVenta(pagoUnidad, { fecha, techo: null,
        pagos: await prepararTransferencia(pagoUnidad, 15600, 'HU020-PAGO-15600'), clave: claveNueva() });
      assert.equal((await saldoEvento(pagoUnidad, ventaSaldoCero.codven)).saldo, 0,
        'el adelanto y el pago bancarizado cubren exactamente el total');
    } finally {
      await propietario(() => db.query('UPDATE public.modelo SET premod=$1 WHERE codmod=1', [precioOriginal]));
    }

    const unidadPedido = await crearUnidadHU021();
    const fechaPedido = fecha;
    const pedido = await propietario(() => escalar<string>(
      `INSERT INTO public.pedidocliente(codcli,codmod,codusu,codusuresp,codsedatencion,codsedentregaprevista,
        decisiontecho,preciobase,adicionaltecho,estadoped,codunipropuesta,idempotencia,payloadinicial)
       VALUES (1,1,1,3,1,2,'Sin techo',10000,0,'Vinculado',$1,$2,'{}'::jsonb)
       RETURNING codped::text r`, [unidadPedido, claveNueva()]));
    await propietario(() => db.query(`INSERT INTO public.pagopedidocliente(
      codped,monto,fecha,medio,referencia,rutaevidencia,observacion,codusu,codusuconfirmador,clave)
      VALUES ($1,2000,$2,'Efectivo',NULL,NULL,'Adelanto recibido por pedido',3,3,$3::uuid)`,
    [pedido, fechaPedido, claveNueva()]));
    const sepPedido = await propietario(() => escalar<string>(
      `INSERT INTO public.separacion(coduni,codcli,codusu,codusuresp,monadesep,fecpagsep,metpagsep,refsep,obssep,
        ingconfsep,codusuconfsep,fecconfsep,idempotenciasep,estsep,dectechosep,codpedorigen)
       VALUES ($1,1,3,3,2000,$2,'Adelanto de pedido',$3,'Proyección del adelanto original',true,3,
        pg_catalog.clock_timestamp(),$4::uuid,'Activa','Sin techo',$5)
       RETURNING codsep::text r`, [unidadPedido, fechaPedido, `Pedido ${pedido}`, claveNueva(), pedido]));
    await propietario(() => db.query("UPDATE public.unidad SET estcomuni='Separada' WHERE coduni=$1", [unidadPedido]));
    await login(3);
    const ventaPedido = await crearVenta(unidadPedido, { fecha, techo: null, clave: claveNueva() });
    const proyeccionPedido = await propietario(() => escalar<{ recibosPedido: number; pagosVenta: number; codsep: string }>(
      `SELECT jsonb_build_object('recibosPedido',(SELECT count(*)::int FROM public.pagopedidocliente WHERE codped=$2),
        'pagosVenta',(SELECT count(*)::int FROM public.pagoventa WHERE codven=$1),'codsep',codsep::text) r
       FROM public.venta WHERE codven=$1`, [ventaPedido.codven, pedido]));
    assert.deepEqual(proyeccionPedido, { recibosPedido: 1, pagosVenta: 0, codsep: sepPedido });
    assert.equal(ventaPedido.totalRecibido, 2000, 'el recibo del pedido se proyecta en la separación sin duplicar pagoventa');
    assert.equal((await saldoEvento(unidadPedido, ventaPedido.codven)).saldo, 8000);

    const unidadCorreccionA = await crearUnidadHU021();
    const unidadCorreccionB = await crearUnidadHU021();
    await login(3);
    await crearSeparacion(unidadCorreccionA, 1, 'Por definir', null, 2000, fecha);
    const ventaCorregida = await crearVenta(unidadCorreccionA, { fecha, techo: null, clave: claveNueva() });
    await login(1);
    const version = await propietario(() => escalar<number>(
      'SELECT hu022_versionrelacion r FROM public.venta WHERE codven=$1', [ventaCorregida.codven]));
    await corregirVentaHU022(ventaCorregida.codven, null, unidadCorreccionB, version);
    assert.equal((await saldoEvento(unidadCorreccionA, ventaCorregida.codven)).saldo, 8000,
      'la corrección HU-022 conserva el adelanto vinculado al codsep de esa venta');
    const historialDestino = await escalar<{ items: Array<{ tipo: string }> }>(
      'SELECT public.hu020_consultar_historial($1::bigint,NULL,100,0) r', [unidadCorreccionB]);
    assert.equal(historialDestino.items.some(item => item.tipo === 'VENTA_REGISTRADA'), false,
      'la corrección no atribuye retroactivamente la venta o su adelanto a la unidad destino');

    const unidadCancelada = await crearUnidadHU021();
    await login(3);
    await crearSeparacion(unidadCancelada, 1, 'Por definir', null, 2000, fecha);
    const ventaCancelada = await crearVenta(unidadCancelada, { fecha, techo: null, clave: claveNueva() });
    await login(1);
    await cancelarVentaHU021(ventaCancelada.codven, 'Cancelación sintética HU-020',
      'Adelanto conservado para conciliación; no hubo reembolso');
    const eventoCancelado = await saldoEvento(unidadCancelada, ventaCancelada.codven);
    assert.equal(eventoCancelado.estado, 'Cancelada');
    assert.equal(eventoCancelado.saldo, 8000,
      'la cancelación conserva el evento y el saldo informativo sin alterar los datos financieros');
  });

  await t.test('HU-032: reserva de guía idempotente, privada, vinculada y consumida con la entrega', async () => {
    const unidad = await crearUnidadHU021();
    await login(1);
    const venta = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await prepararUnidadEntrega(unidad, { codubi: '2' });
    const payload = datosPayloadGuia(venta.codven, unidad);
    const sha = hashGuia();
    const bucket = await propietario(() => escalar<{ publico: boolean; maximo: string; mimes: string[];
      anonPuedeInsertar: boolean; rls: boolean; reglasDirectas: number }>(
      `SELECT jsonb_build_object(
        'publico',b.public,'maximo',b.file_size_limit::text,'mimes',b.allowed_mime_types,
        'anonPuedeInsertar',has_table_privilege('anon','storage.objects','INSERT'),
        'rls',(SELECT c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='storage' AND c.relname='objects'),
        'reglasDirectas',(SELECT count(*)::int FROM pg_policies p WHERE p.schemaname='storage' AND p.tablename='objects'
          AND (COALESCE(p.qual,'') LIKE '%entregas-evidencia%' OR COALESCE(p.with_check,'') LIKE '%entregas-evidencia%'))
      ) r FROM storage.buckets b WHERE b.id='entregas-evidencia'`));
    assert.deepEqual(bucket, { publico: false, maximo: '5242880',
      mimes: ['application/pdf','image/jpeg','image/png','image/webp'], anonPuedeInsertar: false, rls: true, reglasDirectas: 0 });
    const permisos = await propietario(() => escalar<{ anon: boolean; auth: boolean; service: boolean }>(
      `SELECT jsonb_build_object(
        'anon',has_function_privilege('anon','public.hu032_reservar_guia_entrega(bigint,bigint,uuid,jsonb,text,text,text,integer)','EXECUTE'),
        'auth',has_function_privilege('authenticated','public.hu032_reservar_guia_entrega(bigint,bigint,uuid,jsonb,text,text,text,integer)','EXECUTE'),
        'service',has_function_privilege('service_role','public.hu032_reservar_guia_entrega(bigint,bigint,uuid,jsonb,text,text,text,integer)','EXECUTE')) r`));
    assert.deepEqual(permisos, { anon: false, auth: false, service: true });

    const reserva = await reservarGuia('1', payload, sha);
    assert.equal(reserva.estado, 'Reservada');
    assert.match(reserva.ruta, new RegExp(`^ventas/${venta.codven}/entregas/[0-9a-f-]+\\.pdf$`, 'i'));
    const replayReserva = await reservarGuia('1', payload, sha);
    assert.equal(replayReserva.codres, reserva.codres);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_guia_reserva WHERE codven=$1', [venta.codven])), 1);
    await assert.rejects(reservarGuia('1', payload, hashGuia('archivo diferente')), error('PT698'));
    await assert.rejects(reservarGuia('1', { ...payload, referenciaGuia: 'GR-OTRA' }, sha), error('PT698'));
    await assert.rejects(reservarGuia('1', { ...payload, clave: claveNueva() }, hashGuia('otra clave')), error('PT699'));
    await assert.rejects(registrarEntregaConGuia(payload, reserva.codres), error('PT699'),
      'una reserva no se consume antes de que el backend confirme la subida');
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [venta.codven])), 0);

    await marcarGuiaSubida(reserva.codres, sha);
    await login(2);
    await assert.rejects(registrarEntregaConGuia(payload, reserva.codres), error('PT699'),
      'una reserva queda ligada al actor que la inició');
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [venta.codven])), 0);

    await login(1);
    const final = await registrarEntregaConGuia(payload, reserva.codres);
    assert.equal(final.estado, 'Entregada');
    const entrega = final.entrega as Record<string, unknown>;
    const metadata = entrega.guiaAdjunta as Record<string, unknown>;
    assert.deepEqual(metadata, { nombre: 'guia.pdf', mime: 'application/pdf', tamanoBytes: 100 });
    assert.doesNotMatch(JSON.stringify(final), /ventas[/]|sha256|ruta/i);
    const snapshot = await propietario(() => escalar<{ estado: string; hash: string; ruta: string; autor: string }>(
      `SELECT jsonb_build_object('estado',r.estado,'hash',r.sha256,'ruta',r.ruta,'autor',r.codusu::text) r
       FROM public.hu032_guia_reserva r WHERE r.codres=$1`, [reserva.codres]));
    assert.deepEqual(snapshot, { estado: 'Consumida', hash: sha, ruta: reserva.ruta, autor: '1' });
    const replayFinal = await registrarEntregaConGuia(payload, reserva.codres);
    assert.equal(replayFinal.reutilizada, true);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [venta.codven])), 1);

    const otraUnidad = await crearUnidadHU021();
    const otraVenta = await crearVentaConAcuerdoEntrega(otraUnidad, 'Embalada');
    await prepararUnidadEntrega(otraUnidad, { codubi: '2' });
    await assert.rejects(registrarEntregaConGuia(datosPayloadGuia(otraVenta.codven, otraUnidad), reserva.codres), error('PT699'));
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega WHERE codven=$1', [otraVenta.codven])), 0);
  });

  await t.test('HU-032: códigos SQL de consulta de guía y permisos de reserva por actor', async () => {
    const unidadConsulta = await crearUnidadHU021();
    await login(1);
    const ventaConsulta = await crearVentaConAcuerdoEntrega(unidadConsulta, 'Embalada');
    await prepararUnidadEntrega(unidadConsulta, { codubi: '2' });
    const consultarGuia = (codven: string) => escalar<{ ruta: string }>(
      'SELECT public.hu032_consultar_guia_venta($1::bigint) r', [codven]);

    await login(1);
    await assert.rejects(consultarGuia('999999999'), errorHttpGuia('PT695', 404), 'venta inexistente debe conservar PT695');
    await assert.rejects(consultarGuia(ventaConsulta.codven), errorHttpGuia('PT710', 404),
      'venta existente sin adjunto debe conservar PT710');
    await login(2);
    await assert.rejects(consultarGuia(ventaConsulta.codven), errorHttpGuia('PT710', 404));
    await login(3);
    await assert.rejects(consultarGuia(ventaConsulta.codven), errorHttpGuia('PT710', 404),
      'el vendedor responsable puede consultar; todavía no hay adjunto');
    await login(6);
    await assert.rejects(consultarGuia(ventaConsulta.codven), errorHttpGuia('PT697', 403),
      'un vendedor ajeno al responsable vigente recibe PT697');

    const payload = datosPayloadGuia(ventaConsulta.codven, unidadConsulta);
    const sha = hashGuia('guia consultable HU-032');
    const reserva = await reservarGuia('1', payload, sha);
    await marcarGuiaSubida(reserva.codres, sha);
    await login(1);
    const entrega = await registrarEntregaConGuia(payload, reserva.codres);
    assert.equal(entrega.estado, 'Entregada');
    for (const actor of [1, 2, 3]) {
      await login(actor);
      assert.deepEqual(await consultarGuia(ventaConsulta.codven), { ruta: reserva.ruta },
        `rol ${actor} autorizado debe recuperar ruta privada solo dentro de la RPC`);
    }

    for (const actor of [1, 2, 3]) {
      const unidad = await crearUnidadHU021();
      await login(1);
      const venta = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
      await prepararUnidadEntrega(unidad, { codubi: '2' });
      const resultado = await reservarGuia(String(actor), datosPayloadGuia(venta.codven, unidad), hashGuia(`actor-${actor}`));
      assert.equal(resultado.estado, 'Reservada', `Gerente/Administradora/Vendedor responsable ${actor} puede reservar`);
    }

    const unidadNoAutorizada = await crearUnidadHU021();
    await login(1);
    const ventaNoAutorizada = await crearVentaConAcuerdoEntrega(unidadNoAutorizada, 'Embalada');
    await assert.rejects(reservarGuia('4', datosPayloadGuia(ventaNoAutorizada.codven, unidadNoAutorizada), hashGuia('rol-auxiliar')),
      error('42501'), 'un rol activo distinto de los tres autorizados sigue bloqueado');
    await assert.rejects(reservarGuia('6', datosPayloadGuia(ventaNoAutorizada.codven, unidadNoAutorizada), hashGuia('vendedor-ajeno')),
      error('PT697'), 'un vendedor distinto del responsable vigente sigue bloqueado');
    await db.exec("RESET ROLE; SET ROLE service_role; SELECT set_config('request.jwt.claim.role','',false)");
    try {
      await assert.rejects(escalar(
        'SELECT public.hu032_reservar_guia_entrega($1,$2,$3::uuid,$4::jsonb,$5,$6,$7,$8) r',
        ['1', ventaNoAutorizada.codven, claveNueva(), '{}', hashGuia('sin-claim'), 'guia.pdf', 'application/pdf', 100]),
      error('42501'), 'service_role sin claim explícito es rechazado antes de crear la reserva');
    } finally { await login(1); }
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_guia_reserva WHERE codven=$1', [ventaNoAutorizada.codven])), 0);
  });

  await t.test('HU-032: las cuatro RPC privadas aceptan claims modernos y antiguos sin ampliar EXECUTE', async () => {
    const firmas = [
      'public.hu032_reservar_guia_entrega(bigint,bigint,uuid,jsonb,text,text,text,integer)',
      'public.hu032_marcar_guia_subida(bigint,text)',
      'public.hu032_iniciar_limpieza_guia(bigint)',
      'public.hu032_confirmar_limpieza_guia(bigint)'
    ];
    const llamadas = () => [
      ['SELECT public.hu032_reservar_guia_entrega($1,$2,$3::uuid,$4::jsonb,$5,$6,$7,$8) r',
        [1, 1, claveNueva(), '{}', hashGuia(), 'guia.pdf', 'application/pdf', 100]],
      ['SELECT public.hu032_marcar_guia_subida($1,$2) r', [1, hashGuia()]],
      ['SELECT public.hu032_iniciar_limpieza_guia($1) r', [1]],
      ['SELECT public.hu032_confirmar_limpieza_guia($1) r', [1]]
    ] as const;
    for (const firma of firmas) {
      const acceso = await propietario(() => escalar<{ anon: boolean; authenticated: boolean; serviceRole: boolean;
        definer: boolean; searchPath: string; owner: string; usaHelper: boolean }>(
        `SELECT pg_catalog.jsonb_build_object(
          'anon',pg_catalog.has_function_privilege('anon',$1,'EXECUTE'),
          'authenticated',pg_catalog.has_function_privilege('authenticated',$1,'EXECUTE'),
          'serviceRole',pg_catalog.has_function_privilege('service_role',$1,'EXECUTE'),
          'definer',p.prosecdef,'searchPath',pg_catalog.array_to_string(p.proconfig,','),
          'owner',pg_catalog.pg_get_userbyid(p.proowner),
          'usaHelper',pg_catalog.strpos(pg_catalog.pg_get_functiondef(p.oid),'NOT public.hu032_rol_servicio_guia()')>0
        ) r FROM pg_catalog.pg_proc p WHERE p.oid=pg_catalog.to_regprocedure($1)`, [firma]));
      assert.deepEqual(acceso, { anon: false, authenticated: false, serviceRole: true,
        definer: true, searchPath: 'search_path=""', owner: 'postgres', usaHelper: true }, firma);
    }
    for (const rol of ['anon', 'authenticated']) {
      await db.exec(`RESET ROLE; SET ROLE ${rol}`);
      try {
        for (const [sql, params] of llamadas())
          await assert.rejects(escalar(sql, [...params]), error('42501'), `${rol} no ejecuta RPC privada`);
      } finally { await login(1); }
    }
    const rechazarContexto = async (antiguo: string, moderno: string, motivo: string) => {
      await conClaimsGuia(antiguo, moderno, async () => {
        for (const [sql, params] of llamadas())
          await assert.rejects(escalar(sql, [...params]), error('42501'), motivo);
      });
    };
    for (const [antiguo, moderno] of [
      ['', ''], ['', '{"role":"authenticated"}'], ['service_role', '{}'], ['', 'null'], ['', '{rol inválido}']
    ]) {
      await rechazarContexto(antiguo, moderno, 'claim ausente, incorrecto o malformado');
    }
    await rechazarContexto('service_role', '{"role":"authenticated"}',
      'claim antiguo service_role contradice al JSON authenticated');
    await rechazarContexto('authenticated', '{"role":"service_role"}',
      'JSON service_role contradice al claim antiguo authenticated');
    const ciclo = async (antiguo: string, moderno: string) => {
      const unidad = await crearUnidadHU021();
      await login(1);
      const venta = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
      const sha = hashGuia(`claims-${antiguo}-${moderno}`);
      const args = [1, venta.codven, claveNueva(), JSON.stringify({ coduni: unidad, codcli: '1' }),
        sha, 'guia.pdf', 'application/pdf', 100];
      const resultado = await conClaimsGuia(antiguo, moderno, async () => {
        const reserva = await escalar<{ codres: string; estado: string }>(
          'SELECT public.hu032_reservar_guia_entrega($1,$2,$3::uuid,$4::jsonb,$5,$6,$7,$8) r', args);
        const subida = await escalar<{ estado: string }>('SELECT public.hu032_marcar_guia_subida($1,$2) r',
          [reserva.codres, sha]);
        const limpieza = await escalar<{ eliminar: boolean }>('SELECT public.hu032_iniciar_limpieza_guia($1) r',
          [reserva.codres]);
        const confirmacion = await escalar<{ cancelada: boolean }>(
          'SELECT public.hu032_confirmar_limpieza_guia($1) r', [reserva.codres]);
        return { reserva, subida, limpieza, confirmacion };
      });
      assert.equal(resultado.reserva.estado, 'Reservada');
      assert.equal(resultado.subida.estado, 'Subida');
      assert.equal(resultado.limpieza.eliminar, true);
      assert.equal(resultado.confirmacion.cancelada, true);
      return venta.codven;
    };
    await ciclo('', '{"role":"service_role"}');
    await ciclo('service_role', '');
    const unidadAjena = await crearUnidadHU021();
    await login(1);
    const ventaAjena = await crearVentaConAcuerdoEntrega(unidadAjena, 'Embalada');
    for (const [actor, codigo] of [[4, '42501'], [6, 'PT697']] as const) {
      await conClaimsGuia('', '{"role":"service_role"}', async () => {
        await assert.rejects(escalar(
          'SELECT public.hu032_reservar_guia_entrega($1,$2,$3::uuid,$4::jsonb,$5,$6,$7,$8) r',
          [actor, ventaAjena.codven, claveNueva(), JSON.stringify({ coduni: unidadAjena, codcli: '1' }),
            hashGuia(`actor-${actor}`), 'guia.pdf', 'application/pdf', 100]),
        error(codigo));
      });
    }
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_guia_reserva WHERE codven=$1', [ventaAjena.codven])), 0);
  });

  await t.test('HU-032 HU-021: reventa con retorno A y guía multipart de B conserva dos entregas de la misma unidad', async () => {
    const unidad = await crearUnidadHU021();
    await login(3);
    const ventaA = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await prepararUnidadEntrega(unidad, { codubi: '2' });
    const entregaA = await registrarEntrega(ventaA.codven, unidad, '1', 'Embalada');
    assert.equal(entregaA.conflicto, false);
    await login(1);
    await cancelarVentaHU021(ventaA.codven, 'Venta A cancelada para registrar retorno', null);
    const retornoA = await registrarRetorno(ventaA.codven);
    assert.equal(retornoA.estado, 'Retornada');
    assert.equal(retornoA.estadoComercialUnidad, 'Disponible');

    await login(3);
    const ventaB = await crearVentaConAcuerdoEntrega(unidad, 'Embalada');
    await login(1);
    const payloadB = datosPayloadGuia(ventaB.codven, unidad);
    const shaB = hashGuia('guia multipart exclusiva venta B');
    const reservaB = await reservarGuia('1', payloadB, shaB, 'guia-venta-b.pdf');
    await marcarGuiaSubida(reservaB.codres, shaB);
    const entregaB = await registrarEntregaConGuia(payloadB, reservaB.codres);
    assert.equal(entregaB.conflicto, false);
    assert.equal(entregaB.estado, 'Entregada');
    assert.equal(entregaB.reutilizada, false);

    const historialEntregas = await propietario(() => escalar<Array<Record<string, unknown>>>(
      `SELECT COALESCE(jsonb_agg(r ORDER BY r->>'codven'),'[]'::jsonb) r FROM (
        SELECT jsonb_build_object('codentrega',e.codentrega::text,'codven',e.codven::text,
          'coduni',e.coduni::text,'codcli',e.codcli::text,'codresguia',e.codresguia::text,
          'rutaguia',e.rutaguia,'sha256guia',e.sha256guia) r
        FROM public.hu032_entrega e WHERE e.coduni=$1) filas`, [unidad]));
    assert.equal(historialEntregas.length, 2);
    const entregaRowA = historialEntregas.find(item => item.codven === ventaA.codven);
    const entregaRowB = historialEntregas.find(item => item.codven === ventaB.codven);
    assert.ok(entregaRowA);
    assert.ok(entregaRowB);
    assert.equal(entregaRowA.coduni, unidad);
    assert.equal(entregaRowB.coduni, unidad);
    assert.equal(entregaRowA.codresguia, null);
    assert.equal(entregaRowA.rutaguia, null);
    assert.equal(entregaRowA.sha256guia, null);
    assert.ok(entregaRowB.codresguia);
    assert.match(entregaRowB.rutaguia as string, new RegExp(`^ventas/${ventaB.codven}/entregas/`, 'i'));
    assert.equal(entregaRowB.sha256guia, shaB);

    const entregaAIntacta = await propietario(() => escalar<Record<string, unknown>>(
      'SELECT pg_catalog.to_jsonb(e) r FROM public.hu032_entrega e WHERE e.codven=$1', [ventaA.codven]));
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega e WHERE e.coduni=$1', [unidad])), 2);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega e WHERE e.codven=$1 AND e.coduni=$2', [ventaA.codven, unidad])), 1);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega e WHERE e.codven=$1 AND e.coduni=$2', [ventaB.codven, unidad])), 1);
    assert.deepEqual(await propietario(() => escalar<Record<string, unknown>>(
      'SELECT pg_catalog.to_jsonb(e) r FROM public.hu032_entrega e WHERE e.codven=$1', [ventaA.codven])), entregaAIntacta,
      'la entrega A no cambia al registrar la entrega B');
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega e WHERE e.codven=$1 AND e.codresguia IS NOT NULL', [ventaA.codven])), 0);
    assert.equal(await propietario(() => escalar<number>(
      'SELECT count(*)::int r FROM public.hu032_entrega e WHERE e.codven=$1 AND e.codresguia=$2',
      [ventaB.codven, reservaB.codres])), 1);

    const consultaB = await escalar<Record<string, unknown>>(
      'SELECT public.hu032_consultar_entrega($1) r', [ventaB.codven]);
    const proyeccionB = consultaB.entrega as Record<string, unknown>;
    assert.deepEqual(proyeccionB.guiaAdjunta, { nombre: 'guia-venta-b.pdf', mime: 'application/pdf', tamanoBytes: 100 });
    assert.doesNotMatch(JSON.stringify(consultaB), /sha256|rutaguia|ventas\/\d+\/entregas/);
  });

  await t.test('HU-001 HU-020: filtra motor y chasis exactos con normalización', async () => {
    const unidad = await crearUnidadHU021();
    const motor = await propietario(() => escalar<string>('SELECT nummotuni r FROM public.unidad WHERE coduni=$1', [unidad]));
    const chasis = await propietario(() => escalar<string>('SELECT chauni r FROM public.unidad WHERE coduni=$1', [unidad]));
    await login(1);
    const resultado = await escalar<Record<string, unknown>>(
      "SELECT public.hu001_consultar_inventario(NULL,NULL,NULL,NULL,NULL,NULL,100,0,$1,$2) r",
      [motor.toLowerCase(), ` ${chasis.toLowerCase()} `]);
    const encontrados = resultado.items as Array<Record<string, unknown>>;
    assert.equal(encontrados.length, 1);
    assert.equal(encontrados[0]?.coduni, unidad);
    const noCoincide = await escalar<Record<string, unknown>>(
      "SELECT public.hu001_consultar_inventario(NULL,NULL,NULL,NULL,NULL,NULL,100,0,'MOTOR-NO-EXISTE',NULL) r");
    assert.deepEqual(noCoincide.items, []);
  });
});
