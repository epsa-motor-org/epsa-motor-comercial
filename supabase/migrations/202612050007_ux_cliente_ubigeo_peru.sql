-- Ubigeo completo del Perú (departamento, provincia, distrito) en public.cliente y RPCs de venta / Motos vendidas (aditiva)
ALTER TABLE public.cliente
  ADD COLUMN IF NOT EXISTS depcli varchar(80),
  ADD COLUMN IF NOT EXISTS provcli varchar(80),
  ADD COLUMN IF NOT EXISTS distcli varchar(80);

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
  v_dep text;
  v_prov text;
  v_dist text;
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

  IF v_d ? 'departamento' THEN
    v_dep := NULLIF(BTRIM(COALESCE(v_d->>'departamento', '')), '');
    IF v_dep IS NOT NULL AND char_length(v_dep) > 80 THEN
      RAISE EXCEPTION 'Departamento admite hasta 80 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET depcli = v_dep WHERE codcli = p_codcli;
  END IF;

  IF v_d ? 'provincia' THEN
    v_prov := NULLIF(BTRIM(COALESCE(v_d->>'provincia', '')), '');
    IF v_prov IS NOT NULL AND char_length(v_prov) > 80 THEN
      RAISE EXCEPTION 'Provincia admite hasta 80 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET provcli = v_prov WHERE codcli = p_codcli;
  END IF;

  IF v_d ? 'distrito' THEN
    v_dist := NULLIF(BTRIM(COALESCE(v_d->>'distrito', '')), '');
    IF v_dist IS NOT NULL AND char_length(v_dist) > 80 THEN
      RAISE EXCEPTION 'Distrito admite hasta 80 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET distcli = v_dist WHERE codcli = p_codcli;
  END IF;

  RETURN jsonb_build_object('codcli', p_codcli::text, 'actualizado', true);
END;
$$;

