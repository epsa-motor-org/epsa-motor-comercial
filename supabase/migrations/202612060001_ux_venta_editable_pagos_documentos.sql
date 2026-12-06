-- Edición de venta pendiente antes de entrega, registro de pagos posteriores con voucher y bóveda de Documentos por unidad (aditiva)

-- 1. Trigger de evidencia en pagoventa: validar en Storage solo cuando se adjunta rutavoucherven (incluye Yape / Plin y permite pagos gerenciales sin voucher obligatorio)
CREATE OR REPLACE FUNCTION public.hu006_verificar_evidencia_pago_venta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_coduni bigint;
BEGIN
  IF NEW.metpagven IN ('Transferencia', 'Depósito', 'Yape / Plin')
     AND NEW.rutavoucherven IS NOT NULL THEN
    SELECT COALESCE(v.hu022_codunivigente, v.coduni) INTO v_coduni
    FROM public.venta v WHERE v.codven = NEW.codven;
    IF NOT FOUND OR NOT EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'ventas-evidencia'
        AND o.name = NEW.rutavoucherven
        AND o.name LIKE 'ventas/' || v_coduni::text || '/%'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT615', MESSAGE = 'La evidencia adjunta no existe o no corresponde a la unidad';
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

-- 2. RPC para registrar un pago posterior (regularización / abono) sobre una venta vigente
CREATE OR REPLACE FUNCTION public.ux_agregar_pago_venta(
  p_codven bigint,
  p_pago jsonb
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
  v_d jsonb := COALESCE(p_pago, '{}'::jsonb);
  v_monto numeric(10,2);
  v_fecha date;
  v_medio text;
  v_ref text;
  v_ruta text;
  v_obs text;
  v_conf bigint;
  v_adelanto numeric(10,2) := 0;
  v_pagos_prev numeric(10,2) := 0;
  v_nro integer;
  v_coduni_vig bigint;
BEGIN
  SELECT u.codusu, r.nomrol INTO v_codusu, v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_codusu IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION 'Sin permisos para registrar pagos' USING ERRCODE = '42501';
  END IF;
  v_es_gerencia := v_rol IN ('Gerente', 'Administradora');

  SELECT * INTO v_venta FROM public.venta WHERE codven = p_codven FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venta no encontrada' USING ERRCODE = 'PT404';
  END IF;
  IF COALESCE(v_venta.estven, 'Registrada') <> 'Registrada' THEN
    RAISE EXCEPTION 'Solo se pueden registrar pagos en ventas vigentes' USING ERRCODE = 'PT623';
  END IF;

  IF NOT v_es_gerencia AND v_venta.codusuresp IS DISTINCT FROM v_codusu AND v_venta.codusu IS DISTINCT FROM v_codusu THEN
    RAISE EXCEPTION 'Solo el responsable de la venta, Gerente o Administradora puede registrar pagos' USING ERRCODE = '42501';
  END IF;

  v_monto := ROUND((v_d->>'monto')::numeric, 2)::numeric(10,2);
  IF v_monto IS NULL OR v_monto <= 0 OR v_monto > 99999999.99 THEN
    RAISE EXCEPTION 'El monto del pago debe ser positivo' USING ERRCODE = 'PT609';
  END IF;

  v_fecha := (v_d->>'fecha')::date;
  IF v_fecha IS NULL THEN
    RAISE EXCEPTION 'La fecha del pago es obligatoria' USING ERRCODE = 'PT609';
  END IF;

  v_medio := pg_catalog.btrim(COALESCE(v_d->>'medioPago', ''));
  IF v_medio NOT IN ('Efectivo', 'Transferencia', 'Depósito', 'Yape / Plin') THEN
    RAISE EXCEPTION 'Medio de pago no admitido' USING ERRCODE = 'PT609';
  END IF;

  v_ref := NULLIF(pg_catalog.btrim(COALESCE(v_d->>'referencia', '')), '');
  v_ruta := NULLIF(pg_catalog.btrim(COALESCE(v_d->>'rutaEvidencia', '')), '');
  v_obs := NULLIF(pg_catalog.btrim(pg_catalog.regexp_replace(COALESCE(v_d->>'observacion', ''), '[[:space:]]+', ' ', 'g')), '');
  v_coduni_vig := COALESCE(v_venta.hu022_codunivigente, v_venta.coduni);

  IF v_medio = 'Efectivo' THEN
    v_ref := NULL;
    v_ruta := NULL;
    v_conf := v_codusu;
  ELSE
    IF v_ruta IS NOT NULL AND v_ruta !~ ('^ventas/' || v_coduni_vig::text || '/[^/]+$') THEN
      RAISE EXCEPTION 'La evidencia no corresponde a esta unidad' USING ERRCODE = 'PT615';
    END IF;
    v_conf := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(v_d->>'codusuConfirmador', '')), '')::bigint, v_codusu);
  END IF;

  IF v_venta.codsep IS NOT NULL THEN
    SELECT CASE WHEN s.ingconfsep IS TRUE THEN COALESCE(s.monadesep, 0) ELSE 0 END
    INTO v_adelanto
    FROM public.separacion s WHERE s.codsep = v_venta.codsep;
  END IF;

  SELECT COALESCE(SUM(p.montopagven), 0), COALESCE(MAX(p.nropagven), 0)
  INTO v_pagos_prev, v_nro
  FROM public.pagoventa p WHERE p.codven = p_codven;

  IF v_adelanto + v_pagos_prev + v_monto > COALESCE(v_venta.impven, 0) THEN
    RAISE EXCEPTION 'El pago supera el saldo pendiente de la venta' USING ERRCODE = 'PT612';
  END IF;

  INSERT INTO public.pagoventa(
    codven, nropagven, codusuautorpag, montopagven, fecpagven, metpagven,
    refpagven, rutavoucherven, obspagven, ingconfpag, codusuconfpag, fecconfpag
  ) VALUES (
    p_codven, v_nro + 1, v_codusu, v_monto, v_fecha, v_medio,
    v_ref, v_ruta, v_obs, true, v_conf, CURRENT_TIMESTAMP
  );

  RETURN public.hu006_proyectar_venta(p_codven);
