-- Changing a person's email address
-- • Network site, "My profile": the person enters a new address, a confirmation link
--   goes to it (email_changes), and only the click changes it. The old address gets
--   a notice. The team can change it directly (team area).
-- • The edge function team-accounts does both; it changes the login (auth) itself and
--   calls change_person_email for the profiles. Applications stay linked via person_id.

create table public.email_changes (
  token        uuid primary key default gen_random_uuid(),
  person_id    uuid not null references public.people (id) on delete cascade,
  new_email    extensions.citext not null,
  created_at   timestamptz not null default now(),
  confirmed_at timestamptz
);
create index email_changes_person on public.email_changes (person_id, created_at desc);
alter table public.email_changes enable row level security;
revoke all on table public.email_changes from anon, authenticated;

-- Network profile + team profile get the new address. Refuses addresses that
-- belong to another person or team member. Returns the old address.
create or replace function public.change_person_email(p_person uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_old   text;
begin
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_email'; end if;
  select email into v_old from public.people where id = p_person for update;
  if v_old is null then raise exception 'not_found'; end if;
  if lower(v_old) = v_email then raise exception 'same_email'; end if;
  if exists (select 1 from public.people where email = v_email and id <> p_person)
     or exists (select 1 from public.team_members where email = v_email and person_id is distinct from p_person) then
    raise exception 'email_taken';
  end if;
  -- people first: the team_members trigger then finds the same person under the new address
  update public.people set email = v_email where id = p_person;
  update public.team_members set email = v_email where person_id = p_person;
  return v_old;
end;
$$;

revoke execute on function public.change_person_email(uuid, text) from public, anon, authenticated;
grant execute on function public.change_person_email(uuid, text) to service_role;
