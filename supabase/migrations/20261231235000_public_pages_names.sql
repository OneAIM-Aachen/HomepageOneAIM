-- Public pages greet with the person's first name (as the emails do) instead of the
-- first word of the full name, and the event sign-up/cancel page shows city and venue.

CREATE OR REPLACE FUNCTION public.get_booking(p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'first_name',  coalesce(nullif(btrim(pe.first_name), ''), split_part(pe.name, ' ', 1)),
    'application', coalesce(a.title, p.name || ' ' || l.name || ' – ' || s.label),
    'status',      su.status,
    'slot_id',     su.slot_id,
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', sl.id, 'starts_at', sl.starts_at, 'duration_min', sl.duration_min,
               'location', sl.location,
               'available', sl.capacity - (select count(*) from public.submissions x where x.slot_id = sl.id and x.id <> su.id) > 0)
             order by sl.starts_at)
      from public.interview_slots sl
      where sl.application_id = a.id and sl.starts_at > now() and public.slot_complete(sl)
    ), '[]'::jsonb)
  )
  from public.submissions su
  join public.people pe     on pe.id = su.person_id
  join public.applications a on a.id = su.application_id
  join public.programs  p   on p.id = a.program_id
  join public.locations l   on l.id = a.location_id
  join public.semesters s   on s.id = a.semester_id
  where su.booking_token = p_token;
$function$

;

CREATE OR REPLACE FUNCTION public.get_feedback(p_token uuid, p_feedback uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'first_name',  coalesce(nullif(btrim(pe.first_name), ''), split_part(pe.name, ' ', 1)),
    'application', coalesce(a.title, p.name || ' ' || l.name || ' – ' || s.label),
    'name',        coalesce(f.name, ''),
    'intro',       coalesce(f.intro, ''),
    'fields',      case when f.id is null or su.status not in ('accepted', 'confirmed') then '[]'::jsonb else f.fields end,
    'state',       case
                     when exists (select 1 from public.feedback_responses r where r.feedback_id = f.id and r.submission_id = su.id) then 'done'
                     when f.id is null or su.status not in ('accepted', 'confirmed') then 'closed'
                     else 'open'
                   end
  )
  from public.submissions su
  join public.people pe      on pe.id = su.person_id
  join public.applications a on a.id = su.application_id
  join public.programs  p    on p.id = a.program_id
  join public.locations l    on l.id = a.location_id
  join public.semesters s    on s.id = a.semester_id
  left join public.feedback_forms f on f.id = p_feedback and f.application_id = a.id
  where su.feedback_token = p_token;
$function$

;

CREATE OR REPLACE FUNCTION public.get_signup(p_token uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('kind', 'event', 'title', e.title, 'date', public.event_date_label(e),
                            'over', coalesce(e.end_date, e.date) < public.today_berlin(),
                            'city', (select name from public.locations where id = e.city), 'venue', e.venue)
  from public.event_signups s join public.website_events e on e.id = s.event_id where s.token = p_token
  union all
  select jsonb_build_object('kind', 'news', 'title', coalesce((select ' in ' || name from public.locations where id = c.location_id), ''))
  from public.city_subscriptions c where c.token = p_token;
$function$

;
