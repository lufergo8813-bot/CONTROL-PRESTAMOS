-- =====================================================================
-- Control de Préstamos: base de datos de sincronización (versión 3: usuarios y permisos)
-- Ejecutar en Supabase: SQL Editor > New query > pegar TODO > Run.
-- Se puede ejecutar varias veces: no borra datos.
-- La administradora es el PRIMER usuario creado en Authentication > Users.
-- =====================================================================

-- ---------- 1. Datos ----------
create table if not exists public.registros (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade, -- dueña del espacio
  coleccion   text not null,
  data        jsonb not null,
  updated_at  timestamptz not null,
  deleted     boolean not null default false,
  synced_at   timestamptz not null default now()
);
create index if not exists registros_user_synced_idx on public.registros (user_id, synced_at);
create index if not exists registros_prestamo_idx on public.registros ((data->>'prestamoId'));

alter table public.registros drop constraint if exists registros_coleccion_check;
alter table public.registros add constraint registros_coleccion_check
  check (coleccion in ('personas','cuentas','prestamos','abonos','envios','ajustes','prestamistas','pagares','productos','fotos','auditorias'));

-- ---------- 2. Usuarios del espacio ----------
create table if not exists public.administradores (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.miembros (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  owner_id    uuid not null references auth.users(id) on delete cascade,
  email       text not null,
  nombre      text,
  rol         text not null check (rol in ('socio','inventario')),
  activo      boolean not null default true,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
alter table public.administradores enable row level security;
alter table public.miembros enable row level security;
revoke all on public.administradores from anon, authenticated;
revoke all on public.miembros from anon, authenticated;

-- La administradora: el primer usuario creado (solo si aún no hay ninguna)
insert into public.administradores (user_id)
select id from auth.users where not exists (select 1 from public.administradores) order by created_at limit 1;

-- Rol del usuario: 'admin', 'socio', 'inventario' o 'sin_acceso'
create or replace function public.rol_de(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.administradores where user_id = uid) then 'admin'
    else coalesce((select rol from public.miembros where user_id = uid and activo), 'sin_acceso')
  end
$$;

-- Espacio (dueña de los datos) al que pertenece el usuario
create or replace function public.espacio_de(uid uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.administradores where user_id = uid) then uid
    else (select owner_id from public.miembros where user_id = uid and activo)
  end
$$;

-- ¿Puede el usuario actual leer o escribir este registro?
create or replace function public.puede(p_coleccion text, p_data jsonb, p_owner uuid, p_escribir boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  r text := public.rol_de(auth.uid());
  esp uuid := public.espacio_de(auth.uid());
begin
  if esp is null or p_owner is distinct from esp then return false; end if;
  if r in ('admin', 'socio') then return true; end if;
  if r = 'inventario' then
    if p_coleccion in ('productos', 'fotos', 'auditorias') then return true; end if;
    if p_escribir then return false; end if;
    -- solo lectura de las consignaciones y sus movimientos (para calcular existencias)
    if p_coleccion = 'prestamos' and p_data->>'clase' = 'consignacion' then return true; end if;
    if p_coleccion = 'abonos' and exists (
      select 1 from public.registros r2
      where r2.id = p_data->>'prestamoId' and r2.user_id = p_owner and r2.data->>'clase' = 'consignacion') then return true; end if;
  end if;
  return false;
end $$;

-- El servidor fija la dueña y la hora de sincronización
create or replace function public.registros_set_synced_at() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.synced_at := clock_timestamp();
  if tg_op = 'INSERT' then
    new.user_id := coalesce(public.espacio_de(auth.uid()), new.user_id);
  else
    new.user_id := old.user_id; -- la dueña no se puede cambiar
  end if;
  return new;
end $$;
drop trigger if exists trg_registros_synced on public.registros;
create trigger trg_registros_synced before insert or update on public.registros
for each row execute function public.registros_set_synced_at();

-- ---------- 3. Permisos (seguridad a nivel de fila) ----------
alter table public.registros enable row level security;
drop policy if exists "leer propios" on public.registros;
drop policy if exists "insertar propios" on public.registros;
drop policy if exists "actualizar propios" on public.registros;
drop policy if exists "leer" on public.registros;
drop policy if exists "insertar" on public.registros;
drop policy if exists "actualizar" on public.registros;
create policy "leer" on public.registros for select to authenticated
  using (public.puede(coleccion, data, user_id, false));
create policy "insertar" on public.registros for insert to authenticated
  with check (public.puede(coleccion, data, coalesce(user_id, public.espacio_de(auth.uid())), true));
create policy "actualizar" on public.registros for update to authenticated
  using (public.puede(coleccion, data, user_id, true)) with check (public.puede(coleccion, data, user_id, true));
-- Sin política de DELETE: los borrados son lógicos (deleted = true).
revoke all on public.registros from anon;
grant select, insert, update on public.registros to authenticated;

-- ---------- 4. Funciones que usa la app ----------
create or replace function public.mi_acceso() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('rol', public.rol_de(auth.uid()), 'espacio', public.espacio_de(auth.uid()),
    'nombre', (select nombre from public.miembros where user_id = auth.uid()))
$$;

create or replace function public.solo_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.rol_de(auth.uid()) <> 'admin' then raise exception 'Solo la administradora puede hacer esto.'; end if;
end $$;

create or replace function public.dar_acceso(p_email text, p_rol text, p_nombre text) returns json
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  perform public.solo_admin();
  if p_rol not in ('socio', 'inventario') then raise exception 'Rol no válido.'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No existe un usuario con el correo %. Créelo primero en Supabase: Authentication > Users > Add user.', p_email; end if;
  if uid = auth.uid() or exists (select 1 from public.administradores where user_id = uid) then raise exception 'Ese usuario es administrador.'; end if;
  if exists (select 1 from public.miembros where user_id = uid and owner_id <> auth.uid()) then raise exception 'Ese usuario pertenece a otro espacio.'; end if;
  insert into public.miembros (user_id, owner_id, email, nombre, rol, activo)
  values (uid, auth.uid(), lower(trim(p_email)), nullif(trim(p_nombre), ''), p_rol, true)
  on conflict (user_id) do update set rol = excluded.rol, nombre = coalesce(excluded.nombre, public.miembros.nombre), activo = true, actualizado = now();
  return json_build_object('ok', true, 'user_id', uid);
end $$;

create or replace function public.quitar_acceso(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public.solo_admin();
  update public.miembros set activo = false, actualizado = now() where user_id = p_user and owner_id = auth.uid();
  delete from auth.sessions where user_id = p_user;
end $$;

create or replace function public.usuarios_del_espacio() returns table (user_id uuid, email text, nombre text, rol text, activo boolean, ultimo_ingreso timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  perform public.solo_admin();
  return query
    select u.id, u.email::text, 'Tú (administradora)'::text, 'admin'::text, true, u.last_sign_in_at from auth.users u where u.id = auth.uid()
    union all
    select m.user_id, m.email, m.nombre, m.rol, m.activo, u.last_sign_in_at
    from public.miembros m join auth.users u on u.id = m.user_id where m.owner_id = auth.uid();
end $$;

create or replace function public.sesiones_del_espacio() returns table (id uuid, user_id uuid, email text, rol text, user_agent text, ip text, creada timestamptz, ultima timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  perform public.solo_admin();
  return query
    select s.id, s.user_id, u.email::text, public.rol_de(s.user_id), s.user_agent, host(s.ip), s.created_at, coalesce(s.refreshed_at, s.updated_at, s.created_at)
    from auth.sessions s join auth.users u on u.id = s.user_id
    where s.user_id = auth.uid() or s.user_id in (select m.user_id from public.miembros m where m.owner_id = auth.uid())
    order by 8 desc nulls last;
end $$;

create or replace function public.cerrar_sesion(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public.solo_admin();
  delete from auth.sessions s where s.id = p_id
    and (s.user_id = auth.uid() or s.user_id in (select m.user_id from public.miembros m where m.owner_id = auth.uid()));
end $$;

revoke all on function public.mi_acceso(), public.dar_acceso(text, text, text), public.quitar_acceso(uuid),
  public.usuarios_del_espacio(), public.sesiones_del_espacio(), public.cerrar_sesion(uuid) from public, anon;
grant execute on function public.mi_acceso(), public.dar_acceso(text, text, text), public.quitar_acceso(uuid),
  public.usuarios_del_espacio(), public.sesiones_del_espacio(), public.cerrar_sesion(uuid) to authenticated;
