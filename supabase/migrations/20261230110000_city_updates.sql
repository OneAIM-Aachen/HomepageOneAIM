-- ============================================================================
-- One person per email address, and one simple list: "Keep me posted about
-- OneAIM in <city>" (application openings and new events, by city only).
--
--   • people stays the only place for name and email. Website sign-ups
--     (city updates, events) link to the person; an email we already know
--     keeps its name (the typed name is ignored, nothing is revealed).
--   • city_subscriptions replaces event_contacts and round_alerts: double opt-in,
--     stays until unsubscribed. Members and team switch it on in their profile.
--   • event_signups link to the person instead of storing name and email again.
--   • Automatic emails to the city's list: when an application opens and when a
--     new event is published (every 15 minutes, daytime).
-- Existing entries are moved over, nothing is lost.
-- ============================================================================

-- ── People created by a website sign-up ─────────────────────────────────────
alter table public.people add column from_website boolean not null default false;
comment on column public.people.from_website is
  'Created by a website sign-up (city updates, event). Removed again when nothing links to it any more.';

-- Only known from website sign-ups: no application, no network account, no team profile
create function public.only_from_website(p_person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people where id = p_person and from_website)
     and not exists (select 1 from public.submissions where person_id = p_person)
     and not exists (select 1 from public.network_accounts where person_id = p_person)
     and not exists (select 1 from public.team_members where person_id = p_person);
$$;

create function public.clean_name(p_name text)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  -- the name appears in emails: no links
  if length(v) not between 2 and 80 or v ~ '[@/:<>]|www\.' then raise exception 'invalid_name'; end if;
  return v;
end;
$$;

-- The person behind an email address from a website form. A known address keeps its name.
create function public.website_person(p_email text, p_name text)
returns public.people language plpgsql security definer set search_path = '' as $$
declare
  v_email text := public.clean_email(p_email);
  v_name text := public.clean_name(p_name);
  p public.people;
begin
  select * into p from public.people where email = v_email;
  if not found then
    insert into public.people (email, name, from_website) values (v_email, v_name, true)
    on conflict (email) do nothing returning * into p;
    if p.id is null then select * into p from public.people where email = v_email; end if;
  end if;
  return p;
end;
$$;

-- ── The list ────────────────────────────────────────────────────────────────
create table public.city_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null references public.people (id) on delete cascade,
  location_id  text references public.locations (id) on update cascade on delete cascade,   -- empty = all cities
  token        uuid not null unique default gen_random_uuid(),                             -- confirm / unsubscribe link
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique nulls not distinct (person_id, location_id)
);
alter table public.city_subscriptions enable row level security;
revoke all on table public.city_subscriptions from anon, authenticated;
grant select, delete on table public.city_subscriptions to authenticated;
create policy "team reads and removes subscriptions" on public.city_subscriptions for all to authenticated
  using ((select public.is_team())) with check ((select public.is_team()));
create trigger city_subscriptions_rate_limit before insert on public.city_subscriptions
  for each row execute function public.limit_submissions('10');

-- ── Move the old lists over ─────────────────────────────────────────────────
insert into public.people (email, name, from_website)
select distinct on (lower(c.email)) lower(c.email), c.name, true from public.event_contacts c
order by lower(c.email), c.requested_at
on conflict (email) do nothing;
insert into public.people (email, name, from_website)
select distinct lower(a.email), split_part(a.email, '@', 1), true from public.round_alerts a
on conflict (email) do nothing;

insert into public.city_subscriptions (person_id, location_id, token, requested_at, confirmed_at)
select p.id, c.location_id, c.token, c.requested_at, c.confirmed_at
from public.event_contacts c join public.people p on p.email = lower(c.email)
on conflict do nothing;
insert into public.city_subscriptions (person_id, location_id, token, requested_at, confirmed_at)
select p.id, a.location_id, a.token, a.requested_at, a.confirmed_at
from public.round_alerts a join public.people p on p.email = lower(a.email)
on conflict do nothing;

-- Event sign-ups: the person instead of name and email
insert into public.people (email, name, from_website)
select distinct on (lower(s.email)) lower(s.email), s.name, true from public.event_signups s
order by lower(s.email), s.created_at
on conflict (email) do nothing;
alter table public.event_signups add column person_id uuid references public.people (id) on delete cascade;
update public.event_signups s set person_id = p.id from public.people p where p.email = lower(s.email);
alter table public.event_signups
  alter column person_id set not null,
  drop column name,
  drop column email,
  add constraint event_signups_once unique (event_id, person_id);

