BEGIN;

-- HU-017 Fase 3: vínculo explícito pedido-lead, color de catálogo y tope
-- transaccional del efectivo acumulado. No se completan datos históricos.
ALTER TABLE public.pedidocliente
  ADD COLUMN IF NOT EXISTS codlea bigint,
  ADD COLUMN IF NOT EXISTS codcmo bigint,
  ADD COLUMN IF NOT EXISTS colorpordefinir boolean NOT NULL DEFAULT false;

DO $constraints$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname='fk_hu017_pedido_lead') THEN
    ALTER TABLE public.pedidocliente ADD CONSTRAINT fk_hu017_pedido_lead
      FOREIGN KEY (codlea) REFERENCES public.lead(codlea) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname='fk_hu017_pedido_colormodelo') THEN
    ALTER TABLE public.pedidocliente ADD CONSTRAINT fk_hu017_pedido_colormodelo
      FOREIGN KEY (codcmo) REFERENCES public.colormodelo(codcmo) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname='chk_hu017_pedido_color_estado') THEN
    ALTER TABLE public.pedidocliente ADD CONSTRAINT chk_hu017_pedido_color_estado CHECK (
      (codcmo IS NULL OR (color IS NULL AND colorpordefinir IS FALSE))
      AND (colorpordefinir IS FALSE OR (codcmo IS NULL AND color='Por definir'))
    );
  END IF;
END;
$constraints$;
CREATE INDEX IF NOT EXISTS idx_hu017_pedido_lead ON public.pedidocliente(codlea) WHERE codlea IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_hu017_pedido_color ON public.pedidocliente(codcmo) WHERE codcmo IS NOT NULL;

CREATE OR REPLACE FUNCTION public.hu017_validar_color_pedido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
DECLARE v_valido boolean;
BEGIN
  IF NEW.codcmo IS NOT NULL THEN
    IF NEW.color IS NOT NULL OR NEW.colorpordefinir IS TRUE THEN
      PERFORM public.hu017_error_http('PT742',422,'El color de catálogo debe representarse únicamente mediante codcmo');
    END IF;
    SELECT true INTO v_valido FROM public.colormodelo c
      WHERE c.codcmo=NEW.codcmo AND c.codmod=NEW.codmod AND c.estcmo IS TRUE FOR SHARE;
    IF NOT COALESCE(v_valido,false) THEN
      PERFORM public.hu017_error_http('PT742',422,'El color debe estar activo y pertenecer al modelo del pedido');
    END IF;
  ELSIF NEW.colorpordefinir IS TRUE THEN
    IF NEW.color IS DISTINCT FROM 'Por definir' THEN
      PERFORM public.hu017_error_http('PT742',422,'La decisión Por definir no es coherente');
    END IF;
  ELSIF TG_OP='INSERT' AND NEW.color IS NOT NULL THEN
    PERFORM public.hu017_error_http('PT742',422,'El color nuevo debe seleccionarse del catálogo o quedar Por definir');
  ELSIF TG_OP='UPDATE' AND NEW.codmod IS DISTINCT FROM OLD.codmod AND NEW.codcmo IS NULL
      AND NEW.colorpordefinir IS FALSE THEN
    PERFORM public.hu017_error_http('PT742',422,'Al cambiar el modelo debes elegir un color activo o declarar Por definir');
  ELSIF TG_OP='UPDATE' AND NEW.color IS NOT NULL AND
      (NEW.codmod IS DISTINCT FROM OLD.codmod OR NEW.color IS DISTINCT FROM OLD.color
       OR NEW.codcmo IS DISTINCT FROM OLD.codcmo OR NEW.colorpordefinir IS DISTINCT FROM OLD.colorpordefinir) THEN
    PERFORM public.hu017_error_http('PT742',422,'Regulariza el color histórico con el catálogo o Por definir');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.hu017_validar_color_pedido() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS hu017_validar_color_pedido ON public.pedidocliente;
CREATE TRIGGER hu017_validar_color_pedido
  BEFORE INSERT OR UPDATE OF codmod,color,codcmo,colorpordefinir ON public.pedidocliente
  FOR EACH ROW EXECUTE FUNCTION public.hu017_validar_color_pedido();

CREATE OR REPLACE FUNCTION hu031_privado.formulario()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_actor record;
BEGIN
  SELECT * INTO STRICT v_actor FROM hu031_privado.actor();
  RETURN public.hu005_formulario_separacion() || jsonb_build_object(
    'modelos',(SELECT coalesce(jsonb_agg(jsonb_build_object(
      'codmod',m.codmod::text,'nombre',m.nommod,'precio',m.premod,
      'colores',(SELECT coalesce(jsonb_agg(jsonb_build_object('codcmo',cm.codcmo::text,'nombre',cm.nomcmo)
        ORDER BY cm.nomcmo,cm.codcmo),'[]'::jsonb)
        FROM public.colormodelo cm WHERE cm.codmod=m.codmod AND cm.estcmo IS TRUE)
      ) ORDER BY m.nommod,m.codmod),'[]'::jsonb)
      FROM public.modelo m JOIN public.tipomotocar tm USING(codtmo) WHERE tm.esttmo AND m.premod>0),
    'sedes',(SELECT coalesce(jsonb_agg(jsonb_build_object('codsed',s.codsed::text,'nombre',u.nomubi) ORDER BY u.nomubi),'[]'::jsonb)
      FROM public.sede s JOIN public.ubicacion u USING(codubi) WHERE s.estsed AND u.estubi AND u.tipubi='Sede'));
END $$;

