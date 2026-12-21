-- Participation fee: the sentence under the amount on the city page's fee card (empty = the standard sentence)
alter table public.applications
  add column fee_note text check (char_length(fee_note) <= 500);

drop function public.published_applications();
create function public.published_applications()
returns table (
  id uuid, slug text, title text, display_title text,
  program_id text, program_name text, location_id text, location_name text,
  semester_id text, semester_label text, pipeline public.pipeline, phase text,
  opens_at date, deadline date, deadline_time time,
  interviews_from date, interviews_to date, interviews_label text,
  decision_by date, starts_at date, schedule jsonb, spots int, fee text, fee_includes text, fee_note text, intro text, image_path text,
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
         a.decision_by, a.starts_at, a.schedule, a.spots, a.fee, a.fee_includes, a.fee_note, a.intro, a.image_path,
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
