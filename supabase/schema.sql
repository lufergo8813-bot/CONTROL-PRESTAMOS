-- =====================================================================
-- Control de Préstamos: base de datos de sincronización (versión 12: fotos de los artículos en los kits; catálogo general por vendedor; precio protegido para inventario; usuarios, permisos, vendedores con catálogo general, pedidos y precios propios, kits, ventas directas y propietarios)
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
create index if not exists registros_catalogo_fotos_idx on public.registros using gin ((data->'fotos')) where coleccion = 'vista_vendedor';
create index if not exists registros_catalogo_foto_idx on public.registros ((data->>'fotoId')) where coleccion = 'vista_vendedor';
create index if not exists registros_prestamo_idx on public.registros ((data->>'prestamoId'));

alter table public.registros drop constraint if exists registros_coleccion_check;
alter table public.registros add constraint registros_coleccion_check
  check (coleccion in ('personas','cuentas','prestamos','abonos','envios','ajustes','prestamistas','pagares','productos','fotos','auditorias','reportes','vista_vendedor','pagos_propietarios','kits'));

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
alter table public.miembros add column if not exists persona_id text; -- vendedor: la persona (deudor) que es
alter table public.miembros drop constraint if exists miembros_rol_check;
alter table public.miembros add constraint miembros_rol_check check (rol in ('socio','inventario','vendedor'));
alter table public.administradores enable row level security;
alter table public.miembros enable row level security;
revoke all on public.administradores from anon, authenticated;
revoke all on public.miembros from anon, authenticated;

-- La administradora: el primer usuario creado (solo si aún no hay ninguna)
insert into public.administradores (user_id)
select id from auth.users where not exists (select 1 from public.administradores) order by created_at limit 1;

-- Rol del usuario: 'admin', 'socio', 'inventario', 'vendedor' o 'sin_acceso'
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

