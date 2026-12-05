-- Ficha técnica completa, equipamiento y costos de inventario (estrictamente aditiva)
INSERT INTO public.proveedor (nompro, estpro)
VALUES ('VILCHEZ', true)
ON CONFLICT (nompro) DO UPDATE SET estpro = true;

ALTER TABLE public.unidad
  ADD COLUMN IF NOT EXISTS aniofabuni smallint,
  ADD COLUMN IF NOT EXISTS aniomoduni smallint,
  ADD COLUMN IF NOT EXISTS feccompuni date,
  ADD COLUMN IF NOT EXISTS skuuni varchar(80),
  ADD COLUMN IF NOT EXISTS estplacauni varchar(30) NOT NULL DEFAULT 'Sin iniciar',
  ADD COLUMN IF NOT EXISTS placauni varchar(20),
  ADD COLUMN IF NOT EXISTS condfisuni varchar(30),
  ADD COLUMN IF NOT EXISTS tamaro varchar(10),
  ADD COLUMN IF NOT EXISTS tiparo varchar(20),
  ADD COLUMN IF NOT EXISTS tipven varchar(60),
  ADD COLUMN IF NOT EXISTS equipamientouni jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS costocomuni numeric(12, 2),
  ADD COLUMN IF NOT EXISTS costoequipuni numeric(12, 2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_aniofab' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_aniofab CHECK (aniofabuni IS NULL OR (aniofabuni BETWEEN 2000 AND 2100));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_aniomod' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_aniomod CHECK (aniomoduni IS NULL OR (aniomoduni BETWEEN 2000 AND 2100));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_estplaca' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_estplaca CHECK (estplacauni IN ('Sin iniciar', 'Con tarjeta/placa'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_condfis' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_condfis CHECK (condfisuni IS NULL OR condfisuni IN ('Embalada en caja', 'Armada', 'Exhibición'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_tamaro' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_tamaro CHECK (tamaro IS NULL OR tamaro IN ('8"', '10"'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_tiparo' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_tiparo CHECK (tiparo IS NULL OR tiparo IN ('Original', 'Deportivo'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_tipven' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_tipven CHECK (tipven IS NULL OR tipven IN ('Mica transparente estática', 'Vidrio templado con sistema eléctrico', 'Pivotante'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_costos' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_costos CHECK (
      (costocomuni IS NULL OR (costocomuni >= 0 AND costocomuni <= 999999.99)) AND
      (costoequipuni IS NULL OR (costoequipuni >= 0 AND costoequipuni <= 999999.99))
    );
  END IF;
END $$;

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
    WHERE p.estpro AND p.nompro IN ('EPSA Motor', 'FIVESA', 'JAVICAR', 'FIBRAT', 'VILCHEZ')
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
      WHERE codpro = p_codpro AND estpro AND nompro IN ('EPSA Motor', 'FIVESA', 'JAVICAR', 'FIBRAT', 'VILCHEZ') FOR SHARE;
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

CREATE OR REPLACE FUNCTION public.ux_inventario_extras()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol text;
  v_puede_costos boolean;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para consultar inventario' USING ERRCODE = '42501';
  END IF;

  v_puede_costos := v_rol IN ('Gerente', 'Administradora');

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'coduni', u.coduni::text,
        'tipoTecho', COALESCE(tt.nomtte, 'Sin techo'),
        'codtte', u.codtte::text,
        'marcaTecho', pr.nompro,
        'codpro', u.codpro::text,
        'detalleTecho', u.dettecuni,
        'colorTecho', u.coltecuni,
        'precioUnidad', u.preuni,
        'precioModelo', m.premod,
        'precio', COALESCE(u.preuni, m.premod),
        'anioFabricacion', u.aniofabuni,
        'anioModelo', u.aniomoduni,
        'fechaCompra', COALESCE(u.feccompuni, c.feccom),
        'fechaCompraPropia', u.feccompuni,
        'fechaCompraFactura', c.feccom,
        'sku', u.skuuni,
        'estadoPlaca', COALESCE(u.estplacauni, 'Sin iniciar'),
        'placa', u.placauni,
        'condicionFisica', u.condfisuni,
        'tamanoAro', u.tamaro,
        'tipoAro', u.tiparo,
        'tipoVentana', u.tipven,
        'equipamiento', COALESCE(u.equipamientouni, '{}'::jsonb),
        'costoCompra', CASE WHEN v_puede_costos THEN u.costocomuni ELSE NULL END,
        'costoEquipamiento', CASE WHEN v_puede_costos THEN u.costoequipuni ELSE NULL END
      )
      ORDER BY u.coduni
    )
    FROM public.unidad u
    LEFT JOIN public.modelo m ON m.codmod = u.codmod
    LEFT JOIN public.tipotecho tt ON tt.codtte = u.codtte
    LEFT JOIN public.proveedor pr ON pr.codpro = u.codpro
    LEFT JOIN public.compra c ON c.codcom = u.codcom
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.ux_inventario_extras() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_inventario_extras() TO authenticated;

CREATE OR REPLACE FUNCTION public.ux_actualizar_ficha_inventario(
  p_coduni bigint,
  p_datos jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol text;
  v_puede_finanzas boolean;
  v_estcom text;
  v_d jsonb := COALESCE(p_datos, '{}'::jsonb);
  v_color text;
  v_sku text;
  v_estplaca text;
  v_placa text;
  v_condfis text;
  v_tamaro text;
  v_tiparo text;
  v_tipven text;
  v_aniofab smallint;
  v_aniomod smallint;
  v_feccomp date;
  v_equip jsonb;
  v_preuni numeric(12,2);
  v_costocom numeric(12,2);
  v_costoequip numeric(12,2);
  v_res jsonb;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para editar datos de inventario' USING ERRCODE = '42501';
  END IF;
  v_puede_finanzas := v_rol IN ('Gerente', 'Administradora');

  SELECT u.estcomuni INTO v_estcom
  FROM public.unidad u
  WHERE u.coduni = p_coduni
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unidad no encontrada' USING ERRCODE = 'PT404';
  END IF;

  IF v_estcom = 'Vendida' THEN
    RAISE EXCEPTION 'No se puede editar la ficha de inventario de una unidad vendida' USING ERRCODE = 'PT409';
  END IF;

  IF v_d ? 'colorTecho' THEN
    v_color := NULLIF(BTRIM(COALESCE(v_d->>'colorTecho', '')), '');
    IF v_color IS NOT NULL AND char_length(v_color) > 60 THEN
      RAISE EXCEPTION 'El color de techo admite hasta 60 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET coltecuni = v_color WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'anioFabricacion' THEN
    v_aniofab := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'anioFabricacion', '')), '') IS NULL THEN NULL ELSE (v_d->>'anioFabricacion')::smallint END;
    IF v_aniofab IS NOT NULL AND (v_aniofab < 2000 OR v_aniofab > 2100) THEN
      RAISE EXCEPTION 'Año de fabricación fuera de rango (2000-2100)' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET aniofabuni = v_aniofab WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'anioModelo' THEN
    v_aniomod := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'anioModelo', '')), '') IS NULL THEN NULL ELSE (v_d->>'anioModelo')::smallint END;
    IF v_aniomod IS NOT NULL AND (v_aniomod < 2000 OR v_aniomod > 2100) THEN
      RAISE EXCEPTION 'Año modelo fuera de rango (2000-2100)' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET aniomoduni = v_aniomod WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'fechaCompra' THEN
    v_feccomp := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'fechaCompra', '')), '') IS NULL THEN NULL ELSE (v_d->>'fechaCompra')::date END;
    UPDATE public.unidad SET feccompuni = v_feccomp WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'sku' THEN
    v_sku := NULLIF(BTRIM(COALESCE(v_d->>'sku', '')), '');
    IF v_sku IS NOT NULL AND char_length(v_sku) > 80 THEN
      RAISE EXCEPTION 'SKU admite hasta 80 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET skuuni = v_sku WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'estadoPlaca' THEN
    v_estplaca := COALESCE(NULLIF(BTRIM(v_d->>'estadoPlaca'), ''), 'Sin iniciar');
    IF v_estplaca NOT IN ('Sin iniciar', 'Con tarjeta/placa') THEN
      RAISE EXCEPTION 'Estado de trámite de placa inválido' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET estplacauni = v_estplaca WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'placa' THEN
    v_placa := NULLIF(UPPER(BTRIM(COALESCE(v_d->>'placa', ''))), '');
    IF v_placa IS NOT NULL AND char_length(v_placa) > 20 THEN
      RAISE EXCEPTION 'Placa admite hasta 20 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET placauni = v_placa WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'condicionFisica' THEN
    v_condfis := NULLIF(BTRIM(COALESCE(v_d->>'condicionFisica', '')), '');
    IF v_condfis IS NOT NULL AND v_condfis NOT IN ('Embalada en caja', 'Armada', 'Exhibición') THEN
      RAISE EXCEPTION 'Condición física inválida' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET condfisuni = v_condfis WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'tamanoAro' THEN
    v_tamaro := NULLIF(BTRIM(COALESCE(v_d->>'tamanoAro', '')), '');
    IF v_tamaro IS NOT NULL AND v_tamaro NOT IN ('8"', '10"') THEN
      RAISE EXCEPTION 'Tamaño de aro inválido (8" o 10")' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET tamaro = v_tamaro WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'tipoAro' THEN
    v_tiparo := NULLIF(BTRIM(COALESCE(v_d->>'tipoAro', '')), '');
    IF v_tiparo IS NOT NULL AND v_tiparo NOT IN ('Original', 'Deportivo') THEN
      RAISE EXCEPTION 'Tipo de aro inválido (Original o Deportivo)' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET tiparo = v_tiparo WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'tipoVentana' THEN
    v_tipven := NULLIF(BTRIM(COALESCE(v_d->>'tipoVentana', '')), '');
    IF v_tipven IS NOT NULL AND v_tipven NOT IN ('Mica transparente estática', 'Vidrio templado con sistema eléctrico', 'Pivotante') THEN
      RAISE EXCEPTION 'Tipo de ventana inválido' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET tipven = v_tipven WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'equipamiento' THEN
    IF jsonb_typeof(v_d->'equipamiento') <> 'object' THEN
      RAISE EXCEPTION 'equipamiento debe ser un objeto JSON' USING ERRCODE = '22023';
    END IF;
    v_equip := jsonb_build_object(
      'camaraRetroceso', COALESCE((v_d->'equipamiento'->>'camaraRetroceso')::boolean, false),
      'autoradio', COALESCE((v_d->'equipamiento'->>'autoradio')::boolean, false),
      'consola', COALESCE((v_d->'equipamiento'->>'consola')::boolean, false),
      'pantallaAndroid', COALESCE((v_d->'equipamiento'->>'pantallaAndroid')::boolean, false)
    );
    UPDATE public.unidad SET equipamientouni = v_equip WHERE coduni = p_coduni;
  END IF;

  IF v_puede_finanzas THEN
    IF v_d ? 'precioUnidad' THEN
      v_preuni := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'precioUnidad', '')), '') IS NULL THEN NULL ELSE ROUND((v_d->>'precioUnidad')::numeric, 2) END;
      IF v_preuni IS NOT NULL AND (v_preuni < 0 OR v_preuni > 999999.99) THEN
        RAISE EXCEPTION 'Precio fuera de rango' USING ERRCODE = '22023';
      END IF;
      UPDATE public.unidad SET preuni = v_preuni WHERE coduni = p_coduni;
    END IF;
    IF v_d ? 'costoCompra' THEN
      v_costocom := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'costoCompra', '')), '') IS NULL THEN NULL ELSE ROUND((v_d->>'costoCompra')::numeric, 2) END;
      IF v_costocom IS NOT NULL AND (v_costocom < 0 OR v_costocom > 999999.99) THEN
        RAISE EXCEPTION 'Costo de compra fuera de rango' USING ERRCODE = '22023';
      END IF;
      UPDATE public.unidad SET costocomuni = v_costocom WHERE coduni = p_coduni;
    END IF;
    IF v_d ? 'costoEquipamiento' THEN
      v_costoequip := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'costoEquipamiento', '')), '') IS NULL THEN NULL ELSE ROUND((v_d->>'costoEquipamiento')::numeric, 2) END;
      IF v_costoequip IS NOT NULL AND (v_costoequip < 0 OR v_costoequip > 999999.99) THEN
        RAISE EXCEPTION 'Costo de equipamiento fuera de rango' USING ERRCODE = '22023';
      END IF;
      UPDATE public.unidad SET costoequipuni = v_costoequip WHERE coduni = p_coduni;
    END IF;
  END IF;

  SELECT jsonb_build_object(
    'coduni', u.coduni::text,
    'colorTecho', u.coltecuni,
    'precioUnidad', u.preuni,
    'precioModelo', m.premod,
    'precio', COALESCE(u.preuni, m.premod),
    'anioFabricacion', u.aniofabuni,
    'anioModelo', u.aniomoduni,
    'fechaCompra', COALESCE(u.feccompuni, c.feccom),
    'sku', u.skuuni,
    'estadoPlaca', COALESCE(u.estplacauni, 'Sin iniciar'),
    'placa', u.placauni,
    'condicionFisica', u.condfisuni,
    'tamanoAro', u.tamaro,
    'tipoAro', u.tiparo,
    'tipoVentana', u.tipven,
    'equipamiento', COALESCE(u.equipamientouni, '{}'::jsonb),
    'costoCompra', CASE WHEN v_puede_finanzas THEN u.costocomuni ELSE NULL END,
    'costoEquipamiento', CASE WHEN v_puede_finanzas THEN u.costoequipuni ELSE NULL END
  )
  INTO v_res
  FROM public.unidad u
  LEFT JOIN public.modelo m ON m.codmod = u.codmod
  LEFT JOIN public.compra c ON c.codcom = u.codcom
  WHERE u.coduni = p_coduni;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.ux_actualizar_ficha_inventario(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_actualizar_ficha_inventario(bigint, jsonb) TO authenticated;
