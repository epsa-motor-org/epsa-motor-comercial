-- UX CRM: permitir actualizar modelo, color de moto, techo y color de techo en el lead
-- durante o después del seguimiento (Seguimiento, Leads y precarga en Ventas).

ALTER TABLE public.lead
  ADD COLUMN IF NOT EXISTS dectecholea varchar(20),
  ADD COLUMN IF NOT EXISTS codttelea bigint REFERENCES public.tipotecho(codtte),
  ADD COLUMN IF NOT EXISTS coltecholea varchar(80);

DO $chk_lead_techo$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.lead'::regclass
      AND conname = 'chk_lead_techo_preferencia'
  ) THEN
    ALTER TABLE public.lead
      ADD CONSTRAINT chk_lead_techo_preferencia CHECK (
        (dectecholea IS NULL AND codttelea IS NULL AND coltecholea IS NULL)
        OR (dectecholea IN ('Sin techo', 'Por definir') AND codttelea IS NULL AND coltecholea IS NULL)
        OR (dectecholea = 'Con techo')
      );
  END IF;
END;
$chk_lead_techo$;

CREATE INDEX IF NOT EXISTS idx_lead_codttelea
  ON public.lead(codttelea)
  WHERE codttelea IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ux_actualizar_interes_lead(
  p_codlea bigint,
  p_codmod bigint DEFAULT NULL,
  p_codcmo bigint DEFAULT NULL,
  p_color_por_definir boolean DEFAULT false,
  p_decision_techo text DEFAULT NULL,
  p_codtte bigint DEFAULT NULL,
  p_color_techo text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_lead public.lead%ROWTYPE;
  v_nommod text;
  v_codcmo bigint := NULL;
  v_collea text := NULL;
  v_nomcmo text := NULL;
  v_estado_color text := 'No registrado';
  v_dec text;
  v_codtte bigint := NULL;
  v_nomtte text := NULL;
  v_coltecho text := NULL;
BEGIN
  SELECT p.codusu, p.rol INTO v_codusu, v_rol FROM public.hu017_usuario_actual() AS p;
  IF v_codusu IS NULL OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    PERFORM public.hu017_error_http('PT731', 403, 'El perfil no está autorizado para actualizar preferencias');
  END IF;

  IF p_codlea IS NULL OR p_codlea <= 0
    OR (p_codmod IS NOT NULL AND p_codmod <= 0)
    OR (p_codcmo IS NOT NULL AND p_codcmo <= 0)
    OR (p_codtte IS NOT NULL AND p_codtte <= 0)
    OR (COALESCE(p_color_por_definir, false) IS TRUE AND p_codcmo IS NOT NULL) THEN
    PERFORM public.hu017_error_http('PT730', 400, 'Los datos de moto o techo de interés no son válidos');
  END IF;

  SELECT l.* INTO v_lead FROM public.lead AS l WHERE l.codlea = p_codlea FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public.hu017_error_http('PT732', 404, 'No se encontró el interesado solicitado');
  END IF;
  IF v_rol = 'Vendedor' AND v_lead.codusu IS DISTINCT FROM v_codusu THEN
    PERFORM public.hu017_error_http('PT731', 403, 'El vendedor solo puede actualizar los interesados que tiene asignados');
  END IF;

  -- 1. Validar modelo
  IF p_codmod IS NOT NULL THEN
    SELECT m.nommod INTO v_nommod
    FROM public.modelo AS m
    WHERE m.codmod = p_codmod
    FOR SHARE;
    IF NOT FOUND THEN
      PERFORM public.hu017_error_http('PT735', 422, 'El modelo seleccionado no existe');
    END IF;
  END IF;

  -- 2. Validar color de moto (respetando trigger hu017_validar_color_lead)
  IF p_codmod IS NULL THEN
    v_codcmo := NULL;
    v_collea := CASE WHEN COALESCE(p_color_por_definir, false) THEN 'Por definir' ELSE NULL END;
    v_estado_color := CASE WHEN v_collea = 'Por definir' THEN 'Por definir' ELSE 'No registrado' END;
  ELSIF COALESCE(p_color_por_definir, false) IS TRUE THEN
    v_codcmo := NULL;
    v_collea := 'Por definir';
    v_estado_color := 'Por definir';
  ELSIF p_codcmo IS NOT NULL THEN
    SELECT c.nomcmo INTO v_nomcmo
    FROM public.colormodelo AS c
    WHERE c.codcmo = p_codcmo AND c.codmod = p_codmod AND c.estcmo IS TRUE
    FOR SHARE;
    IF NOT FOUND THEN
      PERFORM public.hu017_error_http('PT735', 422, 'El color debe estar activo y pertenecer al modelo elegido');
    END IF;
    v_codcmo := p_codcmo;
    v_collea := NULL;
    v_estado_color := 'Catalogado';
  ELSIF p_codmod IS NOT DISTINCT FROM v_lead.codmod
    AND v_lead.codcmo IS NULL
    AND v_lead.collea IS NOT NULL
    AND v_lead.collea <> 'Por definir' THEN
    -- Si no cambió el modelo y tenía color histórico en texto, se conserva sin borrarlo
    v_codcmo := NULL;
    v_collea := v_lead.collea;
    v_estado_color := 'Historico';
  ELSE
    v_codcmo := NULL;
    v_collea := NULL;
    v_estado_color := 'No registrado';
  END IF;

  -- 3. Validar techo y color de techo
  v_dec := NULLIF(pg_catalog.btrim(COALESCE(p_decision_techo, '')), '');
  IF v_dec IS NULL THEN
    v_codtte := NULL;
    v_coltecho := NULL;
  ELSIF v_dec IN ('Sin techo', 'Por definir') THEN
    v_codtte := NULL;
    v_coltecho := NULL;
  ELSIF v_dec = 'Con techo' THEN
    IF p_codtte IS NOT NULL THEN
      SELECT tt.nomtte INTO v_nomtte
      FROM public.tipotecho AS tt
      WHERE tt.codtte = p_codtte
        AND tt.esttte IS TRUE
        AND pg_catalog.lower(pg_catalog.btrim(tt.nomtte)) <> 'sin techo'
      FOR SHARE;
      IF NOT FOUND THEN
        PERFORM public.hu017_error_http('PT735', 422, 'El tipo de techo elegido no está activo o no corresponde a Con techo');
      END IF;
      v_codtte := p_codtte;
    END IF;
    v_coltecho := NULLIF(
      pg_catalog.btrim(pg_catalog.regexp_replace(COALESCE(p_color_techo, ''), '[[:space:]]+', ' ', 'g')),
      ''
    );
    IF v_coltecho IS NOT NULL AND (pg_catalog.char_length(v_coltecho) > 80 OR v_coltecho ~ '[[:cntrl:]]') THEN
      PERFORM public.hu017_error_http('PT730', 400, 'El color de techo admite hasta 80 caracteres válidos');
    END IF;
  ELSE
    PERFORM public.hu017_error_http('PT730', 400, 'La decisión de techo debe ser Con techo, Sin techo o Por definir');
  END IF;

  UPDATE public.lead
  SET codmod = p_codmod,
      codcmo = v_codcmo,
      collea = v_collea,
      dectecholea = v_dec,
      codttelea = v_codtte,
      coltecholea = v_coltecho
  WHERE codlea = p_codlea;

  RETURN pg_catalog.jsonb_build_object(
    'codlea', p_codlea::text,
    'codmod', p_codmod::text,
    'nommod', v_nommod,
    'colorPreferencia', pg_catalog.jsonb_build_object(
      'estado', v_estado_color,
      'codcmo', v_codcmo::text,
      'nombre', COALESCE(v_nomcmo, v_collea)
    ),
    'techoPreferencia', CASE WHEN v_dec IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object(
      'decision', v_dec,
      'codtte', v_codtte::text,
      'nombre', v_nomtte,
      'color', v_coltecho
    ) END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ux_actualizar_interes_lead(bigint, bigint, bigint, boolean, text, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_actualizar_interes_lead(bigint, bigint, bigint, boolean, text, bigint, text) TO authenticated;

-- Actualizar trigger de historial de cambios del lead para incluir color catalogado, techo y color de techo
CREATE OR REPLACE FUNCTION public.hu015_lead_cambio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_usuario bigint := public.epsa_usuario_actual();
  v_campos text[] := ARRAY[]::text[];
  v_estado text;
  v_resumen text;
  v_codhle bigint;
BEGIN
  IF NEW.estlea IS DISTINCT FROM OLD.estlea THEN
    v_estado := public.hu015_etiqueta_estado(OLD.estlea) || ' → ' || public.hu015_etiqueta_estado(NEW.estlea);
    UPDATE public.historiallead SET estant = OLD.estlea, estnue = NEW.estlea
    WHERE codhle = (SELECT h.codhle FROM public.historiallead h
                    WHERE h.codlea = NEW.codlea AND h.fechle = now() AND h.codsle IS NOT NULL AND h.estnue IS NULL
                    ORDER BY h.codhle DESC LIMIT 1)
    RETURNING codhle INTO v_codhle;
    IF v_codhle IS NULL THEN
      INSERT INTO public.historiallead (codlea, codusu, tiphle, dethle, estant, estnue)
      VALUES (NEW.codlea, v_usuario, 'Cambio de estado', v_estado, OLD.estlea, NEW.estlea);
    END IF;
    v_resumen := 'Estado: ' || v_estado;
  END IF;

  IF NEW.nomlea IS DISTINCT FROM OLD.nomlea THEN v_campos := v_campos || 'nombre'::text; END IF;
  IF NEW.tellea IS DISTINCT FROM OLD.tellea THEN v_campos := v_campos || 'celular'::text; END IF;
  IF NEW.codmod IS DISTINCT FROM OLD.codmod THEN v_campos := v_campos || 'moto de interés'::text; END IF;
  IF NEW.collea IS DISTINCT FROM OLD.collea OR NEW.codcmo IS DISTINCT FROM OLD.codcmo THEN v_campos := v_campos || 'color'::text; END IF;
  IF NEW.dectecholea IS DISTINCT FROM OLD.dectecholea OR NEW.codttelea IS DISTINCT FROM OLD.codttelea THEN v_campos := v_campos || 'techo'::text; END IF;
  IF NEW.coltecholea IS DISTINCT FROM OLD.coltecholea THEN v_campos := v_campos || 'color de techo'::text; END IF;
  IF NEW.codsed IS DISTINCT FROM OLD.codsed THEN v_campos := v_campos || 'sede'::text; END IF;
  IF NEW.canlea IS DISTINCT FROM OLD.canlea THEN v_campos := v_campos || 'canal'::text; END IF;
  IF NEW.orilea IS DISTINCT FROM OLD.orilea THEN v_campos := v_campos || 'origen'::text; END IF;
  IF NEW.codcli IS DISTINCT FROM OLD.codcli THEN v_campos := v_campos || 'cliente'::text; END IF;
  IF NEW.obslea IS DISTINCT FROM OLD.obslea THEN v_campos := v_campos || 'observación'::text; END IF;
  IF cardinality(v_campos) > 0 THEN
    IF v_usuario IS NULL AND 'observación' = ANY (v_campos) THEN
      INSERT INTO public.historiallead (codlea, codusu, tiphle, dethle)
      VALUES (NEW.codlea, NULL, 'Nueva consulta web',
        left((string_to_array(NEW.obslea, E'\n'))[cardinality(string_to_array(NEW.obslea, E'\n'))], 500));
      v_resumen := concat_ws(' · ', v_resumen, 'Volvió a escribir desde la web');
    ELSE
      INSERT INTO public.historiallead (codlea, codusu, tiphle, dethle)
      VALUES (NEW.codlea, v_usuario, 'Datos actualizados', 'Cambió: ' || array_to_string(v_campos, ', '));
      v_resumen := concat_ws(' · ', v_resumen, 'Cambió: ' || array_to_string(v_campos, ', '));
    END IF;
  END IF;

  IF v_resumen IS NOT NULL THEN
    NEW.fecactlea := now();
    NEW.detactlea := left(v_resumen, 300);
    NEW.codusuact := v_usuario;
  END IF;
  RETURN NEW;
END;
$$;

-- Actualizar bitácora del lead para registrar cambios en modelo, color, techo y color de techo
CREATE OR REPLACE FUNCTION public.ux_trg_bitacora_lead()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cambios jsonb := '[]'::jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.ux_registrar_bitacora(
      COALESCE(NEW.codcrelea, NEW.codusu), 'Leads', 'Creó', 'lead', NEW.codlea::text, NULL,
      'Registró lead: ' || COALESCE(NEW.nomlea, 'Sin nombre') || COALESCE(' (' || NEW.tellea || ')', ''),
      jsonb_build_array(
        jsonb_build_object('campo', 'Etapa', 'antes', null, 'despues', COALESCE(NEW.estlea, 'Nuevo')),
        jsonb_build_object('campo', 'Canal', 'antes', null, 'despues', COALESCE(NEW.canlea, NEW.orilea, '—'))
      ),
      '/admin/leads',
      COALESCE(NEW.fecreglea, now())
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.estlea IS DISTINCT FROM NEW.estlea THEN
      v_cambios := v_cambios || jsonb_build_object('campo', 'Etapa', 'antes', COALESCE(OLD.estlea, '—'), 'despues', COALESCE(NEW.estlea, '—'));
    END IF;
    IF OLD.codusu IS DISTINCT FROM NEW.codusu THEN
      v_cambios := v_cambios || jsonb_build_object(
        'campo', 'Vendedor asignado',
        'antes', COALESCE((SELECT trim(concat_ws(' ', nomusu, apepatusu)) FROM public.usuario WHERE codusu = OLD.codusu), 'Sin asignar'),
        'despues', COALESCE((SELECT trim(concat_ws(' ', nomusu, apepatusu)) FROM public.usuario WHERE codusu = NEW.codusu), 'Sin asignar')
      );
    END IF;
    IF OLD.codmod IS DISTINCT FROM NEW.codmod THEN
      v_cambios := v_cambios || jsonb_build_object(
        'campo', 'Modelo de interés',
        'antes', COALESCE((SELECT nommod FROM public.modelo WHERE codmod = OLD.codmod), 'Sin modelo'),
        'despues', COALESCE((SELECT nommod FROM public.modelo WHERE codmod = NEW.codmod), 'Sin modelo')
      );
    END IF;
    IF OLD.codcmo IS DISTINCT FROM NEW.codcmo OR OLD.collea IS DISTINCT FROM NEW.collea THEN
      v_cambios := v_cambios || jsonb_build_object(
        'campo', 'Color de moto',
        'antes', COALESCE((SELECT nomcmo FROM public.colormodelo WHERE codcmo = OLD.codcmo), OLD.collea, 'Sin color'),
        'despues', COALESCE((SELECT nomcmo FROM public.colormodelo WHERE codcmo = NEW.codcmo), NEW.collea, 'Sin color')
      );
    END IF;
    IF OLD.dectecholea IS DISTINCT FROM NEW.dectecholea OR OLD.codttelea IS DISTINCT FROM NEW.codttelea THEN
      v_cambios := v_cambios || jsonb_build_object(
        'campo', 'Techo',
        'antes', COALESCE((SELECT nomtte FROM public.tipotecho WHERE codtte = OLD.codttelea), OLD.dectecholea, 'Sin definir'),
        'despues', COALESCE((SELECT nomtte FROM public.tipotecho WHERE codtte = NEW.codttelea), NEW.dectecholea, 'Sin definir')
      );
    END IF;
    IF OLD.coltecholea IS DISTINCT FROM NEW.coltecholea THEN
      v_cambios := v_cambios || jsonb_build_object(
        'campo', 'Color de techo',
        'antes', COALESCE(OLD.coltecholea, '—'),
        'despues', COALESCE(NEW.coltecholea, '—')
      );
    END IF;
    IF OLD.fecprolea IS DISTINCT FROM NEW.fecprolea THEN
      v_cambios := v_cambios || jsonb_build_object('campo', 'Próximo contacto', 'antes', COALESCE(OLD.fecprolea::text, '—'), 'despues', COALESCE(NEW.fecprolea::text, '—'));
    END IF;
    IF OLD.obslea IS DISTINCT FROM NEW.obslea THEN
      v_cambios := v_cambios || jsonb_build_object('campo', 'Observación', 'antes', COALESCE(OLD.obslea, '—'), 'despues', COALESCE(NEW.obslea, '—'));
    END IF;
    IF jsonb_array_length(v_cambios) > 0 THEN
      PERFORM public.ux_registrar_bitacora(
        COALESCE(NEW.codusuact, NULL), 'Leads',
        CASE WHEN OLD.estlea IS DISTINCT FROM NEW.estlea THEN 'Cambió estado' ELSE 'Modificó' END,
        'lead', NEW.codlea::text, NULL,
        'Actualizó lead «' || COALESCE(NEW.nomlea, '#' || NEW.codlea::text) || '» (' || (
          SELECT string_agg(x->>'campo', ', ') FROM jsonb_array_elements(v_cambios) x
        ) || ')',
        v_cambios,
        '/admin/leads'
      );
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

-- Incluir techoPreferencia en hu015_listar_leads y seguimiento_listar
CREATE OR REPLACE FUNCTION public.hu015_listar_leads(p_limite integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_resultado jsonb;
BEGIN
  SELECT u.codusu, r.nomrol INTO v_codusu, v_rol
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu IS TRUE AND r.estrol IS TRUE
  FOR SHARE OF u, r;
  IF NOT FOUND OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Perfil no autorizado para consultar leads';
  END IF;
  IF p_limite IS NULL OR p_limite NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset < 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT400', MESSAGE = 'Paginación inválida';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(q.item ORDER BY q.fecreglea DESC, q.codlea DESC), '[]'::jsonb)
  INTO v_resultado
  FROM (
    SELECT l.codlea, l.fecreglea,
      pg_catalog.jsonb_build_object(
        'codlea', l.codlea::text,
        'nomlea', l.nomlea,
        'tellea', l.tellea,
        'codmod', l.codmod::text,
        'nommod', m.nommod,
        'collea', COALESCE(cm.nomcmo, l.collea),
        'colorPreferencia', pg_catalog.jsonb_build_object(
          'estado', CASE WHEN l.codcmo IS NOT NULL THEN 'Catalogado'
            WHEN l.collea = 'Por definir' THEN 'Por definir'
            WHEN l.collea IS NOT NULL THEN 'Historico' ELSE 'No registrado' END,
          'codcmo', l.codcmo::text,
          'nombre', COALESCE(cm.nomcmo, l.collea)
        ),
        'techoPreferencia', CASE WHEN l.dectecholea IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object(
          'decision', l.dectecholea,
          'codtte', l.codttelea::text,
          'nombre', tt.nomtte,
          'color', l.coltecholea
        ) END,
        'canlea', l.canlea,
        'orilea', l.orilea,
        'codcwa', l.codcwa::text,
        'receptorWhatsapp', cw.numcwa,
        'codsed', l.codsed::text,
        'nomsed', ubi.nomubi,
        'estlea', l.estlea,
        'versionEtapa', l.versionetlea,
        'obslea', l.obslea,
        'fecreglea', l.fecreglea,
        'codusu', l.codusu::text,
        'responsable', CASE WHEN u.codusu IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object(
          'codusu', u.codusu::text, 'nomusu', u.nomusu, 'apepatusu', u.apepatusu,
          'apematusu', u.apematusu, 'rol', r.nomrol
        ) END,
        'proximoContacto', CASE WHEN l.estlea IN ('Nuevo', 'Contactado', 'En seguimiento')
          THEN pg_catalog.to_char(l.fecprolea, 'YYYY-MM-DD') ELSE NULL END,
        'versionProximoContacto', l.versionprolea
      ) AS item
    FROM public.lead AS l
    LEFT JOIN public.modelo AS m ON m.codmod = l.codmod
    LEFT JOIN public.colormodelo AS cm ON cm.codcmo = l.codcmo
    LEFT JOIN public.tipotecho AS tt ON tt.codtte = l.codttelea
    LEFT JOIN public.canalwhatsapp AS cw ON cw.codcwa = l.codcwa
    LEFT JOIN public.sede AS s ON s.codsed = l.codsed
    LEFT JOIN public.ubicacion AS ubi ON ubi.codubi = s.codubi
    LEFT JOIN public.usuario AS u ON u.codusu = l.codusu
    LEFT JOIN public.rol AS r ON r.codrol = u.codrol
    WHERE v_rol IN ('Gerente', 'Administradora') OR l.codusu = v_codusu
    ORDER BY l.fecreglea DESC, l.codlea DESC
    LIMIT p_limite OFFSET p_offset
  ) AS q;
  RETURN v_resultado;
END;
$$;

CREATE OR REPLACE FUNCTION public.seguimiento_listar()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_resultado jsonb;
BEGIN
  SELECT u.codusu, r.nomrol INTO v_codusu, v_rol
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu IS TRUE AND r.estrol IS TRUE;
  IF NOT FOUND OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Tu perfil no puede ver el seguimiento.';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(x.item ORDER BY x.orden DESC, x.codlea DESC), '[]'::jsonb)
  INTO v_resultado
  FROM (
    SELECT l.codlea,
      COALESCE(ult.fecinisle, l.fecreglea) AS orden,
      pg_catalog.jsonb_build_object(
        'codlea', l.codlea::text,
        'nomlea', l.nomlea,
        'tellea', l.tellea,
        'codmod', l.codmod::text,
        'nommod', m.nommod,
        'collea', COALESCE(cm.nomcmo, l.collea),
        'colorPreferencia', pg_catalog.jsonb_build_object(
          'estado', CASE WHEN l.codcmo IS NOT NULL THEN 'Catalogado'
            WHEN l.collea = 'Por definir' THEN 'Por definir'
            WHEN l.collea IS NOT NULL THEN 'Historico' ELSE 'No registrado' END,
          'codcmo', l.codcmo::text,
          'nombre', COALESCE(cm.nomcmo, l.collea)
        ),
        'techoPreferencia', CASE WHEN l.dectecholea IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object(
          'decision', l.dectecholea,
          'codtte', l.codttelea::text,
          'nombre', tt.nomtte,
          'color', l.coltecholea
        ) END,
        'canlea', l.canlea,
        'orilea', l.orilea,
        'tipreglea', l.tipreglea,
        'nomsed', ubi.nomubi,
        'estlea', l.estlea,
        'versionEtapa', l.versionetlea,
        'obslea', l.obslea,
        'fecreglea', l.fecreglea,
        'codusu', l.codusu::text,
        'responsable', CASE WHEN u.codusu IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object(
          'codusu', u.codusu::text,
          'nombre', pg_catalog.btrim(pg_catalog.concat_ws(' ', u.nomusu, u.apepatusu, u.apematusu))
        ) END,
        'proximo', CASE WHEN l.estlea IN ('Nuevo', 'Contactado', 'En seguimiento')
          THEN pg_catalog.to_char(l.fecprolea, 'YYYY-MM-DD') ELSE NULL END,
        'proximoContacto', CASE WHEN l.estlea IN ('Nuevo', 'Contactado', 'En seguimiento')
          THEN pg_catalog.to_char(l.fecprolea, 'YYYY-MM-DD') ELSE NULL END,
        'versionProximoContacto', l.versionprolea,
        'historial', COALESCE((
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'codsle', h.codsle::text,
            'fecha', h.fecinisle,
            'tipo', h.tipsle,
            'detalle', h.dessle,
            'proximo', h.fecprosle,
            'usuario', pg_catalog.btrim(pg_catalog.concat_ws(' ', us.nomusu, us.apepatusu, us.apematusu))
          ) ORDER BY h.fecinisle DESC, h.codsle DESC)
          FROM (
            SELECT * FROM public.seguimientolead AS s
            WHERE s.codlea = l.codlea
            ORDER BY s.fecinisle DESC, s.codsle DESC
            LIMIT 30
          ) AS h
          LEFT JOIN public.usuario AS us ON us.codusu = h.codusu
        ), '[]'::jsonb),
        'historialProximoContacto', COALESCE((
          SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'fechaAnterior', CASE WHEN hp.fecant IS NULL THEN NULL ELSE pg_catalog.to_char(hp.fecant, 'YYYY-MM-DD') END,
            'fechaNueva', CASE WHEN hp.fecnue IS NULL THEN NULL ELSE pg_catalog.to_char(hp.fecnue, 'YYYY-MM-DD') END,
            'tipo', hp.tiphpc,
            'actor', hp.codusu::text,
            'fechaRegistro', hp.fechpc
          ) ORDER BY hp.fechpc DESC, hp.codhpc DESC)
          FROM public.historialproximocontacto AS hp
          WHERE hp.codlea = l.codlea
        ), '[]'::jsonb)
      ) AS item
    FROM public.lead AS l
    LEFT JOIN public.modelo AS m ON m.codmod = l.codmod
    LEFT JOIN public.colormodelo AS cm ON cm.codcmo = l.codcmo
    LEFT JOIN public.tipotecho AS tt ON tt.codtte = l.codttelea
    LEFT JOIN public.sede AS se ON se.codsed = l.codsed
    LEFT JOIN public.ubicacion AS ubi ON ubi.codubi = se.codubi
    LEFT JOIN public.usuario AS u ON u.codusu = l.codusu
    LEFT JOIN LATERAL (
      SELECT s.fecinisle FROM public.seguimientolead AS s
      WHERE s.codlea = l.codlea ORDER BY s.fecinisle DESC, s.codsle DESC LIMIT 1
    ) AS ult ON true
    WHERE v_rol IN ('Gerente', 'Administradora') OR l.codusu = v_codusu
    ORDER BY COALESCE(ult.fecinisle, l.fecreglea) DESC, l.codlea DESC
    LIMIT 500
  ) AS x;
  RETURN v_resultado;
END;
$$;

NOTIFY pgrst, 'reload schema';
