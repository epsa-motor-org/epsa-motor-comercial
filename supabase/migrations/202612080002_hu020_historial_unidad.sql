BEGIN;

-- HU-001: lookup exacto por motor/chasis para llegar a la ficha correcta.
CREATE INDEX IF NOT EXISTS ix_hu001_unidad_motor_normalizado
  ON public.unidad(public.hu002_normalizar(nummotuni));
CREATE INDEX IF NOT EXISTS ix_hu001_unidad_chasis_normalizado
  ON public.unidad(public.hu002_normalizar(chauni));
DROP FUNCTION public.hu001_consultar_inventario(bigint,bigint,text,text,bigint,bigint,integer,integer);
CREATE FUNCTION public.hu001_consultar_inventario(
  p_codubi bigint DEFAULT NULL,p_codmod bigint DEFAULT NULL,p_estado text DEFAULT NULL,
  p_color text DEFAULT NULL,p_codtte bigint DEFAULT NULL,p_codepr bigint DEFAULT NULL,
  p_limite integer DEFAULT 50,p_offset integer DEFAULT 0,p_nummotuni text DEFAULT NULL,p_chauni text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE rol_actual text; resultado jsonb; v_motor text; v_chasis text;
BEGIN
  rol_actual:=public.hu026_rol_actual();
  IF COALESCE(rol_actual,'') NOT IN ('Gerente','Administradora','Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Perfil no autorizado';
  END IF;
  v_motor:=NULLIF(public.hu002_normalizar(COALESCE(p_nummotuni,'')),'');
  v_chasis:=NULLIF(public.hu002_normalizar(COALESCE(p_chauni,'')),'');
  IF (p_codubi IS NOT NULL AND p_codubi<=0) OR (p_codmod IS NOT NULL AND p_codmod<=0)
    OR (p_codtte IS NOT NULL AND p_codtte<=0) OR (p_codepr IS NOT NULL AND p_codepr<=0)
    OR (p_estado IS NOT NULL AND (btrim(p_estado)='' OR char_length(p_estado)>50))
    OR (p_color IS NOT NULL AND (btrim(p_color)='' OR char_length(p_color)>50))
    OR (p_nummotuni IS NOT NULL AND (v_motor IS NULL OR char_length(v_motor)>100))
    OR (p_chauni IS NOT NULL AND (v_chasis IS NULL OR char_length(v_chasis)>100))
    OR p_limite IS NULL OR p_limite<1 OR p_limite>100 OR p_offset IS NULL OR p_offset<0 THEN
    RAISE EXCEPTION USING ERRCODE='PT400',MESSAGE='Filtros o paginación inválidos';
  END IF;
  WITH filtradas AS MATERIALIZED (
    SELECT u.coduni,jsonb_build_object(
      'coduni',u.coduni::text,'modelo',jsonb_build_object('codmod',m.codmod::text,'nommod',m.nommod),
      'nummotuni',u.nummotuni,'chauni',u.chauni,'color',u.coluni,
      'ubicacionConfirmada',CASE WHEN u.codubi IS NULL THEN NULL ELSE jsonb_build_object(
        'codubi',ub.codubi::text,'nomubi',ub.nomubi,'tipubi',ub.tipubi) END,
      'movimientoActivo',CASE WHEN mv.codmub IS NULL THEN NULL ELSE jsonb_build_object(
        'codmub',mv.codmub::text,'estado',mv.estmub,'destino',jsonb_build_object('codubi',mv.codubides::text,'nomubi',dest.nomubi)) END,
      'techo',CASE WHEN tt.codtte IS NULL THEN NULL ELSE jsonb_build_object('codtte',tt.codtte::text,'nomtte',tt.nomtte) END,
      'preparacion',CASE WHEN ep.codepr IS NULL THEN NULL ELSE jsonb_build_object('codepr',ep.codepr::text,'nomepr',ep.nomepr) END,
      'preparacionOperativa',public.hu033_proyectar_preparacion_unidad(u.coduni),
      'situacionComercial',u.estcomuni) item
    FROM public.unidad u JOIN public.modelo m ON m.codmod=u.codmod
    LEFT JOIN public.ubicacion ub ON ub.codubi=u.codubi LEFT JOIN public.tipotecho tt ON tt.codtte=u.codtte
    LEFT JOIN public.estadopreparacion ep ON ep.codepr=u.codepr
    LEFT JOIN public.movimientoubicacion mv ON mv.coduni=u.coduni AND mv.estmub IN ('Pendiente','En transito')
    LEFT JOIN public.ubicacion dest ON dest.codubi=mv.codubides
    WHERE (p_codubi IS NULL OR u.codubi=p_codubi) AND (p_codmod IS NULL OR u.codmod=p_codmod)
      AND (p_estado IS NULL OR u.estcomuni=p_estado) AND (p_color IS NULL OR u.coluni=p_color)
      AND (p_codtte IS NULL OR u.codtte=p_codtte) AND (p_codepr IS NULL OR u.codepr=p_codepr)
      AND (v_motor IS NULL OR public.hu002_normalizar(u.nummotuni)=v_motor)
      AND (v_chasis IS NULL OR public.hu002_normalizar(u.chauni)=v_chasis)
  ), compra_unidades AS MATERIALIZED (
    SELECT codcom,count(*) cantidad FROM public.unidad GROUP BY codcom
  )
  SELECT jsonb_build_object('items',COALESCE((SELECT jsonb_agg(x.item ORDER BY x.coduni)
      FROM (SELECT f.coduni,f.item FROM filtradas f ORDER BY f.coduni LIMIT p_limite OFFSET p_offset) x),'[]'::jsonb),
    'total',(SELECT count(*) FROM filtradas),'limite',p_limite,'offset',p_offset,
    'resumen',jsonb_build_object('unidadesIdentificadas',(SELECT count(*) FROM public.unidad),
      'cantidadPendienteIdentificacion',(SELECT COALESCE(sum(GREATEST(c.cancom::bigint-COALESCE(cu.cantidad,0),0)),0)
        FROM public.compra c JOIN public.factura_compra f ON f.codcom=c.codcom AND f.cantidad_motos=c.cancom
        LEFT JOIN compra_unidades cu ON cu.codcom=c.codcom))) INTO resultado;
  RETURN resultado;
END $$;
REVOKE ALL ON FUNCTION public.hu001_consultar_inventario(bigint,bigint,text,text,bigint,bigint,integer,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hu001_consultar_inventario(bigint,bigint,text,text,bigint,bigint,integer,integer,text,text) TO authenticated;
COMMENT ON FUNCTION public.hu001_consultar_inventario(bigint,bigint,text,text,bigint,bigint,integer,integer,text,text)
  IS 'HU-001: inventario interno con filtros exactos normalizados de motor y chasis.';

-- HU-022 cambia la relación vigente, pero no reescribe a qué unidad pertenecían
-- los eventos comerciales anteriores. Este helper resuelve la unidad de una venta
-- en el instante del evento a partir de los snapshots append-only de HU-022.
CREATE OR REPLACE FUNCTION public.hu020_unidad_venta_en_instante(p_codven bigint,p_instante timestamptz)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(
    (SELECT d.coduni_nueva FROM public.hu022_correccion_relacion_detalle d
      JOIN public.hu022_correccion_relacion c USING(codcor)
      WHERE d.codven=p_codven AND c.feccor<=p_instante
      ORDER BY c.feccor DESC,c.codcor DESC,d.coddet DESC LIMIT 1),
    (SELECT d.coduni_anterior FROM public.hu022_correccion_relacion_detalle d
      JOIN public.hu022_correccion_relacion c USING(codcor)
      WHERE d.codven=p_codven
      ORDER BY c.feccor,c.codcor,d.coddet LIMIT 1),
    (SELECT v.coduni FROM public.venta v WHERE v.codven=p_codven))
$$;
REVOKE ALL ON FUNCTION public.hu020_unidad_venta_en_instante(bigint,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.hu020_consultar_historial(
  p_coduni bigint,p_categoria text DEFAULT NULL,p_limite integer DEFAULT 50,p_offset integer DEFAULT 0
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor bigint; v_rol text; v_resultado jsonb;
BEGIN
  SELECT p.codusu,p.rol INTO v_actor,v_rol FROM public.hu005_perfil_comercial() p;
  IF v_actor IS NULL OR v_rol NOT IN ('Gerente','Administradora','Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Perfil no autorizado para consultar el historial';
  END IF;
  IF p_coduni IS NULL OR p_coduni<=0 OR (p_categoria IS NOT NULL AND p_categoria NOT IN
    ('Logística/Preparación','Comercial','Entregas/Retornos')) OR p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 100
    OR p_offset IS NULL OR p_offset<0 THEN
    RAISE EXCEPTION USING ERRCODE='PT400',MESSAGE='Filtros o paginación del historial inválidos';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.unidad WHERE coduni=p_coduni) THEN
    RAISE EXCEPTION USING ERRCODE='PT404',MESSAGE='Unidad inexistente';
  END IF;
  WITH eventos AS (
    SELECT (c.feccom+c.horcom)::timestamp fecha_local,'No especificada'::text zona,
      false solo_fecha,'compra-'||c.codcom::text id,'Logística/Preparación'::text categoria,'Compra registrada'::text tipo,
      jsonb_build_object('codcom',c.codcom::text,'cantidad',c.cancom,'color',c.colcom,'estado',c.estcom) detalle,
      c.codusu actor,NULL::bigint codven,false es_correccion
    FROM public.compra c JOIN public.unidad u ON u.codcom=c.codcom WHERE u.coduni=p_coduni
    UNION ALL
    SELECT f.fecregfac AT TIME ZONE 'America/Lima','America/Lima',false,'factura-'||f.codfac::text,
      'Logística/Preparación','Factura registrada',jsonb_build_object('codfac',f.codfac::text,'emisor',f.emisor,
      'numero',f.numero,'fechaEmision',f.fecha_emision::text,'cantidadMotos',f.cantidad_motos),f.codusu,NULL,false
    FROM public.factura_compra f JOIN public.unidad u ON u.codcom=f.codcom WHERE u.coduni=p_coduni
    UNION ALL
    SELECT d.fecbackendrec AT TIME ZONE 'America/Lima','America/Lima',false,'documento-compra-'||d.coddoc::text,
      'Logística/Preparación','Documento de compra importado',jsonb_build_object('coddoc',d.coddoc::text,
      'tipo',d.tipdoc,'serie',d.serdoc,'numero',d.numdoc,'estado',d.estdoc,
      'lineas',count(DISTINCT l.codlin)::integer),NULL,NULL,false
    FROM public.vehiculodocumento vd JOIN public.lineadocumentocompra l ON l.codlin=vd.codlin
    JOIN public.documentocompra d ON d.coddoc=l.coddoc WHERE vd.coduni=p_coduni
    GROUP BY d.coddoc,d.fecbackendrec,d.tipdoc,d.serdoc,d.numdoc,d.estdoc
    UNION ALL
    SELECT u.fecreguni AT TIME ZONE 'America/Lima','America/Lima',false,'unidad-'||u.coduni::text,
      'Logística/Preparación','Unidad identificada',jsonb_build_object('coduni',u.coduni::text,'codcom',u.codcom::text),NULL,NULL,false
    FROM public.unidad u WHERE u.coduni=p_coduni
    UNION ALL
    SELECT (m.fecmub+m.hormub)::timestamp,'No especificada',false,'movimiento-salida-'||m.codmub::text,
      'Logística/Preparación','Movimiento iniciado',jsonb_build_object('codmub',m.codmub::text,
      'origen',o.nomubi,'destino',d.nomubi,'estado',m.estmub,'observacion',m.obsmub),m.codusu,NULL,false
    FROM public.movimientoubicacion m JOIN public.ubicacion o ON o.codubi=m.codubiori
    JOIN public.ubicacion d ON d.codubi=m.codubides WHERE m.coduni=p_coduni
    UNION ALL
    SELECT (m.fecrecmub+m.horrecmub)::timestamp,'No especificada',false,'movimiento-recepcion-'||m.codmub::text,
      'Logística/Preparación','Recepción de movimiento',jsonb_build_object('codmub',m.codmub::text,
      'origen',o.nomubi,'destino',d.nomubi,'estado',m.estmub),m.codusurec,NULL,false
    FROM public.movimientoubicacion m JOIN public.ubicacion o ON o.codubi=m.codubiori
    JOIN public.ubicacion d ON d.codubi=m.codubides WHERE m.coduni=p_coduni
      AND m.fecrecmub IS NOT NULL AND m.horrecmub IS NOT NULL
    UNION ALL
    SELECT h.fecprep AT TIME ZONE 'America/Lima','America/Lima',false,'preparacion-'||h.codhprep::text,
      'Logística/Preparación','Preparación actualizada',jsonb_build_object('etapa',h.etapaprep,
      'estadoAnterior',h.estadoanterior,'estadoNuevo',h.estadonuevo,'fuente',h.fuente,
      'observacion',h.obspreparacion,'proveedor',pr.nompro),h.codusu,NULL,false
    FROM public.historialpreparacionunidad h LEFT JOIN public.proveedor pr ON pr.codpro=h.codpro
    WHERE h.coduni=p_coduni
    UNION ALL
    SELECT s.fecsep AT TIME ZONE 'America/Lima','America/Lima',false,'separacion-'||s.codsep::text,
      'Comercial','Moto separada',jsonb_build_object('codsep',s.codsep::text,'estado',s.estsep,
      'adelanto',s.monadesep,'medioPago',s.metpagsep),s.codusu,NULL,false
    FROM public.separacion s WHERE s.coduni=p_coduni
    UNION ALL
    SELECT s.fecdectechosep AT TIME ZONE 'America/Lima','America/Lima',false,'separacion-techo-'||s.codsep::text,
      'Comercial','Decisión comercial de techo',jsonb_build_object('codsep',s.codsep::text,
      'decision',s.dectechosep,'codtte',s.codttesep::text),s.codusudectechosep,NULL,false
    FROM public.separacion s WHERE s.coduni=p_coduni AND s.fecdectechosep IS NOT NULL
    UNION ALL
    SELECT v.fecven AT TIME ZONE 'America/Lima','America/Lima',false,'venta-'||v.codven::text,
      'Comercial','Venta registrada',jsonb_build_object('codven',v.codven::text,'estado',v.estven,
      'importe',v.impven,'descuento',v.descuentoven,
      'saldo',v.impven-COALESCE((SELECT sum(pg.montopagven) FROM public.pagoventa pg WHERE pg.codven=v.codven),0)),v.codusu,v.codven,false
    FROM public.venta v WHERE public.hu020_unidad_venta_en_instante(v.codven,v.fecven)=p_coduni
    UNION ALL
    SELECT v.fecdectechoven AT TIME ZONE 'America/Lima','America/Lima',false,'venta-techo-'||v.codven::text,
      'Comercial','Decisión comercial de techo',jsonb_build_object('codven',v.codven::text,
      'decision',v.dectechoven,'codtte',v.codtteven::text),v.codusudectechoven,v.codven,false
    FROM public.venta v WHERE v.fecdectechoven IS NOT NULL
      AND public.hu020_unidad_venta_en_instante(v.codven,v.fecdectechoven)=p_coduni
    UNION ALL
    SELECT p.fecconfpag AT TIME ZONE 'America/Lima','America/Lima',false,'pago-'||p.codpagven::text,
      'Comercial','Pago registrado',jsonb_build_object('codven',v.codven::text,'numero',p.nropagven,
      'monto',p.montopagven,'medioPago',p.metpagven,'fechaPago',p.fecpagven::text,
      'referencia',p.refpagven,'confirmadoPor',(SELECT btrim(concat_ws(' ',x.nomusu,x.apepatusu,x.apematusu))
        FROM public.usuario x WHERE x.codusu=p.codusuconfpag)),p.codusuautorpag,v.codven,false
    FROM public.pagoventa p JOIN public.venta v ON v.codven=p.codven
    WHERE public.hu020_unidad_venta_en_instante(v.codven,p.fecconfpag)=p_coduni
    UNION ALL
    SELECT h.fecaccion AT TIME ZONE 'America/Lima','America/Lima',false,'cancelacion-'||h.codhcan::text,
      'Comercial','Operación cancelada',jsonb_build_object('operacion',h.tipoperacion,'accion',h.accion,
      'motivo',h.motivo,'estadoAnterior',h.estadoanterior,'estadoResultante',h.estadoresultante),h.codusu,h.codven,false
    FROM public.historialcancelacion h WHERE h.codven IN (
      SELECT v.codven FROM public.venta v
      WHERE public.hu020_unidad_venta_en_instante(v.codven,h.fecaccion)=p_coduni)
      OR (h.codven IS NULL AND h.codsep IN (SELECT codsep FROM public.separacion WHERE coduni=p_coduni))
    UNION ALL
    SELECT e.fechaentrega::timestamp,'Solo fecha',true,'entrega-'||e.codentrega::text,
      'Entregas/Retornos','Unidad entregada',jsonb_build_object('codentrega',e.codentrega::text,
      'codven',e.codven::text,'fechaEntrega',e.fechaentrega::text,'modalidad',e.modalidad,
      'sede',ub.nomubi,'receptor',e.receptor,'documentosPendientes',e.documentospendientes,
      'referenciaGuia',e.referenciaguia,'tieneGuiaAdjunta',e.codresguia IS NOT NULL,
      'registradoEn',e.fecregistro),e.codusu,e.codven,false
    FROM public.hu032_entrega e JOIN public.sede s ON s.codsed=e.codsedefectiva
      JOIN public.ubicacion ub ON ub.codubi=s.codubi WHERE e.coduni=p_coduni
    UNION ALL
    SELECT r.fecharetorno::timestamp,'Solo fecha',true,'retorno-'||r.codretorno::text,
      'Entregas/Retornos','Retorno físico registrado',jsonb_build_object('codretorno',r.codretorno::text,
      'codven',r.codven::text,'fechaRetorno',r.fecharetorno::text,'ubicacion',ub.nomubi,
      'condicion',r.condicion,'observacion',r.observacion,'estadoComercial',r.estcomuniresultante,
      'registradoEn',r.fecregistro),r.codusu,r.codven,false
    FROM public.hu021_retorno r JOIN public.ubicacion ub ON ub.codubi=r.codubi WHERE r.coduni=p_coduni
    UNION ALL
    SELECT c.feccor AT TIME ZONE 'America/Lima','America/Lima',false,
      'hu022-'||pg_catalog.md5(p_coduni::text||':'||c.codcor::text||':'||d.coddet::text),
      'Comercial','CORRECCION_RELACION',
      CASE WHEN v_rol='Vendedor' THEN '{}'::jsonb ELSE jsonb_build_object(
        'codcor',c.codcor::text,'tipo',c.tipocor,'codven',d.codven::text,'motivo',c.motivocor,
        'compradorAnterior',jsonb_build_object('codcli',ca.codcli::text,'nombre',concat_ws(' ',ca.nomcli,ca.apepatcli,ca.apematcli)),
        'compradorNuevo',jsonb_build_object('codcli',cn.codcli::text,'nombre',concat_ws(' ',cn.nomcli,cn.apepatcli,cn.apematcli)),
        'unidadAnterior',d.coduni_anterior::text,'unidadNueva',d.coduni_nueva::text,
        'versionAnterior',d.version_anterior,'versionResultante',d.version_resultante) END,
      CASE WHEN v_rol='Vendedor' THEN NULL ELSE c.codusu END,
      CASE WHEN v_rol='Vendedor' THEN NULL ELSE d.codven END,true
    FROM public.hu022_correccion_relacion c JOIN public.hu022_correccion_relacion_detalle d USING(codcor)
    JOIN public.cliente ca ON ca.codcli=d.codcli_anterior JOIN public.cliente cn ON cn.codcli=d.codcli_nuevo
    WHERE d.coduni_anterior=p_coduni OR d.coduni_nueva=p_coduni
    UNION ALL
    SELECT e.fecha AT TIME ZONE 'America/Lima','America/Lima',false,'pedido-evento-'||e.codevento::text,
      'Comercial',CASE
        WHEN e.tipo='Pedido creado' THEN 'PEDIDO_CREADO'
        WHEN e.tipo='proponer' THEN 'PEDIDO_UNIDAD_PROPUESTA'
        WHEN e.tipo='continuar' THEN 'PEDIDO_VINCULADO'
        WHEN e.tipo='cancelar' THEN 'PEDIDO_CANCELADO'
        ELSE 'PEDIDO_ACTUALIZADO' END,
      jsonb_build_object('codped',e.codped::text,'accion',e.tipo,
        'estadoAnterior',e.detalle->'antes'->>'estado',
        'unidadAnterior',e.detalle->'antes'->>'unidad',
        'unidadPropuesta',COALESCE(e.detalle->'solicitud'->>'coduni',
          CASE WHEN e.tipo='proponer' THEN e.detalle->'solicitud'->>'coduni' END),
        'destino',e.detalle->'solicitud'->>'destino'),e.codusu,p.codven,false
    FROM public.pedidoclienteevento e JOIN public.pedidocliente p USING(codped)
    WHERE p.codunipropuesta=p_coduni OR e.detalle->'antes'->>'unidad'=p_coduni::text
      OR e.detalle->'solicitud'->>'coduni'=p_coduni::text
      OR (p.codven IS NOT NULL AND public.hu020_unidad_venta_en_instante(p.codven,e.fecha)=p_coduni)
  ), normalizados AS (
    SELECT e.*,
      CASE e.tipo
        WHEN 'Compra registrada' THEN 'COMPRA_REGISTRADA'
        WHEN 'Factura registrada' THEN 'FACTURA_COMPRA_REGISTRADA'
        WHEN 'Documento de compra importado' THEN 'DOCUMENTO_COMPRA_IMPORTADO'
        WHEN 'Unidad identificada' THEN 'UNIDAD_IDENTIFICADA'
        WHEN 'Movimiento iniciado' THEN 'MOVIMIENTO_INICIADO'
        WHEN 'Recepción de movimiento' THEN 'RECEPCION_CONFIRMADA'
        WHEN 'Preparación actualizada' THEN CASE e.detalle->>'etapa'
          WHEN 'Armado' THEN 'PREPARACION_ARMADO_ACTUALIZADA' ELSE 'PREPARACION_TECHO_ACTUALIZADA' END
        WHEN 'Moto separada' THEN 'SEPARACION_REGISTRADA'
        WHEN 'Decisión comercial de techo' THEN CASE WHEN e.detalle ? 'codsep'
          THEN 'DECISION_TECHO_SEPARACION' ELSE 'DECISION_TECHO_VENTA' END
        WHEN 'Venta registrada' THEN 'VENTA_REGISTRADA'
        WHEN 'Pago registrado' THEN 'PAGO_REGISTRADO'
        WHEN 'Operación cancelada' THEN CASE e.detalle->>'operacion'
          WHEN 'Venta' THEN 'VENTA_CANCELADA' WHEN 'Separacion' THEN 'SEPARACION_CANCELADA' ELSE 'OPERACION_CANCELADA' END
        WHEN 'Unidad entregada' THEN 'ENTREGA_REGISTRADA'
        WHEN 'Retorno físico registrado' THEN 'RETORNO_FISICO_REGISTRADO'
        ELSE e.tipo END tipo_publico,
      CASE e.tipo
        WHEN 'Compra registrada' THEN 'Compra registrada'
        WHEN 'Factura registrada' THEN 'Factura registrada'
        WHEN 'Documento de compra importado' THEN 'Documento de compra importado'
        WHEN 'Unidad identificada' THEN 'Unidad identificada'
        WHEN 'Movimiento iniciado' THEN 'Movimiento iniciado'
        WHEN 'Recepción de movimiento' THEN 'Recepción confirmada'
        WHEN 'Preparación actualizada' THEN CASE e.detalle->>'etapa'
          WHEN 'Armado' THEN 'Preparación de armado actualizada' ELSE 'Preparación de techo actualizada' END
        WHEN 'Moto separada' THEN 'Separación registrada'
        WHEN 'Decisión comercial de techo' THEN 'Decisión comercial de techo registrada'
        WHEN 'Venta registrada' THEN 'Venta registrada'
        WHEN 'Pago registrado' THEN 'Pago registrado'
        WHEN 'Operación cancelada' THEN CASE e.detalle->>'operacion'
          WHEN 'Venta' THEN 'Venta cancelada' WHEN 'Separacion' THEN 'Separación cancelada' ELSE 'Operación cancelada' END
        WHEN 'Unidad entregada' THEN 'Entrega registrada'
        WHEN 'Retorno físico registrado' THEN 'Retorno físico registrado'
        WHEN 'CORRECCION_RELACION' THEN 'Se realizó una corrección de relación'
        WHEN 'PEDIDO_CREADO' THEN 'Pedido comercial registrado'
        WHEN 'PEDIDO_UNIDAD_PROPUESTA' THEN 'Unidad propuesta para el pedido'
        WHEN 'PEDIDO_VINCULADO' THEN 'Pedido vinculado a una operación'
        WHEN 'PEDIDO_CANCELADO' THEN 'Pedido cancelado'
        ELSE 'Pedido actualizado' END resumen_publico
      ,CASE e.categoria WHEN 'Entregas/Retornos' THEN 30 WHEN 'Comercial' THEN 20 ELSE 10 END prioridad
    FROM eventos e WHERE (p_categoria IS NULL OR e.categoria=p_categoria)
  ), formateados AS (
    SELECT n.*,jsonb_build_object('id',n.id,'categoria',n.categoria,'tipo',n.tipo_publico,
      'resumen',n.resumen_publico,
      'fecha',to_char(n.fecha_local,'YYYY-MM-DD'),
      'hora',CASE WHEN n.solo_fecha THEN NULL ELSE to_char(n.fecha_local,'HH24:MI:SS') END,
      'fechaHora',CASE WHEN n.solo_fecha THEN NULL ELSE to_char(n.fecha_local,'YYYY-MM-DD"T"HH24:MI:SS')||
        CASE WHEN n.zona='America/Lima' THEN '-05:00' ELSE '' END END,
      'zonaHoraria',CASE WHEN n.solo_fecha THEN 'Solo fecha' ELSE n.zona END,
      'autor',(SELECT CASE WHEN n.actor IS NULL OR (n.es_correccion AND v_rol='Vendedor') THEN NULL ELSE
        jsonb_build_object('codusu',n.actor::text,'nombre',btrim(concat_ws(' ',u.nomusu,u.apepatusu,u.apematusu))) END
        FROM public.usuario u WHERE u.codusu=n.actor),
      'referencias',CASE WHEN n.es_correccion AND v_rol='Vendedor' THEN NULL ELSE
        jsonb_strip_nulls(jsonb_build_object('coduni',p_coduni::text,'codven',n.codven::text)) END,
      'detalle',CASE WHEN n.es_correccion AND v_rol='Vendedor' THEN '{}'::jsonb ELSE n.detalle END) item
    FROM normalizados n
  )
  SELECT jsonb_build_object(
    'unidad',(SELECT jsonb_build_object('coduni',u.coduni::text,'nummotuni',u.nummotuni,'chauni',u.chauni)
      FROM public.unidad u WHERE u.coduni=p_coduni),
    'items',COALESCE((SELECT jsonb_agg(p.item ORDER BY p.fecha_local DESC,p.prioridad DESC,p.id DESC)
      FROM (SELECT f.item,f.fecha_local,f.prioridad,f.id FROM formateados f
        ORDER BY f.fecha_local DESC,f.prioridad DESC,f.id DESC LIMIT p_limite OFFSET p_offset) p),'[]'::jsonb),
    'total',(SELECT count(*) FROM formateados),'limite',p_limite,'offset',p_offset
  ) INTO v_resultado;
  RETURN v_resultado;
END $$;
REVOKE ALL ON FUNCTION public.hu020_consultar_historial(bigint,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hu020_consultar_historial(bigint,text,integer,integer) TO authenticated;
COMMENT ON FUNCTION public.hu020_consultar_historial(bigint,text,integer,integer)
  IS 'HU-020: cronología consolidada por unidad; proyección allowlist, timestamps Lima y fechas históricas sin zona asumida.';

COMMIT;
