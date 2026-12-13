-- Un solo libro para el establecimiento virtual EPSA-WEB. El navegador nunca accede a la tabla.
create table public.libro_web (
  numero bigint primary key check (numero > 0),
  solicitud uuid not null unique,
  fecha timestamptz not null default clock_timestamp(),
  hoja jsonb not null check (jsonb_typeof(hoja) = 'object' and hoja @> '{"conforme":true}'),
  enviado timestamptz,
  intentos smallint not null default 0,
  proximo timestamptz not null default now(),
  acciones text,
  respondido timestamptz,
  atendido_por bigint,
  check ((acciones is null and respondido is null and atendido_por is null)
      or (acciones is not null and length(trim(acciones)) between 1 and 4000 and respondido is not null and atendido_por is not null))
);
create index libro_correo_pendiente on public.libro_web(proximo) where enviado is null and intentos < 6;
create index libro_correo_fecha on public.libro_web ((hoja ->> 'correo'),fecha);
alter table public.libro_web enable row level security;
revoke all on public.libro_web from public, anon, authenticated, service_role;
grant select, insert, update(enviado,intentos,proximo,acciones,respondido,atendido_por) on public.libro_web to service_role;

-- Serializa la creación para no consumir números al reintentar o revertir.
create function public.registrar_hoja_web(p_solicitud uuid,p_hoja jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare fila public.libro_web;
begin
  perform pg_advisory_xact_lock(719041352);
  select * into fila from public.libro_web where solicitud=p_solicitud;
  if found then
    if fila.hoja <> p_hoja then raise sqlstate 'PT409' using message='Solicitud distinta'; end if;
  else
    if (select count(*) from public.libro_web where hoja->>'correo'=p_hoja->>'correo'
      and fecha > now()-interval '10 minutes') >= 5 then
      raise sqlstate 'PT429' using message='Demasiadas solicitudes';
    end if;
    insert into public.libro_web(numero,solicitud,hoja)
      select coalesce(max(numero),0)+1,p_solicitud,p_hoja from public.libro_web
      returning * into fila;
  end if;
  return jsonb_build_object('numero',fila.numero,'fecha',fila.fecha,'enviado',fila.enviado is not null);
end $$;

-- Reserva una copia por vez. Un fallo SMTP nunca revierte la recepción.
create function public.reservar_copia_libro()
returns jsonb language sql security invoker set search_path='' as $$
  update public.libro_web l
  set intentos=intentos+1, proximo=now()+interval '2 minutes' * (1 << intentos::integer)
  where numero=(select numero from public.libro_web
    where enviado is null and intentos < 6 and proximo<=now()
    order by proximo,numero limit 1 for update skip locked)
  returning jsonb_build_object('numero',numero,'fecha',fecha,'hoja',hoja)
$$;
revoke all on function public.registrar_hoja_web(uuid,jsonb),public.reservar_copia_libro() from public,anon,authenticated;
grant execute on function public.registrar_hoja_web(uuid,jsonb),public.reservar_copia_libro() to service_role;
