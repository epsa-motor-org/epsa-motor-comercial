-- Endurecimiento de permisos EXECUTE en funciones internas de Bitácora (triggers y helpers) y funciones admin HU-036
-- Los triggers y helpers internos no deben ser invocables vía /rest/v1/rpc por anon ni authenticated.

REVOKE ALL ON FUNCTION public.ux_bit_etiqueta_unidad(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_bit_nombre_cliente(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_bit_nombre_ubicacion(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_bit_nombre_sede(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_bit_nombre_techo(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_registrar_bitacora(bigint, text, text, text, text, bigint, text, jsonb, text, timestamptz) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.ux_trg_bitacora_unidad() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_preparacion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_movimiento() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_imagen_unidad() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_venta() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_pagoventa() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_separacion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_entrega() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_documento() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_lead() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ux_trg_bitacora_seguimiento() FROM PUBLIC, anon, authenticated;

-- HU-036: solo Gerente y Administradora autenticados (nunca anon)
REVOKE ALL ON FUNCTION public.hu036_imagen_torito(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hu036_imagen_torito(text) TO authenticated;

REVOKE ALL ON FUNCTION public.hu036_pagina_torito(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hu036_pagina_torito(text) TO authenticated;
