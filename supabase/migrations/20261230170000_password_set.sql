-- ============================================================================
-- "Has set a password": Supabase now stores a value in auth.users.encrypted_password
-- even for logins created without a password (network welcome, team invite), so
-- "encrypted_password <> ''" no longer tells invited from active. We record when a
-- password is really set (any later change of the password) and use that everywhere:
-- network welcome link, team page (invited / active), application form (sign in).
-- ============================================================================

create table public.password_set (
  user_id uuid primary key references auth.users (id) on delete cascade,
  set_at  timestamptz not null default now()
);
alter table public.password_set enable row level security;   -- no policies: only via functions

-- Existing logins: whoever has logged in before has a password
insert into public.password_set (user_id, set_at)
  select id, coalesce(last_sign_in_at, now()) from auth.users where last_sign_in_at is not null
on conflict do nothing;

create function public.note_password_set()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password and coalesce(new.encrypted_password, '') <> '' then
    insert into public.password_set (user_id) values (new.id)
    on conflict (user_id) do update set set_at = now();
  end if;
  return new;
end;
$$;
revoke execute on function public.note_password_set() from public, anon, authenticated;
create trigger on_password_set after update of encrypted_password on auth.users
  for each row execute function public.note_password_set();

create function public.user_has_password(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.password_set where user_id = p_user);
$$;
revoke execute on function public.user_has_password(uuid) from public, anon, authenticated;

create or replace function public.has_login(p_person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.password_set s
    where s.user_id in (select user_id from public.network_accounts where person_id = p_person
                        union select user_id from public.team_members where person_id = p_person));
$$;

create or replace function public.network_welcome_info(p_token uuid)
returns table (person_id uuid, user_id uuid, email text, name text, has_password boolean)
language sql stable security definer set search_path = '' as $$
  select n.person_id, n.user_id, p.email, p.name, public.user_has_password(n.user_id)
  from public.network_accounts n
  join public.people p on p.id = n.person_id
  where n.invite_token = p_token;
$$;

create or replace function public.team_member_status()
returns table (member_id uuid, has_password boolean, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  return query
    select m.id, public.user_has_password(m.user_id), u.last_sign_in_at
    from public.team_members m left join auth.users u on u.id = m.user_id;
end;
$$;