CREATE OR REPLACE FUNCTION hu031_privado.proyectar_base(p_codped bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT jsonb_build_object(
    'codped',p.codped::text,'estado',p.estadoped,'version',p.versionped,
    'creadoEn',p.creadoen,'actualizadoEn',p.actualizadoen,
    'comprador',jsonb_build_object('codcli',c.codcli::text,'nombre',concat_ws(' ',c.nomcli,c.apepatcli,c.apematcli),'telefono',c.telcli),
    'modelo',jsonb_build_object('codmod',m.codmod::text,'nombre',m.nommod),
    'color',coalesce(cm.nomcmo,p.color),
    'colorPreferencia',jsonb_build_object(
      'estado',CASE WHEN p.codcmo IS NOT NULL THEN 'Catalogado' WHEN p.colorpordefinir THEN 'Por definir'
        WHEN p.color IS NOT NULL THEN 'Historico' ELSE 'No registrado' END,
      'codcmo',p.codcmo::text,'nombre',coalesce(cm.nomcmo,p.color)),
    'lead',CASE WHEN l.codlea IS NULL THEN NULL ELSE jsonb_build_object('codlea',l.codlea::text,'etapa',l.estlea) END,
    'creador',p.codusu::text,
    'responsable',jsonb_build_object('codusu',u.codusu::text,'nombre',concat_ws(' ',u.nomusu,u.apepatusu,u.apematusu)),
    'sedeAtencion',jsonb_build_object('codsed',s.codsed::text,'nombre',ub.nomubi),
    'codsedEntregaPrevista',p.codsedentregaprevista::text,
    'techo',jsonb_build_object('decision',p.decisiontecho,'codtte',p.codtte::text,'nombre',t.nomtte),
    'precioReferencia',jsonb_build_object('base',p.preciobase,'adicional',p.adicionaltecho,'total',p.preciobase+p.adicionaltecho),
    'fechaEntregaPrevista',p.fechaprevista,'observacion',p.observacion,
    'coduniPropuesta',p.codunipropuesta::text,'codsep',p.codsep::text,'codven',p.codven::text,
    'historial',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.codevento::text,'tipo',e.tipo,'fecha',e.fecha,'autor',e.codusu::text,
      'autorNombre',(SELECT concat_ws(' ',eu.nomusu,eu.apepatusu,eu.apematusu) FROM public.usuario eu WHERE eu.codusu=e.codusu),'detalle',e.detalle) ORDER BY e.codevento),'[]'::jsonb)
      FROM public.pedidoclienteevento e WHERE e.codped=p.codped))
  FROM public.pedidocliente p JOIN public.cliente c USING(codcli) JOIN public.modelo m USING(codmod)
  JOIN public.usuario u ON u.codusu=p.codusuresp
  JOIN public.sede s ON s.codsed=p.codsedatencion JOIN public.ubicacion ub ON ub.codubi=s.codubi
  LEFT JOIN public.tipotecho t ON t.codtte=p.codtte
  LEFT JOIN public.colormodelo cm ON cm.codcmo=p.codcmo
  LEFT JOIN public.lead l ON l.codlea=p.codlea
  WHERE p.codped=p_codped
$$;

CREATE OR REPLACE FUNCTION hu031_privado.crear(p_datos jsonb,p_clave uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a record;x public.pedidocliente%ROWTYPE;v_id bigint;v_base numeric;v_extra numeric:=0;
 v_cli bigint;v_mod bigint;v_resp bigint;v_sede bigint;v_entrega bigint;v_tipo bigint;
 v_color text;v_obs text;v_decision text;v_fecha date;v_codlea bigint;v_codcmo bigint;v_por_definir boolean;
 v_lead public.lead%ROWTYPE;v_valido boolean;
BEGIN
 SELECT * INTO STRICT a FROM hu031_privado.actor();
 IF p_clave IS NULL OR jsonb_typeof(p_datos) IS DISTINCT FROM 'object' THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Pedido o clave de intento inválidos';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_datos) k WHERE k NOT IN
   ('codcli','codmod','codusuResponsable','codsedAtencion','codsedEntregaPrevista','color','codcmo','porDefinir','codlea','techo','fechaEntregaPrevista','observacion')) THEN
   RAISE SQLSTATE 'PT400' USING MESSAGE='El pedido contiene campos no permitidos';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('HU031:'||a.codusu||':'||p_clave,31));
 SELECT * INTO x FROM public.pedidocliente WHERE codusu=a.codusu AND idempotencia=p_clave FOR UPDATE;
 IF FOUND THEN
   IF x.payloadinicial IS DISTINCT FROM p_datos THEN RAISE SQLSTATE 'PT409' USING MESSAGE='Este intento ya se usó con otros datos';END IF;
   RETURN jsonb_build_object('pedido',hu031_privado.proyectar(x.codped),'reutilizada',true);
 END IF;
 v_cli:=(p_datos->>'codcli')::bigint;v_mod:=(p_datos->>'codmod')::bigint;
 v_resp:=(p_datos->>'codusuResponsable')::bigint;v_sede:=(p_datos->>'codsedAtencion')::bigint;
 v_entrega:=(p_datos->>'codsedEntregaPrevista')::bigint;v_obs:=nullif(btrim(p_datos->>'observacion'),'');
 v_fecha:=(p_datos->>'fechaEntregaPrevista')::date;v_codlea:=nullif(p_datos->>'codlea','')::bigint;
 v_codcmo:=nullif(p_datos->>'codcmo','')::bigint;
 IF p_datos ? 'porDefinir' AND jsonb_typeof(p_datos->'porDefinir') IS DISTINCT FROM 'boolean' THEN RAISE SQLSTATE 'PT400' USING MESSAGE='porDefinir debe ser booleano';END IF;
 v_por_definir:=coalesce((p_datos->>'porDefinir')::boolean,false);
 IF nullif(p_datos->>'color','') IS NOT NULL THEN
   IF btrim(p_datos->>'color')='Por definir' AND v_codcmo IS NULL AND NOT v_por_definir THEN v_por_definir:=true;
   ELSE PERFORM public.hu017_error_http('PT742',422,'El color nuevo debe seleccionarse del catálogo o quedar Por definir');END IF;
 END IF;
 v_color:=CASE WHEN v_por_definir THEN 'Por definir' ELSE NULL END;
 v_decision:=p_datos->'techo'->>'decision';v_tipo:=nullif(p_datos->'techo'->>'codtte','')::bigint;
 IF v_cli IS NULL OR v_mod IS NULL OR v_resp IS NULL OR v_sede IS NULL OR v_codlea<=0
   OR (v_codcmo IS NOT NULL AND v_por_definir) OR char_length(coalesce(v_obs,''))>2000
   OR coalesce(v_obs,'')~'[[:cntrl:]]' THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Faltan datos válidos del pedido';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.cliente WHERE codcli=v_cli AND estcli AND nullif(btrim(nomcli),'') IS NOT NULL) THEN
   RAISE SQLSTATE 'PT422' USING MESSAGE='El comprador no existe o está inactivo';END IF;
 SELECT m.premod INTO v_base FROM public.modelo m JOIN public.tipomotocar tm USING(codtmo) WHERE m.codmod=v_mod AND tm.esttmo AND m.premod>0;
 IF NOT FOUND THEN RAISE SQLSTATE 'PT422' USING MESSAGE='El modelo no tiene una referencia comercial válida';END IF;
 IF v_codcmo IS NOT NULL THEN
   SELECT true INTO v_valido FROM public.colormodelo cm WHERE cm.codcmo=v_codcmo AND cm.codmod=v_mod AND cm.estcmo IS TRUE FOR SHARE;
   IF NOT coalesce(v_valido,false) THEN PERFORM public.hu017_error_http('PT742',422,'El color debe estar activo y pertenecer al modelo del pedido');END IF;
 END IF;
 IF a.rol='Vendedor' AND v_resp<>a.codusu THEN RAISE SQLSTATE 'PT403' USING MESSAGE='El vendedor debe ser responsable de su pedido';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.usuario u JOIN public.rol r USING(codrol) WHERE u.codusu=v_resp AND u.estusu AND r.estrol
   AND r.nomrol IN ('Gerente','Administradora','Vendedor') AND u.corusu NOT ILIKE '%@epsa.internal') THEN
   RAISE SQLSTATE 'PT422' USING MESSAGE='Responsable no autorizado o inactivo';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sede s JOIN public.ubicacion u USING(codubi) WHERE s.codsed=v_sede AND s.estsed AND u.estubi AND u.tipubi='Sede')
   OR (v_entrega IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.sede s JOIN public.ubicacion u USING(codubi) WHERE s.codsed=v_entrega AND s.estsed AND u.estubi AND u.tipubi='Sede')) THEN
   RAISE SQLSTATE 'PT422' USING MESSAGE='La atención y entrega previstas requieren una sede EPSA activa';END IF;
 IF v_codlea IS NOT NULL THEN
   SELECT * INTO v_lead FROM public.lead WHERE codlea=v_codlea FOR UPDATE;
   IF NOT FOUND THEN PERFORM public.hu017_error_http('PT743',404,'No se encontró el lead seleccionado');END IF;
   IF a.rol='Vendedor' AND v_lead.codusu IS DISTINCT FROM a.codusu THEN PERFORM public.hu017_error_http('PT744',403,'El vendedor solo puede usar sus leads asignados');END IF;
   IF v_lead.codcli IS NOT NULL AND v_lead.codcli IS DISTINCT FROM v_cli THEN
     PERFORM public.hu017_error_http('PT745',422,'El lead está vinculado a otro comprador');
   END IF;
 END IF;
 IF v_decision IS NULL OR v_decision NOT IN ('Por definir','Sin techo','Con techo')
   OR (v_decision<>'Con techo' AND v_tipo IS NOT NULL) THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Elección de techo inválida';END IF;
 IF v_decision='Con techo' THEN
   SELECT adicionalref INTO v_extra FROM public.tipotecho WHERE codtte=v_tipo AND esttte AND lower(btrim(nomtte))<>'sin techo';
   IF NOT FOUND OR v_extra IS NULL OR v_extra<0 THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Tipo de techo no disponible';END IF;
 END IF;
 INSERT INTO public.pedidocliente(codcli,codmod,codusu,codusuresp,codsedatencion,codsedentregaprevista,color,codcmo,colorpordefinir,codlea,
   decisiontecho,codtte,preciobase,adicionaltecho,fechaprevista,observacion,idempotencia,payloadinicial)
 VALUES(v_cli,v_mod,a.codusu,v_resp,v_sede,v_entrega,v_color,v_codcmo,v_por_definir,v_codlea,v_decision,v_tipo,v_base,v_extra,v_fecha,v_obs,p_clave,p_datos)
 RETURNING codped INTO v_id;
 INSERT INTO public.pedidoclienteevento(codped,codusu,tipo,detalle) VALUES(v_id,a.codusu,'Pedido creado',
   jsonb_build_object('techo',p_datos->'techo','unidad',null,'stockModificado',false,'codlea',v_codlea,'codcmo',v_codcmo,'porDefinir',v_por_definir));
 RETURN jsonb_build_object('pedido',hu031_privado.proyectar(v_id),'reutilizada',false);
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR datetime_field_overflow THEN
 RAISE SQLSTATE 'PT400' USING MESSAGE='Formato de datos del pedido inválido';
