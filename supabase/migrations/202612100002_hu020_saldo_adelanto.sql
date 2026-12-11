BEGIN;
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
      'saldo',pg_catalog.round(v.impven
        - COALESCE((SELECT pg_catalog.sum(pg.montopagven) FROM public.pagoventa pg WHERE pg.codven=v.codven),0)
        - COALESCE((SELECT s.monadesep FROM public.separacion s WHERE s.codsep=v.codsep AND s.ingconfsep IS TRUE),0),2)),v.codusu,v.codven,false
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
  IS 'HU-020: cronología consolidada por unidad; saldo vigente = importe menos adelanto confirmado vinculado y pagos de esa venta; proyección allowlist y timestamps Lima.';
COMMIT;
