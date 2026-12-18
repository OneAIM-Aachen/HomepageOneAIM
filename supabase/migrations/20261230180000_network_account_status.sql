-- CRM: which network logins are active (password set), for "Network site: active"
create function public.network_account_status()
returns table (person_id uuid, active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  return query select n.person_id, public.user_has_password(n.user_id) from public.network_accounts n;
end;
$$;
revoke execute on function public.network_account_status() from public, anon;
grant execute on function public.network_account_status() to authenticated;