END $$;

CREATE OR REPLACE FUNCTION hu031_privado.accion(p_codped bigint,p_accion text,p_datos jsonb,p_clave uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a record;p public.pedidocliente%ROWTYPE;i public.pedidoclienteintento%ROWTYPE;
 u public.unidad%ROWTYPE;v_total numeric;v_monto numeric;v_recibido numeric;v_medio text;v_fecha date;v_ref text;v_ruta text;v_obs text;
 v_conf bigint;v_tipo bigint;v_decision text;v_extra numeric;v_base numeric;v_color text;v_mod bigint;v_codsep bigint;v_venta jsonb;v_desc numeric;
 v_codcmo bigint;v_por_definir boolean;v_lead public.lead%ROWTYPE;v_valido boolean;
BEGIN
 SELECT * INTO STRICT a FROM hu031_privado.actor();
 IF p_clave IS NULL OR p_codped IS NULL OR p_codped<=0 OR jsonb_typeof(p_datos) IS DISTINCT FROM 'object'
   OR p_accion NOT IN ('adelanto','acuerdo','proponer','continuar','cancelar') OR p_accion IS NULL THEN
   RAISE SQLSTATE 'PT400' USING MESSAGE='Solicitud de pedido inválida';END IF;
 SELECT * INTO p FROM public.pedidocliente WHERE codped=p_codped FOR UPDATE;
 IF NOT FOUND OR (a.rol='Vendedor' AND p.codusuresp<>a.codusu) THEN RAISE SQLSTATE 'PT404' USING MESSAGE='Pedido no encontrado o fuera de tu ámbito';END IF;
 SELECT * INTO i FROM public.pedidoclienteintento WHERE codped=p_codped AND clave=p_clave;
 IF FOUND THEN
   IF i.codusu<>a.codusu OR i.accion<>p_accion OR i.payload IS DISTINCT FROM p_datos THEN RAISE SQLSTATE 'PT409' USING MESSAGE='Este intento ya se usó con otros datos';END IF;
   RETURN jsonb_build_object('pedido',hu031_privado.proyectar(p_codped),'reutilizada',true);
 END IF;
 IF p.estadoped IN ('Vinculado','Cancelado') THEN RAISE SQLSTATE 'PT409' USING MESSAGE='El pedido ya está vinculado o cancelado; consulta la operación original';END IF;
 IF (p_datos->>'versionEsperada')::integer IS DISTINCT FROM p.versionped THEN RAISE SQLSTATE 'PT409' USING MESSAGE='El pedido cambió; actualiza los datos antes de confirmar';END IF;
 SELECT coalesce(sum(monto),0) INTO v_recibido FROM public.pagopedidocliente WHERE codped=p_codped;
 v_total:=p.preciobase+p.adicionaltecho;
 IF p_accion='adelanto' THEN
   IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_datos) k WHERE k NOT IN ('versionEsperada','monto','fecha','medioPago','referencia','rutaEvidencia','observacion','ingresoConfirmado','codusuConfirmador')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Campos de adelanto no permitidos';END IF;
   v_monto:=(p_datos->>'monto')::numeric;v_fecha:=(p_datos->>'fecha')::date;v_medio:=p_datos->>'medioPago';
   v_ref:=nullif(btrim(p_datos->>'referencia'),'');v_ruta:=nullif(btrim(p_datos->>'rutaEvidencia'),'');v_obs:=nullif(btrim(p_datos->>'observacion'),'');
   IF v_monto IS NULL OR v_monto<=0 OR v_monto>99999999.99 OR v_monto<>round(v_monto,2) OR (v_recibido=0 AND v_monto<100)
     OR v_recibido+v_monto>v_total OR v_fecha IS NULL OR v_fecha> (now() AT TIME ZONE 'America/Lima')::date
     OR v_fecha<(now() AT TIME ZONE 'America/Lima')::date-30 OR (p_datos->'ingresoConfirmado') IS DISTINCT FROM 'true'::jsonb
     OR v_medio IS NULL OR v_medio NOT IN ('Efectivo','Transferencia','Depósito') OR length(coalesce(v_ref,''))>200 OR length(coalesce(v_obs,''))>2000 THEN
     RAISE SQLSTATE 'PT422' USING MESSAGE='Adelanto inválido: comprueba mínimo inicial100, importe, fecha e ingreso confirmado';END IF;
   IF v_medio='Efectivo' THEN
     IF v_obs IS NULL OR v_ref IS NOT NULL OR v_ruta IS NOT NULL OR p_datos->>'codusuConfirmador' IS NOT NULL THEN RAISE SQLSTATE 'PT422' USING MESSAGE='El efectivo requiere recepción documentada y no una referencia bancaria';END IF;
     v_conf:=a.codusu;
   ELSE
     v_conf:=(p_datos->>'codusuConfirmador')::bigint;
     IF v_ref IS NULL OR v_ruta IS NULL OR NOT hu031_privado.acceso_evidencia(v_ruta,true)
       OR split_part(v_ruta,'/',2)::bigint<>p_codped
       OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='pedidos-evidencia' AND name=v_ruta)
       OR NOT EXISTS(SELECT 1 FROM public.usuario uu JOIN public.rol r USING(codrol) WHERE uu.codusu=v_conf AND uu.estusu AND r.estrol AND r.nomrol='Gerente' AND uu.corusu NOT ILIKE '%@epsa.internal') THEN
       RAISE SQLSTATE 'PT422' USING MESSAGE='El medio bancarizado requiere evidencia del pedido y confirmación previa del gerente';END IF;
   END IF;
   INSERT INTO public.pagopedidocliente(codped,monto,fecha,medio,referencia,rutaevidencia,observacion,codusu,codusuconfirmador,clave)
     VALUES(p_codped,v_monto,v_fecha,v_medio,v_ref,v_ruta,v_obs,a.codusu,v_conf,p_clave);
 ELSIF p_accion='acuerdo' THEN
   IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_datos) k WHERE k NOT IN ('versionEsperada','codmod','codcmo','porDefinir','techo','motivo','adicionalTechoAcordado')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Campos del acuerdo no permitidos';END IF;
   v_mod:=(p_datos->>'codmod')::bigint;v_codcmo:=nullif(p_datos->>'codcmo','')::bigint;v_obs:=nullif(btrim(p_datos->>'motivo'),'');
   IF p_datos ? 'porDefinir' AND jsonb_typeof(p_datos->'porDefinir') IS DISTINCT FROM 'boolean' THEN RAISE SQLSTATE 'PT400' USING MESSAGE='porDefinir debe ser booleano';END IF;
   v_por_definir:=coalesce((p_datos->>'porDefinir')::boolean,false);
   v_decision:=p_datos->'techo'->>'decision';v_tipo:=nullif(p_datos->'techo'->>'codtte','')::bigint;
   SELECT m.premod INTO v_base FROM public.modelo m JOIN public.tipomotocar tm USING(codtmo) WHERE m.codmod=v_mod AND tm.esttmo AND m.premod>0;
   IF NOT FOUND OR v_obs IS NULL OR length(v_obs)>500 OR v_decision IS NULL OR v_decision NOT IN ('Por definir','Sin techo','Con techo') THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Acuerdo comercial incompleto';END IF;
   IF (v_codcmo IS NULL AND NOT v_por_definir) OR (v_codcmo IS NOT NULL AND v_por_definir) THEN
     PERFORM public.hu017_error_http('PT742',422,'Al editar, selecciona un color del catálogo o Por definir');
   END IF;
   v_color:=CASE WHEN v_por_definir THEN 'Por definir' ELSE NULL END;
   IF v_codcmo IS NOT NULL THEN
     SELECT true INTO v_valido FROM public.colormodelo cm WHERE cm.codcmo=v_codcmo AND cm.codmod=v_mod AND cm.estcmo IS TRUE FOR SHARE;
     IF NOT coalesce(v_valido,false) THEN PERFORM public.hu017_error_http('PT742',422,'El color debe estar activo y pertenecer al modelo del pedido');END IF;
   END IF;
   v_extra:=0;
   IF v_decision='Con techo' THEN SELECT adicionalref INTO v_extra FROM public.tipotecho WHERE codtte=v_tipo AND esttte AND lower(btrim(nomtte))<>'sin techo';
     IF NOT FOUND OR v_extra IS NULL THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Tipo de techo no disponible';END IF;
   ELSIF v_tipo IS NOT NULL THEN RAISE SQLSTATE 'PT400' USING MESSAGE='El tipo solo corresponde a Con techo';END IF;
   IF p_datos->>'adicionalTechoAcordado' IS NOT NULL THEN
     v_extra:=(p_datos->>'adicionalTechoAcordado')::numeric;
     IF v_extra<0 OR v_extra>99999999.99 OR v_extra<>round(v_extra,2) OR (v_decision<>'Con techo' AND v_extra<>0) THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Adicional de techo acordado inválido';END IF;
   END IF;
   IF v_base+v_extra<v_recibido THEN RAISE SQLSTATE 'PT422' USING MESSAGE='El nuevo acuerdo no puede ser inferior al dinero recibido';END IF;
   UPDATE public.pedidocliente SET codmod=v_mod,color=v_color,codcmo=v_codcmo,colorpordefinir=v_por_definir,
     decisiontecho=v_decision,codtte=v_tipo,preciobase=v_base,adicionaltecho=v_extra,
     codunipropuesta=NULL,estadoped='Pendiente de unidad' WHERE codped=p_codped;
 ELSIF p_accion IN ('proponer','continuar') THEN
   IF p_accion='proponer' AND EXISTS(SELECT 1 FROM jsonb_object_keys(p_datos) k WHERE k NOT IN ('versionEsperada','coduni','adecuacionAceptada')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Campos de unidad no permitidos';END IF;
   IF p_accion='continuar' AND EXISTS(SELECT 1 FROM jsonb_object_keys(p_datos) k WHERE k NOT IN ('versionEsperada','destino','modalidad','adecuacionAceptada','descuento','motivoDescuento','codusuAutorizadorDescuento','confirmacionTelefonicaRecibida','pagos')) THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Campos de continuidad no permitidos';END IF;
   IF p_accion='continuar' AND p_datos ? 'pagos' THEN
     IF jsonb_typeof(p_datos->'pagos') IS DISTINCT FROM 'array' THEN RAISE SQLSTATE 'PT400' USING MESSAGE='pagos debe ser una lista';END IF;
     IF p_datos->>'destino' IS DISTINCT FROM 'Venta' AND jsonb_array_length(p_datos->'pagos')>0 THEN
       RAISE SQLSTATE 'PT400' USING MESSAGE='Los pagos adicionales solo se admiten al continuar como Venta';
     END IF;
   END IF;
   IF p_accion='continuar' AND p_datos->>'destino'='Venta' AND p.codlea IS NOT NULL THEN
     SELECT * INTO v_lead FROM public.lead WHERE codlea=p.codlea FOR UPDATE;
     IF NOT FOUND THEN PERFORM public.hu017_error_http('PT743',404,'No se encontró el lead seleccionado');END IF;
     IF a.rol='Vendedor' AND v_lead.codusu IS DISTINCT FROM a.codusu THEN PERFORM public.hu017_error_http('PT744',403,'El vendedor ya no es responsable vigente del lead');END IF;
     IF v_lead.codcli IS NOT NULL AND v_lead.codcli IS DISTINCT FROM p.codcli THEN
       PERFORM public.hu017_error_http('PT745',422,'El lead ahora está vinculado a otro comprador');
     END IF;
   END IF;
   SELECT * INTO u FROM public.unidad WHERE coduni=CASE WHEN p_accion='proponer' THEN (p_datos->>'coduni')::bigint ELSE p.codunipropuesta END FOR UPDATE;
   IF NOT FOUND OR nullif(btrim(u.nummotuni),'') IS NULL OR nullif(btrim(u.chauni),'') IS NULL THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Selecciona una unidad real identificada';END IF;
   v_color:=p.color;
   IF p.codcmo IS NOT NULL THEN
     SELECT cm.nomcmo INTO v_color FROM public.colormodelo cm WHERE cm.codcmo=p.codcmo AND cm.codmod=p.codmod AND cm.estcmo IS TRUE;
     IF NOT FOUND THEN PERFORM public.hu017_error_http('PT742',422,'El color de catálogo del pedido dejó de estar activo o no corresponde al modelo');END IF;
   END IF;
   IF u.codmod<>p.codmod OR (NOT p.colorpordefinir AND v_color IS NOT NULL AND lower(btrim(u.coluni)) IS DISTINCT FROM lower(btrim(v_color))) THEN
     RAISE SQLSTATE 'PT422' USING MESSAGE='Modelo o color diferentes: actualiza expresamente el acuerdo antes de vincular';END IF;
   IF u.estcomuni<>'Disponible' OR EXISTS(SELECT 1 FROM public.separacion WHERE coduni=u.coduni AND estsep='Activa')
     OR EXISTS(SELECT 1 FROM public.venta WHERE coduni=u.coduni AND estven='Registrada') THEN RAISE SQLSTATE 'PT409' USING MESSAGE='La unidad ya no está libre; selecciona otra';END IF;
   IF u.codtte IS NOT NULL AND (p.decisiontecho<>'Con techo' OR p.codtte IS DISTINCT FROM u.codtte)
     AND p_datos->'adecuacionAceptada' IS DISTINCT FROM 'true'::jsonb THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Confirma la diferencia entre techo físico y acordado; la adecuación seguirá pendiente';END IF;
   IF p_accion='proponer' THEN
     UPDATE public.pedidocliente SET codunipropuesta=u.coduni,estadoped='Unidad propuesta' WHERE codped=p_codped;
   ELSE
     IF p_datos->>'destino' IS NULL OR p_datos->>'destino' NOT IN ('Separacion','Venta') THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Elige separación o venta';END IF;
     IF (SELECT premod FROM public.modelo WHERE codmod=p.codmod) IS DISTINCT FROM p.preciobase THEN RAISE SQLSTATE 'PT409' USING MESSAGE='El precio actual del modelo cambió; revisa y actualiza expresamente el acuerdo';END IF;
     IF a.rol='Vendedor' AND p.codusuresp<>a.codusu THEN RAISE SQLSTATE 'PT403' USING MESSAGE='Responsable comercial no autorizado';END IF;
     IF NOT EXISTS(SELECT 1 FROM public.usuario uu JOIN public.rol r USING(codrol) WHERE uu.codusu=p.codusuresp AND uu.estusu AND r.estrol AND r.nomrol IN ('Gerente','Administradora','Vendedor')) THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Responsable comercial inactivo';END IF;
     IF NOT EXISTS(SELECT 1 FROM public.cliente WHERE codcli=p.codcli AND estcli) THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Comprador inactivo';END IF;
     IF v_recibido>0 THEN
       INSERT INTO public.separacion(coduni,codcli,codusu,codusuresp,monadesep,fecpagsep,metpagsep,refsep,obssep,
         ingconfsep,codusuconfsep,fecconfsep,idempotenciasep,estsep,dectechosep,codttesep,fecdectechosep,codusudectechosep,codpedorigen)
       SELECT u.coduni,p.codcli,a.codusu,p.codusuresp,v_recibido,min(pp.fecha),'Adelanto de pedido','Pedido '||p_codped,
         'Adelanto original del pedido; no es un nuevo cobro. Consultar sus recibos.',true,a.codusu,now(),p_clave,'Activa',
         p.decisiontecho,p.codtte,now(),a.codusu,p_codped FROM public.pagopedidocliente pp WHERE pp.codped=p_codped
       RETURNING codsep INTO v_codsep;
       UPDATE public.unidad SET estcomuni='Separada' WHERE coduni=u.coduni;
     ELSIF p_datos->>'destino'='Separacion' THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Sin adelanto no hay separación; conserva la propuesta o registra una venta válida';END IF;
     IF p_datos->>'destino'='Venta' THEN
       IF p_datos->>'modalidad' IS NULL OR p_datos->>'modalidad' NOT IN ('Contado','Crédito') THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Modalidad de venta inválida';END IF;
       v_desc:=coalesce((p_datos->>'descuento')::numeric,0);
       v_venta:=public.hu006_crear_venta_http(u.coduni,p.codcli,p.codusuresp,p.codsedatencion,
         (now() AT TIME ZONE 'America/Lima')::date,p_datos->>'modalidad',p.adicionaltecho,p.codsedentregaprevista,
         coalesce(p_datos->'pagos','[]'::jsonb),jsonb_strip_nulls(jsonb_build_object('decision',p.decisiontecho,'codtte',p.codtte)),NULL,NULL,
         'Continuación del pedido '||p_codped||'. '||coalesce(p.observacion,''),p_clave,v_desc,p_datos->>'motivoDescuento',
         (p_datos->>'codusuAutorizadorDescuento')::bigint,coalesce((p_datos->>'confirmacionTelefonicaRecibida')::boolean,false),p.codlea);
     END IF;
     UPDATE public.pedidocliente SET estadoped='Vinculado',codsep=v_codsep,codven=(v_venta->>'codven')::bigint WHERE codped=p_codped;
   END IF;
 ELSE
   IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_datos) k WHERE k NOT IN ('versionEsperada','motivo','observacionDinero'))
     OR nullif(btrim(p_datos->>'motivo'),'') IS NULL OR length(p_datos->>'motivo')>500
     OR (v_recibido>0 AND nullif(btrim(p_datos->>'observacionDinero'),'') IS NULL) THEN RAISE SQLSTATE 'PT422' USING MESSAGE='Registra motivo y tratamiento conocido del dinero; no se ejecutará un reembolso';END IF;
   UPDATE public.pedidocliente SET estadoped='Cancelado' WHERE codped=p_codped;
 END IF;
 UPDATE public.pedidocliente SET versionped=versionped+1,actualizadoen=clock_timestamp() WHERE codped=p_codped;
 INSERT INTO public.pedidoclienteevento(codped,codusu,tipo,detalle) VALUES(p_codped,a.codusu,p_accion,
   jsonb_build_object('antes',jsonb_build_object('modelo',p.codmod,'color',p.color,'codcmo',p.codcmo,'lead',p.codlea,'techo',p.decisiontecho,'tipo',p.codtte,'unidad',p.codunipropuesta),
     'solicitud',p_datos,'recibidoConservado',CASE WHEN p_accion='adelanto' THEN v_recibido+v_monto ELSE v_recibido END));
 INSERT INTO public.pedidoclienteintento(codped,clave,codusu,accion,payload) VALUES(p_codped,p_clave,a.codusu,p_accion,p_datos);
 RETURN jsonb_build_object('pedido',hu031_privado.proyectar(p_codped),'reutilizada',false);
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR datetime_field_overflow THEN RAISE SQLSTATE 'PT400' USING MESSAGE='Formato de datos del pedido inválido';
 WHEN unique_violation THEN RAISE SQLSTATE 'PT409' USING MESSAGE='El pago, intento o compromiso ya existe; actualiza el pedido';
