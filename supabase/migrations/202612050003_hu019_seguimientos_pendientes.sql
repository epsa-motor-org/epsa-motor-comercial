BEGIN;

-- Bandeja compacta de pendientes para HU-019. Las fechas y su clasificación
-- provienen exclusivamente de lead.fecprolea/versionprolea.
CREATE OR REPLACE FUNCTION public.hu019_seguimientos_pendientes(
  p_codusu_responsable bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_codusu bigint;
  v_rol text;
  v_hoy date := (pg_catalog.clock_timestamp() AT TIME ZONE 'America/Lima')::date;
  v_resultado jsonb;
BEGIN
  SELECT u.codusu, r.nomrol
  INTO v_codusu, v_rol
  FROM public.usuario AS u
  JOIN public.rol AS r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid()
    AND u.estusu IS TRUE
    AND r.estrol IS TRUE;

  IF NOT FOUND OR v_rol NOT IN ('Gerente', 'Administradora', 'Vendedor') THEN
    PERFORM public.hu017_error_http('PT751', 403, 'El perfil no está autorizado para consultar seguimientos pendientes');
  END IF;

  IF p_codusu_responsable IS NOT NULL AND p_codusu_responsable <= 0 THEN
    PERFORM public.hu017_error_http('PT750', 400, 'El responsable indicado no es válido');
  END IF;

  IF v_rol = 'Vendedor' THEN
    IF p_codusu_responsable IS NOT NULL AND p_codusu_responsable <> v_codusu THEN
      PERFORM public.hu017_error_http('PT751', 403, 'El vendedor solo puede consultar sus seguimientos pendientes');
    END IF;
  ELSIF p_codusu_responsable IS NOT NULL THEN
    PERFORM 1
    FROM public.usuario AS responsable
    JOIN public.rol AS rol_responsable ON rol_responsable.codrol = responsable.codrol
    WHERE responsable.codusu = p_codusu_responsable
      AND responsable.estusu IS TRUE
      AND rol_responsable.estrol IS TRUE
      AND rol_responsable.nomrol IN ('Gerente', 'Administradora', 'Vendedor');

    IF NOT FOUND THEN
      PERFORM public.hu017_error_http('PT750', 400, 'El responsable indicado no existe o no está activo');
    END IF;
  END IF;

  WITH candidatos AS (
    SELECT
      l.codlea,
      l.nomlea,
      l.tellea,
      l.estlea,
      l.fecprolea,
      l.versionprolea,
      l.fecreglea,
      l.tipreglea,
      COALESCE(cm.nomcmo, l.collea) AS color,
      m.nommod,
      l.codusu,
      pg_catalog.btrim(pg_catalog.concat_ws(' ', responsable.nomusu, responsable.apepatusu, responsable.apematusu)) AS nombre_responsable,
      COALESCE(ult.fecinisle, l.fecreglea) AS fecha_orden,
      ult.codsle,
      ult.fecinisle,
      ult.tipsle,
      ult.dessle,
      pg_catalog.btrim(pg_catalog.concat_ws(' ', actor.nomusu, actor.apepatusu, actor.apematusu)) AS usuario_ultima_actividad
    FROM public.lead AS l
    LEFT JOIN public.modelo AS m ON m.codmod = l.codmod
    LEFT JOIN public.colormodelo AS cm ON cm.codcmo = l.codcmo
    LEFT JOIN public.usuario AS responsable ON responsable.codusu = l.codusu
    LEFT JOIN LATERAL (
      SELECT s.codsle, s.fecinisle, s.tipsle, s.dessle, s.codusu
      FROM public.seguimientolead AS s
      WHERE s.codlea = l.codlea
      ORDER BY s.fecinisle DESC, s.codsle DESC
      LIMIT 1
    ) AS ult ON TRUE
    LEFT JOIN public.usuario AS actor ON actor.codusu = ult.codusu
    WHERE l.estlea IN ('Nuevo', 'Contactado', 'En seguimiento')
      AND (
        (v_rol = 'Vendedor' AND l.codusu = v_codusu)
        OR (
          v_rol IN ('Gerente', 'Administradora')
          AND (p_codusu_responsable IS NULL OR l.codusu = p_codusu_responsable)
        )
      )
  ), clasificados AS (
    SELECT
      c.*,
      CASE
        WHEN c.fecprolea IS NULL THEN 'Sin próximo contacto'
        WHEN c.fecprolea < v_hoy THEN 'Vencido'
        WHEN c.fecprolea = v_hoy THEN 'Para hoy'
        ELSE 'Próximo'
      END AS clasificacion
    FROM candidatos AS c
  ), items AS (
    SELECT
      cl.*,
      CASE cl.clasificacion
        WHEN 'Vencido' THEN 1
        WHEN 'Para hoy' THEN 2
        WHEN 'Sin próximo contacto' THEN 3
        ELSE 4
      END AS prioridad,
      pg_catalog.jsonb_build_object(
        'codlea', cl.codlea::text,
        'nomlea', cl.nomlea,
        'tellea', cl.tellea,
        'nommod', cl.nommod,
        'collea', cl.color,
        'estlea', cl.estlea,
        'proximo', CASE WHEN cl.fecprolea IS NULL THEN NULL ELSE pg_catalog.to_char(cl.fecprolea, 'YYYY-MM-DD') END,
        'proximoContacto', CASE WHEN cl.fecprolea IS NULL THEN NULL ELSE pg_catalog.to_char(cl.fecprolea, 'YYYY-MM-DD') END,
        'versionProximoContacto', cl.versionprolea,
        'clasificacion', cl.clasificacion,
        'responsable', CASE WHEN cl.codusu IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object(
          'codusu', cl.codusu::text,
          'nombre', NULLIF(cl.nombre_responsable, '')
        ) END,
        'fecreglea', cl.fecreglea,
        'tipreglea', cl.tipreglea,
        -- Una sola actividad de respaldo para la fila; el historial completo se consulta aparte.
        'historial', CASE WHEN cl.codsle IS NULL THEN '[]'::jsonb ELSE pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'codsle', cl.codsle::text,
            'fecha', cl.fecinisle,
            'tipo', cl.tipsle,
            'detalle', cl.dessle,
            'usuario', NULLIF(cl.usuario_ultima_actividad, '')
          )
        ) END
      ) AS item
    FROM clasificados AS cl
  )
  SELECT pg_catalog.jsonb_build_object(
    'fechaReferencia', pg_catalog.to_char(v_hoy, 'YYYY-MM-DD'),
    'items', COALESCE(
      pg_catalog.jsonb_agg(i.item ORDER BY
        i.prioridad,
        CASE WHEN i.clasificacion = 'Vencido' THEN i.fecprolea END ASC,
        CASE WHEN i.clasificacion = 'Para hoy' THEN i.fecha_orden END DESC,
        CASE WHEN i.clasificacion = 'Sin próximo contacto' THEN i.fecha_orden END ASC,
        CASE WHEN i.clasificacion = 'Próximo' THEN i.fecprolea END ASC,
        CASE WHEN i.clasificacion IN ('Vencido', 'Próximo') THEN i.codlea END ASC,
        CASE WHEN i.clasificacion = 'Para hoy' THEN i.codlea END DESC,
        CASE WHEN i.clasificacion = 'Sin próximo contacto' THEN i.codlea END ASC
      ),
      '[]'::jsonb
    ),
    'resumen', pg_catalog.jsonb_build_object(
      'vencidos', count(*) FILTER (WHERE i.clasificacion = 'Vencido'),
      'paraHoy', count(*) FILTER (WHERE i.clasificacion = 'Para hoy'),
      'proximos', count(*) FILTER (WHERE i.clasificacion = 'Próximo'),
      'sinProximoContacto', count(*) FILTER (WHERE i.clasificacion = 'Sin próximo contacto'),
      'totalPendientes', count(*)
    )
  )
  INTO v_resultado
  FROM items AS i;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.hu019_seguimientos_pendientes(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.hu019_seguimientos_pendientes(bigint) FROM anon;
GRANT EXECUTE ON FUNCTION public.hu019_seguimientos_pendientes(bigint) TO authenticated;

COMMIT;
