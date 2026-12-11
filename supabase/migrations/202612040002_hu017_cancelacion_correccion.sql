BEGIN;

-- HU-017 Fase 2. This migration composes with the public HU-021/HU-022
-- PostgREST wrappers already installed; their business implementations remain
-- private and are still the sole source of cancellation/correction behavior.

CREATE OR REPLACE FUNCTION public.hu022_lanzar_error_http(p_codigo text, p_mensaje text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $body$
DECLARE v_status integer;
BEGIN
  v_status := CASE p_codigo
    WHEN 'PT680' THEN 404 WHEN 'PT681' THEN 400 WHEN 'PT682' THEN 422
    WHEN 'PT683' THEN 409 WHEN 'PT684' THEN 409 WHEN 'PT685' THEN 409
    WHEN 'PT686' THEN 403 WHEN 'PT687' THEN 409 WHEN 'PT688' THEN 409
    WHEN 'PT689' THEN 409 WHEN 'PT690' THEN 409 WHEN 'PT691' THEN 422
    WHEN 'PT692' THEN 409 WHEN 'PT693' THEN 409 WHEN 'PT739' THEN 404
    WHEN 'PT740' THEN 409 WHEN 'PT438' THEN 409 WHEN 'PT700' THEN 409
    ELSE 500
  END;
  RAISE SQLSTATE 'PGRST' USING
    MESSAGE = pg_catalog.jsonb_build_object(
      'code', p_codigo,
      'message', CASE WHEN v_status = 500
        THEN 'Error interno al procesar la corrección de la venta' ELSE p_mensaje END,
      'details', NULL, 'hint', NULL
    )::text,
    DETAIL = pg_catalog.jsonb_build_object('status', v_status, 'headers', '{}'::jsonb)::text;
END;
$body$;
REVOKE ALL ON FUNCTION public.hu022_lanzar_error_http(text,text) FROM PUBLIC, anon, authenticated;

-- Exchanges have no lead tri-state in their established contract. Keep their
-- motorcycle-only behavior and reject a buyer change that would silently keep
-- a lead link; callers can use the individual correction with codleaNuevo.
CREATE OR REPLACE FUNCTION public.hu017_validar_cambio_comprador_venta()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
DECLARE v_cliente_lead bigint;
BEGIN
  IF NEW.codlea IS NOT DISTINCT FROM OLD.codlea
    AND NEW.codcli IS NOT DISTINCT FROM OLD.codcli THEN
    RETURN NEW;
  END IF;
  IF NEW.codlea IS NOT NULL THEN
    IF NEW.codcli IS DISTINCT FROM OLD.codcli
      AND NEW.codlea IS NOT DISTINCT FROM OLD.codlea
      AND pg_catalog.current_setting('hu022.lead_decision_explicita', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT740',
        MESSAGE = 'Al cambiar comprador debes indicar explícitamente qué hacer con el lead';
    END IF;
    SELECT l.codcli INTO v_cliente_lead FROM public.lead l WHERE l.codlea = NEW.codlea;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PT739', MESSAGE = 'El lead seleccionado no existe';
    END IF;
    IF v_cliente_lead IS NOT NULL AND v_cliente_lead IS DISTINCT FROM NEW.codcli THEN
      RAISE EXCEPTION USING ERRCODE = 'PT740',
        MESSAGE = 'El lead seleccionado pertenece a otro comprador';
    END IF;
  END IF;
  RETURN NEW;
END;
$body$;
REVOKE ALL ON FUNCTION public.hu017_validar_cambio_comprador_venta() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS hu017_validar_cambio_comprador_venta ON public.venta;
CREATE TRIGGER hu017_validar_cambio_comprador_venta
  BEFORE UPDATE OF codcli, codlea ON public.venta
  FOR EACH ROW EXECUTE FUNCTION public.hu017_validar_cambio_comprador_venta();

-- Preserve the current HU-022/HU-032 projection and add only the explicit lead
-- reference needed to make an informed tri-state correction.
ALTER FUNCTION public.hu022_proyectar_venta(bigint)
  RENAME TO hu022_proyectar_venta_hu017_base;
REVOKE ALL ON FUNCTION public.hu022_proyectar_venta_hu017_base(bigint) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.hu022_proyectar_venta(p_codven bigint)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $body$
  SELECT COALESCE(public.hu022_proyectar_venta_hu017_base(p_codven), '{}'::jsonb)
    || pg_catalog.jsonb_build_object('lead', CASE WHEN v.codlea IS NULL THEN NULL ELSE
      pg_catalog.jsonb_build_object('codlea',v.codlea::text,'etapa',l.estlea) END)
  FROM public.venta v LEFT JOIN public.lead l ON l.codlea=v.codlea
  WHERE v.codven=p_codven
$body$;
REVOKE ALL ON FUNCTION public.hu022_proyectar_venta(bigint) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.hu022_corregir_venta_hu017_negocio(
  p_codven bigint, p_codcli_nuevo bigint, p_coduni_nuevo bigint,
  p_version_esperada integer, p_motivo text, p_idempotencia uuid,
  p_actualizarlead boolean, p_codleanuevo bigint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
DECLARE
  v_actor bigint; v_rol text; v_motivo text; v_payload jsonb; v_payload_legado jsonb;
  v_evento public.hu022_correccion_relacion%ROWTYPE; v_venta public.venta%ROWTYPE;
  v_coduni_observada bigint; v_codcli_observado bigint; v_codlea_observado bigint;
  v_codcli_objetivo bigint; v_coduni_objetivo bigint; v_codlea_objetivo bigint;
  v_cliente public.cliente%ROWTYPE; v_unidad public.unidad%ROWTYPE;
  v_lead_anterior public.lead%ROWTYPE; v_lead_nuevo public.lead%ROWTYPE;
  v_estado_antes text; v_estado_nuevo_antes text; v_estado_anterior text; v_estado_nuevo text;
  v_version_despues integer; v_codcor bigint; v_resultado jsonb; v_tiene_dinero boolean;
  v_flag_anterior text; v_fecha timestamptz; v_etapa_destino text; v_lead_resultado jsonb;
BEGIN
  SELECT p.codusu, p.rol INTO v_actor, v_rol FROM public.hu022_perfil_autorizado() p;
  IF p_codven IS NULL OR p_codven <= 0 OR p_version_esperada IS NULL OR p_version_esperada <= 0
    OR p_idempotencia IS NULL OR p_actualizarlead IS NULL
    OR (p_actualizarlead IS FALSE AND p_codleanuevo IS NOT NULL)
    OR (p_actualizarlead IS TRUE AND p_codleanuevo IS NOT NULL AND p_codleanuevo <= 0) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT681', MESSAGE = 'La solicitud de corrección está incompleta';
  END IF;
  v_motivo := NULLIF(pg_catalog.btrim(pg_catalog.regexp_replace(COALESCE(p_motivo, ''), '[[:space:]]+', ' ', 'g')), '');
  IF v_motivo IS NULL OR pg_catalog.char_length(v_motivo) > 500 OR v_motivo ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT681', MESSAGE = 'El motivo es obligatorio y admite hasta 500 caracteres';
  END IF;
  v_payload := pg_catalog.jsonb_build_object('tipo', 'Individual', 'codven', p_codven::text,
    'codcliNuevo', p_codcli_nuevo::text, 'coduniNuevo', p_coduni_nuevo::text,
    'versionEsperada', p_version_esperada, 'motivo', v_motivo,
    'actualizarLead', p_actualizarlead, 'codleaNuevo', p_codleanuevo::text);
  -- Exact legacy shape is accepted only for an old-style keep-link replay.
  v_payload_legado := pg_catalog.jsonb_build_object('tipo', 'Individual', 'codven', p_codven::text,
    'codcliNuevo', p_codcli_nuevo::text, 'coduniNuevo', p_coduni_nuevo::text,
    'versionEsperada', p_version_esperada, 'motivo', v_motivo);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hu022:' || p_idempotencia::text, 22));
  SELECT * INTO v_evento FROM public.hu022_correccion_relacion WHERE idempotencia = p_idempotencia;
  IF FOUND THEN
    IF v_evento.codusu IS DISTINCT FROM v_actor
      OR (v_evento.payload IS DISTINCT FROM v_payload
        AND NOT (p_actualizarlead IS FALSE AND p_codleanuevo IS NULL
          AND v_evento.payload IS NOT DISTINCT FROM v_payload_legado)) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT687', MESSAGE = 'Idempotency-Key ya fue usada con otra corrección';
    END IF;
    RETURN v_evento.resultado || pg_catalog.jsonb_build_object('reutilizada', true);
  END IF;

  SELECT v.coduni, v.codcli, v.codlea INTO v_coduni_observada, v_codcli_observado, v_codlea_observado
  FROM public.venta v WHERE v.codven = p_codven;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PT680', MESSAGE = 'Venta inexistente'; END IF;
  v_codlea_objetivo := CASE WHEN p_actualizarlead THEN p_codleanuevo ELSE v_codlea_observado END;

  -- Lock both lead rows in a stable order before the existing unit/sale locks.
  PERFORM l.codlea FROM public.lead l
  WHERE l.codlea = ANY(pg_catalog.array_remove(ARRAY[v_codlea_observado, v_codlea_objetivo], NULL::bigint))
  ORDER BY l.codlea FOR UPDATE;
  IF v_codlea_observado IS NOT NULL THEN
    SELECT * INTO v_lead_anterior FROM public.lead WHERE codlea = v_codlea_observado;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PT683', MESSAGE = 'El lead vinculado cambió; actualiza la información'; END IF;
  END IF;
  IF v_codlea_objetivo IS NOT NULL THEN
    SELECT * INTO v_lead_nuevo FROM public.lead WHERE codlea = v_codlea_objetivo;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PT739', MESSAGE = 'El lead seleccionado no existe'; END IF;
  END IF;

  v_coduni_objetivo := COALESCE(p_coduni_nuevo, v_coduni_observada);
  PERFORM u.coduni FROM public.unidad u
  WHERE u.coduni = ANY(ARRAY[v_coduni_observada, v_coduni_objetivo]) ORDER BY u.coduni FOR UPDATE;
  SELECT * INTO v_venta FROM public.venta WHERE codven = p_codven FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PT680', MESSAGE = 'Venta inexistente'; END IF;
  IF v_venta.coduni IS DISTINCT FROM v_coduni_observada
    OR v_venta.codcli IS DISTINCT FROM v_codcli_observado
    OR v_venta.codlea IS DISTINCT FROM v_codlea_observado
    OR v_venta.hu022_versionrelacion <> p_version_esperada THEN
    RAISE EXCEPTION USING ERRCODE = 'PT683', MESSAGE = 'La relación cambió desde la consulta; actualiza la vista antes de corregir';
  END IF;
  IF v_venta.estven <> 'Registrada' THEN RAISE EXCEPTION USING ERRCODE = 'PT689', MESSAGE = 'Solo se corrigen ventas Registradas'; END IF;
  IF EXISTS (SELECT 1 FROM public.hu032_entrega WHERE codven = p_codven) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT700', MESSAGE = 'La operación ya tiene entrega efectiva y no puede corregirse';
  END IF;
  IF v_venta.codsep IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.separacion s WHERE s.codsep = v_venta.codsep AND s.estsep = 'Convertida') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT692', MESSAGE = 'La separación vinculada no está en estado Convertida';
  END IF;
  v_codcli_objetivo := COALESCE(p_codcli_nuevo, v_venta.codcli);
  IF v_codcli_objetivo = v_venta.codcli AND v_coduni_objetivo = v_venta.coduni
    AND v_codlea_objetivo IS NOT DISTINCT FROM v_venta.codlea THEN
    RAISE EXCEPTION USING ERRCODE = 'PT684', MESSAGE = 'La corrección no cambia comprador, unidad ni lead';
  END IF;
  IF v_codcli_objetivo IS DISTINCT FROM v_venta.codcli THEN
    SELECT * INTO v_cliente FROM public.cliente WHERE codcli = v_codcli_objetivo AND estcli IS TRUE FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PT682', MESSAGE = 'El comprador destino no existe o está inactivo'; END IF;
    SELECT EXISTS (SELECT 1 FROM public.pagoventa WHERE codven = p_codven)
      OR v_venta.refcompven IS NOT NULL
      OR EXISTS (SELECT 1 FROM public.separacion s WHERE s.codsep = v_venta.codsep
        AND s.ingconfsep IS TRUE AND s.monadesep > 0)
    INTO v_tiene_dinero;
    IF v_tiene_dinero AND v_rol <> 'Gerente' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT686', MESSAGE = 'El cambio de comprador con dinero o comprobante requiere revisión y confirmación de Gerente';
    END IF;
    IF v_venta.codlea IS NOT NULL AND NOT p_actualizarlead THEN
      RAISE EXCEPTION USING ERRCODE = 'PT740', MESSAGE = 'Al cambiar comprador debes indicar explícitamente qué hacer con el lead';
    END IF;
  END IF;
  IF v_codlea_objetivo IS NOT NULL AND v_lead_nuevo.codcli IS NOT NULL
    AND v_lead_nuevo.codcli IS DISTINCT FROM v_codcli_objetivo THEN
    RAISE EXCEPTION USING ERRCODE = 'PT740', MESSAGE = 'El lead seleccionado pertenece a otro comprador';
  END IF;

  IF v_coduni_objetivo <> v_venta.coduni THEN
    SELECT * INTO v_unidad FROM public.unidad WHERE coduni = v_coduni_objetivo FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PT681', MESSAGE = 'La unidad destino no existe'; END IF;
    IF v_unidad.estcomuni <> 'Disponible'
      OR EXISTS (SELECT 1 FROM public.venta x WHERE x.coduni = v_coduni_objetivo AND x.estven <> 'Cancelada')
      OR EXISTS (SELECT 1 FROM public.separacion x WHERE x.coduni = v_coduni_objetivo AND x.estsep = 'Activa') THEN
      RAISE EXCEPTION USING ERRCODE = 'PT685', MESSAGE = 'La unidad destino tiene un compromiso o no está disponible';
    END IF;
    SELECT estcomuni INTO v_estado_antes FROM public.unidad WHERE coduni = v_venta.coduni;
    v_estado_nuevo_antes := v_unidad.estcomuni;
    PERFORM public.hu022_validar_unidad_venta(p_codven, v_coduni_objetivo);
  ELSE
    SELECT estcomuni INTO v_estado_antes FROM public.unidad WHERE coduni = v_venta.coduni;
    v_estado_nuevo_antes := v_estado_antes;
  END IF;

  v_flag_anterior := pg_catalog.current_setting('hu022.lead_decision_explicita', true);
  IF p_actualizarlead THEN PERFORM pg_catalog.set_config('hu022.lead_decision_explicita', 'on', true); END IF;
  UPDATE public.venta SET codcli = v_codcli_objetivo, coduni = v_coduni_objetivo, codlea = v_codlea_objetivo
  WHERE codven = p_codven;
  IF p_actualizarlead THEN PERFORM pg_catalog.set_config('hu022.lead_decision_explicita', COALESCE(v_flag_anterior, ''), true); END IF;

  IF v_coduni_objetivo <> v_venta.coduni THEN
    SELECT CASE WHEN EXISTS (SELECT 1 FROM public.venta x WHERE x.coduni = v_venta.coduni AND x.estven <> 'Cancelada') THEN 'Vendida'
      WHEN EXISTS (SELECT 1 FROM public.separacion x WHERE x.coduni = v_venta.coduni AND x.estsep = 'Activa') THEN 'Separada'
      WHEN EXISTS (SELECT 1 FROM public.movimientoubicacion x WHERE x.coduni = v_venta.coduni AND x.estmub IN ('Pendiente', 'En transito')) THEN 'No disponible'
      ELSE 'Disponible' END INTO v_estado_anterior;
    UPDATE public.unidad SET estcomuni = v_estado_anterior WHERE coduni = v_venta.coduni;
    UPDATE public.unidad SET estcomuni = 'Vendida' WHERE coduni = v_coduni_objetivo;
  ELSE v_estado_anterior := v_estado_antes;
  END IF;

  -- Reconcile only actual stage changes; both leads remain locked through the
  -- sale update and append-only history writes, so any failure rolls back all.
  IF v_venta.codlea IS NOT NULL AND v_codlea_objetivo IS DISTINCT FROM v_venta.codlea THEN
    IF EXISTS (SELECT 1 FROM public.venta x WHERE x.codlea = v_venta.codlea AND x.estven <> 'Cancelada') THEN
      v_etapa_destino := 'Convertido';
    ELSE v_etapa_destino := 'En seguimiento'; END IF;
    IF v_lead_anterior.estlea IS DISTINCT FROM v_etapa_destino THEN
      v_fecha := pg_catalog.clock_timestamp();
      UPDATE public.lead SET estlea = v_etapa_destino, versionetlea = versionetlea + 1 WHERE codlea = v_venta.codlea;
      INSERT INTO public.historialetapalead(codlea,estant,estnue,motivo,codusu,fecha,origen,codven)
      VALUES (v_venta.codlea,v_lead_anterior.estlea,v_etapa_destino,v_motivo,v_actor,v_fecha,'Correccion',p_codven);
      v_lead_anterior.estlea := v_etapa_destino;
    END IF;
  END IF;
  IF v_codlea_objetivo IS NOT NULL AND v_codlea_objetivo IS DISTINCT FROM v_venta.codlea
    AND v_lead_nuevo.estlea IS DISTINCT FROM 'Convertido' THEN
    v_fecha := pg_catalog.clock_timestamp();
    UPDATE public.lead SET estlea = 'Convertido', versionetlea = versionetlea + 1 WHERE codlea = v_codlea_objetivo;
    INSERT INTO public.historialetapalead(codlea,estant,estnue,motivo,codusu,fecha,origen,codven)
    VALUES (v_codlea_objetivo,v_lead_nuevo.estlea,'Convertido',v_motivo,v_actor,v_fecha,'Correccion',p_codven);
    v_lead_nuevo.estlea := 'Convertido';
  END IF;

  SELECT estcomuni INTO v_estado_nuevo FROM public.unidad WHERE coduni = v_coduni_objetivo;
  SELECT hu022_versionrelacion INTO v_version_despues FROM public.venta WHERE codven = p_codven;
  IF v_codlea_objetivo IS NULL THEN v_lead_resultado := NULL;
  ELSE SELECT pg_catalog.jsonb_build_object('codlea',l.codlea::text,'etapa',l.estlea)
       INTO v_lead_resultado FROM public.lead l WHERE l.codlea = v_codlea_objetivo;
  END IF;
  v_codcor := pg_catalog.nextval('public.hu022_correccion_relacion_codcor_seq');
  v_resultado := pg_catalog.jsonb_build_object('codcor', v_codcor::text, 'tipo', 'Individual',
    'motivo', v_motivo, 'actor', v_actor::text, 'reutilizada', false,
    'operaciones', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'codven', p_codven::text, 'codcliAnterior', v_venta.codcli::text, 'codcliNuevo', v_codcli_objetivo::text,
      'coduniAnterior', v_venta.coduni::text, 'coduniNueva', v_coduni_objetivo::text,
      'versionAnterior', v_venta.hu022_versionrelacion, 'versionRelacion', v_version_despues,
      'estadoUnidadAnterior', v_estado_antes, 'estadoUnidadOrigenResultante', v_estado_anterior,
      'estadoUnidadDestinoAnterior', v_estado_nuevo_antes, 'estadoUnidadResultante', v_estado_nuevo,
      'codsepVinculada', v_venta.codsep::text, 'lead', v_lead_resultado,
      'venta', public.hu022_proyectar_venta(p_codven))));
  INSERT INTO public.hu022_correccion_relacion(codcor, tipocor, codusu, motivocor, idempotencia, payload, resultado)
  VALUES (v_codcor, 'Individual', v_actor, v_motivo, p_idempotencia, v_payload, v_resultado);
  INSERT INTO public.hu022_correccion_relacion_detalle(codcor, codven, codcli_anterior, codcli_nuevo,
    coduni_anterior, coduni_nueva, codsep, estado_unidad_anterior, estado_unidad_origen_resultante,
    estado_unidad_destino_anterior, estado_unidad_resultante, version_anterior, version_resultante)
  VALUES (v_codcor, p_codven, v_venta.codcli, v_codcli_objetivo, v_venta.coduni, v_coduni_objetivo,
    v_venta.codsep, v_estado_antes, v_estado_anterior, v_estado_nuevo_antes, v_estado_nuevo,
    v_venta.hu022_versionrelacion, v_version_despues);
  RETURN v_resultado;