END $$;

-- Helpers que solo cuentan efectivo recibido. El dinero de Transferencia se
-- conserva y nunca entra en esta suma.
CREATE OR REPLACE FUNCTION hu031_privado.efectivo_separacion(p_codsep bigint)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT CASE WHEN s.metpagsep='Efectivo' THEN s.monadesep
    WHEN s.metpagsep='Adelanto de pedido' AND s.codpedorigen IS NOT NULL THEN
      coalesce((SELECT sum(pp.monto) FROM public.pagopedidocliente pp WHERE pp.codped=s.codpedorigen AND pp.medio='Efectivo'),0)
    ELSE 0 END
  FROM public.separacion s WHERE s.codsep=p_codsep
$$;

CREATE OR REPLACE FUNCTION public.hu017_validar_efectivo_separacion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_efectivo numeric:=0;
BEGIN
  IF NEW.metpagsep NOT IN ('Efectivo','Adelanto de pedido')
    AND NOT (TG_OP='UPDATE' AND OLD.metpagsep IN ('Efectivo','Adelanto de pedido')) THEN RETURN NEW;END IF;
  IF NEW.metpagsep='Efectivo' THEN v_efectivo:=NEW.monadesep;
  ELSIF NEW.metpagsep='Adelanto de pedido' AND NEW.codpedorigen IS NOT NULL THEN
    SELECT coalesce(sum(monto),0) INTO v_efectivo FROM public.pagopedidocliente WHERE codped=NEW.codpedorigen AND medio='Efectivo';
  ELSE RETURN NEW; END IF;
  IF v_efectivo>2000.00 THEN PERFORM public.hu017_error_http('PT741',422,'El efectivo acumulado de la operación no puede superar S/ 2,000.00');END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hu017_validar_efectivo_separacion() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS hu017_efectivo_separacion ON public.separacion;
