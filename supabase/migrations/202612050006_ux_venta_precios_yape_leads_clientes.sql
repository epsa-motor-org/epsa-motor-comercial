-- Precios base + techo armada en Inventario y Venta, Yape/Plin, reglas ágiles para Gerencia/Admin y combobox Leads+Clientes
ALTER TABLE public.unidad
  ADD COLUMN IF NOT EXISTS pretechouni numeric(12, 2);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_ux_unidad_pretecho' AND conrelid = 'public.unidad'::regclass) THEN
    ALTER TABLE public.unidad ADD CONSTRAINT chk_ux_unidad_pretecho
      CHECK (pretechouni IS NULL OR (pretechouni >= 0 AND pretechouni <= 999999.99));
  END IF;
END $$;

ALTER TABLE public.pagoventa DROP CONSTRAINT IF EXISTS chk_hu006_pago_medio;
ALTER TABLE public.pagoventa ADD CONSTRAINT chk_hu006_pago_medio
  CHECK ((metpagven)::text = ANY ((ARRAY['Efectivo'::character varying, 'Transferencia'::character varying, 'Depósito'::character varying, 'Yape / Plin'::character varying])::text[]));

ALTER TABLE public.pagoventa DROP CONSTRAINT IF EXISTS chk_hu006_pago_transferencia;
ALTER TABLE public.pagoventa ADD CONSTRAINT chk_hu006_pago_transferencia
  CHECK (
    (metpagven)::text <> ALL ((ARRAY['Transferencia'::character varying, 'Depósito'::character varying, 'Yape / Plin'::character varying])::text[])
    OR (codusuconfpag IS NOT NULL AND fecconfpag IS NOT NULL)
  );

ALTER TABLE public.pagoventa DROP CONSTRAINT IF EXISTS chk_hu006_pago_efectivo;
ALTER TABLE public.pagoventa ADD CONSTRAINT chk_hu006_pago_efectivo
  CHECK (
    (metpagven)::text <> 'Efectivo'::text
    OR (rutavoucherven IS NULL AND refpagven IS NULL)
  );

