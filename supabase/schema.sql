-- ============================================================
-- Marcador Paintball · base de datos compartida (Peras Recon)
-- Pega todo este archivo en Supabase → SQL Editor → New query → Run.
-- Se puede correr más de una vez sin romper nada.
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- Grupo (equipo) con código de acceso. El código se guarda cifrado.
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code_hash text not null,
  created_at timestamptz not null default now()
);

-- Dueño del grupo: quien lo creó (puede cambiar el código)
alter table public.groups add column if not exists owner_user uuid;

-- Celulares (usuarios anónimos) que entraron con el código
create table if not exists public.members (
  user_id uuid not null,
  group_id uuid not null references public.groups(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, group_id)
);

-- Jugadores y partidas confirmadas (el contenido va en "data", igual que en la app)
create table if not exists public.players (
  id text primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create table if not exists public.matches (
  id text primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index if not exists players_group_idx on public.players(group_id);
create index if not exists matches_group_idx on public.matches(group_id);

-- Partida en vivo: el admin la publica con un código para que otros se unan
create table if not exists public.live_matches (
  code text primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  admin_user uuid not null default auth.uid(),
  state jsonb not null default '{}'::jsonb,
  status text not null default 'live' check (status in ('live', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Reportes de los jugadores ("eliminé a…", "me eliminaron"); el admin los confirma
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.live_matches(code) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  kind text not null check (kind in ('elim', 'out')),
  round int not null default 1,
  shooter text,
  victim text,
  reporter_player text,
  reporter_user uuid not null default auth.uid(),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  created_at timestamptz not null default now()
);
create index if not exists reports_code_idx on public.reports(code);

-- updated_at automático
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;
drop trigger if exists players_touch on public.players;
create trigger players_touch before update on public.players for each row execute function public.touch_updated_at();
drop trigger if exists matches_touch on public.matches;
create trigger matches_touch before update on public.matches for each row execute function public.touch_updated_at();
drop trigger if exists live_touch on public.live_matches;
create trigger live_touch before update on public.live_matches for each row execute function public.touch_updated_at();

-- ¿El celular actual es miembro del grupo?
create or replace function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.group_id = g and m.user_id = auth.uid());
$$;

-- Crear el grupo (solo se puede una vez: la primera persona que configura la app)
create or replace function public.create_group(p_name text, p_code text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'sin_sesion'; end if;
  if length(coalesce(trim(p_code), '')) < 6 then raise exception 'codigo_corto'; end if;
  if exists (select 1 from public.groups) then raise exception 'grupo_existe'; end if;
  insert into public.groups(name, code_hash, owner_user)
    values (coalesce(nullif(trim(p_name), ''), 'Peras Recon'), extensions.crypt(trim(p_code), extensions.gen_salt('bf')), auth.uid())
    returning id into gid;
  insert into public.members(user_id, group_id) values (auth.uid(), gid);
  return json_build_object('id', gid, 'name', coalesce(nullif(trim(p_name), ''), 'Peras Recon'));
end $$;

-- Unirse con el código del grupo
create or replace function public.join_group(p_code text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare gid uuid; gname text;
begin
  if auth.uid() is null then raise exception 'sin_sesion'; end if;
  select g.id, g.name into gid, gname from public.groups g
    where g.code_hash = extensions.crypt(trim(coalesce(p_code, '')), g.code_hash) limit 1;
  if gid is null then
    perform pg_sleep(1); -- frena a quien intente adivinar códigos
    raise exception 'codigo_invalido';
  end if;
  insert into public.members(user_id, group_id) values (auth.uid(), gid) on conflict do nothing;
  return json_build_object('id', gid, 'name', gname);
end $$;

-- Grupos creados antes de existir owner_user: el dueño es el primer celular que entró
update public.groups g set owner_user = (select m.user_id from public.members m where m.group_id = g.id order by m.created_at limit 1)
  where g.owner_user is null;

-- Potencia de fuego por tipo y modo (para el sorteo): la define solo el dueño, todos la usan
alter table public.groups add column if not exists fire jsonb;

-- ¿Sigo en el grupo? ¿Soy el dueño? ¿Qué potencia de fuego usa el grupo?
create or replace function public.group_role() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'member', exists (select 1 from public.members m where m.user_id = auth.uid()),
    'owner', exists (select 1 from public.groups g join public.members m on m.group_id = g.id where m.user_id = auth.uid() and g.owner_user = auth.uid()),
    'fire', (select g.fire from public.groups g join public.members m on m.group_id = g.id where m.user_id = auth.uid() limit 1));
$$;

-- Cambiar la potencia de fuego (solo el dueño). Valores de 0 a 10 para cada tipo y modo.
create or replace function public.set_group_fire(p_fire jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare gid uuid; t text; md text; v numeric; clean jsonb := '{}'::jsonb;
begin
  select g.id into gid from public.groups g join public.members m on m.group_id = g.id
    where m.user_id = auth.uid() and g.owner_user = auth.uid() limit 1;
  if gid is null then raise exception 'no_autorizado'; end if;
  foreach t in array array['mag', 'woods', 'speed'] loop
    clean := clean || jsonb_build_object(t, '{}'::jsonb);
    foreach md in array array['semi', 'auto'] loop
      if coalesce(jsonb_typeof(p_fire -> t -> md), '') <> 'number' then raise exception 'potencia_invalida'; end if;
      v := (p_fire -> t ->> md)::numeric;
      if v < 0 or v > 10 then raise exception 'potencia_invalida'; end if;
      clean := jsonb_set(clean, array[t, md], to_jsonb(v));
    end loop;
  end loop;
  update public.groups set fire = clean where id = gid;
  return json_build_object('ok', true, 'fire', clean);
end $$;
revoke all on function public.set_group_fire(jsonb) from public, anon;
grant execute on function public.set_group_fire(jsonb) to authenticated;

-- Cambiar el código (solo el dueño). Con p_kick = true, todos los demás tienen que volver a entrar con el nuevo.
create or replace function public.change_group_code(p_code text, p_kick boolean default false) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare gid uuid; n int := 0;
begin
  select g.id into gid from public.groups g join public.members m on m.group_id = g.id
    where m.user_id = auth.uid() and g.owner_user = auth.uid() limit 1;
  if gid is null then raise exception 'no_autorizado'; end if;
  if length(coalesce(trim(p_code), '')) < 6 then raise exception 'codigo_corto'; end if;
  update public.groups set code_hash = extensions.crypt(trim(p_code), extensions.gen_salt('bf')) where id = gid;
  if p_kick then
    delete from public.members where group_id = gid and user_id <> auth.uid();
    get diagnostics n = row_count;
  end if;
  return json_build_object('ok', true, 'removed', n);
end $$;

revoke all on function public.group_role() from public, anon;
revoke all on function public.change_group_code(text, boolean) from public, anon;
grant execute on function public.group_role() to authenticated;
grant execute on function public.change_group_code(text, boolean) to authenticated;

revoke all on function public.create_group(text, text) from public, anon;
revoke all on function public.join_group(text) from public, anon;
revoke all on function public.is_member(uuid) from public, anon;
grant execute on function public.create_group(text, text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;

-- ---------- Reglas de seguridad (RLS) ----------
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.players enable row level security;
alter table public.matches enable row level security;
alter table public.live_matches enable row level security;
alter table public.reports enable row level security;

revoke select on public.groups from authenticated;
grant select (id, name, created_at) on public.groups to authenticated;
grant select on public.members to authenticated;
grant select, insert, update on public.players, public.matches, public.live_matches, public.reports to authenticated;

drop policy if exists groups_read on public.groups;
create policy groups_read on public.groups for select to authenticated using (public.is_member(id));

drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (user_id = auth.uid());

drop policy if exists players_read on public.players;
create policy players_read on public.players for select to authenticated using (public.is_member(group_id));
drop policy if exists players_insert on public.players;
create policy players_insert on public.players for insert to authenticated with check (public.is_member(group_id));
drop policy if exists players_update on public.players;
create policy players_update on public.players for update to authenticated using (public.is_member(group_id)) with check (public.is_member(group_id));

drop policy if exists matches_read on public.matches;
create policy matches_read on public.matches for select to authenticated using (public.is_member(group_id));
drop policy if exists matches_insert on public.matches;
create policy matches_insert on public.matches for insert to authenticated with check (public.is_member(group_id));
drop policy if exists matches_update on public.matches;
create policy matches_update on public.matches for update to authenticated using (public.is_member(group_id)) with check (public.is_member(group_id));

drop policy if exists live_read on public.live_matches;
create policy live_read on public.live_matches for select to authenticated using (public.is_member(group_id));
drop policy if exists live_insert on public.live_matches;
create policy live_insert on public.live_matches for insert to authenticated with check (public.is_member(group_id) and admin_user = auth.uid());
drop policy if exists live_update on public.live_matches;
create policy live_update on public.live_matches for update to authenticated using (admin_user = auth.uid()) with check (admin_user = auth.uid());

drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports for select to authenticated using (public.is_member(group_id));
drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated with check (
  public.is_member(group_id) and reporter_user = auth.uid()
  and exists (select 1 from public.live_matches lm where lm.code = reports.code and lm.group_id = reports.group_id and lm.status = 'live')
);
drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports for update to authenticated using (
  exists (select 1 from public.live_matches lm where lm.code = reports.code and lm.admin_user = auth.uid())
);

-- ---------- Perfiles protegidos ----------
-- Cada jugador con perfil queda ligado al celular que lo eligió como "yo" (owner_user).
-- Solo ese celular cambia su nombre y marcadoras o lo borra. El dueño del grupo puede borrarlo o liberarlo.
-- Los demás solo pueden actualizar "last" (la marcadora con la que jugó la última vez, que pone el admin de la partida).
alter table public.players add column if not exists owner_user uuid;
create index if not exists players_updated_idx on public.players(group_id, updated_at);
create index if not exists matches_updated_idx on public.matches(group_id, updated_at);

create or replace function public.players_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return new; end if; -- SQL Editor / administración
  if current_setting('peras.owner_change', true) = 'on' then return new; end if; -- claim_player / release_player
  if tg_op = 'INSERT' then
    -- Un jugador nuevo con perfil es de quien lo crea
    new.owner_user := case when new.data ->> 'profile' = 'true' and not new.deleted then uid else null end;
    return new;
  end if;
  new.group_id := old.group_id;
  if old.owner_user is null or old.owner_user = uid then
    new.owner_user := old.owner_user; -- se reclama solo con claim_player
    return new;
  end if;
  -- Perfil de otra persona
  new.owner_user := old.owner_user;
  if new.deleted and not old.deleted and exists (select 1 from public.groups g where g.id = old.group_id and g.owner_user = uid) then
    return new; -- el dueño del grupo puede borrarlo
  end if;
  new.deleted := old.deleted;
  new.data := case when new.data ? 'last' then jsonb_set(old.data, '{last}', new.data -> 'last') else old.data end;
  return new;
end $$;
drop trigger if exists players_guard on public.players;
create trigger players_guard before insert or update on public.players for each row execute function public.players_guard();

-- "Este jugador soy yo": liga el perfil a este celular si está libre (y suelta cualquier otro que tuviera)
create or replace function public.claim_player(p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare r public.players%rowtype;
begin
  if auth.uid() is null then raise exception 'sin_sesion'; end if;
  select * into r from public.players where id = p_id;
  if not found or not public.is_member(r.group_id) then return json_build_object('ok', false, 'reason', 'no_existe'); end if;
  if r.deleted then return json_build_object('ok', false, 'reason', 'borrado'); end if;
  if r.owner_user is not null and r.owner_user <> auth.uid() then return json_build_object('ok', false, 'reason', 'ocupado'); end if;
  perform set_config('peras.owner_change', 'on', true);
  update public.players set owner_user = null where owner_user = auth.uid() and group_id = r.group_id and id <> p_id;
  update public.players set owner_user = auth.uid(), data = jsonb_set(data, '{profile}', 'true'::jsonb) where id = p_id;
  perform set_config('peras.owner_change', 'off', true);
  return json_build_object('ok', true);
end $$;

-- Liberar un perfil (solo el dueño del grupo): la persona lo vuelve a reclamar desde su celular nuevo
create or replace function public.release_player(p_id text) returns json
language plpgsql security definer set search_path = public as $$
declare gid uuid;
begin
  select p.group_id into gid from public.players p join public.groups g on g.id = p.group_id
    where p.id = p_id and g.owner_user = auth.uid() and public.is_member(p.group_id);
  if gid is null then raise exception 'no_autorizado'; end if;
  perform set_config('peras.owner_change', 'on', true);
  update public.players set owner_user = null where id = p_id;
  perform set_config('peras.owner_change', 'off', true);
  return json_build_object('ok', true);
end $$;

revoke all on function public.claim_player(text) from public, anon;
revoke all on function public.release_player(text) from public, anon;
revoke all on function public.players_guard() from public, anon, authenticated;
grant execute on function public.claim_player(text) to authenticated;
grant execute on function public.release_player(text) to authenticated;