CREATE TRIGGER hu017_efectivo_separacion BEFORE INSERT OR UPDATE OF monadesep,metpagsep,codpedorigen
  ON public.separacion FOR EACH ROW EXECUTE FUNCTION public.hu017_validar_efectivo_separacion();

CREATE OR REPLACE FUNCTION public.hu017_validar_efectivo_pedido()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_total numeric:=0;v_excluir bigint;
BEGIN
  IF NEW.medio<>'Efectivo' AND NOT (TG_OP='UPDATE' AND OLD.medio='Efectivo') THEN RETURN NEW;END IF;
  IF TG_OP='UPDATE' THEN
    PERFORM 1 FROM public.pedidocliente WHERE codped IN (OLD.codped,NEW.codped) ORDER BY codped FOR UPDATE;
    v_excluir:=OLD.codpagped;
  ELSE
    PERFORM 1 FROM public.pedidocliente WHERE codped=NEW.codped FOR UPDATE;
    v_excluir:=NULL;
  END IF;
  IF NEW.medio='Efectivo' THEN v_total:=NEW.monto;END IF;
  SELECT v_total+coalesce(sum(pp.monto),0) INTO v_total FROM public.pagopedidocliente pp
    WHERE pp.codped=NEW.codped AND pp.medio='Efectivo' AND (v_excluir IS NULL OR pp.codpagped<>v_excluir);
  IF v_total>2000.00 THEN PERFORM public.hu017_error_http('PT741',422,'El efectivo acumulado del pedido no puede superar S/ 2,000.00');END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hu017_validar_efectivo_pedido() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS hu017_efectivo_pedido ON public.pagopedidocliente;
