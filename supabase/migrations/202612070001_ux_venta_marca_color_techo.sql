-- Marca (codproven) y color (coltechoven) de techo en ventas: registro inicial, resolución de «Por definir» y edición antes de entrega.
-- Migración estrictamente aditiva y compatible con las firmas existentes de HU-006.

ALTER TABLE public.venta
  ADD COLUMN IF NOT EXISTS codproven bigint REFERENCES public.proveedor(codpro),
  ADD COLUMN IF NOT EXISTS coltechoven varchar(60);

CREATE INDEX IF NOT EXISTS idx_venta_codproven ON public.venta(codproven);

-- 1. Proyección de venta: expone marca y color de techo elegidos en la venta (con respaldo en campos raíz y en objeto techo)
CREATE OR REPLACE FUNCTION public.hu006_proyectar_venta(p_codven bigint)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    COALESCE(b.base, '{}'::jsonb)
    || pg_catalog.jsonb_build_object(
      'lead', CASE WHEN v.codlea IS NULL THEN NULL ELSE
        pg_catalog.jsonb_build_object('codlea', v.codlea::text, 'etapa', l.estlea) END,
      'codproTecho', v.codproven::text,
      'techoMarca', pr.nompro,
      'techoColor', v.coltechoven,
      'techo', COALESCE(b.base -> 'techo', '{}'::jsonb)
        || pg_catalog.jsonb_build_object(
          'codpro', v.codproven::text,
          'marca', pr.nompro,
          'color', v.coltechoven
        )
    )
  FROM public.venta v
  CROSS JOIN LATERAL (SELECT public.hu006_proyectar_venta_hu017_base(v.codven) AS base) b
  LEFT JOIN public.lead l ON l.codlea = v.codlea
  LEFT JOIN public.proveedor pr ON pr.codpro = v.codproven
  WHERE v.codven = p_codven
$function$;

-- 2. Crear venta UX: admite precio base acordado, marca de techo (p_codprotecho) y color de techo (p_colortecho) en la misma transacción
DROP FUNCTION IF EXISTS public.ux_crear_venta_http(
  bigint, bigint, bigint, bigint, date, text, numeric, bigint, jsonb, jsonb, text, date, text, uuid, numeric, text, bigint, boolean, bigint, numeric
);