REVOKE ALL ON FUNCTION public.ux_completar_cliente_venta(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_completar_cliente_venta(bigint, jsonb) TO authenticated;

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
          'direccion', cl.dircli,
          'departamento', cl.depcli,
          'provincia', cl.provcli,
          'distrito', cl.distcli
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
        'direccion', c.dircli,
        'departamento', c.depcli,
        'provincia', c.provcli,
        'distrito', c.distcli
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

CREATE OR REPLACE FUNCTION public.ux_listar_motos_vendidas()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
            'tipoTecho', COALESCE(tt_fis.nomtte, tt_com.nomtte, v.dectechoven, 'Sin techo'),
            'decisionTecho', v.dectechoven,
            'marcaTecho', pr.nompro,
            'colorTecho', u.coltecuni,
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
$$;

REVOKE ALL ON FUNCTION public.ux_listar_motos_vendidas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_listar_motos_vendidas() TO authenticated;

CREATE OR REPLACE FUNCTION public.ux_actualizar_cliente_venta(
  p_codven bigint,
  p_datos jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rol text;
  v_codcli bigint;
  v_coduni bigint;
  v_d jsonb := COALESCE(p_datos, '{}'::jsonb);
  v_nom text;
  v_apepat text;
  v_apemat text;
  v_codtdo bigint;
  v_numdoc text;
  v_tel text;
  v_cor text;
  v_dir text;
  v_dep text;
  v_prov text;
  v_dist text;
  v_estplaca text;
  v_placa text;
  v_obs text;
BEGIN
  SELECT r.nomrol INTO v_rol
  FROM public.usuario u
  JOIN public.rol r ON r.codrol = u.codrol
  WHERE u.uuidusu = auth.uid() AND u.estusu = true;

  IF v_rol IS NULL OR v_rol NOT IN ('Gerente', 'Administradora') THEN
    RAISE EXCEPTION 'Acceso exclusivo para Gerente y Administradora' USING ERRCODE = '42501';
  END IF;

  SELECT v.codcli, COALESCE(v.hu022_codunivigente, v.coduni)
  INTO v_codcli, v_coduni
  FROM public.venta v
  WHERE v.codven = p_codven
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venta no encontrada' USING ERRCODE = 'PT404';
  END IF;

  IF v_d ? 'nombres' THEN
    v_nom := NULLIF(BTRIM(COALESCE(v_d->>'nombres', '')), '');
    IF v_nom IS NULL OR char_length(v_nom) > 100 THEN
      RAISE EXCEPTION 'El nombre del cliente es obligatorio (máx. 100 caracteres)' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET nomcli = v_nom WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'apellidoPaterno' THEN
    v_apepat := NULLIF(BTRIM(COALESCE(v_d->>'apellidoPaterno', '')), '');
    IF v_apepat IS NOT NULL AND char_length(v_apepat) > 100 THEN
      RAISE EXCEPTION 'El apellido paterno admite hasta 100 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET apepatcli = v_apepat WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'apellidoMaterno' THEN
    v_apemat := NULLIF(BTRIM(COALESCE(v_d->>'apellidoMaterno', '')), '');
    IF v_apemat IS NOT NULL AND char_length(v_apemat) > 100 THEN
      RAISE EXCEPTION 'El apellido materno admite hasta 100 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET apematcli = v_apemat WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'codtdo' THEN
    v_codtdo := CASE WHEN NULLIF(BTRIM(COALESCE(v_d->>'codtdo', '')), '') IS NULL THEN NULL ELSE (v_d->>'codtdo')::bigint END;
    IF v_codtdo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tipodocumento WHERE codtdo = v_codtdo AND esttdo = true) THEN
      RAISE EXCEPTION 'Tipo de documento inválido' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET codtdo = v_codtdo WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'numeroDocumento' THEN
    v_numdoc := NULLIF(UPPER(BTRIM(COALESCE(v_d->>'numeroDocumento', ''))), '');
    IF v_numdoc IS NOT NULL AND char_length(v_numdoc) > 20 THEN
      RAISE EXCEPTION 'Número de documento admite hasta 20 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET numdoccli = v_numdoc WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'celular' THEN
    v_tel := NULLIF(BTRIM(COALESCE(v_d->>'celular', '')), '');
    IF v_tel IS NOT NULL AND char_length(v_tel) > 25 THEN
      RAISE EXCEPTION 'El celular admite hasta 25 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET telcli = v_tel WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'correo' THEN
    v_cor := NULLIF(BTRIM(COALESCE(v_d->>'correo', '')), '');
    IF v_cor IS NOT NULL AND char_length(v_cor) > 120 THEN
      RAISE EXCEPTION 'El correo admite hasta 120 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET corcli = v_cor WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'direccion' THEN
    v_dir := NULLIF(BTRIM(COALESCE(v_d->>'direccion', '')), '');
    IF v_dir IS NOT NULL AND char_length(v_dir) > 200 THEN
      RAISE EXCEPTION 'La dirección admite hasta 200 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET dircli = v_dir WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'departamento' THEN
    v_dep := NULLIF(BTRIM(COALESCE(v_d->>'departamento', '')), '');
    IF v_dep IS NOT NULL AND char_length(v_dep) > 80 THEN
      RAISE EXCEPTION 'Departamento admite hasta 80 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET depcli = v_dep WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'provincia' THEN
    v_prov := NULLIF(BTRIM(COALESCE(v_d->>'provincia', '')), '');
    IF v_prov IS NOT NULL AND char_length(v_prov) > 80 THEN
      RAISE EXCEPTION 'Provincia admite hasta 80 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET provcli = v_prov WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'distrito' THEN
    v_dist := NULLIF(BTRIM(COALESCE(v_d->>'distrito', '')), '');
    IF v_dist IS NOT NULL AND char_length(v_dist) > 80 THEN
      RAISE EXCEPTION 'Distrito admite hasta 80 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.cliente SET distcli = v_dist WHERE codcli = v_codcli;
  END IF;

  IF v_d ? 'estadoPlaca' THEN
    v_estplaca := COALESCE(NULLIF(BTRIM(v_d->>'estadoPlaca'), ''), 'Sin iniciar');
    IF v_estplaca NOT IN ('Sin iniciar', 'Con tarjeta/placa') THEN
      RAISE EXCEPTION 'Estado de trámite de placa inválido' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET estplacauni = v_estplaca WHERE coduni = v_coduni;
  END IF;

  IF v_d ? 'placa' THEN
    v_placa := NULLIF(UPPER(BTRIM(COALESCE(v_d->>'placa', ''))), '');
    IF v_placa IS NOT NULL AND char_length(v_placa) > 20 THEN
      RAISE EXCEPTION 'Placa admite hasta 20 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.unidad SET placauni = v_placa WHERE coduni = v_coduni;
  END IF;

  IF v_d ? 'observacion' THEN
    v_obs := NULLIF(BTRIM(COALESCE(v_d->>'observacion', '')), '');
    IF v_obs IS NOT NULL AND char_length(v_obs) > 500 THEN
      RAISE EXCEPTION 'La observación admite hasta 500 caracteres' USING ERRCODE = '22023';
    END IF;
    UPDATE public.venta SET obsven = v_obs WHERE codven = p_codven;
  END IF;

  RETURN jsonb_build_object('codven', p_codven::text, 'codcli', v_codcli::text, 'coduni', v_coduni::text, 'actualizado', true);
END;
$$;

REVOKE ALL ON FUNCTION public.ux_actualizar_cliente_venta(bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ux_actualizar_cliente_venta(bigint, jsonb) TO authenticated;
