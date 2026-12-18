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
