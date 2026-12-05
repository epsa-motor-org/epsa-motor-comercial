-- UX Inventario v2:
-- 1) Registrar 'EPSA Motor' como marca/proveedor propio de techos y permitir marca opcional en cualquier tipo de techo (salvo 'Sin techo').
-- 2) Habilitar al rol 'Vendedor' para editar stock operativo: fotos (subir/eliminar), techo (tipo/marca/color) y ubicación/traslados.
--    El precio individual (preuni) permanece restringido a Gerencia y Administración.

INSERT INTO public.proveedor (nompro, estpro)
VALUES ('EPSA Motor', true)
ON CONFLICT (nompro) DO UPDATE SET estpro = true;

-- Proveedores de techo disponibles (incluye EPSA Motor)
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
    WHERE p.estpro AND p.nompro IN ('EPSA Motor', 'FIVESA', 'JAVICAR', 'FIBRAT')
  ), '[]'::jsonb);
END
$$;

-- Configuración de techo: habilita Vendedor + marca EPSA Motor + marca/detalle opcional en cualquier techo distinto a 'Sin techo'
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
      WHERE codpro = p_codpro AND estpro AND nompro IN ('EPSA Motor', 'FIVESA', 'JAVICAR', 'FIBRAT') FOR SHARE;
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

-- Color de techo editable por Gerente, Administradora y Vendedor; precio editable por Gerente y Administradora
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
  v_preuni_actual numeric;
  v_color text;
  v_res jsonb;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para editar datos de inventario' USING ERRCODE = '42501';
  END IF;

  SELECT u.estcomuni, u.preuni INTO v_estcom, v_preuni_actual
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

  IF v_rol IN ('Gerente', 'Administradora') THEN
    IF p_preuni IS NOT NULL AND (p_preuni < 0 OR p_preuni > 999999.99) THEN
      RAISE EXCEPTION 'El precio debe estar entre 0 y 999999.99' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad
    SET coltecuni = v_color,
        preuni = CASE WHEN p_preuni IS NULL THEN NULL ELSE ROUND(p_preuni, 2) END
    WHERE coduni = p_coduni;
  ELSE
    -- Vendedor actualiza color de techo conservando el precio vigente
    UPDATE public.unidad
    SET coltecuni = v_color
    WHERE coduni = p_coduni;
  END IF;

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

