-- Network welcome links that keep working until the password is set.
-- • Every network account gets a personal invite code (network_accounts.invite_token).
--   The welcome email links to /network/welcome?invite=<code>.
-- • While the account has no password, the link opens "set your password" (opening
--   it twice, or an email scanner opening it first, doesn't use it up).
--   Afterwards the same link leads to the login, or straight into the network
--   when the person is already logged in.
-- • "Forgot password?" keeps using one-time links.
alter table public.network_accounts
  add column invite_token uuid not null unique default gen_random_uuid();

-- For the edge function team-accounts only (service role)
create or replace function public.network_welcome_info(p_token uuid)
returns table (person_id uuid, user_id uuid, email text, name text, has_password boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select n.person_id, n.user_id, p.email, p.name, coalesce(u.encrypted_password, '') <> ''
  from public.network_accounts n
  join public.people p on p.id = n.person_id
  left join auth.users u on u.id = n.user_id
  where n.invite_token = p_token;
$$;

create or replace function public.auth_user_id(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
$$;

revoke execute on function public.network_welcome_info(uuid), public.auth_user_id(text) from public, anon, authenticated;
grant execute on function public.network_welcome_info(uuid), public.auth_user_id(text) to service_role;