END;
$function$;

REVOKE ALL ON FUNCTION public.ux_agregar_pago_venta(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_agregar_pago_venta(bigint, jsonb) TO authenticated;

-- 3. RPC para editar una venta vigente antes de la entrega (precios, techo, descuento, modalidad, fecha, sede y acuerdo de entrega)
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
      v_adicional := 0;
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

-- 4. Bóveda de Documentos por unidad/venta (contratos, comprobantes de pago, boletas, tarjeta/placa, actas)
CREATE TABLE IF NOT EXISTS public.documentounidad (
  coddocuni bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  coduni bigint NOT NULL REFERENCES public.unidad(coduni) ON DELETE CASCADE,
  codven bigint REFERENCES public.venta(codven) ON DELETE SET NULL,
  tipodoc text NOT NULL CHECK (tipodoc IN (
    'Comprobante de pago',
    'Boleta / Factura',
    'Contrato',
    'Tarjeta / Placa',
    'Acta de entrega',
    'Documento cliente',
    'Otro'
  )),
  titulo varchar(160) NOT NULL,
  nota varchar(300),
  rutastorage text NOT NULL,
  nombrearchivo varchar(200) NOT NULL,
  mimetype varchar(80) NOT NULL,
  tamano integer NOT NULL DEFAULT 0 CHECK (tamano >= 0),
  codusu bigint REFERENCES public.usuario(codusu) ON DELETE SET NULL,
  fecregdoc timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documentounidad_coduni
  ON public.documentounidad(coduni, fecregdoc DESC, coddocuni DESC);

ALTER TABLE public.documentounidad ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.documentounidad TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.documentounidad_coddocuni_seq TO authenticated;

DROP POLICY IF EXISTS documentounidad_select_panel ON public.documentounidad;
CREATE POLICY documentounidad_select_panel ON public.documentounidad
  FOR SELECT TO authenticated
  USING (COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor'));

DROP POLICY IF EXISTS documentounidad_insert_panel ON public.documentounidad;
CREATE POLICY documentounidad_insert_panel ON public.documentounidad
  FOR INSERT TO authenticated
  WITH CHECK (COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor'));

DROP POLICY IF EXISTS documentounidad_delete_panel ON public.documentounidad;
CREATE POLICY documentounidad_delete_panel ON public.documentounidad
  FOR DELETE TO authenticated
  USING (COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor'));

-- Bucket privado de Storage para documentos del expediente (PDF, JPG, PNG, WebP hasta 10 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'documentos-unidad',
  'documentos-unidad',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS documentos_unidad_select_panel ON storage.objects;
CREATE POLICY documentos_unidad_select_panel ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documentos-unidad'
    AND COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor')
  );

DROP POLICY IF EXISTS documentos_unidad_insert_panel ON storage.objects;
CREATE POLICY documentos_unidad_insert_panel ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documentos-unidad'
    AND COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor')
  );

DROP POLICY IF EXISTS documentos_unidad_delete_panel ON storage.objects;
CREATE POLICY documentos_unidad_delete_panel ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'documentos-unidad'
    AND COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor')
  );
