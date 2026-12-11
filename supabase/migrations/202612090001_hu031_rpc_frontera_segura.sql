BEGIN;

-- Mantiene hu031_privado como implementación interna: todos los puntos de entrada
-- del API son RPC públicas que validan auth.uid() en las funciones privadas.
CREATE OR REPLACE FUNCTION public.hu031_buscar_compradores(p_buscar text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT hu031_privado.buscar_compradores(p_buscar) $$;

CREATE OR REPLACE FUNCTION public.hu031_formulario()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT hu031_privado.formulario() $$;

CREATE OR REPLACE FUNCTION public.hu031_crear_pedido(p_datos jsonb, p_clave uuid)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$ SELECT hu031_privado.crear(p_datos, p_clave) $$;

CREATE OR REPLACE FUNCTION public.hu031_consultar_pedidos(
  p_codped bigint DEFAULT NULL,
  p_limite integer DEFAULT 25,
  p_offset integer DEFAULT 0,
  p_buscar text DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT hu031_privado.consultar(p_codped, p_limite, p_offset, p_buscar) $$;

CREATE OR REPLACE FUNCTION public.hu031_acceso_evidencia(
  p_ruta text,
  p_escritura boolean DEFAULT false
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT hu031_privado.acceso_evidencia(p_ruta, p_escritura) $$;

CREATE OR REPLACE FUNCTION public.hu031_actualizar_pedido(
  p_codped bigint,
  p_accion text,
  p_datos jsonb,
  p_clave uuid
)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$ SELECT hu031_privado.accion(p_codped, p_accion, p_datos, p_clave) $$;

-- Usa un owner controlado para que los wrappers puedan entrar al esquema privado
-- sin conceder USAGE ni EXECUTE sobre sus funciones al rol de la sesión.
ALTER FUNCTION public.hu031_buscar_compradores(text) OWNER TO postgres;
ALTER FUNCTION public.hu031_formulario() OWNER TO postgres;
ALTER FUNCTION public.hu031_crear_pedido(jsonb, uuid) OWNER TO postgres;
ALTER FUNCTION public.hu031_consultar_pedidos(bigint, integer, integer, text) OWNER TO postgres;
ALTER FUNCTION public.hu031_acceso_evidencia(text, boolean) OWNER TO postgres;
ALTER FUNCTION public.hu031_actualizar_pedido(bigint, text, jsonb, uuid) OWNER TO postgres;

-- Alinea los owners internos para conservar las llamadas privadas entre sí tras
-- retirar los permisos heredados de PUBLIC y de los roles de sesión.
DO $hu031_owner$
DECLARE
  v_funcion record;
BEGIN
  FOR v_funcion IN
    SELECT p.oid::pg_catalog.regprocedure AS firma
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'hu031_privado'
  LOOP
    EXECUTE pg_catalog.format('ALTER FUNCTION %s OWNER TO postgres', v_funcion.firma);
  END LOOP;
END;
$hu031_owner$;

-- El esquema y sus funciones no son una superficie RPC para roles de sesión.
REVOKE ALL ON SCHEMA hu031_privado FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hu031_privado FROM PUBLIC, anon, authenticated;

-- Las RPC públicas permanecen disponibles solo para usuarios autenticados.
REVOKE ALL ON FUNCTION
  public.hu031_buscar_compradores(text),
  public.hu031_formulario(),
  public.hu031_crear_pedido(jsonb, uuid),
  public.hu031_consultar_pedidos(bigint, integer, integer, text),
  public.hu031_acceso_evidencia(text, boolean),
  public.hu031_actualizar_pedido(bigint, text, jsonb, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.hu031_buscar_compradores(text),
  public.hu031_formulario(),
  public.hu031_crear_pedido(jsonb, uuid),
  public.hu031_consultar_pedidos(bigint, integer, integer, text),
  public.hu031_acceso_evidencia(text, boolean),
  public.hu031_actualizar_pedido(bigint, text, jsonb, uuid)
TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
