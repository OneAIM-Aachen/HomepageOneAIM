-- Number of people who get the "New event" email for a city (null = all cities),
-- shown in the team area before an event is published.
create or replace function public.city_list_count(p_location text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_team() then (select count(*)::int from public.city_list(nullif(p_location, 'all'))) end;
$$;

revoke execute on function public.city_list_count(text) from public, anon;
grant execute on function public.city_list_count(text) to authenticated;
