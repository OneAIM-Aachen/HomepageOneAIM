-- ============================================================================
-- Applications no longer overwrite an existing profile
-- • New email: the profile is created from the form (as before).
-- • Signed in as that person: the profile is updated (as before).
-- • Existing profile, not signed in: the application is saved and appears in
--   the CRM as usual, but the profile keeps its details until the person
--   confirms with the button in the confirmation email, or the team clicks
--   "Use these" in the CRM.
-- • One neutral error ("email_unavailable") instead of revealing whether an
--   email is known, has a login, or already applied.
-- • Names are cleaned like on all other public forms (no links in emails).
-- • Unknown answer keys are dropped instead of stored.
-- Also: one general table for one-time links (tokens), and receipts readable
-- by every active team member (deleting stays as it was).
-- ============================================================================

-- ── One-time links: purpose, what they belong to, expiry, single use ──
create table public.tokens (
  token      uuid primary key default gen_random_uuid(),
  purpose    text not null check (purpose in ('profile_update')),
  ref_id     uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index tokens_ref on public.tokens (purpose, ref_id);
alter table public.tokens enable row level security;   -- no policies: only database functions use it
revoke all on public.tokens from anon, authenticated;

-- When the details of an application were not copied to the profile yet
alter table public.submissions add column profile_pending_at timestamptz;

-- ── Profile details as entered in an application (one definition for all uses) ──
create or replace function public.profile_from_answers(p_fields jsonb, p_answers jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare f jsonb; v jsonb; k text; r jsonb := '{}';
begin
  for f in select * from jsonb_array_elements(coalesce(p_fields, '[]')) loop
    k := f ->> 'kind';
    v := p_answers -> (f ->> 'id');
    continue when v is null or jsonb_typeof(v) = 'null';
    if k in ('name', 'firstName', 'lastName', 'email', 'phone', 'linkedin', 'semester', 'degree') and jsonb_typeof(v) in ('string', 'number') then
      if btrim(v #>> '{}') <> '' then r := r || jsonb_build_object(k, btrim(v #>> '{}')); end if;
    elsif k in ('university', 'studyProgram') then
      if jsonb_typeof(v) = 'string' then v := jsonb_build_array(v); end if;
      if jsonb_typeof(v) = 'array' then
        r := r || jsonb_build_object(case k when 'university' then 'universities' else 'programs' end,
          (select coalesce(jsonb_agg(distinct btrim(x)) filter (where btrim(x) <> ''), '[]') from jsonb_array_elements_text(v) x));
      end if;
    elsif k = 'company' and jsonb_typeof(v) = 'array' then r := r || jsonb_build_object('companies', public.clean_companies(v));
    elsif k = 'researchGroup' and jsonb_typeof(v) = 'array' then r := r || jsonb_build_object('groups', public.clean_research_groups(v));
    elsif k = 'publications' and jsonb_typeof(v) = 'array' then r := r || jsonb_build_object('publications', public.clean_publications(v));
    elsif k = 'cv' and jsonb_typeof(v) = 'object' then r := r || jsonb_build_object('cv', v);
    end if;
  end loop;
  return r;
end;
$$;
revoke execute on function public.profile_from_answers(jsonb, jsonb) from public, anon, authenticated;

-- ── Copies an application's details to the person's profile ──
create or replace function public.apply_submission_details(p_submission uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare s public.submissions; p jsonb;
begin
  select * into s from public.submissions where id = p_submission;
  if not found then return; end if;
  p := public.profile_from_answers((select fields from public.applications where id = s.application_id), s.answers);
  update public.people pe set
    phone          = coalesce(p ->> 'phone', pe.phone),
    linkedin       = coalesce(p ->> 'linkedin', pe.linkedin),
    -- the newest application describes the current affiliations completely
    universities   = case when jsonb_array_length(coalesce(p -> 'universities', '[]')) > 0 then array(select jsonb_array_elements_text(p -> 'universities')) else pe.universities end,
    study_programs = case when jsonb_array_length(coalesce(p -> 'programs', '[]')) > 0 then array(select jsonb_array_elements_text(p -> 'programs')) else pe.study_programs end,
    companies       = case when jsonb_array_length(coalesce(p -> 'companies', '[]')) > 0 then p -> 'companies' else pe.companies end,
    research_groups = case when jsonb_array_length(coalesce(p -> 'groups', '[]')) > 0 then p -> 'groups' else pe.research_groups end,
    publications    = case when jsonb_array_length(coalesce(p -> 'publications', '[]')) > 0 then p -> 'publications' else pe.publications end,
    semester       = coalesce(p ->> 'semester', pe.semester),
    degree         = coalesce(p ->> 'degree', pe.degree),
    cv             = case when p ? 'cv' then (p -> 'cv') || jsonb_build_object('submissionId', s.id, 'uploadedAt', now()) else pe.cv end
  where pe.id = s.person_id;
  update public.submissions set profile_pending_at = null where id = s.id;
  update public.tokens set used_at = now() where purpose = 'profile_update' and ref_id = s.id and used_at is null;
end;
$$;
revoke execute on function public.apply_submission_details(uuid) from public, anon, authenticated;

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
  v_me         uuid := public.my_person_id();
  v_pending    boolean := false;
  v_sub_id     uuid;
  v_status     public.submission_status;
  v_profile    jsonb;
  v_existing_name text;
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
  -- Only the form's own fields are stored
  p_answers := coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(p_answers) e
                         where e.key in (select f ->> 'id' from jsonb_array_elements(v_app.fields) f)), '{}');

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
       and (v_value ->> 'path') not like 'r2:uploads/' || p_application_id::text || '/%'
       -- signed in: the saved CV of the profile may be used again
       and (v_value ->> 'path') is distinct from (select cv ->> 'path' from public.people where id = v_me) then
      raise exception 'invalid_file:%', v_field ->> 'id';
    end if;
    if v_field ->> 'kind' in ('cv', 'file') and v_value is not null and jsonb_typeof(v_value) = 'object' and (v_value ->> 'path') ~ '(\.\.|//|%|\\)' then
      raise exception 'invalid_file:%', v_field ->> 'id';
    end if;

    if v_field ->> 'kind' in ('university', 'studyProgram') and v_value is not null
       and jsonb_typeof(v_value) not in ('string', 'array') then
      raise exception 'missing_field:%', v_field ->> 'id';
    end if;
    if v_field ->> 'kind' = 'company' and v_value is not null and jsonb_typeof(v_value) not in ('null', 'array')
       and not (jsonb_typeof(v_value) = 'string' and v_value #>> '{}' = 'none') then
      raise exception 'missing_field:%', v_field ->> 'id';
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
  end loop;

  v_profile := public.profile_from_answers(v_app.fields, p_answers);
  v_email := lower(v_profile ->> 'email');
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'invalid_email';
  end if;
  -- first + last name (older forms: one full-name field); no links (the name appears in emails)
  v_name := coalesce(nullif(btrim(concat_ws(' ', v_profile ->> 'firstName', v_profile ->> 'lastName')), ''), v_profile ->> 'name');
  if v_name is null or length(v_name) = 0 then
    raise exception 'missing_field:firstName';
  end if;
  v_name := public.clean_name(v_name);
  if jsonb_array_length(coalesce(v_profile -> 'universities', '[]')) = 0 then raise exception 'missing_field:university'; end if;
  if jsonb_array_length(coalesce(v_profile -> 'programs', '[]')) = 0 then raise exception 'missing_field:studyProgram'; end if;

  -- One profile per email address
  select id, name into v_person_id, v_existing_name from public.people where email = v_email;
  if v_person_id is not null and v_person_id is distinct from v_me then
    -- Someone else's profile (or not signed in): never revealed why it can't be used
    if public.normalize_name(v_existing_name) <> public.normalize_name(v_name)
       or public.has_login(v_person_id)
       or exists (select 1 from public.submissions where application_id = p_application_id and person_id = v_person_id) then
      raise exception 'email_unavailable';
    end if;
    v_pending := true;   -- the profile keeps its details until confirmed
  elsif v_person_id is not null and exists (select 1 from public.submissions where application_id = p_application_id and person_id = v_person_id) then
    raise exception 'already_applied';   -- signed in as that person: may know
  end if;

  if v_person_id is null then
    insert into public.people (email, name, first_name, last_name)
    values (v_email, v_name, nullif(v_profile ->> 'firstName', ''), nullif(v_profile ->> 'lastName', ''))
    returning id into v_person_id;
  end if;

  v_status := case when v_app.pipeline = 'instant' then 'confirmed' else 'new' end;
  insert into public.submissions (application_id, person_id, answers, status, consent_at, profile_pending_at)
  values (p_application_id, v_person_id, p_answers, v_status, now(), case when v_pending then now() end)
  returning id into v_sub_id;

  if v_pending then
    insert into public.tokens (purpose, ref_id, expires_at) values ('profile_update', v_sub_id, now() + interval '60 days');
  else
    perform public.apply_submission_details(v_sub_id);
  end if;

  insert into public.email_log (application_id, submission_id, template, to_email, to_name, queued_by)
  values (p_application_id, v_sub_id, 'confirmation', v_email, v_name, 'Applicant');

  return v_sub_id;
end;
$$;
revoke execute on function public.submit_application(uuid, jsonb, boolean) from public;
grant execute on function public.submit_application(uuid, jsonb, boolean) to anon, authenticated;

-- ── The link in the confirmation email ("Update my profile with these details") ──
-- Shows what it's about; the update itself only happens on the button click
-- (mail scanners open links).
create or replace function public.profile_update_info(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('application', coalesce(nullif(a.title, ''), concat_ws(' – ', concat_ws(' ', pr.name, l.name), se.label)),
                            'done', t.used_at is not null)
  from public.tokens t
  join public.submissions s on s.id = t.ref_id
  join public.applications a on a.id = s.application_id
  left join public.programs pr on pr.id = a.program_id
  left join public.locations l on l.id = a.location_id and l.id <> 'all'
  left join public.semesters se on se.id = a.semester_id
  where t.token = p_token and t.purpose = 'profile_update' and t.expires_at > now();
$$;
revoke execute on function public.profile_update_info(uuid) from public;
grant execute on function public.profile_update_info(uuid) to anon, authenticated;

create or replace function public.confirm_profile_update(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_sub uuid;
begin
  select ref_id into v_sub from public.tokens
  where token = p_token and purpose = 'profile_update' and expires_at > now() and used_at is null;
  if not found then return false; end if;
  perform public.apply_submission_details(v_sub);
  return true;
end;
$$;
revoke execute on function public.confirm_profile_update(uuid) from public;
grant execute on function public.confirm_profile_update(uuid) to anon, authenticated;

-- ── CRM: the team takes over the newer details ──
create or replace function public.use_submission_details(p_submission uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  perform public.apply_submission_details(p_submission);
end;
$$;
revoke execute on function public.use_submission_details(uuid) from public, anon;
grant execute on function public.use_submission_details(uuid) to authenticated;

-- ── Receipts: every active team member can open them (deleting unchanged) ──
create or replace function public.can_read_file(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_path ~ '(\.\.|//|%|\\)' then false
    when p_path like 'r2:uploads/%' or p_path like 'uploads/%' then
      public.is_team()
      -- applicants: files of their own applications (members network → My applications)
      or exists (select 1 from public.submissions s, jsonb_each(s.answers) e
                 where s.person_id = public.my_person_id()
                   and jsonb_typeof(e.value) = 'object' and e.value ->> 'path' = p_path)
    when p_path like 'r2:receipts/%' then
      public.is_team()
      or public.uploaded_by(p_path, public.my_member_id())
      or exists (select 1 from public.claims c where c.receipt_path = p_path and c.member_id = public.my_member_id())
    else public.is_team() or public.can_read_receipt(p_path)
  end;
$$;
