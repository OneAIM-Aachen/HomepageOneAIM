-- ============================================================================
-- Program dates of an application (kickoff, visits, makeathon …), maintained in
-- the team area. Shown at the top of the form and in the timeline on the city page.
-- Also: start and end time for events.
-- ============================================================================

alter table public.applications add column schedule jsonb not null default '[]'
  check (jsonb_typeof(schedule) = 'array' and jsonb_array_length(schedule) <= 30);
comment on column public.applications.schedule is
  '[{"title", "from"?, "to"? (YYYY-MM-DD), "when"? (time or rough date), "text"?}]; no date = TBA. starts_at is the earliest "from".';

-- The dates so far were part of the website's code (winter 26/27)
with visits(text) as (values ('One visit or workshop per week with our partners: hospitals, labs, companies and startups.')),
old(slug, kickoff, k_from, k_to, weekly, m_from, m_to, m_when, summit, s_from, s_when) as (values
  ('munich-aim-connect-ws26',    'Kickoff Weekend in Berlin',    '2026-10-16', '2026-10-18', 'Tuesdays, 17:00', '2026-12-11', '2026-12-13', null, 'Summit', '2026-12-15', null),
  ('aachen-aim-connect-ws26',    'Kickoff Weekend in Berlin',    '2026-10-23', '2026-10-25', 'Weekly',          '2027-01-15', '2027-01-17', null, 'OneAIM x CSI Summit', '2027-01-19', null),
  ('frankfurt-aim-connect-ws26', 'Kickoff Weekend in Frankfurt', '2026-10-24', '2026-10-25', 'Weekly',          null, null, 'January', 'Summit', null, 'January'))
update public.applications a set
  schedule = jsonb_build_array(
    jsonb_strip_nulls(jsonb_build_object('title', o.kickoff, 'from', o.k_from, 'to', o.k_to, 'text', 'Get to know your cohort: team building and intro talks.')),
    jsonb_build_object('title', 'Partner visits & workshops', 'when', o.weekly, 'text', v.text),
    jsonb_strip_nulls(jsonb_build_object('title', 'Makeathon', 'from', o.m_from, 'to', o.m_to, 'when', o.m_when, 'text', 'An intensive build weekend. Your team turns its project into a prototype.')),
    jsonb_strip_nulls(jsonb_build_object('title', o.summit, 'from', o.s_from, 'when', o.s_when, 'text', 'The closing event: final pitches in front of partners and guests.'))),
  starts_at = o.k_from::date
from old o, visits v where a.slug = o.slug;

-- All other rounds: the program start entered so far becomes the first date
update public.applications set schedule = jsonb_build_array(jsonb_build_object('title', 'Program start', 'from', starts_at))
where starts_at is not null and schedule = '[]';

drop function public.published_applications();
create function public.published_applications()
returns table (
  id uuid, slug text, title text, display_title text,
  program_id text, program_name text, location_id text, location_name text,
  semester_id text, semester_label text, pipeline public.pipeline, phase text,
  opens_at date, deadline date, deadline_time time,
  interviews_from date, interviews_to date, interviews_label text,
  decision_by date, starts_at date, schedule jsonb, spots int, fee text, intro text, image_path text,
  fields jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.slug, a.title,
         coalesce(a.title, p.name || ' ' || l.name || ' – ' || s.label) as display_title,
         a.program_id, p.name, a.location_id, l.name, a.semester_id, s.label, a.pipeline,
         case when public.today_berlin() < a.opens_at then 'upcoming'
              when public.today_berlin() <= a.deadline then 'open'
              else 'closed' end as phase,
         a.opens_at, a.deadline, a.deadline_time,
         a.interviews_from, a.interviews_to, a.interviews_label,
         a.decision_by, a.starts_at, a.schedule, a.spots, a.fee, a.intro, a.image_path,
         a.fields
  from public.applications a
  join public.programs  p on p.id = a.program_id
  join public.locations l on l.id = a.location_id
  join public.semesters s on s.id = a.semester_id
  where a.published
  order by a.deadline desc;
$$;
revoke execute on function public.published_applications() from public;
grant execute on function public.published_applications() to anon, authenticated;

-- ── Events: time ────────────────────────────────────────────────────────────
alter table public.website_events
  add column start_time time,
  add column end_time time,
  add constraint end_time_needs_start check (end_time is null or start_time is not null);

-- Used in the confirmation email and on the sign-up page: "14 Jan 2027, 18:00 to 20:00"
create or replace function public.event_date_label(e public.website_events)
returns text language sql immutable set search_path = '' as $$
  select coalesce(e.date_label, to_char(e.date, 'FMDD Mon YYYY') || coalesce(' to ' || to_char(nullif(e.end_date, e.date), 'FMDD Mon YYYY'), ''))
    || coalesce(', ' || to_char(e.start_time, 'HH24:MI') || coalesce(' to ' || to_char(e.end_time, 'HH24:MI'), ''), '');
$$;
