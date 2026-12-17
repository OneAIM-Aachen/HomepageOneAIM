-- ============================================================================
-- "Already on board for the upcoming batch" on the city pages (AIM Connect):
-- partners per city, edited in the team area (Website → AIM Connect partners).
-- ============================================================================

create table public.website_batch_partners (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  city       text not null references public.locations (id) on update cascade on delete cascade,
  name       text not null check (length(btrim(name)) between 1 and 120),
  text       text not null check (length(btrim(text)) between 1 and 400),   -- who they are, what participants do there
  logo_url   text not null check (logo_url ~ '^(https://|/images/)'),
  wide       boolean not null default false,   -- wide tile for logos that are a word
  sort_order int not null default 0,
  published  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger website_batch_partners_updated_at before update on public.website_batch_partners
  for each row execute function public.set_updated_at();

alter table public.website_batch_partners enable row level security;
revoke all on table public.website_batch_partners from anon, authenticated;
grant select, insert, update, delete on table public.website_batch_partners to authenticated;
create policy "team full access" on public.website_batch_partners for all to authenticated
  using ((select public.is_team())) with check ((select public.is_team()));

-- Moves a partner to a position in its city's list (1 = first) and renumbers the list
create function public.move_batch_partner(p_id uuid, p_position int)
returns void language plpgsql security definer set search_path = '' as $$
declare v_city text;
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  select city into v_city from public.website_batch_partners where id = p_id;
  with others as (
    select id, row_number() over (order by sort_order, name) as n
    from public.website_batch_partners where city = v_city and id <> p_id
  ), numbered as (
    select id, case when n >= p_position then n + 1 else n end as n from others
    union all
    select p_id, least(greatest(p_position, 1), (select count(*) + 1 from others))
  )
  update public.website_batch_partners p set sort_order = x.n from numbered x where x.id = p.id and p.sort_order <> x.n;
end;
$$;
revoke all on function public.move_batch_partner(uuid, int) from public, anon;
grant execute on function public.move_batch_partner(uuid, int) to authenticated;

-- So far part of the website's code
insert into public.website_batch_partners (slug, city, name, text, logo_url, wide, sort_order, published) values
  ('harvard-university', 'aachen', 'Harvard University', 'Session with Harvard/MIT professor for AI in critical care Leo Celi on the risks and benefits of AI in healthcare.', '/images/partners/harvard-shield.svg', false, 1, true),
  ('uniklinik-rwth-aachen', 'aachen', 'Uniklinik RWTH Aachen', 'OR visit at the Uniklinik: experience surgery and medical technology up close.', '/images/partners/uk-aachen.svg', false, 2, true),
  ('vivalyx', 'aachen', 'Vivalyx', 'Startup visit at Vivalyx, the Aachen company developing organ perfusion technology for transplantation.', '/images/partners/vivalyx-icon.png', false, 3, true),
  ('virdx-quantco', 'aachen', 'Virdx @ QuantCo', 'Session with Virdx, QuantCo''s virtual diagnostics unit: they combine MRI physics and AI to detect prostate cancer from imaging, aiming to replace invasive biopsies with a “virtual biopsy”.', '/images/partners/virdxinc_logo.jpg', false, 4, true),
  ('mirantus-health', 'aachen', 'Mirantus Health', 'Session with Mirantus Health, the Berlin startup bringing eye screenings to opticians: measurements are taken on site, ophthalmologists review them remotely via their telemedicine platform.', '/images/partners/mirantus-health-icon.svg', false, 5, true),
  ('rwth-aachen', 'aachen', 'RWTH Aachen', 'MRI & AI session with professor for AI in Medicine Daniel Truhn: how AI is changing medical image analysis.', '/images/partners/rwth-aachen.svg', false, 6, true),
  ('cinven', 'frankfurt', 'Cinven', 'European private equity fund investing heavily in healthcare. Hear their vision for the field and lessons from investments like Stada.', '/images/partners/cinven.svg', true, 1, true),
  ('cardiopulmonary-institute', 'frankfurt', 'Cardiopulmonary Institute', 'Goethe University Excellence Cluster for fundamental cardiovascular research. Session on AI in research with the Head of Translational Cardiovascular Imaging.', '/images/partners/uniklinikum-frankfurt.svg', true, 2, true),
  ('futury', 'frankfurt', 'Futury', 'The Startup Factory: a leading hub helping startups build sustainable growth strategies. Connect with the heads of Futury and their operations.', '/images/partners/futury-icon.png', false, 3, true),
  ('hessian-ai', 'frankfurt', 'Hessian.AI', 'The Hessian Center for Artificial Intelligence, uniting academia, industry and startups to accelerate applied AI. Explored up close in the batch program.', '/images/partners/hessian-ai.svg', true, 4, true),
  ('nordic-capital', 'frankfurt', 'Nordic Capital', 'Leading private equity investor funding startups to scale, enter new markets and accelerate growth. Learn what investors look for before they commit.', '/images/partners/nordic-capital.svg', true, 5, true);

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
    'batch_partners', (select coalesce(jsonb_agg(to_jsonb(p) - 'id' - 'published' - 'created_at' - 'updated_at' - 'sort_order' order by p.city, p.sort_order, p.name), '[]')
                       from public.website_batch_partners p where p.published),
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
