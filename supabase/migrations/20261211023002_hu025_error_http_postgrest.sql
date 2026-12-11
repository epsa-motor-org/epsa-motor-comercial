BEGIN;

-- Completa el contrato DETAIL de errores PGRST: PostgREST requiere status y headers.
-- La versión anterior contenía JSON válido, pero omitía headers; eso puede producir PGRST121/HTTP 500.
CREATE OR REPLACE FUNCTION public.hu025_error_http(p_codigo text, p_mensaje text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_status integer;
BEGIN
  v_status := CASE p_codigo
    WHEN 'PT755' THEN 422 -- meta fuera de rango
    WHEN 'PT756' THEN 404 -- sede/meta inexistente
    WHEN 'PT757' THEN 422 -- sede inactiva al crear
    WHEN 'PT758' THEN 409 -- duplicado sede + mes
    WHEN 'PT759' THEN 403 -- perfil/rol no autorizado
    WHEN 'PT760' THEN 400 -- parámetros inválidos
    WHEN 'PT761' THEN 401 -- sesión ausente
    ELSE 500
  END;

  RAISE SQLSTATE 'PGRST' USING
    MESSAGE = pg_catalog.jsonb_build_object(
      'code', p_codigo,
      'message', CASE WHEN v_status = 500 THEN 'Error interno al procesar Metas' ELSE p_mensaje END,
      'details', NULL,
      'hint', NULL
    )::text,
    DETAIL = pg_catalog.jsonb_build_object(
      'status', v_status,
      'headers', pg_catalog.jsonb_build_object()
    )::text;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
