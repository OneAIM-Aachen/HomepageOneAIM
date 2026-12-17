-- Cities can be shown on or hidden from the main website (team area, Settings → Tags → Locations).
-- The content of a city page is in src/data/cityData.ts, under the same key as locations.id.
alter table public.locations add column on_website boolean not null default false;
update public.locations set on_website = true where id in ('munich', 'aachen', 'frankfurt');

insert into public.locations (id, name, sort_order)
select 'heidelberg', 'Heidelberg', coalesce(max(sort_order), 0) + 1 from public.locations
on conflict (id) do nothing;

create or replace function public.website_content()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'cities', (select coalesce(jsonb_agg(l.id order by l.sort_order, l.name), '[]') from public.locations l where l.on_website),
    'news', (select coalesce(jsonb_agg(to_jsonb(n) - 'id' - 'published' - 'created_at' - 'updated_at' order by n.date desc, n.created_at desc), '[]')
             from public.website_news n where n.published),
    'publications', (select coalesce(jsonb_agg(to_jsonb(p) - 'id' - 'published' - 'created_at' - 'updated_at' order by p.year desc, p.created_at desc), '[]')
                     from public.website_publications p where p.published),
    'events', (select coalesce(jsonb_agg(to_jsonb(e) - 'id' - 'published' - 'created_at' - 'updated_at' order by e.date desc), '[]')
               from public.website_events e where e.published),
    'partners', (select coalesce(jsonb_agg(to_jsonb(p) - 'id' - 'published' - 'created_at' - 'updated_at' - 'sort_order' order by p.sort_order, p.name), '[]')
                 from public.website_partners p where p.published),
    'team', (select coalesce(jsonb_agg(jsonb_build_object(
                      'name', m.name, 'city', m.location_id, 'role', m.role, 'department', d.name, 'position', m.position,
                      'photo', m.photo_url, 'alumni', m.status = 'alumni',
                      'linkedin', (select l from (values (pe.linkedin), (m.linkedin)) v(l) where l ~* '^https?://' limit 1)
                    ) order by d.sort_order nulls last, d.name, m.name), '[]')
             from public.team_members m
             left join public.team_departments d on d.id = m.department_id
             left join public.people pe on pe.id = m.person_id
             where m.on_website)
  );
$$;

-- Filters on the application pages: hidden cities only while they have a published application
create or replace function public.public_tag_lists()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'locations', coalesce((select jsonb_agg(l.name order by l.sort_order, l.name) from public.locations l
                           where l.on_website or exists (select 1 from public.applications a where a.location_id = l.id and a.published)), '[]'::jsonb),
    'programs',  coalesce((select jsonb_agg(name order by sort_order, name) from public.programs), '[]'::jsonb)
  );
$$;