END;
$body$;
REVOKE ALL ON FUNCTION public.hu022_corregir_venta_hu017_negocio(bigint,bigint,bigint,integer,text,uuid,boolean,bigint)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.hu022_corregir_venta(
  p_codven bigint, p_codcli_nuevo bigint, p_coduni_nuevo bigint,
  p_version_esperada integer, p_motivo text, p_idempotencia uuid
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
DECLARE v_mensaje text;
BEGIN
  RETURN public.hu022_corregir_venta_hu017_negocio(
    p_codven,p_codcli_nuevo,p_coduni_nuevo,p_version_esperada,p_motivo,p_idempotencia,false,NULL);
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE ~ '^PT[0-9]{3}$' THEN GET STACKED DIAGNOSTICS v_mensaje = MESSAGE_TEXT;
    PERFORM public.hu022_lanzar_error_http(SQLSTATE,v_mensaje); END IF;
  RAISE;
END;
$body$;

CREATE FUNCTION public.hu022_corregir_venta(
  p_codven bigint, p_codcli_nuevo bigint, p_coduni_nuevo bigint,
  p_version_esperada integer, p_motivo text, p_idempotencia uuid,
  p_actualizarlead boolean, p_codleanuevo bigint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
DECLARE v_mensaje text;
BEGIN
  RETURN public.hu022_corregir_venta_hu017_negocio(
    p_codven,p_codcli_nuevo,p_coduni_nuevo,p_version_esperada,p_motivo,p_idempotencia,
    p_actualizarlead,p_codleanuevo);
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE ~ '^PT[0-9]{3}$' THEN GET STACKED DIAGNOSTICS v_mensaje = MESSAGE_TEXT;
    PERFORM public.hu022_lanzar_error_http(SQLSTATE,v_mensaje); END IF;
  RAISE;
END;
$body$;
REVOKE ALL ON FUNCTION public.hu022_corregir_venta(bigint,bigint,bigint,integer,text,uuid),
  public.hu022_corregir_venta(bigint,bigint,bigint,integer,text,uuid,boolean,bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hu022_corregir_venta(bigint,bigint,bigint,integer,text,uuid),
  public.hu022_corregir_venta(bigint,bigint,bigint,integer,text,uuid,boolean,bigint)
  TO authenticated;

CREATE FUNCTION public.hu021_cancelar_venta_hu017_negocio(
  p_codven bigint, p_motivo text, p_observacion_dinero text, p_idempotencia uuid
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
DECLARE
  v_codlea bigint; v_codlea_actual bigint; v_actor bigint; v_resultado jsonb;
  v_etapa text; v_etapa_nueva text; v_motivo text; v_fecha timestamptz; v_lead_json jsonb;
BEGIN
  SELECT codlea INTO v_codlea FROM public.venta WHERE codven = p_codven;
  IF NOT FOUND THEN
    RETURN public.hu021_cancelar_venta_negocio(p_codven,p_motivo,p_observacion_dinero,p_idempotencia);
  END IF;
  IF v_codlea IS NOT NULL THEN
    PERFORM 1 FROM public.lead WHERE codlea = v_codlea FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PT659', MESSAGE = 'El lead vinculado cambió; actualiza la operación'; END IF;
    SELECT codlea INTO v_codlea_actual FROM public.venta WHERE codven = p_codven;
    IF v_codlea_actual IS DISTINCT FROM v_codlea THEN
      RAISE EXCEPTION USING ERRCODE = 'PT659', MESSAGE = 'El vínculo del lead cambió; actualiza la operación';
    END IF;
  END IF;
  v_resultado := public.hu021_cancelar_venta_negocio(p_codven,p_motivo,p_observacion_dinero,p_idempotencia);
  SELECT codlea INTO v_codlea_actual FROM public.venta WHERE codven = p_codven;
  IF v_codlea_actual IS DISTINCT FROM v_codlea THEN
    -- A link may have appeared while the existing cancellation function was
    -- acquiring its unit/sale locks. Roll back and let the caller retry after
    -- this wrapper can take the lead lock first.
    RAISE EXCEPTION USING ERRCODE = 'PT659', MESSAGE = 'El vínculo del lead cambió durante la cancelación; vuelve a intentarlo';
  END IF;
  IF COALESCE((v_resultado->>'reutilizada')::boolean,false) THEN
    IF v_codlea IS NULL THEN RETURN v_resultado || pg_catalog.jsonb_build_object('lead',NULL); END IF;
    SELECT pg_catalog.jsonb_build_object('codlea',l.codlea::text,'etapa',l.estlea)
      INTO v_lead_json FROM public.lead l WHERE l.codlea=v_codlea;
    RETURN v_resultado || pg_catalog.jsonb_build_object('lead',v_lead_json);
  END IF;
  IF v_codlea IS NULL THEN RETURN v_resultado || pg_catalog.jsonb_build_object('lead',NULL); END IF;

  SELECT p.codusu INTO v_actor FROM public.hu017_usuario_actual() p;
  SELECT estlea INTO v_etapa FROM public.lead WHERE codlea=v_codlea;
  IF EXISTS (SELECT 1 FROM public.venta WHERE codlea=v_codlea AND estven <> 'Cancelada') THEN
    v_etapa_nueva := 'Convertido';
  ELSE v_etapa_nueva := 'En seguimiento'; END IF;
  IF v_etapa IS DISTINCT FROM v_etapa_nueva THEN
    v_fecha := pg_catalog.clock_timestamp();
    UPDATE public.lead SET estlea=v_etapa_nueva, versionetlea=versionetlea+1 WHERE codlea=v_codlea;
    v_motivo := NULLIF(pg_catalog.btrim(v_resultado->>'motivo'),'');
    INSERT INTO public.historialetapalead(codlea,estant,estnue,motivo,codusu,fecha,origen,codven)
    VALUES (v_codlea,v_etapa,v_etapa_nueva,v_motivo,v_actor,v_fecha,'Cancelacion',p_codven);
  END IF;
  SELECT pg_catalog.jsonb_build_object('codlea',l.codlea::text,'etapa',l.estlea)
    INTO v_lead_json FROM public.lead l WHERE l.codlea=v_codlea;
  RETURN v_resultado || pg_catalog.jsonb_build_object('lead',v_lead_json);
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE ~ '^PT[0-9]{3}$' THEN
    DECLARE v_mensaje text;
    BEGIN GET STACKED DIAGNOSTICS v_mensaje = MESSAGE_TEXT;
      PERFORM public.hu021_lanzar_error_http(SQLSTATE,v_mensaje);
    END;
  END IF;
  RAISE;
END;
$body$;
REVOKE ALL ON FUNCTION public.hu021_cancelar_venta_hu017_negocio(bigint,text,text,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.hu021_cancelar_venta(
  p_codven bigint, p_motivo text, p_observacion_dinero text, p_idempotencia uuid
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $body$
DECLARE v_mensaje text;
BEGIN
  RETURN public.hu021_cancelar_venta_hu017_negocio(p_codven,p_motivo,p_observacion_dinero,p_idempotencia);
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE ~ '^PT[0-9]{3}$' THEN
    GET STACKED DIAGNOSTICS v_mensaje = MESSAGE_TEXT;
    PERFORM public.hu021_lanzar_error_http(SQLSTATE,v_mensaje);
  END IF;
  RAISE;
END;
$body$;
REVOKE ALL ON FUNCTION public.hu021_cancelar_venta(bigint,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hu021_cancelar_venta(bigint,text,text,uuid) TO authenticated;

COMMENT ON FUNCTION public.hu021_cancelar_venta(bigint,text,text,uuid)
  IS 'HU-021/HU-017: cancela la venta existente y reconcilia atómicamente la etapa de su lead explícito.';
COMMENT ON FUNCTION public.hu022_corregir_venta(bigint,bigint,bigint,integer,text,uuid,boolean,bigint)
  IS 'HU-022/HU-017: corrección individual con triestado explícito de lead y reconciliación atómica.';
NOTIFY pgrst, 'reload schema';
COMMIT;
