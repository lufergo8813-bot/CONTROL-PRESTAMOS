-- v2.21 · Notificaciones de cobros al celular (Mis Préstamos)
-- Tablas propias (prefijo prestamos_) con RLS activo y SIN políticas: solo se usan a través de estas funciones.
-- No toca registros, miembros ni nada de otras apps del proyecto.

create table if not exists public.prestamos_push (
  endpoint     text primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  owner_id     uuid not null,
  rol          text not null,
  p256dh       text not null,
  auth         text not null,
  dispositivo  text,
  creado       timestamptz not null default now(),
  ultimo_envio timestamptz,
  fallos       int not null default 0
);
create index if not exists prestamos_push_owner_idx on public.prestamos_push(owner_id);

create table if not exists public.prestamos_avisos (
  owner_id    uuid not null,
  fecha       date not null,
  items       jsonb not null default '[]'::jsonb,
  actualizado timestamptz not null default now(),
  primary key (owner_id, fecha)
);

create table if not exists public.prestamos_avisos_config (
  owner_id    uuid primary key,
  config      jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now()
);

alter table public.prestamos_push enable row level security;
alter table public.prestamos_avisos enable row level security;
alter table public.prestamos_avisos_config enable row level security;
revoke all on public.prestamos_push, public.prestamos_avisos, public.prestamos_avisos_config from anon, authenticated;

-- ---------- Para la app (usuario conectado) ----------
create or replace function public.push_inscribir(p_endpoint text, p_p256dh text, p_auth text, p_dispositivo text default null)
returns json language plpgsql security definer set search_path = public as $$
declare r text := public.rol_de(auth.uid());
begin
  if r not in ('admin', 'socio') then raise exception 'Solo la administradora y la socia reciben avisos de cobros.'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then raise exception 'Datos del celular incompletos.'; end if;
  insert into public.prestamos_push (endpoint, user_id, owner_id, rol, p256dh, auth, dispositivo)
  values (p_endpoint, auth.uid(), public.espacio_de(auth.uid()), r, p_p256dh, p_auth, left(p_dispositivo, 120))
  on conflict (endpoint) do update set user_id = excluded.user_id, owner_id = excluded.owner_id, rol = excluded.rol,
    p256dh = excluded.p256dh, auth = excluded.auth, dispositivo = excluded.dispositivo, fallos = 0;
  return json_build_object('ok', true);
end $$;

create or replace function public.push_baja(p_endpoint text)
returns json language sql security definer set search_path = public as $$
  with d as (delete from public.prestamos_push where endpoint = p_endpoint and user_id = auth.uid() returning 1)
  select json_build_object('ok', true, 'borrados', (select count(*) from d));
$$;

create or replace function public.push_mis_dispositivos()
returns table(dispositivo text, creado timestamptz, ultimo_envio timestamptz, rol text)
language sql security definer set search_path = public as $$
  select dispositivo, creado, ultimo_envio, rol from public.prestamos_push where user_id = auth.uid() order by creado;
$$;

-- La lista de cobros de los próximos días la prepara la app (admin o socia) y la deja aquí.
create or replace function public.avisos_guardar(p_dias jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare o uuid := public.espacio_de(auth.uid()); k text; hoy date := (now() at time zone 'America/Bogota')::date; n int := 0;
begin
  if public.rol_de(auth.uid()) not in ('admin', 'socio') then raise exception 'Sin permiso.'; end if;
  if jsonb_typeof(p_dias) <> 'object' then raise exception 'Formato no válido.'; end if;
  delete from public.prestamos_avisos where owner_id = o and fecha >= hoy;
  for k in select jsonb_object_keys(p_dias) loop
    if k::date >= hoy and k::date <= hoy + 120 then
      insert into public.prestamos_avisos (owner_id, fecha, items) values (o, k::date, p_dias -> k);
      n := n + 1;
    end if;
  end loop;
  delete from public.prestamos_avisos where owner_id = o and fecha < hoy - 7;
  return json_build_object('ok', true, 'dias', n);
end $$;

create or replace function public.avisos_config()
returns jsonb language sql security definer set search_path = public as $$
  select case when public.rol_de(auth.uid()) in ('admin', 'socio')
    then coalesce((select config from public.prestamos_avisos_config where owner_id = public.espacio_de(auth.uid())), '{}'::jsonb) end;
$$;

create or replace function public.avisos_config_guardar(p_config jsonb)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform public.solo_admin();
  insert into public.prestamos_avisos_config (owner_id, config) values (auth.uid(), coalesce(p_config, '{}'::jsonb))
  on conflict (owner_id) do update set config = excluded.config, actualizado = now();
  return json_build_object('ok', true);
end $$;

-- ---------- Solo para la función que envía (service_role) ----------
create or replace function public.avisos_para_enviar(p_fecha date, p_user uuid default null)
returns table(endpoint text, p256dh text, auth text, rol text, user_id uuid, items jsonb, config jsonb)
language sql security definer set search_path = public as $$
  select p.endpoint, p.p256dh, p.auth, p.rol, p.user_id,
         coalesce(a.items, '[]'::jsonb), coalesce(c.config, '{}'::jsonb)
  from public.prestamos_push p
  left join public.prestamos_avisos a on a.owner_id = p.owner_id and a.fecha = p_fecha
  left join public.prestamos_avisos_config c on c.owner_id = p.owner_id
  where public.rol_de(p.user_id) = p.rol and p.rol in ('admin', 'socio')
    and (p_user is null or p.user_id = p_user);
$$;

create or replace function public.avisos_resultado(p_endpoint text, p_ok boolean, p_borrar boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_borrar then delete from public.prestamos_push where endpoint = p_endpoint; return; end if;
  update public.prestamos_push set ultimo_envio = case when p_ok then now() else ultimo_envio end,
    fallos = case when p_ok then 0 else fallos + 1 end where endpoint = p_endpoint;
  delete from public.prestamos_push where endpoint = p_endpoint and fallos >= 10;
end $$;

revoke all on function public.push_inscribir(text, text, text, text), public.push_baja(text), public.push_mis_dispositivos(),
  public.avisos_guardar(jsonb), public.avisos_config(), public.avisos_config_guardar(jsonb) from public, anon;
grant execute on function public.push_inscribir(text, text, text, text), public.push_baja(text), public.push_mis_dispositivos(),
  public.avisos_guardar(jsonb), public.avisos_config(), public.avisos_config_guardar(jsonb) to authenticated;
revoke all on function public.avisos_para_enviar(date, uuid), public.avisos_resultado(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.avisos_para_enviar(date, uuid), public.avisos_resultado(text, boolean, boolean) to service_role;

-- Claves de los avisos guardadas en Vault (cifradas); solo la función que envía las lee.
create or replace function public.prestamos_secretos()
returns json language sql security definer set search_path = public, vault as $$
  select json_object_agg(name, decrypted_secret) from vault.decrypted_secrets
  where name in ('prestamos_vapid_public', 'prestamos_vapid_private', 'prestamos_vapid_subject', 'prestamos_cron_secret');
$$;
revoke all on function public.prestamos_secretos() from public, anon, authenticated;
grant execute on function public.prestamos_secretos() to service_role;
