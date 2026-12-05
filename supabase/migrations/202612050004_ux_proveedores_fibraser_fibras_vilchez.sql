-- Incorporar Fibraser y Fibras Vilchez en el catálogo de proveedores de techo (estrictamente aditiva)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.proveedor WHERE nompro = 'VILCHEZ')
     AND NOT EXISTS (SELECT 1 FROM public.proveedor WHERE nompro = 'Fibras Vilchez') THEN
    UPDATE public.proveedor
    SET nompro = 'Fibras Vilchez', estpro = true
    WHERE nompro = 'VILCHEZ';
  END IF;
END $$;

INSERT INTO public.proveedor (nompro, estpro)
VALUES ('Fibraser', true), ('Fibras Vilchez', true)
ON CONFLICT (nompro) DO UPDATE SET estpro = true;

CREATE OR REPLACE FUNCTION public.hu004_listar_proveedores_techo()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(public.hu026_rol_actual(), '') NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('codpro', p.codpro::text, 'nompro', p.nompro)
      ORDER BY CASE WHEN p.nompro = 'EPSA Motor' THEN 0 ELSE 1 END, p.nompro, p.codpro)
    FROM public.proveedor p
    WHERE p.estpro AND p.nompro IN ('EPSA Motor', 'FIVESA', 'JAVICAR', 'FIBRAT', 'Fibraser', 'Fibras Vilchez')
  ), '[]'::jsonb);
END
$$;

CREATE OR REPLACE FUNCTION public.hu004_actualizar_configuracion_techo(
  p_coduni bigint,
  p_codtte bigint,
  p_codpro bigint,
  p_detalle text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  unidad_actual public.unidad%ROWTYPE;
  tipo public.tipotecho%ROWTYPE;
  proveedor public.proveedor%ROWTYPE;
  detalle_normalizado text;
  es_sin_techo boolean;
BEGIN
  IF coalesce(public.hu026_rol_actual(), '') NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;
  IF p_coduni IS NULL OR p_coduni <= 0 OR p_codtte IS NULL OR p_codtte <= 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'ID de unidad o tipo de techo inválido';
  END IF;

  SELECT * INTO unidad_actual FROM public.unidad WHERE coduni = p_coduni FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Unidad inexistente';
  END IF;

  SELECT * INTO tipo FROM public.tipotecho WHERE codtte = p_codtte AND esttte FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT420', MESSAGE = 'Tipo de techo inexistente o inactivo';
  END IF;

  es_sin_techo := (tipo.nomtte = 'Sin techo' AND NOT tipo.reqinsttte);
  detalle_normalizado := nullif(btrim(regexp_replace(coalesce(p_detalle, ''), '[[:space:]]+', ' ', 'g')), '');
  IF char_length(detalle_normalizado) > 250 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Detalle excede el límite permitido';
  END IF;

  IF es_sin_techo THEN
    IF p_codpro IS NOT NULL OR detalle_normalizado IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Sin techo no admite marca ni detalle';
    END IF;
  ELSE
    IF tipo.reqprotte AND p_codpro IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'PT421', MESSAGE = 'Configuración requiere marca o proveedor de techo';
    END IF;
    IF p_codpro IS NOT NULL THEN
      SELECT * INTO proveedor FROM public.proveedor
      WHERE codpro = p_codpro AND estpro AND nompro IN ('EPSA Motor', 'FIVESA', 'JAVICAR', 'FIBRAT', 'Fibraser', 'Fibras Vilchez') FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'PT422', MESSAGE = 'Marca o proveedor no válido para configuración de techo';
      END IF;
    END IF;
  END IF;

  UPDATE public.unidad
  SET codtte = tipo.codtte,
      codpro = CASE WHEN es_sin_techo THEN NULL ELSE p_codpro END,
      dettecuni = CASE WHEN es_sin_techo THEN NULL ELSE detalle_normalizado END,
      coltecuni = CASE WHEN es_sin_techo THEN NULL ELSE coltecuni END
  WHERE coduni = p_coduni;

  RETURN public.hu004_obtener_configuracion_techo(p_coduni);
END
$$;