CREATE TRIGGER hu017_efectivo_pedido BEFORE INSERT OR UPDATE OF codped,monto,medio
  ON public.pagopedidocliente FOR EACH ROW EXECUTE FUNCTION public.hu017_validar_efectivo_pedido();

CREATE OR REPLACE FUNCTION hu031_privado.verificar_efectivo_heredado_venta(p_codsep bigint)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(hu031_privado.efectivo_separacion(p_codsep),0)
$$;
REVOKE ALL ON FUNCTION hu031_privado.efectivo_separacion(bigint),hu031_privado.verificar_efectivo_heredado_venta(bigint) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.hu017_validar_efectivo_heredado_venta()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_efectivo numeric;
BEGIN
  IF NEW.codsep IS NULL THEN RETURN NEW;END IF;
  PERFORM 1 FROM public.separacion WHERE codsep=NEW.codsep FOR UPDATE;
  v_efectivo:=hu031_privado.verificar_efectivo_heredado_venta(NEW.codsep);
  IF v_efectivo>2000.00 THEN PERFORM public.hu017_error_http('PT741',422,'El efectivo acumulado de la venta no puede superar S/ 2,000.00');END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hu017_validar_efectivo_heredado_venta() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS hu017_efectivo_heredado_venta ON public.venta;
CREATE TRIGGER hu017_efectivo_heredado_venta BEFORE INSERT OR UPDATE OF codsep
  ON public.venta FOR EACH ROW EXECUTE FUNCTION public.hu017_validar_efectivo_heredado_venta();

