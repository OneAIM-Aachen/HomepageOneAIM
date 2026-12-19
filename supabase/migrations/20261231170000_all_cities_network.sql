-- Network profiles: participants of a joint round for all cities show under the city they picked
create or replace function public.network_profile_json(p_person uuid, p_member uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with p as (select * from public.people where id = p_person),
       m as (select * from public.team_members where id = coalesce(p_member, (select id from public.team_members where person_id = p_person)))
  select jsonb_build_object(
    'key', coalesce(p_person, p_member),
    'name', coalesce((select name from p), (select name from m)),
    'photo', coalesce((select photo_url from m), (select photo_url from p)),
    'email', (select email from p),
    'phone', (select phone from p),
    'linkedin', coalesce((select linkedin from p), (select linkedin from m)),
    'universities', coalesce((select universities from p), '{}'),
    'studyPrograms', coalesce((select study_programs from p), '{}'),
    'companies', coalesce((select companies from p), '[]'),
    'researchGroups', coalesce((select research_groups from p), '[]'),
    'publications', coalesce((select publications from p), '[]'),
    'degree', (select degree from p),
    'participations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', coalesce(a.title, pr.name || ' ' || l.name || ' – ' || se.label),
        'program', pr.name,
        -- joint round for all cities: the city the participant picked on the form
        'city', case when a.location_id = 'all' then nullif(s.answers ->> 'home_city', '') else l.name end,
        'semester', se.label, 'event', a.pipeline = 'instant') order by a.opens_at desc)
      from public.submissions s
      join public.applications a on a.id = s.application_id
      join public.programs pr on pr.id = a.program_id
      join public.locations l on l.id = a.location_id
      join public.semesters se on se.id = a.semester_id
      where s.person_id = p_person and s.status in ('accepted', 'confirmed')), '[]'),
    'team', (select jsonb_build_object(
        'status', m.status, 'city', l.name, 'role', m.role, 'position', m.position,
        'department', (select name from public.team_departments where id = m.department_id),
        'alumniSince', m.alumni_since,
        'history', coalesce((select jsonb_agg(jsonb_build_object(
            'id', r.id, 'city', rl.name, 'role', r.role, 'department', r.department, 'position', r.position,
            'from', r.started_on, 'to', r.ended_on) order by r.started_on)
          from public.team_member_roles r join public.locations rl on rl.id = r.location_id where r.member_id = m.id), '[]'))
      from m join public.locations l on l.id = m.location_id)
  );
$$;

