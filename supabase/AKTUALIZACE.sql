-- Tymovka: aktualizace databáze (důvody trestů, přelosování, otázky, prezentace).
-- Vložte CELÝ tento text do Supabase → SQL Editor → New query a dejte Run.
-- Pokud se Supabase zeptá na „destructive operations“, potvrďte – nic se nesmaže, jen se nahradí staré verze funkcí.

-- Organizátor vidí, co hráč původně napsal a proč dostal trestné jméno.
-- Spouští se po 20261218000000_tymovka.sql; jde pustit opakovaně.

alter table public.bad_nickname_attempts
  add column if not exists kind text not null default 'offensive';

-- report_bad_nickname: nový parametr p_kind ('offensive' = trest, 'egg' = jen sprostá hláška)
drop function if exists public.report_bad_nickname(text, text);
create or replace function public.report_bad_nickname(p_user_uuid text, p_nickname text, p_kind text default 'offensive')
returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into bad_nickname_attempts (user_uuid, nickname, kind)
  values (left(coalesce(p_user_uuid, ''), 64),
          left(coalesce(p_nickname, ''), 60),
          case when p_kind = 'egg' then 'egg' else 'offensive' end);
  update game_state set bad_nickname_count = bad_nickname_count + 1 where id = 1;
end;
$$;

-- admin_bad_nicknames: navíc vrací, kdo to napsal a jakého typu to bylo
drop function if exists public.admin_bad_nicknames(text);
create or replace function public.admin_bad_nicknames(p_password text)
returns table (user_uuid text, nickname text, kind text, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  return query
    select b.user_uuid, b.nickname, b.kind, b.created_at from bad_nickname_attempts b
    order by b.created_at desc limit 500;
end;
$$;

grant execute on function public.report_bad_nickname(text, text, text) to anon, authenticated;
grant execute on function public.admin_bad_nicknames(text)             to anon, authenticated;

notify pgrst, 'reload schema';

-- 1) Přelosování: stejní lidé (s přezdívkami) dostanou nové týmy a začne další kolo.
-- 2) Otázky: organizátor položí otázku všem nebo jednomu hráči, hráč odpoví z telefonu.
-- 3) Prezentace: losování, který tým řekne svůj názor (každý tým jednou, pak znovu).
-- Spouští se po předchozích dvou souborech; jde pustit opakovaně.
--
-- p_keep: UUID hráčů, kteří zůstávají (ostatní se odeberou). null = nechat všechny.
-- Zamčení hráči zůstanou ve svém týmu. Ostatní jdou vždy do nejmenšího týmu,
-- a pokud je na výběr, raději do jiného, než měli doteď.

alter table public.game_state add column if not exists presenting_team int;
alter table public.game_state add column if not exists presented int[] not null default '{}';

