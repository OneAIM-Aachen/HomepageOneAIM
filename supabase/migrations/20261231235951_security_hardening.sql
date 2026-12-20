-- ============================================================================
-- Security hardening (database test of 20 Dec)
-- • Background jobs: one secret key (vault) that the timer jobs send; the
--   edge functions check it with cron_key_ok() (or a signed-in team member).
-- • Rate limits: one helper on the existing rate table, also for edge functions.
-- • Closed by default: anon gets no table rights (it never had policies), and
--   new tables / functions / sequences no longer get rights automatically.
-- • The team can't read secret tokens (yearly check-in, network invite) and
--   can't change an email address directly (only via "Change email").
-- • Network directory: email and phone only if the person shows them
--   (the team always sees them); one-off event sign-ups are not listed.
-- ============================================================================

-- ── Background jobs: secret key ──
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cron_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_key', 'Sent by the timer jobs to edge functions');
  end if;
end $$;

create or replace function public.cron_key_ok(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_key, '') <> '' and exists (select 1 from vault.decrypted_secrets where name = 'cron_key' and decrypted_secret = p_key);
$$;
revoke execute on function public.cron_key_ok(text) from public, anon, authenticated;
grant execute on function public.cron_key_ok(text) to service_role;

-- Headers for timer calls to edge functions (one definition for all jobs)
create or replace function public.cron_headers()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('Content-Type', 'application/json',
    'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_key'));
$$;
revoke execute on function public.cron_headers() from public, anon, authenticated;

select cron.schedule('sync-mailbox', '*/2 * * * *', $$ select net.http_post(
  url := 'https://wenkvkkfmclhycyxnxxu.supabase.co/functions/v1/sync-mailbox', headers := public.cron_headers(), body := '{}'::jsonb) $$);
select cron.schedule('team-checkins', '0 9 * * *', $$ select net.http_post(
  url := 'https://wenkvkkfmclhycyxnxxu.supabase.co/functions/v1/team-accounts', headers := public.cron_headers(), body := '{"action": "checkins"}'::jsonb) $$);
select cron.schedule('network-welcome', '*/5 * * * *', $$ select net.http_post(
  url := 'https://wenkvkkfmclhycyxnxxu.supabase.co/functions/v1/team-accounts', headers := public.cron_headers(), body := '{"action": "network_queue"}'::jsonb) $$);
select cron.schedule('bank-sync', '15 1,7,13,19 * * *', $$ select net.http_post(
  url := 'https://wenkvkkfmclhycyxnxxu.supabase.co/functions/v1/bank', headers := public.cron_headers(), body := '{"action": "sync_all"}'::jsonb) $$);

-- ── Rate limits: the existing table, for any form or action ──
create or replace function public.rate_ok(p_form text, p_key text, p_max int, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('submission_rate:' || p_form || ':' || p_key));
  if (select count(*) from public.submission_rate where form = p_form and ip = p_key and created_at > now() - p_window) >= p_max then
    return false;
  end if;
  insert into public.submission_rate (ip, form) values (p_key, p_form);
  return true;
end;
$$;
revoke execute on function public.rate_ok(text, text, int, interval) from public, anon, authenticated;
grant execute on function public.rate_ok(text, text, int, interval) to service_role;

-- ── Closed by default ──
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- ── Secret tokens are not readable by the team ──
revoke select on public.team_members from authenticated;
grant select (id, user_id, person_id, email, name, location_id, role, department_id, position, photo_url, member_since, about,
              invited_at, reset_sent_at, created_at, updated_at, linkedin, status, alumni_since, next_check_at, check_sent_at,
              check_reminded_at, last_confirmed_at, first_name, last_name, on_website) on public.team_members to authenticated;
revoke select on public.network_accounts from authenticated;
grant select (person_id, user_id, invited_at, reset_sent_at, created_at) on public.network_accounts to authenticated;

-- ── Contact details in the network: shown only if the person wants ──
alter table public.people
  add column show_email boolean not null default false,
  add column show_phone boolean not null default false;

-- Email changes only through "Change email" (keeps login and profile in step)
revoke update on public.people from authenticated;
grant update (name, phone, linkedin, semester, degree, cv, universities, study_programs, photo_url, companies, research_groups,
              publications, first_name, last_name, no_group_emails, from_website, show_email, show_phone) on public.people to authenticated;

create or replace function public.network_profile_json(p_person uuid, p_member uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with p as (select * from public.people where id = p_person),
       m as (select * from public.team_members where id = coalesce(p_member, (select id from public.team_members where person_id = p_person))),
       -- own profile or the team: everything; other network members: what the person chose to show
       v as (select p_person is not distinct from public.my_person_id() or public.is_team() as all_)
  select jsonb_build_object(
    'key', coalesce(p_person, p_member),
    'name', coalesce((select name from p), (select name from m)),
    'photo', coalesce((select photo_url from m), (select photo_url from p)),
    'email', (select email from p where (select all_ from v) or show_email),
    'phone', (select phone from p where (select all_ from v) or show_phone),
    'showEmail', coalesce((select show_email from p), false),
    'showPhone', coalesce((select show_phone from p), false),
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
      where s.person_id = p_person and s.status in ('accepted', 'confirmed')
        and (a.pipeline <> 'instant' or (select all_ from v))), '[]'),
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

create or replace function public.network_update_me(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := public.my_person_id();
begin
  if not public.is_network_member() or v_person is null then raise exception 'not_allowed'; end if;
  if p ? 'photo' and nullif(p ->> 'photo', '') is not null and (p ->> 'photo') !~ '^https://' then raise exception 'invalid_option'; end if;
  update public.people set
    phone          = case when p ? 'phone' then nullif(btrim(p ->> 'phone'), '') else phone end,
    show_email     = case when p ? 'showEmail' then coalesce((p ->> 'showEmail')::boolean, false) else show_email end,
    show_phone     = case when p ? 'showPhone' then coalesce((p ->> 'showPhone')::boolean, false) else show_phone end,
    linkedin       = case when p ? 'linkedin' then nullif(btrim(p ->> 'linkedin'), '') else linkedin end,
    universities   = case when p ? 'universities' then array(select jsonb_array_elements_text(p -> 'universities')) else universities end,
    study_programs = case when p ? 'studyPrograms' then array(select jsonb_array_elements_text(p -> 'studyPrograms')) else study_programs end,
    companies      = case when p ? 'companies' then public.clean_companies(p -> 'companies') else companies end,
    research_groups = case when p ? 'researchGroups' then public.clean_research_groups(p -> 'researchGroups') else research_groups end,
    publications   = case when p ? 'publications' then public.clean_publications(p -> 'publications') else publications end,
    semester       = case when p ? 'semester' then nullif(p ->> 'semester', '') else semester end,
    degree         = case when p ? 'degree' then nullif(p ->> 'degree', '') else degree end,
    photo_url      = case when p ? 'photo' then nullif(p ->> 'photo', '') else photo_url end
  where id = v_person;
  -- Team members: the photo is the team photo as well
  if p ? 'photo' then
    update public.team_members set photo_url = nullif(p ->> 'photo', '') where person_id = v_person;
  end if;
end;
$$;