-- Persona (deudor) vinculada al vendedor actual
create or replace function public.persona_de(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select persona_id from public.miembros where user_id = uid and activo and rol = 'vendedor'
$$;

-- ¿La consignación p_prestamo es del vendedor (persona p_persona) en el espacio p_owner?
create or replace function public.es_consignacion_de(p_prestamo text, p_persona text, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_persona is not null and exists (select 1 from public.registros r2
    where r2.id = p_prestamo and r2.user_id = p_owner and r2.coleccion = 'prestamos'
      and r2.data->>'clase' = 'consignacion' and r2.data->>'personaId' = p_persona and not r2.deleted)
$$;

-- ¿Puede el usuario actual leer o escribir este registro?
-- ¿El vendedor (persona) tiene permiso para el catálogo general? Lo da la administradora en Usuarios.
create or replace function public.ve_catalogo(p_persona text, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.registros p where p.id = p_persona and p.user_id = p_owner and p.coleccion = 'personas'
    and not p.deleted and coalesce((p.data->>'catalogoGeneral')::boolean, false));
$$;
revoke all on function public.ve_catalogo(text, uuid) from public, anon;
grant execute on function public.ve_catalogo(text, uuid) to authenticated;

create or replace function public.puede_reg(p_id text, p_coleccion text, p_data jsonb, p_owner uuid, p_escribir boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  r text := public.rol_de(auth.uid());
  esp uuid := public.espacio_de(auth.uid());
  pid text;
begin
  if esp is null or p_owner is distinct from esp then return false; end if;
  -- vista del vendedor: las copias de consignaciones y ajustes las escribe el servidor;
  -- el catálogo general (tipo 'catalogo') lo publican la administradora y la socia y lo leen los vendedores
  if p_coleccion = 'vista_vendedor' then
    if p_data->>'tipo' = 'catalogo' then
      if r in ('admin', 'socio') then return true; end if;
      return r = 'vendedor' and not p_escribir and public.ve_catalogo(public.persona_de(auth.uid()), p_owner);
    end if;
    if p_escribir or r <> 'vendedor' then return false; end if;
    pid := public.persona_de(auth.uid());
    return p_data->>'tipo' = 'ajustes' or (pid is not null and p_data->>'personaId' = pid);
  end if;
  if r in ('admin', 'socio') then return true; end if;
  if r = 'inventario' then
    if p_coleccion in ('productos', 'fotos', 'auditorias') then return true; end if;
    if p_escribir then return false; end if;
    -- solo lectura de consignaciones y ventas directas con sus movimientos (para calcular existencias)
    if p_coleccion = 'prestamos' and p_data->>'clase' in ('consignacion', 'venta') then return true; end if;
    if p_coleccion = 'abonos' and exists (
      select 1 from public.registros r2
      where r2.id = p_data->>'prestamoId' and r2.user_id = p_owner and r2.data->>'clase' in ('consignacion', 'venta')) then return true; end if;
    return false;
  end if;
  if r = 'vendedor' then
    pid := public.persona_de(auth.uid());
    if pid is null then return false; end if;
    if p_coleccion = 'reportes' then
      if p_data->>'tipo' = 'pedido' then -- pedidos de mercancía del catálogo general
        return p_data->>'personaId' = pid and (not p_escribir or p_data->>'estado' = 'pendiente');
      end if;
      if p_data->>'tipo' = 'precios' then -- sus precios para clientes (uno por vendedor)
        return p_data->>'personaId' = pid and p_id = 'pv-' || pid;
      end if;
      return public.es_consignacion_de(p_data->>'prestamoId', pid, p_owner) and (not p_escribir or p_data->>'estado' = 'pendiente');
    end if;
    if p_escribir then return false; end if;
    if p_coleccion = 'abonos' then return public.es_consignacion_de(p_data->>'prestamoId', pid, p_owner); end if;
    if p_coleccion = 'fotos' then
      return exists (select 1 from public.registros r2 where r2.user_id = p_owner and r2.coleccion = 'prestamos' and not r2.deleted
        and r2.data->>'clase' = 'consignacion' and r2.data->>'personaId' = pid
        and r2.data->'productos' @> jsonb_build_array(jsonb_build_object('fotoId', p_id)))
        or (public.ve_catalogo(pid, p_owner) and exists (select 1 from public.registros r3 where r3.user_id = p_owner and r3.coleccion = 'vista_vendedor' and not r3.deleted
        and r3.data->>'tipo' = 'catalogo' and (r3.data->>'fotoId' = p_id or coalesce(r3.data->'fotos', '[]'::jsonb) ? p_id)));
    end if;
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
  using (public.puede_reg(id, coleccion, data, user_id, false));
create policy "insertar" on public.registros for insert to authenticated
  with check (public.puede_reg(id, coleccion, data, coalesce(user_id, public.espacio_de(auth.uid())), true));
create policy "actualizar" on public.registros for update to authenticated
  using (public.puede_reg(id, coleccion, data, user_id, true)) with check (public.puede_reg(id, coleccion, data, user_id, true));
drop function if exists public.puede(text, jsonb, uuid, boolean); -- versión anterior

-- ---------- 3b. Vista del vendedor: copia de sus consignaciones SIN costo ni notas internas ----------
create or replace function public.espejo_vendedor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.coleccion = 'prestamos' and new.data->>'clase' = 'consignacion' then
    insert into public.registros (id, user_id, coleccion, data, updated_at, deleted)
    values ('vv:' || new.id, new.user_id, 'vista_vendedor', jsonb_strip_nulls(jsonb_build_object(
      'tipo', 'consignacion', 'prestamoId', new.id, 'clase', 'consignacion',
      'personaId', new.data->'personaId',
      'personaNombre', (select p.data->'nombre' from public.registros p where p.id = new.data->>'personaId' and p.user_id = new.user_id),
      'codigo', new.data->'codigo', 'fecha', new.data->'fecha', 'fechaLimite', new.data->'fechaLimite', 'monto', new.data->'monto',
      'cobraInteres', new.data->'cobraInteres', 'interes', new.data->'interes', 'mora', new.data->'mora', 'plan', new.data->'plan',
      'prestadoPor', new.data->'prestadoPor',
      'productos', coalesce((select jsonb_agg(jsonb_build_object('descripcion', e->'descripcion', 'cantidad', e->'cantidad',
          'valorUnitario', e->'valorUnitario', 'vence', e->'vence', 'lote', e->'lote', 'fotoId', e->'fotoId', 'talla', e->'talla', 'condicion', e->'condicion',
          'productoId', e->'productoId', 'kitId', e->'kitId', 'kitNombre', e->'kitNombre', 'kitCant', e->'kitCant', 'kitFotoId', e->'kitFotoId') order by o)
        from jsonb_array_elements(coalesce(new.data->'productos', '[]'::jsonb)) with ordinality as t(e, o)), '[]'::jsonb))),
      new.updated_at, new.deleted)
    on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted;
  elsif new.coleccion = 'personas' then
    insert into public.registros (id, user_id, coleccion, data, updated_at, deleted)
    values ('vvp:' || new.id, new.user_id, 'vista_vendedor', jsonb_build_object('tipo', 'permisos', 'personaId', new.id,
      'catalogoGeneral', coalesce((new.data->>'catalogoGeneral')::boolean, false)), new.updated_at, new.deleted)
    on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted;
  elsif new.coleccion = 'ajustes' then
    insert into public.registros (id, user_id, coleccion, data, updated_at, deleted)
    values ('vvaj:' || new.user_id, new.user_id, 'vista_vendedor', jsonb_strip_nulls(jsonb_build_object(
      'tipo', 'ajustes', 'usura', new.data->'usura', 'moneda', new.data->'moneda', 'locale', new.data->'locale',
      'decimales', new.data->'decimales', 'prestamistaNombre', new.data->'prestamistaNombre')), new.updated_at, false)
    on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at;
  end if;
  return null;
end $$;
-- El rol de inventario no cambia el precio de venta (sí el costo): se conserva el que ya tenía el producto.
create or replace function public.proteger_precio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.rol_de(auth.uid()) = 'inventario' then
    if tg_op = 'UPDATE' then
      new.data := (new.data - 'precio' - 'precioAuto') || jsonb_strip_nulls(jsonb_build_object('precio', old.data->'precio', 'precioAuto', old.data->'precioAuto'));
    else
      new.data := new.data - 'precio' - 'precioAuto';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_proteger_precio on public.registros;
create trigger trg_proteger_precio before insert or update on public.registros
for each row when (new.coleccion = 'productos') execute function public.proteger_precio();

drop trigger if exists trg_espejo_vendedor on public.registros;
create trigger trg_espejo_vendedor after insert or update on public.registros
for each row when (new.coleccion in ('prestamos', 'ajustes', 'personas')) execute function public.espejo_vendedor();
-- crear la vista para lo que ya existe
update public.registros set updated_at = updated_at where coleccion in ('ajustes', 'personas') or (coleccion = 'prestamos' and data->>'clase' = 'consignacion');
-- Sin política de DELETE: los borrados son lógicos (deleted = true).
revoke all on public.registros from anon;
grant select, insert, update on public.registros to authenticated;

-- ---------- 4. Funciones que usa la app ----------
create or replace function public.mi_acceso() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('rol', public.rol_de(auth.uid()), 'espacio', public.espacio_de(auth.uid()),
    'nombre', (select nombre from public.miembros where user_id = auth.uid()), 'persona', public.persona_de(auth.uid()))
$$;

create or replace function public.solo_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if public.rol_de(auth.uid()) <> 'admin' then raise exception 'Solo la administradora puede hacer esto.'; end if;
end $$;

drop function if exists public.dar_acceso(text, text, text);
create or replace function public.dar_acceso(p_email text, p_rol text, p_nombre text, p_persona text default null) returns json
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  perform public.solo_admin();
  if p_rol not in ('socio', 'inventario', 'vendedor') then raise exception 'Rol no válido.'; end if;
  if p_rol = 'vendedor' and not exists (select 1 from public.registros where id = p_persona and coleccion = 'personas' and user_id = auth.uid() and not deleted) then
    raise exception 'Elige la persona registrada que corresponde a este vendedor (y sincroniza antes, si la acabas de crear).';
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'No existe un usuario con el correo %. Créelo primero en Supabase: Authentication > Users > Add user.', p_email; end if;
  if uid = auth.uid() or exists (select 1 from public.administradores where user_id = uid) then raise exception 'Ese usuario es administrador.'; end if;
  if exists (select 1 from public.miembros where user_id = uid and owner_id <> auth.uid()) then raise exception 'Ese usuario pertenece a otro espacio.'; end if;
  insert into public.miembros (user_id, owner_id, email, nombre, rol, activo, persona_id)
  values (uid, auth.uid(), lower(trim(p_email)), nullif(trim(p_nombre), ''), p_rol, true, case when p_rol = 'vendedor' then p_persona end)
  on conflict (user_id) do update set rol = excluded.rol, nombre = coalesce(excluded.nombre, public.miembros.nombre), activo = true,
    persona_id = excluded.persona_id, actualizado = now();
  return json_build_object('ok', true, 'user_id', uid);
end $$;

create or replace function public.quitar_acceso(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  perform public.solo_admin();
  update public.miembros set activo = false, actualizado = now() where user_id = p_user and owner_id = auth.uid();
  delete from auth.sessions where user_id = p_user;
end $$;

drop function if exists public.usuarios_del_espacio();
create or replace function public.usuarios_del_espacio() returns table (user_id uuid, email text, nombre text, rol text, activo boolean, ultimo_ingreso timestamptz, persona_id text)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  perform public.solo_admin();
  return query
    select u.id, u.email::text, 'Tú (administradora)'::text, 'admin'::text, true, u.last_sign_in_at, null::text from auth.users u where u.id = auth.uid()
    union all
    select m.user_id, m.email, m.nombre, m.rol, m.activo, u.last_sign_in_at, m.persona_id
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

revoke all on function public.mi_acceso(), public.dar_acceso(text, text, text, text), public.quitar_acceso(uuid),
  public.usuarios_del_espacio(), public.sesiones_del_espacio(), public.cerrar_sesion(uuid) from public, anon;
grant execute on function public.mi_acceso(), public.dar_acceso(text, text, text, text), public.quitar_acceso(uuid),
  public.usuarios_del_espacio(), public.sesiones_del_espacio(), public.cerrar_sesion(uuid) to authenticated;