CREATE OR REPLACE FUNCTION public.hu017_validar_efectivo_venta()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_codsep bigint;v_total numeric:=0;v_heredado numeric;v_excluir bigint;
BEGIN
  IF NEW.metpagven<>'Efectivo' AND NOT (TG_OP='UPDATE' AND OLD.metpagven='Efectivo') THEN RETURN NEW;END IF;
  IF TG_OP='UPDATE' THEN
    SELECT codsep INTO v_codsep FROM public.venta WHERE codven=NEW.codven FOR UPDATE;
    v_excluir:=OLD.codpagven;
  ELSE
    SELECT codsep INTO v_codsep FROM public.venta WHERE codven=NEW.codven FOR UPDATE;
    v_excluir:=NULL;
  END IF;
  v_heredado:=CASE WHEN v_codsep IS NULL THEN 0 ELSE hu031_privado.verificar_efectivo_heredado_venta(v_codsep) END;
  IF NEW.metpagven='Efectivo' THEN v_total:=NEW.montopagven;END IF;
  SELECT v_total+coalesce(sum(pg.montopagven),0) INTO v_total FROM public.pagoventa pg
    WHERE pg.codven=NEW.codven AND pg.metpagven='Efectivo' AND (v_excluir IS NULL OR pg.codpagven<>v_excluir);
  IF v_heredado+v_total>2000.00 THEN PERFORM public.hu017_error_http('PT741',422,'El efectivo acumulado de la venta no puede superar S/ 2,000.00');END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hu017_validar_efectivo_venta() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS hu017_efectivo_venta ON public.pagoventa;
CREATE TRIGGER hu017_efectivo_venta BEFORE INSERT OR UPDATE OF codven,montopagven,metpagven
  ON public.pagoventa FOR EACH ROW EXECUTE FUNCTION public.hu017_validar_efectivo_venta();

-- CP-017-18: Depósito sigue el contrato bancarizado de Transferencia y nunca
-- entra en el acumulado de efectivo. Las operaciones históricas no se reescriben.
ALTER TABLE public.separacion DROP CONSTRAINT IF EXISTS chk_hu005_medio_pago;
ALTER TABLE public.separacion ADD CONSTRAINT chk_hu005_medio_pago CHECK (
  (codpedorigen IS NULL AND metpagsep IN ('Efectivo','Transferencia','Depósito'))
  OR (codpedorigen IS NOT NULL AND metpagsep='Adelanto de pedido')
);
ALTER TABLE public.separacion DROP CONSTRAINT IF EXISTS chk_hu005_referencia_pago;
ALTER TABLE public.separacion ADD CONSTRAINT chk_hu005_referencia_pago CHECK (
  metpagsep NOT IN ('Transferencia','Depósito') OR (refsep IS NOT NULL AND pg_catalog.btrim(refsep)<>'')
);
ALTER TABLE public.separacion DROP CONSTRAINT IF EXISTS chk_hu005_evidencia_transferencia;
ALTER TABLE public.separacion ADD CONSTRAINT chk_hu005_evidencia_transferencia CHECK (
  metpagsep NOT IN ('Transferencia','Depósito') OR (rutavouchersep IS NOT NULL AND pg_catalog.btrim(rutavouchersep)<>'')
);

CREATE OR REPLACE FUNCTION public.hu005_verificar_evidencia()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.metpagsep IN ('Transferencia','Depósito') AND NOT EXISTS (
    SELECT 1 FROM storage.objects o WHERE o.bucket_id='separaciones-evidencia'
      AND o.name=NEW.rutavouchersep AND o.name LIKE 'separaciones/'||NEW.coduni::text||'/%'
  ) THEN
    RAISE EXCEPTION USING ERRCODE='PT434',MESSAGE='La evidencia bancarizada no existe o no corresponde a esta moto';
  END IF;
  RETURN NEW;
END $$;

-- La RPC transaccional original queda bajo el wrapper de adelanto mínimo y el
-- wrapper comercial de techo. Se amplían únicamente las condiciones del medio.
DO $hu005_banked$
DECLARE v_oid oid;v_def text;v_nuevo text;v_old text;v_count integer;
BEGIN
  v_oid:=pg_catalog.to_regprocedure('public.hu005_crear_separacion_base(bigint,bigint,bigint,bigint,numeric,date,text,text,text,text,boolean,uuid)');
  IF v_oid IS NULL THEN RAISE EXCEPTION 'HU-005: no se encontró la RPC base vigente para ampliar medios bancarizados';END IF;
  v_def:=pg_catalog.pg_get_functiondef(v_oid);
  v_old:=$old$v_medio NOT IN ('Efectivo', 'Transferencia')$old$;
  v_count:=(pg_catalog.length(v_def)-pg_catalog.length(pg_catalog.replace(v_def,v_old,'')))/pg_catalog.length(v_old);
  IF v_count<>1 THEN RAISE EXCEPTION 'HU-005: cambió el punto de validación de medio de pago esperado';END IF;
  v_nuevo:=pg_catalog.replace(v_def,v_old,$new$v_medio NOT IN ('Efectivo', 'Transferencia', 'Depósito')$new$);
  v_old:=$old$v_medio = 'Transferencia'$old$;
  v_count:=(pg_catalog.length(v_nuevo)-pg_catalog.length(pg_catalog.replace(v_nuevo,v_old,'')))/pg_catalog.length(v_old);
  IF v_count<>2 THEN RAISE EXCEPTION 'HU-005: no se hallaron ambas validaciones bancarizadas vigentes';END IF;
  v_nuevo:=pg_catalog.replace(v_nuevo,v_old,$new$v_medio IN ('Transferencia', 'Depósito')$new$);
  v_nuevo:=pg_catalog.replace(v_nuevo,'La transferencia requiere evidencia','El medio bancarizado requiere evidencia');
  IF pg_catalog.strpos(v_nuevo,$needle$v_medio NOT IN ('Efectivo', 'Transferencia', 'Depósito')$needle$)=0
    OR pg_catalog.strpos(v_nuevo,$needle$v_medio = 'Transferencia'$needle$)>0 THEN
    RAISE EXCEPTION 'HU-005: no se pudo actualizar de forma completa la validación de medios';
  END IF;
  EXECUTE v_nuevo;
