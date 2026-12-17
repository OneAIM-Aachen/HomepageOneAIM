-- The main website shows every city that has a page in src/data/cityData.ts; the switch is gone.
create or replace function public.website_content()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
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

create or replace function public.public_tag_lists()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'locations', coalesce((select jsonb_agg(name order by sort_order, name) from public.locations), '[]'::jsonb),
    'programs',  coalesce((select jsonb_agg(name order by sort_order, name) from public.programs), '[]'::jsonb)
  );
$$;

alter table public.locations drop column on_website;
