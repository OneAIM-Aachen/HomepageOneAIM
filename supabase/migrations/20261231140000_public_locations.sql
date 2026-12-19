-- Cities for the "Keep me posted" form on the apply site (visitors aren't signed in
-- and can't read public.locations directly).
create function public.public_locations()
returns table (id text, name text) language sql stable security definer set search_path = '' as $$
  select id, name from public.locations order by sort_order, name;
$$;
revoke all on function public.public_locations() from public;
grant execute on function public.public_locations() to anon, authenticated;
