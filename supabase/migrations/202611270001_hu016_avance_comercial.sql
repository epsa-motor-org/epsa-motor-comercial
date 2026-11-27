BEGIN;

-- HU-016: canonicaliza el registro y la consulta de avances comerciales.
-- Conserva el contrato usado por el panel del Sprint 2.
CREATE OR REPLACE FUNCTION public.seguimiento_listar()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_resultado jsonb;
BEGIN
  SELECT u.codusu, r.nomrol INTO v_codusu, v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu AND r.estrol;

  IF NOT FOUND OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Tu perfil no puede ver el seguimiento.';
  END IF;

  SELECT coalesce(jsonb_agg(x.item ORDER BY x.orden DESC, x.codlea DESC), '[]'::jsonb)
    INTO v_resultado
  FROM (
    SELECT l.codlea,
      coalesce(ult.fecinisle, l.fecreglea) AS orden,
      jsonb_build_object(
        'codlea', l.codlea::text,
        'nomlea', l.nomlea,
        'tellea', l.tellea,
        'codmod', l.codmod::text,
        'nommod', m.nommod,
        'collea', l.collea,
        'canlea', l.canlea,
        'orilea', l.orilea,
        'tipreglea', l.tipreglea,
        'nomsed', ubi.nomubi,
        'estlea', l.estlea,
        'obslea', l.obslea,
        'fecreglea', l.fecreglea,
        'codusu', l.codusu::text,
        'responsable', CASE WHEN u.codusu IS NULL THEN NULL ELSE jsonb_build_object(
          'codusu', u.codusu::text,
          'nombre', btrim(u.nomusu || ' ' || coalesce(u.apepatusu, ''))
        ) END,
        'proximo', ult.fecprosle,
        'historial', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'codsle', h.codsle::text,
            'fecha', h.fecinisle,
            'tipo', h.tipsle,
            'detalle', h.dessle,
            'proximo', h.fecprosle,
            'usuario', btrim(coalesce(us.nomusu, '') || ' ' || coalesce(us.apepatusu, ''))
          ) ORDER BY h.fecinisle DESC, h.codsle DESC)
          FROM (
            SELECT * FROM public.seguimientolead s
            WHERE s.codlea = l.codlea
            ORDER BY s.fecinisle DESC, s.codsle DESC
            LIMIT 30
          ) h
          LEFT JOIN public.usuario us ON us.codusu = h.codusu
        ), '[]'::jsonb)
      ) AS item
    FROM public.lead l
    LEFT JOIN public.modelo m ON m.codmod = l.codmod
    LEFT JOIN public.sede se ON se.codsed = l.codsed
    LEFT JOIN public.ubicacion ubi ON ubi.codubi = se.codubi
    LEFT JOIN public.usuario u ON u.codusu = l.codusu
    LEFT JOIN LATERAL (
      SELECT s.fecinisle, s.fecprosle
      FROM public.seguimientolead s
      WHERE s.codlea = l.codlea
      ORDER BY s.fecinisle DESC, s.codsle DESC
      LIMIT 1
    ) ult ON true
    WHERE v_rol IN ('Gerente', 'Administradora') OR l.codusu = v_codusu
    ORDER BY coalesce(ult.fecinisle, l.fecreglea) DESC, l.codlea DESC
    LIMIT 500
  ) x;

  RETURN v_resultado;
END;
$$;

