-- Members network → My applications: everything you submitted, per application.
-- • network_my_applications() also returns the form (fields) and your answers.
-- • You may open the files of your own applications (CV etc.); the team as before.
create or replace function public.can_read_file(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_path like 'r2:uploads/%' or p_path like 'uploads/%' then
      public.is_team()
      -- applicants: files of their own applications (members network → My applications)
      or exists (select 1 from public.submissions s, jsonb_each(s.answers) e
                 where s.person_id = public.my_person_id()
                   and jsonb_typeof(e.value) = 'object' and e.value ->> 'path' = p_path)
    when p_path like 'r2:receipts/%' then
      public.uploaded_by(p_path, public.my_member_id())
      or exists (select 1 from public.claims c where c.receipt_path = p_path
                 and (c.member_id = public.my_member_id() or public.is_finance(c.location_id)))
      -- older locations with the member id as third folder
      or split_part(p_path, '/', 3) = coalesce(public.my_member_id()::text, '-')
    else public.can_read_receipt(p_path)
  end;
$$;

create or replace function public.network_my_applications()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id',         s.id,
           'fields',     a.fields,
           'answers',    s.answers,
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
