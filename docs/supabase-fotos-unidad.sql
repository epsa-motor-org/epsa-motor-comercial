-- EPSA Motor · Fotos por vehículo en Inventario (máximo 5 fotos por unidad)
-- Ejecutar una sola vez en Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.imagenunidad (
  codimguni bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  coduni bigint NOT NULL REFERENCES public.unidad(coduni) ON DELETE CASCADE,
  rutastorage text NOT NULL,
  urlimguni text NOT NULL,
  ordimguni smallint NOT NULL DEFAULT 1 CHECK (ordimguni BETWEEN 1 AND 5),
  codusu bigint REFERENCES public.usuario(codusu) ON DELETE SET NULL,
  fecregimg timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_imagenunidad_coduni
  ON public.imagenunidad (coduni, ordimguni, codimguni);

CREATE OR REPLACE FUNCTION public.tg_imagenunidad_max_cinco()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_total integer;
BEGIN
  PERFORM pg_advisory_xact_lock(93004, NEW.coduni::integer);
  SELECT count(*) INTO v_total
  FROM public.imagenunidad
  WHERE coduni = NEW.coduni;

  IF v_total >= 5 THEN
    RAISE EXCEPTION 'Cada vehículo admite un máximo de 5 fotos.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_imagenunidad_max_cinco ON public.imagenunidad;
CREATE TRIGGER trg_imagenunidad_max_cinco
  BEFORE INSERT ON public.imagenunidad
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_imagenunidad_max_cinco();

ALTER TABLE public.imagenunidad ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.imagenunidad TO authenticated;
REVOKE ALL ON public.imagenunidad FROM anon;

DROP POLICY IF EXISTS imagenunidad_select_panel ON public.imagenunidad;
CREATE POLICY imagenunidad_select_panel
  ON public.imagenunidad
  FOR SELECT
  TO authenticated
  USING (
    COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor')
  );

DROP POLICY IF EXISTS imagenunidad_insert_gestion ON public.imagenunidad;
CREATE POLICY imagenunidad_insert_gestion
  ON public.imagenunidad
  FOR INSERT
  TO authenticated
  WITH CHECK (
    COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora')
  );

DROP POLICY IF EXISTS imagenunidad_update_gestion ON public.imagenunidad;
CREATE POLICY imagenunidad_update_gestion
  ON public.imagenunidad
  FOR UPDATE
  TO authenticated
  USING (
    COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora')
  )
  WITH CHECK (
    COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora')
  );

DROP POLICY IF EXISTS imagenunidad_delete_gestion ON public.imagenunidad;
CREATE POLICY imagenunidad_delete_gestion
  ON public.imagenunidad
  FOR DELETE
  TO authenticated
  USING (
    COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora')
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'unidades-fotos',
  'unidades-fotos',
  true,
  6291456,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS unidades_fotos_select_panel ON storage.objects;
CREATE POLICY unidades_fotos_select_panel
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'unidades-fotos'
    AND COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora', 'Vendedor')
  );

DROP POLICY IF EXISTS unidades_fotos_insert_gestion ON storage.objects;
CREATE POLICY unidades_fotos_insert_gestion
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'unidades-fotos'
    AND COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora')
  );

DROP POLICY IF EXISTS unidades_fotos_delete_gestion ON storage.objects;
CREATE POLICY unidades_fotos_delete_gestion
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'unidades-fotos'
    AND COALESCE((SELECT public.hu026_rol_actual()), '') IN ('Gerente', 'Administradora')
  );
