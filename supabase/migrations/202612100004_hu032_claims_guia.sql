BEGIN;

-- El claim JSON es autoritativo si existe. Solo se usa el formato antiguo cuando
-- request.jwt.claims está ausente; un JSON inválido o contradictorio se rechaza.
CREATE FUNCTION public.hu032_rol_servicio_guia()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_claims text; v_rol text; v_rol_antiguo text;
BEGIN
  v_claims := NULLIF(pg_catalog.current_setting('request.jwt.claims',true),'');
  v_rol_antiguo := NULLIF(pg_catalog.current_setting('request.jwt.claim.role',true),'');
  IF v_claims IS NOT NULL THEN
    BEGIN
      v_rol := (v_claims::jsonb)->>'role';
    EXCEPTION WHEN invalid_text_representation THEN
      RETURN false;
    END;
    RETURN COALESCE(v_rol = 'service_role', false)
      AND (v_rol_antiguo IS NULL OR v_rol_antiguo = v_rol);
  END IF;
  RETURN COALESCE(v_rol_antiguo,'') = 'service_role';
END $$;
REVOKE ALL ON FUNCTION public.hu032_rol_servicio_guia() FROM PUBLIC, anon, authenticated;

-- Conserva literalmente las reglas de negocio y el search_path de cada RPC.
-- Falla antes de reemplazar una definición si la guarda esperada cambió.
DO $$
DECLARE
  v_firma text; v_def text; v_nueva text;
  v_anterior constant text := 'COALESCE(pg_catalog.current_setting(''request.jwt.claim.role'',true),'''')<>''service_role''';
BEGIN
  FOREACH v_firma IN ARRAY ARRAY[
    'public.hu032_reservar_guia_entrega(bigint,bigint,uuid,jsonb,text,text,text,integer)',
    'public.hu032_marcar_guia_subida(bigint,text)',
    'public.hu032_iniciar_limpieza_guia(bigint)',
    'public.hu032_confirmar_limpieza_guia(bigint)'
  ] LOOP
    SELECT pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(v_firma)) INTO v_def;
    IF v_def IS NULL OR pg_catalog.strpos(v_def,v_anterior) = 0 THEN
      RAISE EXCEPTION 'Guarda HU-032 no encontrada en %', v_firma;
    END IF;
    v_nueva := pg_catalog.replace(v_def,v_anterior,'NOT public.hu032_rol_servicio_guia()');
    IF v_nueva = v_def OR pg_catalog.strpos(v_nueva,v_anterior) <> 0 THEN
      RAISE EXCEPTION 'No se pudo actualizar la guarda HU-032 en %', v_firma;
    END IF;
    EXECUTE v_nueva;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.hu032_reservar_guia_entrega(bigint,bigint,uuid,jsonb,text,text,text,integer),
  public.hu032_marcar_guia_subida(bigint,text), public.hu032_iniciar_limpieza_guia(bigint),
  public.hu032_confirmar_limpieza_guia(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hu032_reservar_guia_entrega(bigint,bigint,uuid,jsonb,text,text,text,integer),
  public.hu032_marcar_guia_subida(bigint,text), public.hu032_iniciar_limpieza_guia(bigint),
  public.hu032_confirmar_limpieza_guia(bigint) TO service_role;

COMMIT;