CREATE OR REPLACE FUNCTION public.ux_crear_venta_http(
  p_coduni bigint,
  p_codcli bigint,
  p_codusuresp bigint,
  p_codsedatencion bigint,
  p_fecven date,
  p_modcomven text,
  p_adicionalacordado numeric,
  p_codsedentregaprevista bigint,
  p_pagos jsonb,
  p_techo jsonb,
  p_refcompven text,
  p_feccompven date,
  p_obsven text,
  p_idempotenciaven uuid,
  p_descuento numeric,
  p_motivodescuento text,
  p_codusuautorizadesc bigint,
  p_conftelefonicadesc boolean,
  p_codlea bigint,
  p_prebaseacordado numeric DEFAULT NULL,
  p_codprotecho bigint DEFAULT NULL,
  p_colortecho text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_resultado jsonb;
  v_codven bigint;
  v_prebase_final numeric(10,2);
  v_adicional_acordado numeric(10,2);
  v_descuento numeric(10,2);
  v_importe_antes numeric(10,2);
  v_total numeric(10,2);
  v_recibido numeric(10,2);
  v_reutilizada boolean;
  v_decision_final text;
  v_codpro_final bigint := NULL;
  v_color_final text := NULL;
BEGIN
  SELECT p.codusu, p.rol INTO v_codusu, v_rol FROM public.hu005_perfil_comercial() AS p;
  IF v_codusu IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Rol no autorizado para registrar ventas';
  END IF;

  IF p_prebaseacordado IS NOT NULL THEN
    IF p_prebaseacordado <= 0 OR p_prebaseacordado > 99999999.99 OR p_prebaseacordado <> pg_catalog.round(p_prebaseacordado, 2) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT620', MESSAGE = 'El precio base acordado debe ser positivo con hasta dos decimales';
    END IF;
  END IF;

  IF p_codprotecho IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.proveedor pr WHERE pr.codpro = p_codprotecho AND pr.estpro IS TRUE) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT610', MESSAGE = 'Marca de techo inválida o inactiva';
    END IF;
    v_codpro_final := p_codprotecho;
  END IF;

  v_color_final := NULLIF(pg_catalog.btrim(COALESCE(p_colortecho, '')), '');
  IF v_color_final IS NOT NULL AND pg_catalog.char_length(v_color_final) > 60 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'El color de techo admite hasta 60 caracteres';
  END IF;

  -- Si no se cambia el precio base, crea la venta directo con sus pagos y luego adjunta marca/color en la misma transacción
  IF p_prebaseacordado IS NULL THEN
    v_resultado := public.hu006_crear_venta_http(
      p_coduni, p_codcli, p_codusuresp, p_codsedatencion, p_fecven, p_modcomven,
      p_adicionalacordado, p_codsedentregaprevista, p_pagos, p_techo, p_refcompven, p_feccompven,
      p_obsven, p_idempotenciaven, p_descuento, p_motivodescuento, p_codusuautorizadesc, p_conftelefonicadesc, p_codlea
    );
    v_reutilizada := COALESCE((v_resultado->>'reutilizada')::boolean, false);
    v_codven := (v_resultado->>'codven')::bigint;
    v_decision_final := COALESCE(v_resultado->'techo'->>'decision', '');

    IF NOT v_reutilizada AND v_decision_final = 'Con techo' AND (v_codpro_final IS NOT NULL OR v_color_final IS NOT NULL) THEN
      UPDATE public.venta
      SET codproven = v_codpro_final,
          coltechoven = v_color_final
      WHERE codven = v_codven;

      v_resultado := public.hu006_proyectar_venta(v_codven) || pg_catalog.jsonb_build_object(
        'precioBaseAcordado', (v_resultado->>'precioBaseAcordado')::numeric,
        'adicionalTechoReferencial', (v_resultado->>'adicionalTechoReferencial')::numeric,
        'adicionalTechoAcordado', (v_resultado->>'adicionalTechoAcordado')::numeric,
        'importeAntesDescuento', (v_resultado->>'importeAntesDescuento')::numeric,
        'descuento', (v_resultado->>'descuento')::numeric,
        'importe', (v_resultado->>'importe')::numeric,
        'totalRecibido', (v_resultado->>'totalRecibido')::numeric,
        'saldo', (v_resultado->>'saldo')::numeric,
        'lead', v_resultado->'lead',
        'reutilizada', false
      );
    END IF;
    RETURN v_resultado;
  END IF;

  -- Caso con precio base acordado editable
  v_resultado := public.hu006_crear_venta_http(
    p_coduni, p_codcli, p_codusuresp, p_codsedatencion, p_fecven, p_modcomven,
    p_adicionalacordado, p_codsedentregaprevista, '[]'::jsonb, p_techo, p_refcompven, p_feccompven,
    p_obsven, p_idempotenciaven, p_descuento, p_motivodescuento, p_codusuautorizadesc, p_conftelefonicadesc, p_codlea
  );

  v_reutilizada := COALESCE((v_resultado->>'reutilizada')::boolean, false);
  v_codven := (v_resultado->>'codven')::bigint;
  v_decision_final := COALESCE(v_resultado->'techo'->>'decision', '');

  IF NOT v_reutilizada THEN
    v_prebase_final := pg_catalog.round(p_prebaseacordado, 2)::numeric(10,2);
    v_adicional_acordado := COALESCE((v_resultado->>'adicionalTechoAcordado')::numeric, 0)::numeric(10,2);
    v_descuento := COALESCE((v_resultado->>'descuento')::numeric, 0)::numeric(10,2);
    v_importe_antes := v_prebase_final + v_adicional_acordado;
    IF v_descuento > v_importe_antes THEN
      RAISE EXCEPTION USING ERRCODE = 'PT624', MESSAGE = 'El descuento no puede superar el importe antes del descuento';
    END IF;
    v_total := v_importe_antes - v_descuento;

    DECLARE
      v_es_gerencia boolean := v_rol IN ('Gerente', 'Administradora');
      v_item jsonb;
      v_orden integer := 0;
      v_suma_pagos numeric(10,2) := 0;
      v_adelanto numeric(10,2) := COALESCE((v_resultado->>'totalRecibido')::numeric, 0);
      v_medio text;
      v_ref text;
      v_ruta text;
      v_obs text;
      v_conf bigint;
      v_monto numeric(10,2);
      v_fec date;
      v_pagos_guardados jsonb := '[]'::jsonb;
    BEGIN
      FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(p_pagos, '[]'::jsonb)) LOOP
        v_orden := v_orden + 1;
        v_monto := pg_catalog.round((v_item->>'monto')::numeric, 2)::numeric(10,2);
        IF v_monto <= 0 THEN
          RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'El monto del pago debe ser positivo';
        END IF;
        v_fec := (v_item->>'fecha')::date;
        v_medio := pg_catalog.btrim(COALESCE(v_item->>'medioPago', ''));
        IF v_medio NOT IN ('Efectivo', 'Transferencia', 'Depósito', 'Yape / Plin') THEN
          RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'Medio de pago no admitido';
        END IF;
        v_ref := NULLIF(pg_catalog.btrim(COALESCE(v_item->>'referencia', '')), '');
        v_ruta := NULLIF(pg_catalog.btrim(COALESCE(v_item->>'rutaEvidencia', '')), '');
        v_obs := NULLIF(pg_catalog.btrim(COALESCE(v_item->>'observacion', '')), '');
        IF v_medio IN ('Transferencia', 'Depósito', 'Yape / Plin') THEN
          IF NOT v_es_gerencia AND (v_ref IS NULL OR v_ruta IS NULL) THEN
            RAISE EXCEPTION USING ERRCODE = 'PT615', MESSAGE = 'Transferencia, Depósito o Yape/Plin requiere referencia y evidencia';
          END IF;
          v_conf := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(v_item->>'codusuConfirmador', '')), '')::bigint, CASE WHEN v_es_gerencia THEN v_codusu ELSE NULL END);
          IF v_conf IS NULL THEN
            RAISE EXCEPTION USING ERRCODE = 'PT617', MESSAGE = 'El pago electrónico requiere un gerente confirmador';
          END IF;
        ELSE
          IF NOT v_es_gerencia AND v_obs IS NULL THEN
            RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'El efectivo requiere observación de recepción';
          END IF;
          v_ref := NULL; v_ruta := NULL; v_conf := v_codusu;
        END IF;
        v_suma_pagos := v_suma_pagos + v_monto;
        INSERT INTO public.pagoventa(
          codven, nropagven, codusuautorpag, montopagven, fecpagven, metpagven,
          refpagven, rutavoucherven, obspagven, ingconfpag, codusuconfpag, fecconfpag
        ) VALUES (
          v_codven, v_orden, v_codusu, v_monto, v_fec, v_medio,
          v_ref, v_ruta, v_obs, true, v_conf, CURRENT_TIMESTAMP
        );
        v_pagos_guardados := v_pagos_guardados || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'monto', v_monto, 'fecha', v_fec::text, 'medioPago', v_medio,
          'referencia', v_ref, 'rutaEvidencia', v_ruta, 'observacion', v_obs,
          'ingresoConfirmado', true, 'codusuConfirmador', v_conf::text
        ));
      END LOOP;

      v_recibido := v_adelanto + v_suma_pagos;
      IF v_recibido > v_total THEN
        RAISE EXCEPTION USING ERRCODE = 'PT612', MESSAGE = 'Los pagos y el adelanto superan el total de la venta';
      END IF;

      UPDATE public.venta
      SET prebaseven = v_prebase_final,
          impven = v_total,
          codproven = CASE WHEN v_decision_final = 'Con techo' THEN v_codpro_final ELSE NULL END,
          coltechoven = CASE WHEN v_decision_final = 'Con techo' THEN v_color_final ELSE NULL END,
          payloadidempotenciaven = payloadidempotenciaven || pg_catalog.jsonb_build_object(
            'precioBaseAcordado', v_prebase_final,
            'importeAntesDescuento', v_importe_antes,
            'importe', v_total,
            'pagos', v_pagos_guardados
          )
      WHERE codven = v_codven;
    END;

    v_resultado := public.hu006_proyectar_venta(v_codven) || pg_catalog.jsonb_build_object(
      'precioBaseAcordado', v_prebase_final,
      'adicionalTechoReferencial', (v_resultado->>'adicionalTechoReferencial')::numeric,
      'adicionalTechoAcordado', v_adicional_acordado,
      'importeAntesDescuento', v_importe_antes,
      'descuento', v_descuento,
      'importe', v_total,
      'totalRecibido', v_recibido,
      'saldo', pg_catalog.round(v_total - v_recibido, 2),
      'lead', v_resultado->'lead',
      'reutilizada', false
    );
  END IF;

  RETURN v_resultado;
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE ~ '^PT6[0-9]{2}$' THEN
    PERFORM public.hu006_lanzar_error_http(SQLSTATE, SQLERRM);
  END IF;
  RAISE;
