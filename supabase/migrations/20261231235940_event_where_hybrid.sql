-- Hybrid events without a place: "On site and online" instead of "also online" on its own
create or replace function public.event_where_label(e public.website_events)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(concat_ws(', ', nullif(btrim(e.venue), ''),
    case e.format when 'online' then 'Online'
      when 'hybrid' then case when nullif(btrim(e.venue), '') is null then 'On site and online' else 'also online' end end,
    (select name from public.locations where id = e.city)), '');
$$;
revoke execute on function public.event_where_label(public.website_events) from public, anon, authenticated;
