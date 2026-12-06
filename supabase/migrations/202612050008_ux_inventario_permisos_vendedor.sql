-- Habilita a Vendedor (junto con Gerente y Administradora) para editar techo, preparación, ficha y precios de venta en Inventario.
-- Mantiene costoCompra y costoEquipamiento estrictamente restringidos a Gerente y Administradora (invisibles y no editables para Vendedor).

CREATE OR REPLACE FUNCTION public.hu033_reiniciar_techo_por_configuracion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor bigint;
  rol_actual text;
  requiere_instalacion boolean;
  estado_nuevo text;
  preparacion_actual public.preparacionunidad%ROWTYPE;
BEGIN
  IF OLD.codtte IS NOT DISTINCT FROM NEW.codtte
     AND OLD.codpro IS NOT DISTINCT FROM NEW.codpro
     AND OLD.dettecuni IS NOT DISTINCT FROM NEW.dettecuni THEN
    RETURN NEW;
  END IF;

  rol_actual := public.hu026_rol_actual();
  IF coalesce(rol_actual, '') NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;

  SELECT u.codusu INTO actor
  FROM public.usuario u
  WHERE u.uuidusu = auth.uid() AND u.estusu;
  IF actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;

  IF NEW.codtte IS NULL THEN
    requiere_instalacion := NULL;
    estado_nuevo := 'Pendiente';
  ELSE
    SELECT t.reqinsttte INTO requiere_instalacion
    FROM public.tipotecho t
    WHERE t.codtte = NEW.codtte;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'Tipo de techo no disponible para recalcular la preparación';
    END IF;
    estado_nuevo := CASE WHEN requiere_instalacion THEN 'Pendiente' ELSE 'No requiere' END;
  END IF;

  SELECT * INTO preparacion_actual
  FROM public.preparacionunidad p
  WHERE p.coduni = NEW.coduni
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'La preparación de la unidad no está inicializada';
  END IF;

  UPDATE public.preparacionunidad
  SET esttecho = estado_nuevo,
      versionprep = versionprep + 1,
      fecactualizacion = now(),
      codusuactualiza = actor
  WHERE coduni = NEW.coduni;

  IF preparacion_actual.esttecho IS DISTINCT FROM estado_nuevo THEN
    INSERT INTO public.historialpreparacionunidad(
      coduni, etapaprep, estadoanterior, estadonuevo, versionesperada,
      codusu, fecprep, obspreparacion, fuente, codpro, idempotencia
    ) VALUES (
      NEW.coduni, 'Techo', preparacion_actual.esttecho, estado_nuevo, NULL,
      actor, now(), 'Avance de techo reajustado por cambio de configuración.',
      'Configuración techo', NEW.codpro, NULL
    );
  END IF;

  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.hu033_actualizar_preparacion_unidad(
  p_coduni bigint,
  p_etapa text,
  p_estado text,
  p_version_esperada bigint,
  p_observacion text,
  p_fuente text,
  p_idempotencia text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor bigint;
  rol_actual text;
  unidad_actual public.unidad%ROWTYPE;
  preparacion_actual public.preparacionunidad%ROWTYPE;
  evento_existente public.historialpreparacionunidad%ROWTYPE;
  estado_actual text;
  observacion_normalizada text;
  clave_normalizada text;
  proveedor_evento bigint;
BEGIN
  rol_actual := public.hu026_rol_actual();
  IF coalesce(rol_actual, '') NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;

  SELECT u.codusu INTO actor
  FROM public.usuario u
  WHERE u.uuidusu = auth.uid() AND u.estusu;
  IF actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado';
  END IF;

  IF p_coduni IS NULL OR p_coduni <= 0
     OR p_version_esperada IS NULL OR p_version_esperada < 1
     OR p_etapa IS NULL OR p_estado IS NULL
     OR p_etapa NOT IN ('Armado', 'Techo')
     OR p_fuente IS NULL OR p_fuente NOT IN ('Interno', 'Aviso proveedor') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Datos de preparación inválidos';
  END IF;
  IF (p_etapa = 'Armado' AND p_estado NOT IN ('Pendiente', 'Terminado'))
     OR (p_etapa = 'Techo' AND p_estado NOT IN ('Pendiente', 'En proceso', 'Instalado', 'No requiere')) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Estado inválido para la etapa indicada';
  END IF;

  clave_normalizada := nullif(btrim(p_idempotencia), '');
  IF clave_normalizada IS NULL OR char_length(clave_normalizada) > 128 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Clave de idempotencia inválida';
  END IF;
  observacion_normalizada := nullif(btrim(regexp_replace(coalesce(p_observacion, ''), '[[:space:]]+', ' ', 'g')), '');
  IF char_length(observacion_normalizada) > 500 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'La observación excede el límite permitido';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'hu033-idempotencia:' || actor::text || ':' || clave_normalizada, 33033));
  SELECT * INTO evento_existente
  FROM public.historialpreparacionunidad h
  WHERE h.codusu = actor AND h.idempotencia = clave_normalizada;
  IF FOUND THEN
    IF evento_existente.coduni IS DISTINCT FROM p_coduni
       OR evento_existente.etapaprep IS DISTINCT FROM p_etapa
       OR evento_existente.estadonuevo IS DISTINCT FROM p_estado
       OR evento_existente.versionesperada IS DISTINCT FROM p_version_esperada
       OR evento_existente.obspreparacion IS DISTINCT FROM observacion_normalizada
       OR evento_existente.fuente IS DISTINCT FROM p_fuente THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'La clave de idempotencia ya fue usada con otra operación';
    END IF;
    RETURN public.hu033_proyectar_preparacion_unidad(p_coduni);
  END IF;

  SELECT * INTO unidad_actual
  FROM public.unidad u
  WHERE u.coduni = p_coduni
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Unidad inexistente';
  END IF;

  SELECT * INTO preparacion_actual
  FROM public.preparacionunidad p
  WHERE p.coduni = p_coduni
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'La preparación de la unidad no está inicializada';
  END IF;
  IF preparacion_actual.versionprep <> p_version_esperada THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'La preparación cambió; vuelve a cargar el estado actual';
  END IF;

  IF p_etapa = 'Armado' THEN
    estado_actual := preparacion_actual.estarmado;
  ELSE
    estado_actual := preparacion_actual.esttecho;
    IF unidad_actual.codtte IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'Define primero la configuración del techo';
    END IF;
    IF p_estado = 'No requiere' AND EXISTS (
      SELECT 1 FROM public.tipotecho t WHERE t.codtte = unidad_actual.codtte AND t.reqinsttte
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'La configuración actual requiere instalación de techo';
    END IF;
    IF p_estado <> 'No requiere' AND EXISTS (
      SELECT 1 FROM public.tipotecho t WHERE t.codtte = unidad_actual.codtte AND NOT t.reqinsttte
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'La configuración actual no requiere instalación de techo';
    END IF;
  END IF;

  IF p_fuente = 'Aviso proveedor'
     AND (p_etapa <> 'Techo' OR p_estado <> 'Instalado' OR unidad_actual.codpro IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'El aviso de proveedor requiere registrar un techo instalado con proveedor configurado';
  END IF;

  IF p_estado = estado_actual THEN
    RETURN public.hu033_proyectar_preparacion_unidad(p_coduni);
  END IF;

  IF ((p_etapa = 'Armado' AND estado_actual = 'Terminado' AND p_estado = 'Pendiente')
      OR (p_etapa = 'Techo' AND (
        (estado_actual = 'Instalado' AND p_estado IN ('Pendiente', 'En proceso'))
        OR (estado_actual = 'En proceso' AND p_estado = 'Pendiente')
      ))) AND observacion_normalizada IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'El retroceso requiere una observación';
  END IF;

  UPDATE public.preparacionunidad
  SET estarmado = CASE WHEN p_etapa = 'Armado' THEN p_estado ELSE estarmado END,
      esttecho = CASE WHEN p_etapa = 'Techo' THEN p_estado ELSE esttecho END,
      versionprep = versionprep + 1,
      fecactualizacion = now(),
      codusuactualiza = actor
  WHERE coduni = p_coduni;

  proveedor_evento := CASE WHEN p_fuente = 'Aviso proveedor' THEN unidad_actual.codpro ELSE NULL END;
  INSERT INTO public.historialpreparacionunidad(
    coduni, etapaprep, estadoanterior, estadonuevo, versionesperada,
    codusu, fecprep, obspreparacion, fuente, codpro, idempotencia
  ) VALUES (
    p_coduni, p_etapa, estado_actual, p_estado, p_version_esperada,
    actor, now(), observacion_normalizada, p_fuente, proveedor_evento, clave_normalizada
  );

  RETURN public.hu033_proyectar_preparacion_unidad(p_coduni);
END
$function$;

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
  v_puede_costos boolean;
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
  v_pretecho numeric(12,2);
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
  v_puede_costos := v_rol IN ('Gerente', 'Administradora');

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

  -- Precio base y precio techo / armada: editables por Gerente, Administradora y Vendedor
  IF v_d ? 'precioUnidad' THEN
    v_preuni := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'precioUnidad', '')), '') IS NULL THEN NULL ELSE ROUND((v_d->>'precioUnidad')::numeric, 2) END;
    IF v_preuni IS NOT NULL AND (v_preuni < 0 OR v_preuni > 999999.99) THEN
      RAISE EXCEPTION 'Precio base fuera de rango' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET preuni = v_preuni WHERE coduni = p_coduni;
  END IF;

  IF v_d ? 'precioTecho' THEN
    v_pretecho := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'precioTecho', '')), '') IS NULL THEN NULL ELSE ROUND((v_d->>'precioTecho')::numeric, 2) END;
    IF v_pretecho IS NOT NULL AND (v_pretecho < 0 OR v_pretecho > 999999.99) THEN
      RAISE EXCEPTION 'Precio de techo fuera de rango' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET pretechouni = v_pretecho WHERE coduni = p_coduni;
  END IF;

  -- Costos y margen: estrictamente exclusivos de Gerente y Administradora
  IF v_puede_costos THEN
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
    'precioBase', COALESCE(u.preuni, m.premod),
    'precioTecho', u.pretechouni,
    'precio', CASE WHEN COALESCE(u.preuni, m.premod) IS NULL THEN NULL ELSE COALESCE(u.preuni, m.premod) + COALESCE(u.pretechouni, 0) END,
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
    'costoCompra', CASE WHEN v_puede_costos THEN u.costocomuni ELSE NULL END,
    'costoEquipamiento', CASE WHEN v_puede_costos THEN u.costoequipuni ELSE NULL END
  )
  INTO v_res
  FROM public.unidad u
  LEFT JOIN public.modelo m ON m.codmod = u.codmod
  LEFT JOIN public.compra c ON c.codcom = u.codcom
  WHERE u.coduni = p_coduni;

  RETURN v_res;
END;
$$;
