-- Tymovka: schéma, zabezpečení (RLS), realtime a funkce.
-- Lze spustit opakovaně. Klienti smí tabulky jen číst; všechny zápisy jdou přes funkce níže,
-- admin funkce ověřují heslo na serveru (uložené jen jako SHA-256 hash).

-- ───────────────────────── Tabulky ─────────────────────────

create table if not exists public.game_state (
  id                 int primary key default 1 check (id = 1),
  status             text not null default 'SETUP' check (status in ('SETUP', 'ACTIVE', 'ENDED')),
  -- [{"kind":"image","src":"https://..."}, {"kind":"emoji","src":"🦊"}]
  images             jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  instructions       text not null default '',
  assignment_locked  boolean not null default false,
  round              int not null default 1,
  bad_nickname_count int not null default 0,
  updated_at         timestamptz not null default now()
);
insert into public.game_state (id) values (1) on conflict (id) do nothing;

create table if not exists public.assignments (
  user_uuid    text primary key check (char_length(user_uuid) between 8 and 64),
  image_index  int not null check (image_index >= 0),
  nickname     text not null default '' check (char_length(nickname) <= 40),
  is_joke_name boolean not null default false,
  locked       boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists assignments_image_index_idx on public.assignments (image_index);

create table if not exists public.bad_nickname_attempts (
  id         bigint generated always as identity primary key,
  user_uuid  text not null,
  nickname   text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_config (
  id            int primary key default 1 check (id = 1),
  password_hash text not null
);
insert into public.admin_config (id, password_hash)
values (1, encode(sha256(convert_to('jentozkousej', 'UTF8')), 'hex'))
on conflict (id) do nothing;

-- ───────────────────────── RLS ─────────────────────────

alter table public.game_state            enable row level security;
alter table public.assignments           enable row level security;
alter table public.bad_nickname_attempts enable row level security;
alter table public.admin_config          enable row level security;

drop policy if exists "game_state read" on public.game_state;
create policy "game_state read" on public.game_state for select to anon, authenticated using (true);

drop policy if exists "assignments read" on public.assignments;
create policy "assignments read" on public.assignments for select to anon, authenticated using (true);

revoke insert, update, delete, truncate on public.game_state, public.assignments from anon, authenticated;
revoke all on public.bad_nickname_attempts, public.admin_config from anon, authenticated;

-- ───────────────────────── Realtime ─────────────────────────

do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_state') then
    alter publication supabase_realtime add table public.game_state;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'assignments') then
    alter publication supabase_realtime add table public.assignments;
  end if;
end $$;

alter table public.assignments replica identity full; -- DELETE nese celý řádek

-- ───────────────────────── Pomocné funkce ─────────────────────────

create or replace function public._assert_admin(p_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from admin_config
    where password_hash = encode(sha256(convert_to(coalesce(p_password, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'Špatné heslo' using errcode = '28P01';
  end if;
end;
$$;

-- Zamkne singleton řádek → zápisy do assignments jdou za sebou,
-- takže dva souběžní hráči nikdy nevidí stejné (zastaralé) počty.
create or replace function public._lock_game() returns public.game_state
language sql security definer set search_path = public as $$
  select * from game_state where id = 1 for update;
$$;

-- ───────────────────────── Hráč ─────────────────────────

-- Přiřadí hráče do týmu s nejmenším počtem lidí (shoda → náhodně mezi nejmenšími).
create or replace function public.join_game(p_user_uuid text, p_nickname text, p_is_joke boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  g       game_state;
  n       int;
  pick    int;
  row_out assignments;
begin
  if p_user_uuid is null or char_length(p_user_uuid) not between 8 and 64 then
    raise exception 'Neplatné ID hráče';
  end if;

  g := _lock_game();

  select * into row_out from assignments where user_uuid = p_user_uuid;
  if found then
    return jsonb_build_object('status', 'ok', 'assignment', to_jsonb(row_out));
  end if;

  if g.status <> 'ACTIVE' then
    return jsonb_build_object('status', 'not_active');
  end if;
  if g.assignment_locked then
    return jsonb_build_object('status', 'locked');
  end if;

  n := jsonb_array_length(g.images);
  if n = 0 then
    return jsonb_build_object('status', 'no_symbols');
  end if;

  select s.idx into pick
  from generate_series(0, n - 1) as s(idx)
  left join assignments a on a.image_index = s.idx
  group by s.idx
  order by count(a.user_uuid), random()
  limit 1;

  insert into assignments (user_uuid, image_index, nickname, is_joke_name)
  values (p_user_uuid, pick, left(btrim(coalesce(p_nickname, '')), 40), coalesce(p_is_joke, false))
  returning * into row_out;

  return jsonb_build_object('status', 'ok', 'assignment', to_jsonb(row_out));
end;
$$;

create or replace function public.report_bad_nickname(p_user_uuid text, p_nickname text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into bad_nickname_attempts (user_uuid, nickname)
  values (left(coalesce(p_user_uuid, ''), 64), left(coalesce(p_nickname, ''), 60));
  update game_state set bad_nickname_count = bad_nickname_count + 1 where id = 1;
end;
$$;

-- ───────────────────────── Admin ─────────────────────────

create or replace function public.admin_login(p_password text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  return true;
exception when sqlstate '28P01' then
  return false;
end;
$$;

create or replace function public.admin_set_symbols(p_password text, p_images jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  if jsonb_typeof(p_images) <> 'array' then
    raise exception 'Symboly musí být pole';
  end if;
  if jsonb_array_length(p_images) > 20 then
    raise exception 'Maximálně 20 symbolů';
  end if;
  perform _lock_game();
  if exists (select 1 from assignments where image_index >= jsonb_array_length(p_images)) then
    raise exception 'Nelze odebrat symbol, ve kterém jsou hráči. Nejdřív je přeřaďte.';
  end if;
  update game_state set images = p_images, updated_at = now() where id = 1;
end;
$$;

create or replace function public.admin_set_instructions(p_password text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update game_state set instructions = left(coalesce(p_text, ''), 2000), updated_at = now() where id = 1;
end;
$$;

create or replace function public.admin_set_status(p_password text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  g game_state;
begin
  perform _assert_admin(p_password);
  if p_status not in ('SETUP', 'ACTIVE', 'ENDED') then
    raise exception 'Neplatný stav';
  end if;
  g := _lock_game();
  if p_status = 'ACTIVE' and jsonb_array_length(g.images) < 2 then
    raise exception 'Přidejte alespoň 2 symboly';
  end if;
  update game_state set status = p_status, updated_at = now() where id = 1;
end;
$$;

-- Nové kolo: smaže všechna přiřazení a vrátí hru do přípravy.
create or replace function public.admin_new_round(p_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  perform _lock_game();
  delete from assignments where true;
  delete from bad_nickname_attempts where true;
  update game_state
     set status = 'SETUP', round = round + 1, assignment_locked = false,
         bad_nickname_count = 0, updated_at = now()
   where id = 1;
end;
$$;

create or replace function public.admin_set_assignment_lock(p_password text, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update game_state set assignment_locked = coalesce(p_locked, false), updated_at = now() where id = 1;
end;
$$;

create or replace function public.admin_move_player(p_password text, p_user_uuid text, p_index int) returns void
language plpgsql security definer set search_path = public as $$
declare
  g game_state;
begin
  perform _assert_admin(p_password);
  g := _lock_game();
  if p_index < 0 or p_index >= jsonb_array_length(g.images) then
    raise exception 'Neplatný tým';
  end if;
  update assignments set image_index = p_index where user_uuid = p_user_uuid;
end;
$$;

create or replace function public.admin_delete_player(p_password text, p_user_uuid text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  perform _lock_game();
  delete from assignments where user_uuid = p_user_uuid;
end;
$$;

create or replace function public.admin_set_player_lock(p_password text, p_user_uuid text, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update assignments set locked = coalesce(p_locked, false) where user_uuid = p_user_uuid;
end;
$$;

create or replace function public.admin_set_team_lock(p_password text, p_index int, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update assignments set locked = coalesce(p_locked, false) where image_index = p_index;
end;
$$;

create or replace function public.admin_rename_player(p_password text, p_user_uuid text, p_nickname text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update assignments
     set nickname = left(btrim(coalesce(p_nickname, '')), 40), is_joke_name = false
   where user_uuid = p_user_uuid;
end;
$$;

-- Vyrovnání týmů: přesouvá jen odemčené hráče (nejpozději připojené první),
-- dokud rozdíl největší–nejmenší tým není ≤ 1 (nebo už nejde nic přesunout).
-- p_apply = false → jen návrh (nic se neuloží), true → provede.
-- Deterministické: schválený návrh = provedené přesuny, pokud se mezitím nic nezměnilo.
create or replace function public.admin_rebalance(p_password text, p_apply boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g      game_state;
  n      int;
  moves  jsonb := '[]'::jsonb;
  src    int;
  dst    int;
  src_c  int;
  dst_c  int;
  victim assignments;
  guard  int := 0;
begin
  perform _assert_admin(p_password);
  g := _lock_game();
  n := jsonb_array_length(g.images);
  if n < 2 then
    return moves;
  end if;

  begin
    loop
      guard := guard + 1;
      exit when guard > 1000;

      select s.idx, count(a.user_uuid) into dst, dst_c
      from generate_series(0, n - 1) s(idx)
      left join assignments a on a.image_index = s.idx
      group by s.idx
      order by count(a.user_uuid), s.idx
      limit 1;

      src := null;
      select s.idx, count(a.user_uuid) into src, src_c
      from generate_series(0, n - 1) s(idx)
      join assignments a on a.image_index = s.idx
      group by s.idx
      having bool_or(not a.locked)
      order by count(a.user_uuid) desc, s.idx
      limit 1;

      exit when src is null or src_c - dst_c <= 1;

      select * into victim from assignments
      where image_index = src and not locked
      order by created_at desc, user_uuid
      limit 1;

      update assignments set image_index = dst where user_uuid = victim.user_uuid;
      moves := moves || jsonb_build_object(
        'user_uuid', victim.user_uuid, 'nickname', victim.nickname, 'from', src, 'to', dst);
    end loop;

    if not coalesce(p_apply, false) then
      raise exception using errcode = 'P0901', message = 'dry-run';
    end if;
  exception when sqlstate 'P0901' then
    null; -- návrh: změny v bloku se vrátí, proměnná moves zůstane
  end;

  return moves;
end;
$$;

-- Zamíchání: odemčené hráče náhodně rozhodí, vždy do nejmenšího týmu
-- (počítáno včetně zamčených), takže týmy zůstanou vyrovnané.
create or replace function public.admin_shuffle(p_password text) returns int
language plpgsql security definer set search_path = public as $$
declare
  g      game_state;
  n      int;
  counts int[];
  p      record;
  best   int;
  moved  int := 0;
  i      int;
begin
  perform _assert_admin(p_password);
  g := _lock_game();
  n := jsonb_array_length(g.images);
  if n < 2 then
    return 0;
  end if;

  counts := array_fill(0, array[n]);
  for p in select image_index from assignments where locked and image_index < n loop
    counts[p.image_index + 1] := counts[p.image_index + 1] + 1;
  end loop;

  for p in select user_uuid, image_index from assignments where not locked order by random() loop
    best := null;
    for i in (select x from generate_series(1, n) x order by random()) loop
      if best is null or counts[i] < counts[best] then
        best := i;
      end if;
    end loop;
    counts[best] := counts[best] + 1;
    if p.image_index <> best - 1 then
      moved := moved + 1;
    end if;
    update assignments set image_index = best - 1 where user_uuid = p.user_uuid;
  end loop;

  return moved;
end;
$$;

create or replace function public.admin_bad_nicknames(p_password text)
returns table (nickname text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  return query
    select b.nickname, b.created_at from bad_nickname_attempts b
    order by b.created_at desc limit 200;
end;
$$;

create or replace function public.admin_change_password(p_password text, p_new_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  if char_length(coalesce(p_new_password, '')) < 6 then
    raise exception 'Heslo musí mít aspoň 6 znaků';
  end if;
  update admin_config
     set password_hash = encode(sha256(convert_to(p_new_password, 'UTF8')), 'hex')
   where id = 1;
end;
$$;

-- ───────────────────────── Oprávnění k funkcím ─────────────────────────

revoke execute on function public._assert_admin(text) from public, anon, authenticated;
revoke execute on function public._lock_game()        from public, anon, authenticated;

grant execute on function public.join_game(text, text, boolean)             to anon, authenticated;
grant execute on function public.report_bad_nickname(text, text)            to anon, authenticated;
grant execute on function public.admin_login(text)                          to anon, authenticated;
grant execute on function public.admin_set_symbols(text, jsonb)             to anon, authenticated;
grant execute on function public.admin_set_instructions(text, text)         to anon, authenticated;
grant execute on function public.admin_set_status(text, text)               to anon, authenticated;
grant execute on function public.admin_new_round(text)                      to anon, authenticated;
grant execute on function public.admin_set_assignment_lock(text, boolean)   to anon, authenticated;
grant execute on function public.admin_move_player(text, text, int)         to anon, authenticated;
grant execute on function public.admin_delete_player(text, text)            to anon, authenticated;
grant execute on function public.admin_set_player_lock(text, text, boolean) to anon, authenticated;
grant execute on function public.admin_set_team_lock(text, int, boolean)    to anon, authenticated;
grant execute on function public.admin_rename_player(text, text, text)      to anon, authenticated;
grant execute on function public.admin_rebalance(text, boolean)             to anon, authenticated;
grant execute on function public.admin_shuffle(text)                        to anon, authenticated;
grant execute on function public.admin_bad_nicknames(text)                  to anon, authenticated;
grant execute on function public.admin_change_password(text, text)          to anon, authenticated;

-- ───────────────────────── Storage: nahrané fotky symbolů ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('symbols', 'symbols', true, 3145728, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "symbols upload" on storage.objects;
create policy "symbols upload" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'symbols');
