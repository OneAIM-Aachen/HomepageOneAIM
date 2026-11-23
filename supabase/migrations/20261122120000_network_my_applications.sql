-- Members network: "My applications" in your own account (only you see it).
-- Status as the applicant knows it: a decision shows only once its email was sent
-- or the round's decision date has passed, so nobody sees a result before being told.
create or replace function public.network_my_applications()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'title',      coalesce(a.title, p.name || ' ' || l.name || ' – ' || se.label),
           'program',    p.name,
           'city',       l.name,
           'semester',   se.label,
           'submittedAt', s.submitted_at,
           'status',     case
             when s.status::text = 'withdrawn' then 'withdrawn'
             when s.status = 'confirmed' then 'accepted'
             when s.status in ('accepted', 'rejected')
                  and (exists (select 1 from public.email_log e
                               where e.submission_id = s.id and e.status = 'sent'
                                 and e.template = (case when s.status = 'accepted' then 'acceptance' else 'rejection' end)::public.email_template)
                       or (a.decision_by is not null and a.decision_by < public.today_berlin()))
               then s.status::text
             when s.status = 'invited' then 'interview'
             else 'in_review'
           end
         ) order by s.submitted_at desc), '[]'::jsonb)
  from public.submissions s
  join public.applications a on a.id = s.application_id
  join public.programs p on p.id = a.program_id
  join public.locations l on l.id = a.location_id
  join public.semesters se on se.id = a.semester_id
  where s.person_id = public.my_person_id();
$$;

revoke execute on function public.network_my_applications() from public, anon;
grant execute on function public.network_my_applications() to authenticated;
