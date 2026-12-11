BEGIN;

-- Transporta únicamente los errores conocidos de consulta de guía con un HTTP válido.
-- La función de negocio conserva sus códigos PT y su autorización por actor.
CREATE FUNCTION public.hu032_error_http_guia(p_codigo text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_status integer; v_mensaje text;
BEGIN
  SELECT x.status, x.mensaje INTO v_status, v_mensaje
  FROM (VALUES
    ('PT695', 404, 'Venta inexistente'),
    ('PT697', 403, 'Solo el responsable comercial puede consultar la guía'),
    ('PT710', 404, 'Guía no encontrada')
  ) AS x(codigo,status,mensaje)
  WHERE x.codigo = p_codigo;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'Código de guía no reconocido';
  END IF;
  RAISE SQLSTATE 'PGRST' USING
    MESSAGE = pg_catalog.jsonb_build_object(
      'code', p_codigo, 'message', v_mensaje, 'details', NULL, 'hint', NULL
    )::text,
    DETAIL = pg_catalog.jsonb_build_object(
      'status', v_status, 'headers', pg_catalog.jsonb_build_object()
    )::text;
END $$;
REVOKE ALL ON FUNCTION public.hu032_error_http_guia(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.hu032_consultar_guia_venta(p_codven bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a record; v_venta public.venta%ROWTYPE; v_guia record;
BEGIN
  SELECT p.codusu,p.rol INTO a FROM public.hu005_perfil_comercial() p;
  IF a.codusu IS NULL OR a.rol NOT IN ('Gerente','Administradora','Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Perfil no autorizado';
  END IF;
  SELECT * INTO v_venta FROM public.venta WHERE codven=p_codven;
  IF NOT FOUND THEN PERFORM public.hu032_error_http_guia('PT695'); END IF;
  IF a.rol='Vendedor' AND a.codusu IS DISTINCT FROM v_venta.codusuresp THEN
    PERFORM public.hu032_error_http_guia('PT697');
  END IF;
  SELECT rutaguia INTO v_guia FROM public.hu032_entrega WHERE codven=p_codven;
  IF NOT FOUND OR v_guia.rutaguia IS NULL THEN PERFORM public.hu032_error_http_guia('PT710'); END IF;
  RETURN pg_catalog.jsonb_build_object('ruta',v_guia.rutaguia);
END $$;
REVOKE ALL ON FUNCTION public.hu032_consultar_guia_venta(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hu032_consultar_guia_venta(bigint) TO authenticated;

COMMIT;
