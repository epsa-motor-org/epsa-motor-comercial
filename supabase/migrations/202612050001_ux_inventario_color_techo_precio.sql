-- UX Inventario: color de techo estructurado (coltecuni) y precio editable por unidad (preuni)
-- Migración estrictamente aditiva (100% compatible con RPCs y pruebas existentes).

ALTER TABLE public.unidad
  ADD COLUMN IF NOT EXISTS coltecuni varchar(60),
  ADD COLUMN IF NOT EXISTS preuni numeric(12, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_ux_unidad_preuni_no_negativo'
      AND conrelid = 'public.unidad'::regclass
  ) THEN
    ALTER TABLE public.unidad
      ADD CONSTRAINT chk_ux_unidad_preuni_no_negativo
      CHECK (preuni IS NULL OR (preuni >= 0 AND preuni <= 999999.99));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.ux_inventario_extras()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol text;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para consultar inventario' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'coduni', u.coduni::text,
        'colorTecho', u.coltecuni,
        'precioUnidad', u.preuni,
        'precioModelo', m.premod,
        'precio', COALESCE(u.preuni, m.premod)
      )
      ORDER BY u.coduni
    )
    FROM public.unidad u
    LEFT JOIN public.modelo m ON m.codmod = u.codmod
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.ux_inventario_extras() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_inventario_extras() TO authenticated;

CREATE OR REPLACE FUNCTION public.ux_actualizar_unidad_inventario(
  p_coduni bigint,
  p_coltecuni text DEFAULT NULL,
  p_preuni numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol text;
  v_estcom text;
  v_color text;
  v_res jsonb;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora') THEN
    RAISE EXCEPTION 'Solo Gerencia o Administración pueden editar color de techo o precio' USING ERRCODE = '42501';
  END IF;

  SELECT u.estcomuni INTO v_estcom
  FROM public.unidad u
  WHERE u.coduni = p_coduni
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unidad no encontrada' USING ERRCODE = 'PT404';
  END IF;

  IF v_estcom = 'Vendida' THEN
    RAISE EXCEPTION 'No se puede editar precio ni color de techo de una unidad vendida' USING ERRCODE = 'PT409';
  END IF;

  v_color := NULLIF(BTRIM(COALESCE(p_coltecuni, '')), '');
  IF v_color IS NOT NULL AND char_length(v_color) > 60 THEN
    RAISE EXCEPTION 'El color de techo admite hasta 60 caracteres' USING ERRCODE = '22023';
  END IF;

  IF p_preuni IS NOT NULL AND (p_preuni < 0 OR p_preuni > 999999.99) THEN
    RAISE EXCEPTION 'El precio debe estar entre 0 y 999999.99' USING ERRCODE = '22023';
  END IF;

  UPDATE public.unidad
  SET coltecuni = v_color,
      preuni = CASE WHEN p_preuni IS NULL THEN NULL ELSE ROUND(p_preuni, 2) END
  WHERE coduni = p_coduni;

  SELECT jsonb_build_object(
    'coduni', u.coduni::text,
    'colorTecho', u.coltecuni,
    'precioUnidad', u.preuni,
    'precioModelo', m.premod,
    'precio', COALESCE(u.preuni, m.premod)
  )
  INTO v_res
  FROM public.unidad u
  LEFT JOIN public.modelo m ON m.codmod = u.codmod
  WHERE u.coduni = p_coduni;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.ux_actualizar_unidad_inventario(bigint, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_actualizar_unidad_inventario(bigint, text, numeric) TO authenticated;
