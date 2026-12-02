BEGIN;

-- HU-035: proyección administrativa de solo lectura. No revela correo, UUID
-- ni permite consultar el padrón directamente; devuelve únicamente mappings
-- habilitados que son elegibles bajo las reglas del asignador.
CREATE OR REPLACE FUNCTION public.hu035_listar_vendedores_habilitados(p_codsed bigint DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol text;
  v_resultado jsonb;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario AS actor
  JOIN public.rol AS r ON r.codrol = actor.codrol
  WHERE actor.uuidusu = auth.uid() AND actor.estusu AND r.estrol
  FOR SHARE OF actor, r;

  IF NOT FOUND OR v_rol NOT IN ('Gerente', 'Administradora') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado para consultar vendedores por sede';
  END IF;

  IF p_codsed IS NOT NULL AND p_codsed <= 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'La sede debe ser un identificador positivo';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'codusu', u.codusu::text,
    'nombreCompleto', pg_catalog.concat_ws(' ', u.nomusu, u.apepatusu, u.apematusu),
    'codsed', s.codsed::text,
    'nombreSede', ubi.nomubi
  ) ORDER BY s.codsed, u.apepatusu, u.apematusu, u.nomusu, u.codusu), '[]'::jsonb)
  INTO v_resultado
  FROM public.hu035_vendedor_sede AS vs
  JOIN public.usuario AS u ON u.codusu = vs.codusu
  JOIN public.rol AS r ON r.codrol = u.codrol
  JOIN public.sede AS s ON s.codsed = vs.codsed
  JOIN public.ubicacion AS ubi ON ubi.codubi = s.codubi
  WHERE vs.habilitado
    AND u.estusu
    AND r.estrol
    AND r.nomrol = 'Vendedor'
    AND s.estsed
    AND ubi.estubi
    AND ubi.tipubi = 'Sede'
    AND (p_codsed IS NULL OR s.codsed = p_codsed);

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.hu035_listar_vendedores_habilitados(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hu035_listar_vendedores_habilitados(bigint) TO authenticated;

COMMIT;