-- Ubicación y traslados: habilitar también a Vendedor
CREATE OR REPLACE FUNCTION public.hu003_iniciar_movimiento(p_coduni bigint, p_codubiori bigint, p_codubides bigint, p_obsmub text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  autor bigint;
  rol_actual text;
  unidad_actual public.unidad%ROWTYPE;
  lugar record;
  lugares_encontrados integer := 0;
  movimiento_id bigint;
BEGIN
  SELECT u.codusu, r.nomrol
    INTO autor, rol_actual
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu AND r.estrol;
  IF NOT FOUND OR rol_actual NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;

  IF p_coduni IS NULL OR p_coduni <= 0
     OR p_codubiori IS NULL OR p_codubiori <= 0
     OR p_codubides IS NULL OR p_codubides <= 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Códigos de unidad y ubicación inválidos';
  END IF;
  IF p_codubiori = p_codubides THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Origen y destino deben ser distintos';
  END IF;

  SELECT * INTO unidad_actual
  FROM public.unidad
  WHERE coduni = p_coduni
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Unidad inexistente';
  END IF;
  IF unidad_actual.codubi IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'PT423', MESSAGE = 'La unidad todavía no tiene ubicación confirmada';
  END IF;
  IF unidad_actual.codubi <> p_codubiori THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'El origen esperado no coincide con la ubicación confirmada';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.movimientoubicacion
    WHERE coduni = p_coduni AND estmub IN ('Pendiente', 'En transito')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT424', MESSAGE = 'La unidad ya tiene un movimiento activo';
  END IF;

  FOR lugar IN
    SELECT u.codubi, u.estubi
    FROM public.ubicacion u
    WHERE u.codubi IN (p_codubiori, p_codubides)
    ORDER BY u.codubi
    FOR UPDATE
  LOOP
    lugares_encontrados := lugares_encontrados + 1;
    IF lugar.estubi IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION USING ERRCODE = 'PT422', MESSAGE = 'El origen o destino está inactivo';
    END IF;
  END LOOP;
  IF lugares_encontrados <> 2 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Origen o destino inexistente';
  END IF;

  INSERT INTO public.movimientoubicacion (
    coduni, codubiori, codubides, codusu, obsmub, estmub
  ) VALUES (
    p_coduni, p_codubiori, p_codubides, autor,
    NULLIF(pg_catalog.btrim(p_obsmub), ''), 'En transito'
  ) RETURNING codmub INTO movimiento_id;

  RETURN public.hu003_proyeccion_movimiento(movimiento_id);
END
$$;

CREATE OR REPLACE FUNCTION public.hu003_confirmar_recepcion(p_coduni bigint, p_codmub bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  autor bigint;
  rol_actual text;
  unidad_actual public.unidad%ROWTYPE;
  movimiento_actual public.movimientoubicacion%ROWTYPE;
  destino_activo boolean;
BEGIN
  SELECT u.codusu, r.nomrol
    INTO autor, rol_actual
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu AND r.estrol;
  IF NOT FOUND OR rol_actual NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;

  IF p_coduni IS NULL OR p_coduni <= 0 OR p_codmub IS NULL OR p_codmub <= 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Códigos de unidad y movimiento inválidos';
  END IF;

  SELECT * INTO unidad_actual
  FROM public.unidad
  WHERE coduni = p_coduni
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Unidad inexistente';
  END IF;

  SELECT * INTO movimiento_actual
  FROM public.movimientoubicacion
  WHERE codmub = p_codmub AND coduni = p_coduni
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Movimiento inexistente para la unidad indicada';
  END IF;
  IF movimiento_actual.estmub <> 'En transito' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT425', MESSAGE = 'El movimiento ya no está en tránsito';
  END IF;
  IF unidad_actual.codubi IS DISTINCT FROM movimiento_actual.codubiori THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'La ubicación de la unidad cambió antes de confirmar recepción';
  END IF;

  SELECT estubi INTO destino_activo
  FROM public.ubicacion
  WHERE codubi = movimiento_actual.codubides
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Destino inexistente';
  END IF;
  IF destino_activo IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION USING ERRCODE = 'PT422', MESSAGE = 'El destino está inactivo';
  END IF;

  UPDATE public.movimientoubicacion
  SET estmub = 'Finalizado',
      codusurec = autor,
      fecrecmub = CURRENT_DATE,
      horrecmub = LOCALTIME
  WHERE codmub = p_codmub;

  UPDATE public.unidad
  SET codubi = movimiento_actual.codubides
  WHERE coduni = p_coduni;

  RETURN public.hu003_proyeccion_movimiento(p_codmub);
END
$$;

CREATE OR REPLACE FUNCTION public.hu003_ubicacion_inicial(p_coduni bigint, p_codubi bigint, p_observacion text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_codusu bigint; v_nombre text; v_unidad public.unidad%ROWTYPE; v_ubicacion public.ubicacion%ROWTYPE; v_obs text;
BEGIN
  IF coalesce(public.hu026_rol_actual(), '') NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado para registrar ubicación.';
  END IF;
  SELECT codusu, btrim(nomusu || ' ' || coalesce(apepatusu, '')) INTO v_codusu, v_nombre FROM public.usuario WHERE uuidusu = auth.uid();
  v_obs := nullif(btrim(regexp_replace(coalesce(p_observacion, ''), '[[:space:]]+', ' ', 'g')), '');
  IF char_length(coalesce(v_obs, '')) > 500 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'La observación admite hasta 500 caracteres.';
  END IF;
  SELECT * INTO v_unidad FROM public.unidad WHERE coduni = p_coduni FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'La moto no existe.';
  END IF;
  IF v_unidad.codubi IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'La moto ya tiene ubicación registrada: usa Trasladar.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.movimientoubicacion WHERE coduni = p_coduni AND estmub IN ('Pendiente', 'En transito')) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'La moto tiene un traslado en curso.';
  END IF;
  SELECT * INTO v_ubicacion FROM public.ubicacion WHERE codubi = p_codubi;
  IF NOT FOUND OR NOT v_ubicacion.estubi THEN
    RAISE EXCEPTION USING ERRCODE = 'PT422', MESSAGE = 'Elige una ubicación activa.';
  END IF;
  UPDATE public.unidad
     SET codubi = p_codubi,
         obsuni = left(concat_ws(E'\n', obsuni, to_char(now() AT TIME ZONE 'America/Lima', 'DD/MM/YYYY HH24:MI') || ' · Ubicación inicial: ' || v_ubicacion.nomubi || ' (' || coalesce(v_nombre, 'sin usuario') || ')' || coalesce(' · ' || v_obs, '')), 4000)
   WHERE coduni = p_coduni;
  RETURN jsonb_build_object('coduni', p_coduni::text, 'ubicacionConfirmada', jsonb_build_object('codubi', v_ubicacion.codubi::text, 'nomubi', v_ubicacion.nomubi, 'tipubi', v_ubicacion.tipubi));
END;
$$;

-- RLS de fotos (imagenunidad + Storage unidades-fotos): permitir INSERT/UPDATE/DELETE también a Vendedor
ALTER POLICY imagenunidad_insert_gestion ON public.imagenunidad
  WITH CHECK (COALESCE((SELECT public.hu026_rol_actual()), ''::text) = ANY (ARRAY['Gerente'::text, 'Administradora'::text, 'Vendedor'::text]));

ALTER POLICY imagenunidad_update_gestion ON public.imagenunidad
  USING (COALESCE((SELECT public.hu026_rol_actual()), ''::text) = ANY (ARRAY['Gerente'::text, 'Administradora'::text, 'Vendedor'::text]))
  WITH CHECK (COALESCE((SELECT public.hu026_rol_actual()), ''::text) = ANY (ARRAY['Gerente'::text, 'Administradora'::text, 'Vendedor'::text]));

ALTER POLICY imagenunidad_delete_gestion ON public.imagenunidad
  USING (COALESCE((SELECT public.hu026_rol_actual()), ''::text) = ANY (ARRAY['Gerente'::text, 'Administradora'::text, 'Vendedor'::text]));

ALTER POLICY unidades_fotos_insert_gestion ON storage.objects
  WITH CHECK (bucket_id = 'unidades-fotos'::text AND COALESCE((SELECT public.hu026_rol_actual()), ''::text) = ANY (ARRAY['Gerente'::text, 'Administradora'::text, 'Vendedor'::text]));

ALTER POLICY unidades_fotos_delete_gestion ON storage.objects
  USING (bucket_id = 'unidades-fotos'::text AND COALESCE((SELECT public.hu026_rol_actual()), ''::text) = ANY (ARRAY['Gerente'::text, 'Administradora'::text, 'Vendedor'::text]));
