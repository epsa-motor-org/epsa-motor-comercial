-- Índices preventivos en llaves foráneas más consultadas (Performance Advisor lint 0001)
-- Aplicados en Staging (ozfqiidhwzgdksgttuhz) y Producción (scydgghoucqlnpyxlczg).

CREATE INDEX IF NOT EXISTS idx_perf_venta_codcli
  ON public.venta (codcli);

CREATE INDEX IF NOT EXISTS idx_perf_venta_codsedatencion
  ON public.venta (codsedatencion);

CREATE INDEX IF NOT EXISTS idx_perf_venta_codsedentregaprevista
  ON public.venta (codsedentregaprevista);

CREATE INDEX IF NOT EXISTS idx_perf_lead_codcli
  ON public.lead (codcli);

CREATE INDEX IF NOT EXISTS idx_perf_lead_codsed
  ON public.lead (codsed);

CREATE INDEX IF NOT EXISTS idx_perf_separacion_codcli
  ON public.separacion (codcli);

CREATE INDEX IF NOT EXISTS idx_perf_documentounidad_codven
  ON public.documentounidad (codven);

CREATE INDEX IF NOT EXISTS idx_perf_imagenmodelo_codmod
  ON public.imagenmodelo (codmod);