END $hu005_banked$;

ALTER TABLE public.pagoventa DROP CONSTRAINT IF EXISTS chk_hu006_pago_medio;
ALTER TABLE public.pagoventa ADD CONSTRAINT chk_hu006_pago_medio
  CHECK (metpagven IN ('Efectivo','Transferencia','Depósito'));
ALTER TABLE public.pagoventa DROP CONSTRAINT IF EXISTS chk_hu006_pago_transferencia;
ALTER TABLE public.pagoventa ADD CONSTRAINT chk_hu006_pago_transferencia CHECK (
  metpagven NOT IN ('Transferencia','Depósito')
  OR (refpagven IS NOT NULL AND rutavoucherven IS NOT NULL AND codusuconfpag IS NOT NULL AND fecconfpag IS NOT NULL)
);

CREATE OR REPLACE FUNCTION public.hu006_verificar_evidencia_pago_venta()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_coduni bigint;
BEGIN
  IF NEW.metpagven IN ('Transferencia','Depósito') THEN
    SELECT v.coduni INTO v_coduni FROM public.venta v WHERE v.codven=NEW.codven;
    IF NOT FOUND OR NOT EXISTS (
      SELECT 1 FROM storage.objects o WHERE o.bucket_id='ventas-evidencia'
        AND o.name=NEW.rutavoucherven AND o.name LIKE 'ventas/'||v_coduni::text||'/%'
    ) THEN
      RAISE EXCEPTION USING ERRCODE='PT615',MESSAGE='La evidencia bancarizada no existe o no corresponde a la unidad';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Esta función fue encapsulada por HU-006 y luego recibió descuentos/lead. Se
-- conserva su cuerpo actual y se cambia solo el conjunto de medios y su rama.
DO $hu006_banked$
DECLARE v_oid oid;v_def text;v_nuevo text;v_old text;v_count integer;
BEGIN
  v_oid:=pg_catalog.to_regprocedure('public.hu006_crear_venta_base(bigint,bigint,bigint,bigint,date,text,numeric,bigint,jsonb,jsonb,text,date,text,uuid)');
  IF v_oid IS NULL THEN RAISE EXCEPTION 'HU-006: no se encontró la RPC base vigente para ampliar medios bancarizados';END IF;
  v_def:=pg_catalog.pg_get_functiondef(v_oid);
  v_old:=$old$v_medio NOT IN ('Efectivo', 'Transferencia')$old$;
  v_count:=(pg_catalog.length(v_def)-pg_catalog.length(pg_catalog.replace(v_def,v_old,'')))/pg_catalog.length(v_old);
  IF v_count<>1 THEN RAISE EXCEPTION 'HU-006: cambió el punto de validación de medio de pago esperado';END IF;
  v_nuevo:=pg_catalog.replace(v_def,v_old,$new$v_medio NOT IN ('Efectivo', 'Transferencia', 'Depósito')$new$);
  v_old:=$old$v_medio = 'Transferencia'$old$;
  v_count:=(pg_catalog.length(v_nuevo)-pg_catalog.length(pg_catalog.replace(v_nuevo,v_old,'')))/pg_catalog.length(v_old);
  IF v_count<>1 THEN RAISE EXCEPTION 'HU-006: no se encontró la rama bancaria vigente';END IF;
  v_nuevo:=pg_catalog.replace(v_nuevo,v_old,$new$v_medio IN ('Transferencia', 'Depósito')$new$);
  v_nuevo:=pg_catalog.replace(v_nuevo,'La transferencia requiere referencia y evidencia de esta unidad',
    'Transferencia o Depósito requiere referencia y evidencia de esta unidad');
  IF pg_catalog.strpos(v_nuevo,$needle$v_medio NOT IN ('Efectivo', 'Transferencia', 'Depósito')$needle$)=0
    OR pg_catalog.strpos(v_nuevo,$needle$v_medio = 'Transferencia'$needle$)>0 THEN
    RAISE EXCEPTION 'HU-006: no se pudo actualizar de forma completa la validación de medios';
  END IF;
  EXECUTE v_nuevo;
END $hu006_banked$;

ALTER TABLE public.pagopedidocliente DROP CONSTRAINT IF EXISTS pagopedidocliente_medio_check;
ALTER TABLE public.pagopedidocliente DROP CONSTRAINT IF EXISTS chk_hu031_pago_medio;
ALTER TABLE public.pagopedidocliente ADD CONSTRAINT chk_hu031_pago_medio
  CHECK (medio IN ('Efectivo','Transferencia','Depósito'));
DROP INDEX IF EXISTS public.hu031_referencia_pago_unica;
CREATE UNIQUE INDEX hu031_referencia_pago_unica
  ON public.pagopedidocliente(codped,lower(btrim(referencia)))
  WHERE medio IN ('Transferencia','Depósito');

REVOKE ALL ON FUNCTION hu031_privado.crear(jsonb,uuid),hu031_privado.accion(bigint,text,jsonb,uuid),hu031_privado.formulario() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION hu031_privado.crear(jsonb,uuid),hu031_privado.accion(bigint,text,jsonb,uuid),hu031_privado.formulario() TO authenticated;
REVOKE ALL ON FUNCTION public.hu031_formulario(),public.hu031_crear_pedido(jsonb,uuid),public.hu031_actualizar_pedido(bigint,text,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hu031_formulario(),public.hu031_crear_pedido(jsonb,uuid),public.hu031_actualizar_pedido(bigint,text,jsonb,uuid) TO authenticated;
COMMENT ON COLUMN public.pedidocliente.codlea IS 'Lead de origen del pedido, opcional. Crear pedido no cambia la etapa del lead.';
COMMENT ON COLUMN public.pedidocliente.codcmo IS 'Color oficial del catálogo colormodelo; null no infiere ni completa históricos.';
COMMENT ON COLUMN public.pedidocliente.colorpordefinir IS 'Decisión expresa Por definir, distinta de no registrado o texto histórico.';
NOTIFY pgrst,'reload schema';
COMMIT;