create or replace function public.admin_reshuffle_round(p_password text, p_keep text[] default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g       game_state;
  n       int;
  counts  int[];
  p       record;
  best    int;
  i       int;
  removed int := 0;
  moved   int := 0;
begin
  perform _assert_admin(p_password);
  g := _lock_game();
  n := jsonb_array_length(g.images);
  if n < 2 then
    raise exception 'Nastavte aspoň 2 týmy.';
  end if;

  if p_keep is not null then
    delete from assignments where not (user_uuid = any (p_keep));
    get diagnostics removed = row_count;
  end if;

  counts := array_fill(0, array[n]);
  for p in select image_index from assignments where locked and image_index < n loop
    counts[p.image_index + 1] := counts[p.image_index + 1] + 1;
  end loop;

  for p in select user_uuid, image_index from assignments where not locked or image_index >= n order by random() loop
    best := null;
    for i in (select x from generate_series(1, n) x order by random()) loop
      if best is null
         or counts[i] < counts[best]
         or (counts[i] = counts[best] and best - 1 = p.image_index and i - 1 <> p.image_index) then
        best := i;
      end if;
    end loop;
    counts[best] := counts[best] + 1;
    if p.image_index <> best - 1 then
      moved := moved + 1;
    end if;
    update assignments set image_index = best - 1, locked = false where user_uuid = p.user_uuid;
  end loop;

  update game_state
     set status = 'ACTIVE', round = round + 1, assignment_locked = false,
         presenting_team = null, presented = '{}', updated_at = now()
   where id = 1;

  return jsonb_build_object(
    'players', (select count(*) from assignments),
    'removed', removed,
    'moved', moved
  );
end;
$$;

grant execute on function public.admin_reshuffle_round(text, text[]) to anon, authenticated;

-- ───────────────────────── Otázky ─────────────────────────
-- Tabulky nejsou pro anon čitelné (osobní otázky vidí jen adresát) – vše přes funkce.
-- Změna se hráčům i adminovi ohlásí zvýšením game_state.question_seq (ten jde realtime).

alter table public.game_state add column if not exists question_seq int not null default 0;

create table if not exists public.questions (
  id          bigint generated always as identity primary key,
  target_uuid text,                         -- null = otázka pro všechny
  body        text not null check (char_length(body) between 1 and 300),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.answers (
  question_id bigint not null references public.questions(id) on delete cascade,
  user_uuid   text   not null,
  nickname    text   not null default '',
  body        text   not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now(),
  primary key (question_id, user_uuid)
);

alter table public.questions enable row level security;
alter table public.answers   enable row level security;
revoke all on public.questions, public.answers from anon, authenticated;

create or replace function public._bump_questions() returns void
language sql security definer set search_path = public as $$
  update game_state set question_seq = question_seq + 1 where id = 1;
$$;
revoke execute on function public._bump_questions() from public, anon, authenticated;

-- Hráč: aktivní otázky pro všechny + pro něj, bez těch, na které už odpověděl.
create or replace function public.player_questions(p_user_uuid text)
returns table (id bigint, body text, personal boolean)
language sql security definer set search_path = public as $$
  select q.id, q.body, q.target_uuid is not null
    from questions q
   where q.active
     and (q.target_uuid is null or q.target_uuid = p_user_uuid)
     and not exists (select 1 from answers a where a.question_id = q.id and a.user_uuid = p_user_uuid)
   order by q.created_at;
$$;

create or replace function public.answer_question(p_user_uuid text, p_question_id bigint, p_answer text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  q questions;
  nick text;
begin
  if coalesce(trim(p_answer), '') = '' or char_length(coalesce(p_user_uuid, '')) < 8 then
    return false;
  end if;
  select * into q from questions where id = p_question_id and active;
  if not found or (q.target_uuid is not null and q.target_uuid <> p_user_uuid) then
    return false;
  end if;
  select nickname into nick from assignments where user_uuid = p_user_uuid;
  insert into answers (question_id, user_uuid, nickname, body)
  values (q.id, p_user_uuid, coalesce(nick, ''), left(trim(p_answer), 500))
  on conflict (question_id, user_uuid) do update set body = excluded.body, created_at = now();
  perform _bump_questions();
  return true;
end;
$$;

-- Admin: položit otázku. Nová otázka pro všechny ukončí tu předchozí pro všechny.
create or replace function public.admin_ask(p_password text, p_body text, p_target_uuid text default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  new_id bigint;
begin
  perform _assert_admin(p_password);
  if coalesce(trim(p_body), '') = '' then
    raise exception 'Napište otázku.';
  end if;
  if p_target_uuid is null then
    update questions set active = false where active and target_uuid is null;
  end if;
  insert into questions (target_uuid, body) values (p_target_uuid, left(trim(p_body), 300))
  returning id into new_id;
  perform _bump_questions();
  return new_id;
end;
$$;

create or replace function public.admin_close_question(p_password text, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update questions set active = false where id = p_id;
  perform _bump_questions();
end;
$$;

-- Admin: otázky (nejnovější první) i s odpověďmi.
create or replace function public.admin_questions(p_password text)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', q.id, 'body', q.body, 'target_uuid', q.target_uuid, 'active', q.active, 'created_at', q.created_at,
             'answers', coalesce((
               select jsonb_agg(jsonb_build_object('user_uuid', a.user_uuid, 'nickname', coalesce(s.nickname, a.nickname),
                                                   'body', a.body, 'created_at', a.created_at) order by a.created_at)
                 from answers a left join assignments s on s.user_uuid = a.user_uuid
                where a.question_id = q.id), '[]'::jsonb))
           order by q.created_at desc)
      from (select * from questions order by created_at desc limit 200) q
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.player_questions(text)                    to anon, authenticated;
grant execute on function public.answer_question(text, bigint, text)       to anon, authenticated;
grant execute on function public.admin_ask(text, text, text)               to anon, authenticated;
grant execute on function public.admin_close_question(text, bigint)        to anon, authenticated;
grant execute on function public.admin_questions(text)                     to anon, authenticated;

-- ───────────────────────── Prezentace ─────────────────────────
-- Losování probíhá ve dvou krocích, aby telefony vylosovaného týmu nezasvítily dřív,
-- než doběhne animace na plátně: draw vybere tým, announce ho ohlásí.

drop function if exists public.admin_present_draw(text);
create or replace function public.admin_present_draw(p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g    game_state;
  n    int;
  done int[];
  pick int;
begin
  perform _assert_admin(p_password);
  g := _lock_game();
  n := jsonb_array_length(g.images);
  done := coalesce(g.presented, '{}');

  select i into pick from generate_series(0, n - 1) i
   where exists (select 1 from assignments a where a.image_index = i)
     and not (i = any (done))
   order by random() limit 1;

  if pick is null then
    -- všechny týmy už mluvily → nové kolečko (ať nejde stejný tým dvakrát po sobě)
    done := '{}';
    select i into pick from generate_series(0, n - 1) i
     where exists (select 1 from assignments a where a.image_index = i)
     order by (i is not distinct from g.presenting_team or i = g.presented[array_upper(g.presented, 1)]), random()
     limit 1;
  end if;

  if pick is null then
    raise exception 'Žádný tým zatím nemá hráče.';
  end if;

  update game_state set presented = done || pick, presenting_team = null, updated_at = now() where id = 1;
  return jsonb_build_object('pick', pick, 'presented', to_jsonb(done || pick));
end;
$$;

create or replace function public.admin_present_announce(p_password text, p_team int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update game_state set presenting_team = p_team, updated_at = now() where id = 1;
end;
$$;

create or replace function public.admin_present_stop(p_password text, p_reset boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  update game_state
     set presenting_team = null,
         presented = case when p_reset then '{}' else presented end,
         updated_at = now()
   where id = 1;
end;
$$;

-- Nové kolo vynuluje i prezentaci.
create or replace function public.admin_new_round(p_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_password);
  perform _lock_game();
  delete from assignments where true;
  delete from bad_nickname_attempts where true;
  update game_state
     set status = 'SETUP', round = round + 1, assignment_locked = false,
         bad_nickname_count = 0, presenting_team = null, presented = '{}', updated_at = now()
   where id = 1;
end;
$$;

grant execute on function public.admin_present_draw(text)              to anon, authenticated;
grant execute on function public.admin_present_announce(text, int)     to anon, authenticated;
grant execute on function public.admin_present_stop(text, boolean)     to anon, authenticated;

notify pgrst, 'reload schema';
