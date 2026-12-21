-- ============================================================================
-- Main website content: news, publications, events, partners and the public
-- team list. Edited in the team area (Website; team list: Team overview),
-- read by the main website through website_content().
--
-- Images: addresses in image_url / logo_url. Cloudflare R2 (public bucket,
-- see the edge function "files"); until they are moved there, paths of the
-- main website ("/images/…").
-- ============================================================================

create table public.website_news (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),   -- one-aim.org/news/<slug>
  title      text not null check (length(btrim(title)) between 3 and 160),
  date       date not null,
  excerpt    text not null default '' check (length(excerpt) <= 400),
  body       text not null default '' check (length(body) <= 30000),
  image_url  text check (image_url ~ '^(https://|/images/)'),
  image_alt  text check (length(image_alt) <= 300),
  cities     text[] not null default '{}',     -- locations.id
  programs   text[] not null default '{}',     -- programs.id
  tags       text[] not null default '{}',
  published  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.website_publications (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  title       text not null check (length(btrim(title)) between 3 and 200),
  authors     text[] not null default '{}',
  year        int not null check (year between 1990 and 2100),
  kind        text check (length(kind) <= 60),         -- "Book", "Paper"
  badge       text check (length(badge) <= 40),        -- "New release"
  description text not null default '' check (length(description) <= 600),
  body        text not null default '' check (length(body) <= 30000),
  image_url   text check (image_url ~ '^(https://|/images/)'),
  image_alt   text check (length(image_alt) <= 300),
  link_label  text check (length(link_label) <= 60),
  link_url    text check (link_url ~ '^https?://'),
  published   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.website_events (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  title        text not null check (length(btrim(title)) between 3 and 160),
  date         date not null,
  end_date     date check (end_date >= date),
  date_label   text check (length(date_label) <= 60),  -- "Oct 2023 to Feb 2024" instead of the dates
  city         text references public.locations (id) on update cascade on delete set null,   -- empty = all cities
  venue        text check (length(venue) <= 160),
  text         text check (length(text) <= 600),
  image_url    text check (image_url ~ '^(https://|/images/)'),
  image_alt    text check (length(image_alt) <= 300),
  register_url text check (register_url ~ '^https?://'),
  recap_url    text check (recap_url ~ '^(https?://|/)'),
  published    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.website_partners (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name       text not null check (length(btrim(name)) between 1 and 120),
  type       text not null default 'partner' check (type in ('partner', 'sponsor')),
  on_landing boolean not null default false,           -- logo band on the home page
  logo_url   text check (logo_url ~ '^(https://|/images/)'),
  website    text check (website ~ '^https?://'),
  sort_order int not null default 0,
  published  boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger website_news_updated_at         before update on public.website_news         for each row execute function public.set_updated_at();
create trigger website_publications_updated_at before update on public.website_publications for each row execute function public.set_updated_at();
create trigger website_events_updated_at       before update on public.website_events       for each row execute function public.set_updated_at();
create trigger website_partners_updated_at     before update on public.website_partners     for each row execute function public.set_updated_at();

-- ── Access: the team edits everything, the public only through website_content() ──
do $$
declare t text;
begin
  foreach t in array array['website_news', 'website_publications', 'website_events', 'website_partners'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('create policy "team full access" on public.%I for all to authenticated using ((select public.is_team())) with check ((select public.is_team()))', t);
  end loop;
end $$;

-- Moves a partner to a position (1 = first) and renumbers the list
create or replace function public.move_website_partner(p_id uuid, p_position int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  with others as (
    select id, row_number() over (order by sort_order, name) as n from public.website_partners where id <> p_id
  ), numbered as (
    select id, case when n >= p_position then n + 1 else n end as n from others
    union all
    select p_id, least(greatest(p_position, 1), (select count(*) + 1 from others))
  )
  update public.website_partners p set sort_order = x.n from numbered x where x.id = p.id and p.sort_order <> x.n;
end;
$$;
revoke all on function public.move_website_partner(uuid, int) from public, anon;
grant execute on function public.move_website_partner(uuid, int) to authenticated;

-- ── Team list: who is shown on the website ──────────────────────────────────
alter table public.team_members add column on_website boolean not null default true;
comment on column public.team_members.on_website is
  'Shown on one-aim.org (team page, city page). Switched off when someone becomes alumni; can be switched on again.';
grant update (on_website) on table public.team_members to authenticated;

create or replace function public.hide_new_alumni()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'alumni' and old.status <> 'alumni' then new.on_website := false; end if;
  if new.status = 'active' and old.status = 'alumni' then new.on_website := true; end if;
  return new;
end;
$$;
create trigger team_members_hide_new_alumni before update of status on public.team_members
  for each row execute function public.hide_new_alumni();

-- ── Everything the main website shows, in one call ──────────────────────────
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
revoke all on function public.website_content() from public;
grant execute on function public.website_content() to anon, authenticated;