CREATE OR REPLACE FUNCTION public.hu006_crear_venta_base(
  p_coduni bigint, p_codcli bigint, p_codusuresp bigint, p_codsedatencion bigint,
  p_fecven date, p_modcomven text, p_impven numeric, p_codsedentregaprevista bigint,
  p_pagos jsonb, p_techo jsonb, p_refcompven text, p_feccompven date,
  p_obsven text, p_idempotenciaven uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_autor bigint;
  v_rol text;
  v_es_gerencia boolean;
  v_unidad public.unidad%ROWTYPE;
  v_separacion public.separacion%ROWTYPE;
  v_cliente public.cliente%ROWTYPE;
  v_venta_existente public.venta%ROWTYPE;
  v_venta public.venta%ROWTYPE;
  v_item jsonb;
  v_pago jsonb;
  v_pago_monto numeric(10,2);
  v_pago_monto_completo numeric;
  v_fecha_pago date;
  v_medio text;
  v_referencia text;
  v_ruta text;
  v_observacion_pago text;
  v_codusu_confirmador bigint;
  v_codtte bigint;
  v_decision text;
  v_techo jsonb;
  v_pagos jsonb := '[]'::jsonb;
  v_payload jsonb;
  v_total_pagos numeric(10,2) := 0;
  v_adelanto numeric(10,2) := 0;
  v_codsep bigint;
  v_orden integer := 0;
  v_fecha_text text;
  v_clave_text text;
  v_id_completo numeric;
  v_roles_permitidos text[] := ARRAY['Gerente', 'Administradora', 'Vendedor'];
BEGIN
  SELECT p.codusu, p.rol INTO v_autor, v_rol FROM public.hu005_perfil_comercial() AS p;
  IF v_rol <> ALL(v_roles_permitidos) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Rol no autorizado para registrar ventas';
  END IF;
  v_es_gerencia := v_rol IN ('Gerente', 'Administradora');

  IF p_coduni IS NULL OR p_coduni <= 0 OR p_codcli IS NULL OR p_codcli <= 0
    OR p_codusuresp IS NULL OR p_codusuresp <= 0 OR p_codsedatencion IS NULL OR p_codsedatencion <= 0
    OR p_fecven IS NULL OR p_idempotenciaven IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'Datos obligatorios de venta inválidos';
  END IF;
  IF p_modcomven NOT IN ('Contado', 'Crédito') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'La modalidad debe ser Contado o Crédito';
  END IF;
  IF p_impven IS NULL OR p_impven <= 0 OR p_impven > 99999999.99
    OR p_impven <> pg_catalog.round(p_impven, 2) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'El importe debe ser positivo y tener hasta dos decimales';
  END IF;
  IF p_pagos IS NULL OR pg_catalog.jsonb_typeof(p_pagos) <> 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'Los pagos deben enviarse como una lista';
  END IF;
  IF (p_refcompven IS NULL AND p_feccompven IS NOT NULL)
    OR (p_refcompven IS NOT NULL AND (pg_catalog.btrim(p_refcompven) = '' OR p_feccompven IS NULL))
    OR (p_refcompven IS NOT NULL AND (pg_catalog.char_length(p_refcompven) > 200 OR p_refcompven ~ '[[:cntrl:]]')) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT616', MESSAGE = 'La referencia y fecha del comprobante externo deben informarse juntas';
  END IF;
  IF p_obsven IS NOT NULL AND (pg_catalog.char_length(p_obsven) > 2000 OR p_obsven ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'La observación de venta no tiene un formato válido';
  END IF;

  IF p_techo IS NULL THEN
    v_techo := NULL;
  ELSE
    IF pg_catalog.jsonb_typeof(p_techo) <> 'object'
      OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(p_techo) k WHERE k NOT IN ('decision', 'codtte')) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'Datos de techo inválidos';
    END IF;
    v_decision := pg_catalog.btrim(COALESCE(p_techo ->> 'decision', ''));
    IF v_decision NOT IN ('Por definir', 'Sin techo', 'Con techo') THEN
      RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'Decisión de techo inválida';
    END IF;
    IF v_decision = 'Con techo' THEN
      v_clave_text := p_techo ->> 'codtte';
      IF v_clave_text IS NULL OR v_clave_text !~ '^[1-9][0-9]*$' THEN
        RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'Con techo requiere codtte válido';
      END IF;
      v_id_completo := v_clave_text::numeric;
      IF v_id_completo > 9223372036854775807 THEN
        RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'Con techo requiere codtte válido';
      END IF;
      v_codtte := v_id_completo::bigint;
    ELSE
      IF p_techo ? 'codtte' THEN
        RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'codtte solo se admite para Con techo';
      END IF;
      v_codtte := NULL;
    END IF;
    v_techo := pg_catalog.jsonb_build_object('decision', v_decision, 'codtte', v_codtte::text);
  END IF;

  FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_pagos) LOOP
    IF pg_catalog.jsonb_typeof(v_item) <> 'object'
      OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(v_item) k
        WHERE k NOT IN ('monto', 'fecha', 'medioPago', 'referencia', 'rutaEvidencia', 'observacion', 'ingresoConfirmado', 'codusuConfirmador')) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'Datos de pago inválidos';
    END IF;
    IF pg_catalog.jsonb_typeof(v_item -> 'monto') <> 'number'
      OR COALESCE(v_item ->> 'monto', '') !~ '^[0-9]+([.][0-9]{1,2})?$' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'El monto del pago debe ser positivo y tener hasta dos decimales';
    END IF;
    v_pago_monto_completo := (v_item ->> 'monto')::numeric;
    IF v_pago_monto_completo <= 0 OR v_pago_monto_completo > 99999999.99 THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'El monto del pago debe ser positivo';
    END IF;
    v_pago_monto := v_pago_monto_completo::numeric(10,2);
    v_fecha_text := v_item ->> 'fecha';
    BEGIN
      v_fecha_pago := v_fecha_text::date;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'La fecha del pago es inválida';
    END;
    IF v_fecha_text IS NULL OR pg_catalog.to_char(v_fecha_pago, 'YYYY-MM-DD') <> v_fecha_text THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'La fecha del pago debe usar YYYY-MM-DD';
    END IF;
    v_medio := pg_catalog.btrim(COALESCE(v_item ->> 'medioPago', ''));
    IF v_medio NOT IN ('Efectivo', 'Transferencia', 'Depósito', 'Yape / Plin') THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'Medio de pago no admitido';
    END IF;
    v_referencia := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'referencia', '')), '');
    v_ruta := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'rutaEvidencia', '')), '');
    v_observacion_pago := NULLIF(pg_catalog.btrim(pg_catalog.regexp_replace(COALESCE(v_item ->> 'observacion', ''), '[[:space:]]+', ' ', 'g')), '');
    IF v_referencia IS NOT NULL AND (pg_catalog.char_length(v_referencia) > 200 OR v_referencia ~ '[[:cntrl:]]')
      OR v_ruta IS NOT NULL AND (pg_catalog.char_length(v_ruta) > 2048 OR v_ruta ~ '[[:cntrl:]]')
      OR v_observacion_pago IS NOT NULL AND pg_catalog.char_length(v_observacion_pago) > 2000 THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'Texto de pago inválido';
    END IF;
    IF v_item -> 'ingresoConfirmado' IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'Confirma el ingreso antes de registrar el pago';
    END IF;

    IF v_medio IN ('Transferencia', 'Depósito', 'Yape / Plin') THEN
      IF v_ruta IS NOT NULL AND v_ruta !~ ('^ventas/' || p_coduni::text || '/[^/]+$') THEN
        RAISE EXCEPTION USING ERRCODE = 'PT615', MESSAGE = 'La evidencia no corresponde a esta unidad';
      END IF;
      IF NOT v_es_gerencia THEN
        IF v_referencia IS NULL OR v_ruta IS NULL THEN
          RAISE EXCEPTION USING ERRCODE = 'PT615', MESSAGE = 'Transferencia, Depósito o Yape/Plin requiere referencia y evidencia de esta unidad';
        END IF;
      END IF;
      v_clave_text := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'codusuConfirmador', '')), '');
      IF v_clave_text IS NULL THEN
        IF v_es_gerencia THEN
          v_codusu_confirmador := v_autor;
        ELSE
          RAISE EXCEPTION USING ERRCODE = 'PT617', MESSAGE = 'El pago electrónico requiere un gerente confirmador';
        END IF;
      ELSE
        IF v_clave_text !~ '^[1-9][0-9]*$' THEN
          RAISE EXCEPTION USING ERRCODE = 'PT617', MESSAGE = 'Confirmador de pago inválido';
        END IF;
        v_id_completo := v_clave_text::numeric;
        IF v_id_completo > 9223372036854775807 THEN
          RAISE EXCEPTION USING ERRCODE = 'PT617', MESSAGE = 'Confirmador de pago inválido';
        END IF;
        v_codusu_confirmador := v_id_completo::bigint;
        PERFORM 1 FROM public.usuario u JOIN public.rol r ON r.codrol = u.codrol
        WHERE u.codusu = v_codusu_confirmador AND u.estusu AND r.estrol
          AND (r.nomrol = 'Gerente' OR (v_es_gerencia AND r.nomrol = 'Administradora'))
        FOR SHARE OF u, r;
        IF NOT FOUND THEN
          RAISE EXCEPTION USING ERRCODE = 'PT617', MESSAGE = 'El confirmador debe ser un gerente activo';
        END IF;
      END IF;
    ELSE
      IF v_referencia IS NOT NULL OR v_ruta IS NOT NULL OR COALESCE(v_item ->> 'codusuConfirmador', '') <> '' THEN
        RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'El efectivo no usa referencia bancaria ni voucher';
      END IF;
      IF NOT v_es_gerencia AND v_observacion_pago IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'PT609', MESSAGE = 'El efectivo requiere observación de recepción';
      END IF;
      v_codusu_confirmador := v_autor;
    END IF;
    v_total_pagos := v_total_pagos + v_pago_monto;
    v_orden := v_orden + 1;
    v_pago := pg_catalog.jsonb_build_object(
      'monto', v_pago_monto, 'fecha', v_fecha_text, 'medioPago', v_medio,
      'referencia', v_referencia, 'rutaEvidencia', v_ruta, 'observacion', v_observacion_pago,
      'ingresoConfirmado', true, 'codusuConfirmador', v_codusu_confirmador::text);
    v_pagos := v_pagos || pg_catalog.jsonb_build_array(v_pago);
  END LOOP;

  v_payload := pg_catalog.jsonb_build_object(
    'coduni', p_coduni::text, 'codcli', p_codcli::text, 'codusuResponsable', p_codusuresp::text,
    'codsedAtencion', p_codsedatencion::text, 'fechaVenta', p_fecven::text,
    'modalidad', p_modcomven, 'importe', p_impven, 'codsedEntregaPrevista', p_codsedentregaprevista::text,
    'pagos', v_pagos, 'techo', v_techo, 'comprobanteExterno', CASE WHEN p_refcompven IS NULL THEN NULL
      ELSE pg_catalog.jsonb_build_object('referencia', pg_catalog.btrim(p_refcompven), 'fecha', p_feccompven::text) END,
    'observacion', NULLIF(pg_catalog.btrim(COALESCE(p_obsven, '')), ''));

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('hu006-venta:' || p_idempotenciaven::text, 6));
  SELECT * INTO v_venta_existente FROM public.venta
  WHERE idempotenciaven = p_idempotenciaven FOR UPDATE;
  IF FOUND THEN
    IF v_venta_existente.codusu IS DISTINCT FROM v_autor
      OR v_venta_existente.payloadidempotenciaven IS DISTINCT FROM v_payload THEN
      RAISE EXCEPTION USING ERRCODE = 'PT611', MESSAGE = 'Idempotency-Key reutilizada con otra solicitud de venta';
    END IF;
    RETURN public.hu006_proyectar_venta(v_venta_existente.codven)
      || pg_catalog.jsonb_build_object('reutilizada', true);
  END IF;

  SELECT * INTO v_unidad FROM public.unidad WHERE coduni = p_coduni FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT601', MESSAGE = 'Unidad inexistente';
  END IF;
  IF pg_catalog.btrim(COALESCE(v_unidad.nummotuni, '')) = ''
    OR pg_catalog.btrim(COALESCE(v_unidad.chauni, '')) = '' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT603', MESSAGE = 'La unidad todavía no está identificada';
  END IF;
  IF v_unidad.estcomuni = 'Vendida'
    OR EXISTS (SELECT 1 FROM public.venta WHERE coduni = p_coduni AND estven <> 'Cancelada') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT604', MESSAGE = 'La unidad ya tiene una venta';
  END IF;

  SELECT * INTO v_separacion FROM public.separacion
  WHERE coduni = p_coduni AND estsep = 'Activa' FOR UPDATE;
  IF FOUND THEN
    IF v_separacion.codcli IS DISTINCT FROM p_codcli THEN
      RAISE EXCEPTION USING ERRCODE = 'PT605', MESSAGE = 'La unidad está separada para otro comprador';
    END IF;
    IF v_unidad.estcomuni <> 'Separada' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT604', MESSAGE = 'El estado comercial no coincide con la separación activa';
    END IF;
    v_codsep := v_separacion.codsep;
    IF v_techo IS NULL THEN
      v_decision := v_separacion.dectechosep;
      v_codtte := v_separacion.codttesep;
    ELSE
      v_decision := v_techo ->> 'decision';
      v_codtte := NULLIF(v_techo ->> 'codtte', '')::bigint;
    END IF;
    v_adelanto := CASE WHEN v_separacion.ingconfsep IS TRUE THEN v_separacion.monadesep ELSE 0 END;
  ELSE
    IF v_unidad.estcomuni <> 'Disponible' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT603', MESSAGE = 'La unidad no está disponible para la venta';
    END IF;
    IF v_techo IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'PT600', MESSAGE = 'La venta directa requiere una decisión de techo';
    END IF;
    v_decision := v_techo ->> 'decision';
    v_codtte := NULLIF(v_techo ->> 'codtte', '')::bigint;
  END IF;

  SELECT * INTO v_cliente FROM public.cliente WHERE codcli = p_codcli FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT601', MESSAGE = 'Comprador inexistente';
  END IF;
  IF NOT v_cliente.estcli THEN
    RAISE EXCEPTION USING ERRCODE = 'PT606', MESSAGE = 'Comprador inactivo';
  END IF;

  PERFORM 1 FROM public.usuario u JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.codusu = p_codusuresp AND u.estusu AND r.estrol
    AND r.nomrol IN ('Gerente', 'Administradora', 'Vendedor')
    AND pg_catalog.lower(u.corusu) <> 'integracion.facturas@epsa.internal' FOR SHARE OF u, r;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT607', MESSAGE = 'Responsable inexistente, inactivo o no autorizado';
  END IF;

  PERFORM 1 FROM public.sede s JOIN public.ubicacion u ON u.codubi = s.codubi
  WHERE s.codsed = p_codsedatencion AND s.estsed AND u.estubi AND u.tipubi = 'Sede'
  FOR SHARE OF s, u;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT608', MESSAGE = 'Sede de atención inexistente o inactiva';
  END IF;
  IF p_codsedentregaprevista IS NOT NULL THEN
    PERFORM 1 FROM public.sede s JOIN public.ubicacion u ON u.codubi = s.codubi
    WHERE s.codsed = p_codsedentregaprevista AND s.estsed AND u.estubi AND u.tipubi = 'Sede'
    FOR SHARE OF s, u;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PT608', MESSAGE = 'Sede prevista de entrega inexistente o inactiva';
    END IF;
  END IF;
  IF v_decision = 'Con techo' THEN
    PERFORM 1 FROM public.tipotecho WHERE codtte = v_codtte AND esttte IS TRUE FOR SHARE;
    IF NOT FOUND OR public.hu005_decision_de_techo(v_codtte) <> 'Con techo' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT610', MESSAGE = 'El tipo de techo no existe, está inactivo o no corresponde a Con techo';
    END IF;
  END IF;
  IF v_total_pagos + v_adelanto > p_impven THEN
    RAISE EXCEPTION USING ERRCODE = 'PT612', MESSAGE = 'Los pagos superan el importe pendiente de la venta';
  END IF;

  INSERT INTO public.venta(
    coduni, codcli, codusu, fecven, modcomven, obsven, estven,
    codsep, codusuresp, codsedatencion, codsedentregaprevista, impven,
    refcompven, feccompven, idempotenciaven, payloadidempotenciaven,
    dectechoven, codtteven, fecdectechoven, codusudectechoven
  ) VALUES (
    p_coduni, p_codcli, v_autor, p_fecven::timestamptz, p_modcomven,
    NULLIF(pg_catalog.btrim(COALESCE(p_obsven, '')), ''), 'Registrada',
    v_codsep, p_codusuresp, p_codsedatencion, p_codsedentregaprevista, p_impven,
    NULLIF(pg_catalog.btrim(COALESCE(p_refcompven, '')), ''), p_feccompven,
    p_idempotenciaven, v_payload, v_decision, v_codtte,
    CASE WHEN v_codsep IS NOT NULL AND (v_techo IS NULL OR (
      v_techo ->> 'decision' IS NOT DISTINCT FROM v_separacion.dectechosep
      AND NULLIF(v_techo ->> 'codtte', '') IS NOT DISTINCT FROM v_separacion.codttesep::text
    )) THEN v_separacion.fecdectechosep ELSE CURRENT_TIMESTAMP END,
    CASE WHEN v_codsep IS NOT NULL AND (v_techo IS NULL OR (
      v_techo ->> 'decision' IS NOT DISTINCT FROM v_separacion.dectechosep
      AND NULLIF(v_techo ->> 'codtte', '') IS NOT DISTINCT FROM v_separacion.codttesep::text
    )) THEN v_separacion.codusudectechosep ELSE v_autor END
  ) RETURNING * INTO v_venta;

  v_orden := 0;
  FOR v_pago IN SELECT value FROM pg_catalog.jsonb_array_elements(v_pagos) LOOP
    v_orden := v_orden + 1;
    INSERT INTO public.pagoventa(
      codven, nropagven, codusuautorpag, montopagven, fecpagven, metpagven,
      refpagven, rutavoucherven, obspagven, ingconfpag, codusuconfpag, fecconfpag
    ) VALUES (
      v_venta.codven, v_orden, v_autor, (v_pago ->> 'monto')::numeric(10,2),
      (v_pago ->> 'fecha')::date, v_pago ->> 'medioPago', v_pago ->> 'referencia',
      v_pago ->> 'rutaEvidencia', v_pago ->> 'observacion', true,
      (v_pago ->> 'codusuConfirmador')::bigint, CURRENT_TIMESTAMP
    );
  END LOOP;

  IF v_codsep IS NOT NULL THEN
    UPDATE public.separacion SET estsep = 'Convertida' WHERE codsep = v_codsep AND estsep = 'Activa';
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PT605', MESSAGE = 'La separación dejó de estar activa durante la venta';
    END IF;
  END IF;
  UPDATE public.unidad SET estcomuni = 'Vendida' WHERE coduni = p_coduni;

  RETURN public.hu006_proyectar_venta(v_venta.codven)
    || pg_catalog.jsonb_build_object('reutilizada', false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ux_crear_venta_http(
  p_coduni bigint, p_codcli bigint, p_codusuresp bigint, p_codsedatencion bigint,
  p_fecven date, p_modcomven text, p_adicionalacordado numeric, p_codsedentregaprevista bigint,
  p_pagos jsonb, p_techo jsonb, p_refcompven text, p_feccompven date,
  p_obsven text, p_idempotenciaven uuid, p_descuento numeric, p_motivodescuento text,
  p_codusuautorizadesc bigint, p_conftelefonicadesc boolean, p_codlea bigint,
  p_prebaseacordado numeric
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

  IF p_prebaseacordado IS NULL THEN
    RETURN public.hu006_crear_venta_http(
      p_coduni, p_codcli, p_codusuresp, p_codsedatencion, p_fecven, p_modcomven,
      p_adicionalacordado, p_codsedentregaprevista, p_pagos, p_techo, p_refcompven, p_feccompven,
      p_obsven, p_idempotenciaven, p_descuento, p_motivodescuento, p_codusuautorizadesc, p_conftelefonicadesc, p_codlea
    );
  END IF;

  v_resultado := public.hu006_crear_venta_http(
    p_coduni, p_codcli, p_codusuresp, p_codsedatencion, p_fecven, p_modcomven,
    p_adicionalacordado, p_codsedentregaprevista, '[]'::jsonb, p_techo, p_refcompven, p_feccompven,
    p_obsven, p_idempotenciaven, p_descuento, p_motivodescuento, p_codusuautorizadesc, p_conftelefonicadesc, p_codlea
  );

  v_reutilizada := COALESCE((v_resultado->>'reutilizada')::boolean, false);
  v_codven := (v_resultado->>'codven')::bigint;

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
        v_pagos_guardados := v_pagos_guardados || pg_catalog.jsonb_build_array(jsonb_build_object(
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
          payloadidempotenciaven = payloadidempotenciaven || jsonb_build_object(
            'precioBaseAcordado', v_prebase_final,
            'importeAntesDescuento', v_importe_antes,
            'importe', v_total,
            'pagos', v_pagos_guardados
          )
      WHERE codven = v_codven;
    END;

    v_resultado := public.hu006_proyectar_venta(v_codven) || jsonb_build_object(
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

REVOKE ALL ON FUNCTION public.ux_crear_venta_http(bigint,bigint,bigint,bigint,date,text,numeric,bigint,jsonb,jsonb,text,date,text,uuid,numeric,text,bigint,boolean,bigint,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_crear_venta_http(bigint,bigint,bigint,bigint,date,text,numeric,bigint,jsonb,jsonb,text,date,text,uuid,numeric,text,bigint,boolean,bigint,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.ux_buscar_compradores_venta()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_leads jsonb;
  v_clientes jsonb;
BEGIN
  SELECT u.codusu, r.nomrol INTO v_codusu, v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_codusu IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para consultar compradores' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(obj ORDER BY ord_fecha DESC, codlea_num DESC), '[]'::jsonb)
  INTO v_leads
  FROM (
    SELECT
      l.codlea AS codlea_num,
      COALESCE(l.fecreglea, now()) AS ord_fecha,
      jsonb_build_object(
        'tipo', 'lead',
        'codlead', l.codlea::text,
        'codcli', l.codcli::text,
        'nombre', l.nomlea,
        'celular', l.tellea,
        'correo', cl.corcli,
        'etapa', l.estlea,
        'modeloInteres', m.nommod,
        'codmod', l.codmod::text,
        'responsableCodusu', l.codusu::text,
        'cliente', CASE WHEN cl.codcli IS NOT NULL THEN jsonb_build_object(
          'codcli', cl.codcli::text,
          'nombres', cl.nomcli,
          'apellidoPaterno', cl.apepatcli,
          'apellidoMaterno', cl.apematcli,
          'codtdo', cl.codtdo::text,
          'numeroDocumento', cl.numdoccli,
          'celular', cl.telcli,
          'correo', cl.corcli,
          'direccion', cl.dircli
        ) ELSE NULL END
      ) AS obj
    FROM public.lead l
    LEFT JOIN public.modelo m ON m.codmod = l.codmod
    LEFT JOIN public.cliente cl ON cl.codcli = l.codcli
    WHERE COALESCE(l.estlea, '') NOT IN ('Descartado', 'Perdido')
      AND (v_rol IN ('Gerente', 'Administradora') OR l.codusu = v_codusu)
    ORDER BY COALESCE(l.fecreglea, now()) DESC, l.codlea DESC
    LIMIT 150
  ) t;

  SELECT COALESCE(jsonb_agg(obj ORDER BY codcli_num DESC), '[]'::jsonb)
  INTO v_clientes
  FROM (
    SELECT
      c.codcli AS codcli_num,
      jsonb_build_object(
        'tipo', 'cliente',
        'codcli', c.codcli::text,
        'nombres', c.nomcli,
        'apellidoPaterno', c.apepatcli,
        'apellidoMaterno', c.apematcli,
        'nombre', NULLIF(BTRIM(CONCAT_WS(' ', c.nomcli, c.apepatcli, c.apematcli)), ''),
        'codtdo', c.codtdo::text,
        'tipoDocumento', td.nomtdo,
        'numeroDocumento', c.numdoccli,
        'celular', c.telcli,
        'correo', c.corcli,
        'direccion', c.dircli
      ) AS obj
    FROM public.cliente c
    LEFT JOIN public.tipodocumento td ON td.codtdo = c.codtdo
    WHERE c.estcli = true
    ORDER BY c.codcli DESC
    LIMIT 150
  ) c2;

  RETURN jsonb_build_object('leads', v_leads, 'clientes', v_clientes);
END;
$$;

REVOKE ALL ON FUNCTION public.ux_buscar_compradores_venta() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_buscar_compradores_venta() TO authenticated;

CREATE OR REPLACE FUNCTION public.ux_completar_cliente_venta(
  p_codcli bigint,
  p_datos jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol text;
  v_d jsonb := COALESCE(p_datos, '{}'::jsonb);
  v_codtdo bigint;
  v_numdoc text;
  v_cor text;
  v_dir text;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para actualizar datos de cliente' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.cliente WHERE codcli = p_codcli) THEN
    RAISE EXCEPTION 'Cliente no encontrado' USING ERRCODE = 'PT404';
  END IF;

  IF v_d ? 'codtdo' THEN
    v_codtdo := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'codtdo', '')), '') IS NULL THEN NULL ELSE (v_d->>'codtdo')::bigint END;
    IF v_codtdo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tipodocumento WHERE codtdo = v_codtdo AND esttdo = true) THEN
      RAISE EXCEPTION 'Tipo de documento inválido' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET codtdo = v_codtdo WHERE codcli = p_codcli;
  END IF;

  IF v_d ? 'numeroDocumento' THEN
    v_numdoc := NULLIF(UPPER(BTRIM(COALESCE(v_d->>'numeroDocumento', ''))), '');
    IF v_numdoc IS NOT NULL AND char_length(v_numdoc) > 20 THEN
      RAISE EXCEPTION 'Número de documento admite hasta 20 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET numdoccli = v_numdoc WHERE codcli = p_codcli;
  END IF;

  IF v_d ? 'correo' THEN
    v_cor := NULLIF(BTRIM(COALESCE(v_d->>'correo', '')), '');
    IF v_cor IS NOT NULL AND char_length(v_cor) > 120 THEN
      RAISE EXCEPTION 'Correo admite hasta 120 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET corcli = v_cor WHERE codcli = p_codcli;
  END IF;

  IF v_d ? 'direccion' THEN
    v_dir := NULLIF(BTRIM(COALESCE(v_d->>'direccion', '')), '');
    IF v_dir IS NOT NULL AND char_length(v_dir) > 200 THEN
      RAISE EXCEPTION 'Dirección admite hasta 200 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET dircli = v_dir WHERE codcli = p_codcli;
  END IF;

  RETURN jsonb_build_object('codcli', p_codcli::text, 'actualizado', true);
END;
$$;

REVOKE ALL ON FUNCTION public.ux_completar_cliente_venta(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_completar_cliente_venta(bigint, jsonb) TO authenticated;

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
        'precioBase', COALESCE(u.preuni, m.premod),
        'precioTecho', u.pretechouni,
        'precio', CASE
          WHEN COALESCE(u.preuni, m.premod) IS NULL THEN NULL
          ELSE COALESCE(u.preuni, m.premod) + COALESCE(u.pretechouni, 0)
        END,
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