END;
$function$;

REVOKE ALL ON FUNCTION public.ux_crear_venta_http(
  bigint, bigint, bigint, bigint, date, text, numeric, bigint, jsonb, jsonb, text, date, text, uuid, numeric, text, bigint, boolean, bigint, numeric, bigint, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_crear_venta_http(
  bigint, bigint, bigint, bigint, date, text, numeric, bigint, jsonb, jsonb, text, date, text, uuid, numeric, text, bigint, boolean, bigint, numeric, bigint, text
) TO authenticated;

-- 3. Resolver techo «Por definir» en una venta guardando también marca y color de techo
CREATE OR REPLACE FUNCTION public.ux_guardar_techo_venta_http(
  p_codven bigint,
  p_decisiontecho text,
  p_codtte bigint,
  p_adicionalacordado numeric,
  p_codprotecho bigint DEFAULT NULL,
  p_colortecho text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_res jsonb;
  v_codpro bigint := NULL;
  v_color text := NULL;
  v_marca text := NULL;
BEGIN
  IF p_decisiontecho = 'Con techo' THEN
    IF p_codprotecho IS NOT NULL THEN
      SELECT pr.nompro INTO v_marca
      FROM public.proveedor pr
      WHERE pr.codpro = p_codprotecho AND pr.estpro IS TRUE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'PT610', MESSAGE = 'Marca de techo inválida o inactiva';
      END IF;
      v_codpro := p_codprotecho;
    END IF;
    v_color := NULLIF(pg_catalog.btrim(COALESCE(p_colortecho, '')), '');
    IF v_color IS NOT NULL AND pg_catalog.char_length(v_color) > 60 THEN
      RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'El color de techo admite hasta 60 caracteres';
    END IF;
  END IF;

  v_res := public.hu006_guardar_techo_venta(p_codven, p_decisiontecho, p_codtte, p_adicionalacordado);

  UPDATE public.venta
  SET codproven = CASE WHEN p_decisiontecho = 'Con techo' THEN v_codpro ELSE NULL END,
      coltechoven = CASE WHEN p_decisiontecho = 'Con techo' THEN v_color ELSE NULL END
  WHERE codven = p_codven;

  RETURN COALESCE(v_res, '{}'::jsonb) || pg_catalog.jsonb_build_object(
    'codproTecho', CASE WHEN p_decisiontecho = 'Con techo' THEN v_codpro::text ELSE NULL END,
    'techoMarca', CASE WHEN p_decisiontecho = 'Con techo' THEN v_marca ELSE NULL END,
    'techoColor', CASE WHEN p_decisiontecho = 'Con techo' THEN v_color ELSE NULL END
  );
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE ~ '^PT6[0-9]{2}$' THEN
    PERFORM public.hu006_lanzar_error_http(SQLSTATE, SQLERRM);
  END IF;
  RAISE;
END;
$function$;

REVOKE ALL ON FUNCTION public.ux_guardar_techo_venta_http(bigint, text, bigint, numeric, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_guardar_techo_venta_http(bigint, text, bigint, numeric, bigint, text) TO authenticated;

-- 4. Editar venta pendiente antes de entrega: admite marca (codproTecho) y color (colorTecho)
CREATE OR REPLACE FUNCTION public.ux_editar_venta_pendiente(
  p_codven bigint,
  p_datos jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_es_gerencia boolean;
  v_venta public.venta%ROWTYPE;
  v_d jsonb := COALESCE(p_datos, '{}'::jsonb);
  v_modalidad text;
  v_fecha date;
  v_codsed_atencion bigint;
  v_codsed_entrega bigint;
  v_prebase numeric(10,2);
  v_decision text;
  v_codtte bigint;
  v_codpro bigint;
  v_colortecho text;
  v_adicional numeric(10,2);
  v_descuento numeric(10,2);
  v_motivo_desc text;
  v_obs text;
  v_total numeric(10,2);
  v_adelanto numeric(10,2) := 0;
  v_pagos numeric(10,2) := 0;
BEGIN
  SELECT u.codusu, r.nomrol INTO v_codusu, v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_codusu IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para editar la venta' USING ERRCODE = '42501';
  END IF;
  v_es_gerencia := v_rol IN ('Gerente', 'Administradora');

  SELECT * INTO v_venta FROM public.venta WHERE codven = p_codven FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venta no encontrada' USING ERRCODE = 'PT404';
  END IF;
  IF COALESCE(v_venta.estven, 'Registrada') <> 'Registrada' THEN
    RAISE EXCEPTION 'No se puede editar una venta cancelada' USING ERRCODE = 'PT623';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.hu032_entrega e
    WHERE e.codven = p_codven AND COALESCE(e.estado, 'Registrada') <> 'Cancelada'
  ) THEN
    RAISE EXCEPTION 'La moto ya fue entregada y la venta no puede modificarse' USING ERRCODE = 'PT623';
  END IF;
  IF NOT v_es_gerencia AND v_venta.codusuresp IS DISTINCT FROM v_codusu AND v_venta.codusu IS DISTINCT FROM v_codusu THEN
    RAISE EXCEPTION 'Solo el responsable de la venta, Gerente o Administradora puede editarla antes de entregar' USING ERRCODE = '42501';
  END IF;

  v_modalidad := v_venta.modcomven;
  IF v_d ? 'modalidad' THEN
    v_modalidad := pg_catalog.btrim(COALESCE(v_d->>'modalidad', ''));
    IF v_modalidad NOT IN ('Contado', 'Crédito') THEN
      RAISE EXCEPTION 'Modalidad debe ser Contado o Crédito' USING ERRCODE = 'PT600';
    END IF;
  END IF;

  v_fecha := (v_venta.fecven AT TIME ZONE 'America/Lima')::date;
  IF v_d ? 'fechaVenta' AND NULLIF(pg_catalog.btrim(COALESCE(v_d->>'fechaVenta', '')), '') IS NOT NULL THEN
    v_fecha := (v_d->>'fechaVenta')::date;
  END IF;

  v_codsed_atencion := v_venta.codsedatencion;
  IF v_d ? 'codsedAtencion' AND NULLIF(pg_catalog.btrim(COALESCE(v_d->>'codsedAtencion', '')), '') IS NOT NULL THEN
    v_codsed_atencion := (v_d->>'codsedAtencion')::bigint;
    IF NOT EXISTS (
      SELECT 1 FROM public.sede s JOIN public.ubicacion u ON u.codubi = s.codubi
      WHERE s.codsed = v_codsed_atencion AND s.estsed AND u.estubi AND u.tipubi = 'Sede'
    ) THEN
      RAISE EXCEPTION 'Sede de atención inválida o inactiva' USING ERRCODE = 'PT608';
    END IF;
  END IF;

  v_codsed_entrega := v_venta.codsedentregaprevista;
  IF v_d ? 'codsedEntregaPrevista' THEN
    IF NULLIF(pg_catalog.btrim(COALESCE(v_d->>'codsedEntregaPrevista', '')), '') IS NULL THEN
      v_codsed_entrega := NULL;
    ELSE
      v_codsed_entrega := (v_d->>'codsedEntregaPrevista')::bigint;
      IF NOT EXISTS (
        SELECT 1 FROM public.sede s JOIN public.ubicacion u ON u.codubi = s.codubi
        WHERE s.codsed = v_codsed_entrega AND s.estsed AND u.estubi AND u.tipubi = 'Sede'
      ) THEN
        RAISE EXCEPTION 'Sede prevista de entrega inválida o inactiva' USING ERRCODE = 'PT608';
      END IF;
    END IF;
  END IF;

  v_prebase := COALESCE(v_venta.prebaseven, 0);
  IF v_d ? 'precioBaseAcordado' THEN
    v_prebase := ROUND((v_d->>'precioBaseAcordado')::numeric, 2)::numeric(10,2);
    IF v_prebase IS NULL OR v_prebase <= 0 OR v_prebase > 99999999.99 THEN
      RAISE EXCEPTION 'El precio base debe ser positivo' USING ERRCODE = 'PT620';
    END IF;
  END IF;

  v_decision := v_venta.dectechoven;
  v_codtte := v_venta.codtteven;
  v_codpro := v_venta.codproven;
  v_colortecho := v_venta.coltechoven;
  v_adicional := COALESCE(v_venta.adicionalacordadoven, 0);

  IF v_d ? 'decisionTecho' THEN
    v_decision := pg_catalog.btrim(COALESCE(v_d->>'decisionTecho', ''));
    IF v_decision NOT IN ('Por definir', 'Sin techo', 'Con techo') THEN
      RAISE EXCEPTION 'Decisión de techo inválida' USING ERRCODE = 'PT600';
    END IF;
    IF v_decision = 'Con techo' THEN
      v_codtte := NULLIF(pg_catalog.btrim(COALESCE(v_d->>'codtte', '')), '')::bigint;
      IF v_codtte IS NULL OR NOT EXISTS (SELECT 1 FROM public.tipotecho WHERE codtte = v_codtte AND esttte IS TRUE) THEN
        RAISE EXCEPTION 'Elige un tipo de techo activo' USING ERRCODE = 'PT610';
      END IF;
    ELSE
      v_codtte := NULL;
      v_codpro := NULL;
      v_colortecho := NULL;
      v_adicional := 0;
    END IF;
  END IF;

  IF v_d ? 'codproTecho' THEN
    IF v_decision = 'Con techo' THEN
      IF NULLIF(pg_catalog.btrim(COALESCE(v_d->>'codproTecho', '')), '') IS NULL THEN
        v_codpro := NULL;
      ELSE
        v_codpro := (v_d->>'codproTecho')::bigint;
        IF NOT EXISTS (SELECT 1 FROM public.proveedor WHERE codpro = v_codpro AND estpro IS TRUE) THEN
          RAISE EXCEPTION 'Marca de techo inválida o inactiva' USING ERRCODE = 'PT610';
        END IF;
      END IF;
    ELSE
      v_codpro := NULL;
    END IF;
  END IF;

  IF v_d ? 'colorTecho' THEN
    IF v_decision = 'Con techo' THEN
      v_colortecho := NULLIF(pg_catalog.btrim(COALESCE(v_d->>'colorTecho', '')), '');
      IF v_colortecho IS NOT NULL AND pg_catalog.char_length(v_colortecho) > 60 THEN
        RAISE EXCEPTION 'El color de techo admite hasta 60 caracteres' USING ERRCODE = 'PT600';
      END IF;
    ELSE
      v_colortecho := NULL;
    END IF;
  END IF;

  IF v_d ? 'adicionalTechoAcordado' THEN
    IF v_decision = 'Con techo' THEN
      v_adicional := ROUND((v_d->>'adicionalTechoAcordado')::numeric, 2)::numeric(10,2);
      IF v_adicional IS NULL OR v_adicional < 0 OR v_adicional > 99999999.99 THEN
        RAISE EXCEPTION 'El adicional de techo debe ser 0 o mayor' USING ERRCODE = 'PT620';
      END IF;
    ELSE
      v_adicional := 0;
    END IF;
  END IF;

  v_descuento := COALESCE(v_venta.descuentoven, 0);
  v_motivo_desc := v_venta.motivodescuentoven;
  IF v_d ? 'descuento' THEN
    v_descuento := COALESCE(ROUND((v_d->>'descuento')::numeric, 2)::numeric(10,2), 0);
    IF v_descuento < 0 THEN
      RAISE EXCEPTION 'El descuento no puede ser negativo' USING ERRCODE = 'PT624';
    END IF;
  END IF;
  IF v_d ? 'motivoDescuento' THEN
    v_motivo_desc := NULLIF(pg_catalog.btrim(COALESCE(v_d->>'motivoDescuento', '')), '');
  END IF;
  IF v_descuento = 0 THEN
    v_motivo_desc := NULL;
  ELSIF v_motivo_desc IS NULL THEN
    v_motivo_desc := 'Ajuste acordado antes de entrega';
  END IF;

  v_obs := v_venta.obsven;
  IF v_d ? 'observacion' THEN
    v_obs := NULLIF(pg_catalog.btrim(COALESCE(v_d->>'observacion', '')), '');
    IF v_obs IS NOT NULL AND pg_catalog.char_length(v_obs) > 2000 THEN
      RAISE EXCEPTION 'La observación admite hasta 2000 caracteres' USING ERRCODE = 'PT600';
    END IF;
  END IF;

  v_total := ROUND(v_prebase + v_adicional - v_descuento, 2)::numeric(10,2);
  IF v_total <= 0 THEN
    RAISE EXCEPTION 'El total de la venta debe ser mayor a 0' USING ERRCODE = 'PT624';
  END IF;

  IF v_venta.codsep IS NOT NULL THEN
    SELECT CASE WHEN s.ingconfsep IS TRUE THEN COALESCE(s.monadesep, 0) ELSE 0 END
    INTO v_adelanto
    FROM public.separacion s WHERE s.codsep = v_venta.codsep;
  END IF;
  SELECT COALESCE(SUM(p.montopagven), 0) INTO v_pagos FROM public.pagoventa p WHERE p.codven = p_codven;

  IF v_adelanto + v_pagos > v_total THEN
    RAISE EXCEPTION 'El nuevo total (S/ %) no puede ser menor a lo ya recibido (S/ %)', v_total, (v_adelanto + v_pagos) USING ERRCODE = 'PT612';
  END IF;

  UPDATE public.venta
  SET modcomven = v_modalidad,
      fecven = v_fecha::timestamptz,
      codsedatencion = v_codsed_atencion,
      codsedentregaprevista = v_codsed_entrega,
      prebaseven = v_prebase,
      dectechoven = v_decision,
      codtteven = v_codtte,
      codproven = v_codpro,
      coltechoven = v_colortecho,
      adicionalrefven = COALESCE(v_venta.adicionalrefven, v_adicional, 0),
      adicionalacordadoven = v_adicional,
      descuentoven = v_descuento,
      motivodescuentoven = v_motivo_desc,
      codusuautorizadesc = CASE
        WHEN v_descuento > 0 THEN COALESCE(v_venta.codusuautorizadesc, v_codusu)
        ELSE NULL
      END,
      conftelefonicadesc = CASE WHEN v_descuento > 0 THEN true ELSE false END,
      fecconftelefonicadesc = CASE WHEN v_descuento > 0 THEN COALESCE(v_venta.fecconftelefonicadesc, CURRENT_TIMESTAMP) ELSE NULL END,
      impven = v_total,
      obsven = v_obs
  WHERE codven = p_codven;

  RETURN public.hu006_proyectar_venta(p_codven);
END;
$function$;

REVOKE ALL ON FUNCTION public.ux_editar_venta_pendiente(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_editar_venta_pendiente(bigint, jsonb) TO authenticated;

-- 5. Panel Motos vendidas: prioriza tipo, marca y color acordados en la venta (respaldo: ficha física de la unidad)
CREATE OR REPLACE FUNCTION public.ux_listar_motos_vendidas()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_rol text;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora') THEN
    RAISE EXCEPTION 'Acceso exclusivo para Gerente y Administradora' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_obj ORDER BY fecha_orden DESC, codven_num DESC)
    FROM (
      SELECT
        v.fecven AS fecha_orden,
        v.codven AS codven_num,
        jsonb_build_object(
          'codven', v.codven::text,
          'fechaVenta', to_char(v.fecven AT TIME ZONE 'America/Lima', 'YYYY-MM-DD'),
          'estadoVenta', COALESCE(v.estven, 'Registrada'),
          'modalidad', COALESCE(v.modcomven, 'Contado'),
          'comprobante', v.refcompven,
          'fechaComprobante', v.feccompven,
          'observacion', v.obsven,
          'vendedor', NULLIF(BTRIM(CONCAT_WS(' ', ur.nomusu, ur.apepatusu, ur.apematusu)), ''),
          'sede', ub.nomubi,
          'cliente', jsonb_build_object(
            'codcli', cl.codcli::text,
            'nombres', cl.nomcli,
            'apellidoPaterno', cl.apepatcli,
            'apellidoMaterno', cl.apematcli,
            'apellidos', NULLIF(BTRIM(CONCAT_WS(' ', cl.apepatcli, cl.apematcli)), ''),
            'nombreCompleto', NULLIF(BTRIM(CONCAT_WS(' ', cl.nomcli, cl.apepatcli, cl.apematcli)), ''),
            'codtdo', cl.codtdo::text,
            'tipoDocumento', td.nomtdo,
            'numeroDocumento', cl.numdoccli,
            'celular', cl.telcli,
            'correo', cl.corcli,
            'direccion', cl.dircli,
            'departamento', cl.depcli,
            'provincia', cl.provcli,
            'distrito', cl.distcli
          ),
          'unidad', jsonb_build_object(
            'coduni', u.coduni::text,
            'fotoUrl', foto.url,
            'modelo', m.nommod,
            'colorMoto', u.coluni,
            'motor', u.nummotuni,
            'chasis', u.chauni,
            'anioFabricacion', u.aniofabuni,
            'anioModelo', u.aniomoduni,
            'sku', u.skuuni,
            'estadoPlaca', COALESCE(u.estplacauni, 'Sin iniciar'),
            'placa', u.placauni,
            'tipoTecho', COALESCE(tt_com.nomtte, tt_fis.nomtte, v.dectechoven, 'Sin techo'),
            'decisionTecho', v.dectechoven,
            'marcaTecho', COALESCE(pr_ven.nompro, pr.nompro),
            'colorTecho', COALESCE(v.coltechoven, u.coltecuni),
            'tamanoAro', u.tamaro,
            'tipoAro', u.tiparo,
            'tipoVentana', u.tipven,
            'equipamiento', COALESCE(u.equipamientouni, '{}'::jsonb)
          ),
          'montos', jsonb_build_object(
            'precioBase', v.prebaseven,
            'adicionalTecho', COALESCE(v.adicionalacordadoven, 0),
            'descuento', COALESCE(v.descuentoven, 0),
            'totalVenta', COALESCE(v.impven, 0),
            'adelanto', COALESCE(sep.monadesep, 0),
            'pagosRegistrados', COALESCE(pg.suma_pagos, 0),
            'totalRecibido', COALESCE(sep.monadesep, 0) + COALESCE(pg.suma_pagos, 0),
            'saldo', CASE
              WHEN COALESCE(v.estven, 'Registrada') = 'Cancelada' THEN 0
              ELSE GREATEST(COALESCE(v.impven, 0) - (COALESCE(sep.monadesep, 0) + COALESCE(pg.suma_pagos, 0)), 0)
            END,
            'metodosPago', pg.metodos,
            'costoCompra', u.costocomuni,
            'costoEquipamiento', u.costoequipuni
          ),
          'entrega', jsonb_build_object(
            'entregada', (ent.codentrega IS NOT NULL),
            'estado', CASE WHEN ent.codentrega IS NOT NULL THEN 'Entregada' ELSE 'Pendiente' END,
            'fechaEntrega', ent.fechaentrega,
            'receptor', ent.receptor,
            'modalidad', ent.modalidad,
            'documentosPendientes', COALESCE(ent.documentospendientes, false)
          )
        ) AS row_obj
      FROM public.venta v
      JOIN public.cliente cl ON cl.codcli = v.codcli
      LEFT JOIN public.tipodocumento td ON td.codtdo = cl.codtdo
      JOIN public.unidad u ON u.coduni = COALESCE(v.hu022_codunivigente, v.coduni)
      JOIN public.modelo m ON m.codmod = u.codmod
      LEFT JOIN public.tipotecho tt_fis ON tt_fis.codtte = u.codtte
      LEFT JOIN public.tipotecho tt_com ON tt_com.codtte = v.codtteven
      LEFT JOIN public.proveedor pr ON pr.codpro = u.codpro
      LEFT JOIN public.proveedor pr_ven ON pr_ven.codpro = v.codproven
      LEFT JOIN public.usuario ur ON ur.codusu = COALESCE(v.codusuresp, v.codusu)
      LEFT JOIN public.sede s ON s.codsed = v.codsedatencion
      LEFT JOIN public.ubicacion ub ON ub.codubi = s.codubi
      LEFT JOIN public.separacion sep ON sep.codsep = v.codsep
      LEFT JOIN LATERAL (
        SELECT
          COALESCE(SUM(p.montopagven), 0) AS suma_pagos,
          string_agg(DISTINCT p.metpagven, ', ' ORDER BY p.metpagven) AS metodos
        FROM public.pagoventa p
        WHERE p.codven = v.codven
      ) pg ON true
      LEFT JOIN LATERAL (
        SELECT e.codentrega, e.fechaentrega, e.receptor, e.modalidad, e.documentospendientes
        FROM public.hu032_entrega e
        WHERE e.codven = v.codven AND COALESCE(e.estado, 'Registrada') <> 'Cancelada'
        ORDER BY e.fecregistro DESC, e.codentrega DESC
        LIMIT 1
      ) ent ON true
      LEFT JOIN LATERAL (
        SELECT COALESCE(
          (SELECT iu.urlimguni FROM public.imagenunidad iu WHERE iu.coduni = u.coduni ORDER BY iu.ordimguni, iu.codimguni LIMIT 1),
          (SELECT im.urlimo FROM public.imagenmodelo im WHERE im.codmod = u.codmod AND im.estimo = true ORDER BY im.ordimo, im.codimo LIMIT 1)
        ) AS url
      ) foto ON true
    ) t
  ), '[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.ux_listar_motos_vendidas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_listar_motos_vendidas() TO authenticated;