CREATE OR REPLACE FUNCTION public.seguimiento_registrar(
  p_codlea bigint,
  p_tipo text,
  p_detalle text,
  p_estado text DEFAULT NULL,
  p_proximo timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_lead public.lead%ROWTYPE;
  v_tipo text;
  v_detalle text;
  v_estado text;
  v_cerrado boolean;
  v_codsle bigint;
  v_hoy timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima';
BEGIN
  SELECT u.codusu, r.nomrol INTO v_codusu, v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu AND r.estrol
  FOR SHARE OF u, r;

  IF NOT FOUND OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Tu perfil no puede registrar seguimientos.';
  END IF;

  v_tipo := btrim(coalesce(p_tipo, ''));
  IF v_tipo NOT IN ('Llamada', 'WhatsApp', 'Visita', 'Cotización enviada', 'Prueba de manejo', 'Correo', 'Nota', 'Venta') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Elige el tipo de contacto.';
  END IF;

  v_detalle := btrim(regexp_replace(coalesce(p_detalle, ''), '[[:space:]]+', ' ', 'g'));
  IF char_length(v_detalle) < 5 OR char_length(v_detalle) > 1000 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Cuenta brevemente qué pasó (entre 5 y 1000 caracteres).';
  END IF;

  IF p_estado IS NOT NULL AND p_estado NOT IN ('Contactado', 'En seguimiento', 'Convertido', 'Cerrado') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Elige un estado válido.';
  END IF;

  SELECT * INTO v_lead
  FROM public.lead
  WHERE codlea = p_codlea
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PT404', MESSAGE = 'Ese interesado ya no existe.';
  END IF;

  IF v_rol = 'Vendedor' AND v_lead.codusu IS DISTINCT FROM v_codusu THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Este interesado ya no está a tu cargo. Actualiza la lista.';
  END IF;

  -- Mantiene el comportamiento existente: Venta cierra como Convertido; el primer contacto cambia Nuevo a Contactado.
  v_estado := coalesce(p_estado,
    CASE WHEN v_tipo = 'Venta' THEN 'Convertido'
         WHEN v_lead.estlea = 'Nuevo' THEN 'Contactado'
         ELSE v_lead.estlea END);

  IF v_tipo = 'Venta' AND v_estado <> 'Convertido' THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Una venta deja al interesado como «Venta concretada».';
  END IF;

  v_cerrado := v_estado IN ('Convertido', 'Cerrado');
  IF p_proximo IS NOT NULL THEN
    IF v_cerrado THEN
      RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Si el interesado queda cerrado no hace falta otro contacto: deja la fecha vacía.';
    END IF;
    IF NOT isfinite(p_proximo) OR p_proximo < v_hoy OR p_proximo > now() + interval '1 year' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'El próximo contacto debe ser desde hoy y dentro del próximo año.';
    END IF;
  END IF;

  UPDATE public.lead SET estlea = v_estado WHERE codlea = p_codlea;
  INSERT INTO public.seguimientolead(codlea, codusu, fecinisle, horsle, tipsle, dessle, fecprosle)
  VALUES (p_codlea, v_codusu, now(), (now() AT TIME ZONE 'America/Lima')::time, v_tipo, v_detalle, p_proximo)
  RETURNING codsle INTO v_codsle;

  RETURN jsonb_build_object(
    'codlea', p_codlea::text,
    'estlea', v_estado,
    'codsle', v_codsle::text,
    'proximo', p_proximo
  );
END;
$$;

-- Seguimiento solo se invoca desde sesiones autenticadas. PUBLIC y anon no ejecutan estas RPC.
REVOKE EXECUTE ON FUNCTION public.seguimiento_listar() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.seguimiento_listar() FROM anon;
GRANT EXECUTE ON FUNCTION public.seguimiento_listar() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.seguimiento_registrar(bigint, text, text, text, timestamptz) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.seguimiento_registrar(bigint, text, text, text, timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.seguimiento_registrar(bigint, text, text, text, timestamptz) TO authenticated;

-- Estas dos RPC ya pertenecen a HU-003/HU-001 y pueden estar ausentes en bases limpias
-- porque su definición histórica vive en el SQL manual de Sprint 2. Si existen, limita su ACL.
DO $$
BEGIN
  IF pg_catalog.to_regprocedure('public.hu003_ubicacion_inicial(bigint,bigint,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.hu003_ubicacion_inicial(bigint,bigint,text) FROM PUBLIC';
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.hu003_ubicacion_inicial(bigint,bigint,text) FROM anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.hu003_ubicacion_inicial(bigint,bigint,text) TO authenticated';
  END IF;

  IF pg_catalog.to_regprocedure('public.hu001_series_unidades()') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.hu001_series_unidades() FROM PUBLIC';
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.hu001_series_unidades() FROM anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.hu001_series_unidades() TO authenticated';
  END IF;
END;
$$;

COMMIT;