drop function public.request_round_alert(text, text, text);
drop function public.confirm_round_alert(uuid);
drop function public.confirm_event_contact(uuid);
drop function public.send_round_alerts();
select cron.unschedule('send-round-alerts');
drop table public.round_alerts;
drop table public.event_contacts;
drop function public.alert_label(text, text);

-- ── Applications: a name only known from a website sign-up may be corrected ──
create or replace function public.submit_application(
  p_application_id uuid,
  p_answers jsonb,
  p_consent boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app        public.applications;
  v_field      jsonb;
  v_value      jsonb;
  v_email      text;
  v_name       text;
  v_person_id  uuid;
  v_sub_id     uuid;
  v_status     public.submission_status;

  -- Profile values by field kind (name, email, phone, …)
  v_profile    jsonb := '{}';
  v_cv         jsonb;
  v_existing_name text;
  v_universities text[] := '{}';
  v_programs     text[] := '{}';
  v_companies    jsonb := '[]';
  v_groups       jsonb := '[]';
  v_publications jsonb := '[]';
begin
  if not coalesce(p_consent, false) then
    raise exception 'consent_required';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'invalid_answers';
  end if;
  if not public.is_application_open(p_application_id) then
    raise exception 'application_not_open';
  end if;

  select * into v_app from public.applications where id = p_application_id;

  -- Validate every field of the form
  for v_field in select * from jsonb_array_elements(v_app.fields) loop
    v_value := p_answers -> (v_field ->> 'id');

    if coalesce((v_field ->> 'required')::boolean, false) and (
         v_value is null
      or jsonb_typeof(v_value) = 'null'
      or (jsonb_typeof(v_value) = 'string' and length(trim(v_value #>> '{}')) = 0)
      or (jsonb_typeof(v_value) = 'array'  and jsonb_array_length(v_value) = 0)
    ) then
      raise exception 'missing_field:%', v_field ->> 'id';
    end if;

    if v_value is not null and jsonb_typeof(v_value) = 'string' and length(v_value #>> '{}') > 20000 then
      raise exception 'answer_too_long:%', v_field ->> 'id';
    end if;

    -- Files must have been uploaded into this application's upload folder
    if v_field ->> 'kind' in ('cv', 'file') and v_value is not null and jsonb_typeof(v_value) = 'object'
       and (v_value ->> 'path') not like 'uploads/' || p_application_id::text || '/%'
       and (v_value ->> 'path') not like 'r2:uploads/' || p_application_id::text || '/%' then
      raise exception 'invalid_file:%', v_field ->> 'id';
    end if;

    if v_field ->> 'kind' = 'cv' and v_value is not null and jsonb_typeof(v_value) = 'object' then
      v_cv := v_value;
    end if;

    -- University affiliations / study programs: lists of names (several allowed)
    if v_field ->> 'kind' in ('university', 'studyProgram') and v_value is not null then
      if jsonb_typeof(v_value) = 'string' then v_value := jsonb_build_array(v_value); end if;
      if jsonb_typeof(v_value) <> 'array' then raise exception 'missing_field:%', v_field ->> 'id'; end if;
      if v_field ->> 'kind' = 'university' then
        select coalesce(array_agg(distinct trim(x)) filter (where trim(x) <> ''), '{}') into v_universities
        from jsonb_array_elements_text(v_value) x;
      else
        select coalesce(array_agg(distinct trim(x)) filter (where trim(x) <> ''), '{}') into v_programs
        from jsonb_array_elements_text(v_value) x;
      end if;
    end if;

    -- Company affiliations: [{company, position, from, to}, …], or "none" (no company yet)
    if v_field ->> 'kind' = 'company' and v_value is not null and jsonb_typeof(v_value) <> 'null' then
      if jsonb_typeof(v_value) = 'array' then
        v_companies := public.clean_companies(v_value);
      elsif not (jsonb_typeof(v_value) = 'string' and v_value #>> '{}' = 'none') then
        raise exception 'missing_field:%', v_field ->> 'id';
      end if;
    end if;

    -- Research groups: [{group, role, from, to}, …]; publications: [{title, year, url}, …] (optional fields)
    if v_field ->> 'kind' = 'researchGroup' and v_value is not null and jsonb_typeof(v_value) = 'array' then
      v_groups := public.clean_research_groups(v_value);
    end if;
    if v_field ->> 'kind' = 'publications' and v_value is not null and jsonb_typeof(v_value) = 'array' then
      v_publications := public.clean_publications(v_value);
    end if;

    -- Semester / degree level: only the defined options
    if v_field ->> 'kind' = 'semester' and v_value is not null and jsonb_typeof(v_value) <> 'null'
       and not ((v_value #>> '{}') = any (public.semester_options())) then
      raise exception 'invalid_option:%', v_field ->> 'id';
    end if;
    if v_field ->> 'kind' = 'degree' and v_value is not null and jsonb_typeof(v_value) <> 'null'
       and not ((v_value #>> '{}') = any (public.degree_options())) then
      raise exception 'invalid_option:%', v_field ->> 'id';
    end if;

    if v_field ->> 'kind' in ('name', 'firstName', 'lastName', 'email', 'phone', 'linkedin', 'semester', 'degree')
       and v_value is not null and jsonb_typeof(v_value) in ('string', 'number') then
      v_profile := v_profile || jsonb_build_object(v_field ->> 'kind', trim(v_value #>> '{}'));
    end if;
  end loop;

  v_email := lower(v_profile ->> 'email');
  -- first + last name (older forms: one full-name field)
  v_name  := coalesce(nullif(btrim(concat_ws(' ', v_profile ->> 'firstName', v_profile ->> 'lastName')), ''), v_profile ->> 'name');
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'invalid_email';
  end if;
  if v_name is null or length(v_name) = 0 then
    raise exception 'missing_field:firstName';
  end if;

  -- One profile per email address. An address that already belongs to
  -- someone with a different name is refused (no silent merging/renaming).
  select id, name into v_person_id, v_existing_name from public.people where email = v_email;
  if v_person_id is not null and public.normalize_name(v_existing_name) <> public.normalize_name(v_name) then
    -- Known only from a website sign-up (city updates, event): the name in the application counts
    if public.only_from_website(v_person_id) then
      update public.people set name = v_name, first_name = v_profile ->> 'firstName', last_name = v_profile ->> 'lastName' where id = v_person_id;
    else
      raise exception 'email_name_mismatch';
    end if;
  end if;

  -- Newest answers update the profile (the name stays as first registered)
  if cardinality(v_universities) = 0 then raise exception 'missing_field:university'; end if;
  if cardinality(v_programs) = 0 then raise exception 'missing_field:studyProgram'; end if;

  insert into public.people as pe (email, name, first_name, last_name, phone, linkedin, universities, study_programs, companies, research_groups, publications, semester, degree)
  values (v_email, v_name, v_profile ->> 'firstName', v_profile ->> 'lastName', v_profile ->> 'phone', v_profile ->> 'linkedin', v_universities,
          v_programs, v_companies, v_groups, v_publications, v_profile ->> 'semester', v_profile ->> 'degree')
  on conflict (email) do update set
    phone          = coalesce(excluded.phone, pe.phone),
    linkedin       = coalesce(excluded.linkedin, pe.linkedin),
    -- the newest application describes the current affiliations completely
    universities   = excluded.universities,
    study_programs = excluded.study_programs,
    -- companies add up over time (an old internship stays an affiliation)
    companies      = (select coalesce(jsonb_agg(distinct x), '[]') from jsonb_array_elements(pe.companies || excluded.companies) x),
    research_groups = (select coalesce(jsonb_agg(distinct x), '[]') from jsonb_array_elements(pe.research_groups || excluded.research_groups) x),
    publications   = public.clean_publications(pe.publications || excluded.publications),
    semester      = coalesce(excluded.semester, pe.semester),
    degree        = coalesce(excluded.degree, pe.degree)
  returning id into v_person_id;

  if exists (select 1 from public.submissions where application_id = p_application_id and person_id = v_person_id) then
    raise exception 'already_applied';
  end if;

  v_status := case when v_app.pipeline = 'instant' then 'confirmed' else 'new' end;

  insert into public.submissions (application_id, person_id, answers, status, consent_at)
  values (p_application_id, v_person_id, p_answers, v_status, now())
  returning id into v_sub_id;

  -- Newest CV becomes the profile CV in the network database
  if v_cv is not null then
    update public.people
       set cv = v_cv || jsonb_build_object('submissionId', v_sub_id, 'uploadedAt', now())
     where id = v_person_id;
  end if;

  insert into public.email_log (application_id, submission_id, template, to_email, to_name, queued_by)
  values (p_application_id, v_sub_id, 'confirmation', v_email, v_name, 'Applicant');

  return v_sub_id;
end;
$$;

-- ── Public: sign up for the city updates ────────────────────────────────────
create or replace function public.city_label(p_location text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select 'OneAIM in ' || name from public.locations where id = p_location), 'OneAIM');
$$;

-- New (or not yet confirmed) subscription: returns the token for the confirmation link, else null
create function public.request_city_subscription(p_person uuid, p_location text)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.city_subscriptions as c (person_id, location_id) values (p_person, p_location)
  on conflict (person_id, location_id) do update set requested_at = now()
    -- not confirmed yet (email lost?): send the link again, at most every 10 minutes
    where c.confirmed_at is null and c.requested_at < now() - interval '10 minutes'
  returning token;
$$;

create function public.subscribe_city_updates(p_location text, p_name text, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.people;
  v_token uuid;
begin
  if not exists (select 1 from public.locations where id = p_location) then raise exception 'not_found'; end if;
  p := public.website_person(p_email, p_name);
  v_token := public.request_city_subscription(p.id, p_location);
  if v_token is null then return; end if;   -- already on the list (or link just sent)

  insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body)
  values ('round_alert', p.id, p.email, p.name, 'Website', 'Please confirm: ' || public.city_label(p_location),
    'Hi ' || p.name || E',\n\nyou''d like to hear from ' || public.city_label(p_location)
    || E': when applications open and about upcoming events.\n\nPlease confirm your email address here:\n'
    || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nYou can unsubscribe with the link in every email. If this wasn''t you, just ignore this email.\n\nBest,\nYour OneAIM team');
end;
$$;

-- Event sign-up with the optional "keep me posted" box (same list)
create or replace function public.sign_up_for_event(p_event text, p_name text, p_email text, p_news boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e public.website_events;
  p public.people;
  v_token uuid;
  v_news uuid;
  v_confirm text;
begin
  select * into e from public.website_events
  where slug = p_event and published and signup and coalesce(end_date, date) >= public.today_berlin();
  if not found then raise exception 'signup_closed'; end if;
  p := public.website_person(p_email, p_name);

  insert into public.event_signups (event_id, person_id) values (e.id, p.id)
  on conflict do nothing returning token into v_token;
  if p_news then v_news := public.request_city_subscription(p.id, e.city); end if;
  if v_news is not null then
    v_confirm := 'You''d also like to hear from ' || public.city_label(e.city)
      || E' (application openings and events). Please confirm that here, otherwise we won''t write to you:\n'
      || public.apply_site_url('/signup?t=' || v_news);
  end if;
  if v_token is null and v_news is null then return; end if;

  insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body)
  values ('event_signup', p.id, p.email, p.name, 'Website',
    case when v_token is null then 'Please confirm: ' || public.city_label(e.city) else 'You''re in: ' || e.title end,
    'Hi ' || p.name || E',\n\n' || case when v_token is null then v_confirm || E'\n\nBest,\nYour OneAIM team' else
    'you''re signed up for "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
    || coalesce(E'\nWhere: ' || nullif(concat_ws(', ', nullif(e.venue, ''), case when e.online then 'Online' end, (select name from public.locations where id = e.city)), ''), '')
    || coalesce(E'\n\n' || nullif(e.text, ''), '')
    || coalesce(E'\n\n' || v_confirm, '')
    || E'\n\nCan''t make it? Please cancel here:\n' || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nSee you there!\nYour OneAIM team' end);
end;
$$;

-- ── The page behind the links (/signup?t=…) ─────────────────────────────────
create or replace function public.get_signup(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', 'event', 'title', e.title, 'date', public.event_date_label(e),
                            'over', coalesce(e.end_date, e.date) < public.today_berlin())
  from public.event_signups s join public.website_events e on e.id = s.event_id where s.token = p_token
  union all
  select jsonb_build_object('kind', 'news', 'title', coalesce((select ' in ' || name from public.locations where id = c.location_id), ''))
  from public.city_subscriptions c where c.token = p_token;
$$;

create function public.confirm_city_subscription(p_token uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_person uuid;
begin
  update public.city_subscriptions set confirmed_at = now() where token = p_token and confirmed_at is null returning person_id into v_person;
  if v_person is not null then update public.people set no_group_emails = false where id = v_person and no_group_emails; end if;
end;
$$;

-- People only known from website sign-ups, with nothing left: removed
create function public.remove_unused_website_people()
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  for v_id in
    select p.id from public.people p
    where public.only_from_website(p.id)
      and not exists (select 1 from public.city_subscriptions where person_id = p.id)
      and not exists (select 1 from public.event_signups where person_id = p.id)
  loop
    begin
      delete from public.people where id = v_id;
    exception when foreign_key_violation then null;   -- still referenced elsewhere: keep
    end;
  end loop;
end;
$$;

create or replace function public.cancel_signup(p_token uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_person uuid;
begin
  delete from public.event_signups where token = p_token;
  select person_id into v_person from public.city_subscriptions where token = p_token;
  if v_person is not null then
    -- all cities, and the emails with their link that are still waiting to be sent
    delete from public.email_log l using public.city_subscriptions c
      where c.person_id = v_person and l.template in ('reply', 'round_alert') and l.status = 'queued'
        and position(c.token::text in l.body) > 0;
    delete from public.city_subscriptions where person_id = v_person;
    update public.people set no_group_emails = true where id = v_person;
  end if;
  perform public.remove_unused_website_people();
end;
$$;

-- ── Members and team: switch it on in the profile (signed in: no confirmation email) ──
create function public.my_city_updates()
returns table (location_id text, name text, subscribed boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, l.name, exists (select 1 from public.city_subscriptions c
    where c.person_id = public.my_person_id() and c.location_id = l.id and c.confirmed_at is not null)
  from public.locations l where public.my_person_id() is not null
  order by l.name;
$$;

create function public.set_my_city_update(p_location text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_person uuid := public.my_person_id();
begin
  if v_person is null or not exists (select 1 from public.locations where id = p_location) then raise exception 'not_found'; end if;
  if p_on then
    insert into public.city_subscriptions as c (person_id, location_id, confirmed_at) values (v_person, p_location, now())
    on conflict (person_id, location_id) do update set confirmed_at = coalesce(c.confirmed_at, now());
    update public.people set no_group_emails = false where id = v_person and no_group_emails;
  else
    delete from public.city_subscriptions where person_id = v_person and location_id = p_location;
  end if;
end;
$$;

-- ── For the CRM: confirmed subscriptions, one row per city, with the unsubscribe link ──
drop function public.list_event_contacts();
create function public.list_event_contacts()
returns table (email text, name text, location text, events text[], confirmed_at timestamptz, unsubscribe_url text)
language sql stable security definer set search_path = '' as $$
  select p.email::text, p.name, l.name,
         coalesce((select array_agg(e.title order by e.date) from public.event_signups s join public.website_events e on e.id = s.event_id
                   where s.person_id = p.id), '{}'),
         c.confirmed_at, public.apply_site_url('/signup?t=' || c.token)
  from public.city_subscriptions c join public.people p on p.id = c.person_id
  left join public.locations l on l.id = c.location_id
  where c.confirmed_at is not null and public.is_team()
  order by c.confirmed_at;
$$;

-- ── Automatic emails to the list ────────────────────────────────────────────
alter table public.applications   add column announced_at timestamptz;
alter table public.website_events add column announced_at timestamptz;
comment on column public.applications.announced_at   is 'When the city list got the "applications are open" email';
comment on column public.website_events.announced_at is 'When the city list got the "new event" email';
-- What is already open or published was never announced: no emails for it now
update public.applications   set announced_at = now() where opens_at <= public.today_berlin();
update public.website_events set announced_at = now() where published;

-- Links to events go to the main website
alter table public.email_settings add column website_url text not null default 'https://one-aim.org' check (website_url ~ '^https?://');
update public.email_settings set website_url = 'https://oneaim-test.netlify.app' where apply_base_url !~ 'one-aim\.org';

-- One email per person: everyone confirmed for the city, and everyone on "all cities"
create function public.city_list(p_location text)
returns table (person_id uuid, email text, name text, token uuid)
language sql stable security definer set search_path = '' as $$
  select distinct on (p.id) p.id, p.email::text, p.name, c.token
  from public.city_subscriptions c join public.people p on p.id = c.person_id
  where c.confirmed_at is not null and not p.no_group_emails
    and (p_location is null or c.location_id = p_location or c.location_id is null)
  order by p.id, c.location_id = p_location desc nulls last;
$$;

create function public.send_city_updates()
returns void language plpgsql security definer set search_path = '' as $$
declare
  a record;
  e public.website_events;
  v_site text := (select rtrim(website_url, '/') from public.email_settings);
  v_bye text := E'\n\n--\nYou get this email because you asked us to keep you posted. Unsubscribe:\n';
begin
  for a in
    select x.id, x.slug, x.deadline, x.location_id,
           coalesce(nullif(x.title, ''), p.name || ' ' || l.name || ' – ' || s.label) as title
    from public.applications x
    join public.programs p on p.id = x.program_id join public.locations l on l.id = x.location_id join public.semesters s on s.id = x.semester_id
    where x.announced_at is null and public.is_application_open(x.id)
    for update of x skip locked
  loop
    update public.applications set announced_at = now() where id = a.id;
    insert into public.email_log (template, application_id, person_id, to_email, to_name, queued_by, subject, body)
    select 'round_alert', a.id, r.person_id, r.email, r.name, 'Website', 'Applications are open: ' || a.title,
      'Hi ' || r.name || E',\n\napplications for ' || a.title || ' are open until ' || to_char(a.deadline, 'FMDD Mon YYYY')
      || E'.\n\nApply here:\n' || public.apply_site_url('/form?a=' || a.slug)
      || E'\n\nGood luck!\nYour OneAIM team' || v_bye || public.apply_site_url('/signup?t=' || r.token)
    from public.city_list(a.location_id) r;
  end loop;

  for e in
    select * from public.website_events
    where published and announced_at is null and coalesce(end_date, date) >= public.today_berlin()
    for update skip locked
  loop
    update public.website_events set announced_at = now() where id = e.id;
    insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body)
    select 'round_alert', r.person_id, r.email, r.name, 'Website', 'New event: ' || e.title,
      'Hi ' || r.name || E',\n\nwe''d like to invite you: "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
      || coalesce(E'\nWhere: ' || nullif(concat_ws(', ', nullif(e.venue, ''), case when e.online then 'Online' end, (select name from public.locations where id = e.city)), ''), '')
      || coalesce(E'\n\n' || nullif(e.text, ''), '')
      || E'\n\n' || case when e.signup then E'Sign up here:\n' || v_site || '/events#signup-' || e.slug
                         when e.register_url is not null then E'Sign up here:\n' || e.register_url
                         else E'More on our website:\n' || v_site || '/events' end
      || E'\n\nSee you there!\nYour OneAIM team' || v_bye || public.apply_site_url('/signup?t=' || r.token)
    from public.city_list(e.city) r;
  end loop;
end;
$$;

select cron.schedule('send-city-updates', '*/15 7-19 * * *', $$ select public.send_city_updates() $$);   -- daytime only

create or replace function public.clean_up_signups()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- event sign-ups: 3 months after the event; unconfirmed subscriptions: after a week
  delete from public.event_signups s using public.website_events e
    where e.id = s.event_id and coalesce(e.end_date, e.date) < public.today_berlin() - 90;
  delete from public.city_subscriptions where confirmed_at is null and requested_at < now() - interval '7 days';
  perform public.remove_unused_website_people();
  delete from public.email_log where template in ('event_signup', 'round_alert') and created_at < now() - interval '90 days';
end;
$$;

-- ── Who may call what ───────────────────────────────────────────────────────
revoke execute on function
  public.only_from_website(uuid), public.clean_name(text), public.website_person(text, text), public.city_label(text),
  public.request_city_subscription(uuid, text), public.subscribe_city_updates(text, text, text),
  public.confirm_city_subscription(uuid), public.remove_unused_website_people(),
  public.my_city_updates(), public.set_my_city_update(text, boolean), public.list_event_contacts(),
  public.city_list(text), public.send_city_updates()
from public, anon, authenticated;
grant execute on function public.subscribe_city_updates(text, text, text), public.confirm_city_subscription(uuid) to anon, authenticated;
grant execute on function public.my_city_updates(), public.set_my_city_update(text, boolean), public.list_event_contacts() to authenticated;
