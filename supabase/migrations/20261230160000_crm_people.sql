-- ============================================================================
-- People in the CRM:
--   • Signed in: the saved CV can be used again (one CV per person, the newest counts)
--   • Everything is kept (event sign-ups, emails); only unconfirmed newsletter
--     requests are removed after a week (no consent)
--   • Members change their own name (team profile follows)
--   • Team: merge two profiles of the same person (different emails), delete a person
-- ============================================================================

-- ── Saved CV ────────────────────────────────────────────────────────────────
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
       and (v_value ->> 'path') not like 'r2:uploads/' || p_application_id::text || '/%'
       -- signed in: the saved CV of the profile may be used again
       and (v_value ->> 'path') is distinct from (select cv ->> 'path' from public.people where id = public.my_person_id()) then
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
    raise exception 'email_name_mismatch';
  end if;
  -- An account with a password (network or team): only after signing in with it
  if v_person_id is not null and v_person_id is distinct from public.my_person_id() and public.has_login(v_person_id) then
    raise exception 'sign_in_required';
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
    -- the newest application replaces the saved lists (kept when the form doesn't ask for them)
    companies      = case when jsonb_array_length(excluded.companies) > 0 then excluded.companies else pe.companies end,
    research_groups = case when jsonb_array_length(excluded.research_groups) > 0 then excluded.research_groups else pe.research_groups end,
    publications   = case when jsonb_array_length(excluded.publications) > 0 then public.clean_publications(excluded.publications) else pe.publications end,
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

create or replace function public.my_apply_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', p.name, 'firstName', p.first_name, 'lastName', p.last_name, 'email', p.email::text,
    'phone', p.phone, 'linkedin', p.linkedin, 'universities', p.universities, 'studyPrograms', p.study_programs,
    'companies', p.companies, 'researchGroups', p.research_groups, 'publications', p.publications,
    'semester', p.semester, 'degree', p.degree,
    'cv', case when p.cv ? 'path' then jsonb_build_object('path', p.cv ->> 'path', 'fileName', p.cv ->> 'fileName', 'size', (p.cv ->> 'size')::bigint) end)
  from public.people p where p.id = public.my_person_id();
$$;

-- ── Keep everything ─────────────────────────────────────────────────────────
create or replace function public.clean_up_signups()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- only newsletter requests that were never confirmed (no consent), and people who came only for them
  delete from public.city_subscriptions where confirmed_at is null and requested_at < now() - interval '7 days';
  perform public.remove_unused_website_people();
end;
$$;

-- ── Own name ────────────────────────────────────────────────────────────────
create function public.network_update_my_name(p_first text, p_last text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_first text := regexp_replace(btrim(coalesce(p_first, '')), '\s+', ' ', 'g');
  v_last  text := regexp_replace(btrim(coalesce(p_last, '')), '\s+', ' ', 'g');
begin
  if public.my_person_id() is null then raise exception 'not_allowed'; end if;
  if v_first = '' or length(v_first || ' ' || v_last) > 120 or (v_first || v_last) ~ '[@/:<>]|www\.' then raise exception 'invalid_name'; end if;
  update public.people set first_name = v_first, last_name = v_last where id = public.my_person_id();
end;
$$;

-- A renamed profile renames the team profile too (and the other way round, see sync_member_name)
create function public.sync_person_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name is distinct from old.name then
    update public.team_members set name = new.name, first_name = new.first_name, last_name = new.last_name
    where person_id = new.id and name is distinct from new.name;
  end if;
  return new;
end;
$$;
create trigger people_team_name after update of name on public.people
  for each row execute function public.sync_person_name();

-- ── Team: merge two profiles ────────────────────────────────────────────────
-- p_keep keeps its name and email; everything of p_drop moves over, then p_drop is deleted.
create function public.merge_people(p_keep uuid, p_drop uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare k public.people; d public.people;
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  select * into k from public.people where id = p_keep;
  select * into d from public.people where id = p_drop;
  if k.id is null or d.id is null or k.id = d.id then raise exception 'not_found'; end if;
  -- one login per person: the profile with the login has to be the one that is kept
  if exists (select 1 from public.network_accounts where person_id = p_drop)
     or exists (select 1 from public.team_members where person_id = p_drop) then
    if exists (select 1 from public.network_accounts where person_id = p_keep)
       or exists (select 1 from public.team_members where person_id = p_keep) then raise exception 'merge_two_logins'; end if;
    raise exception 'merge_keep_login';
  end if;
  if exists (select 1 from public.submissions a join public.submissions b on a.application_id = b.application_id
             where a.person_id = p_keep and b.person_id = p_drop) then raise exception 'merge_same_application'; end if;

  update public.submissions      set person_id = p_keep where person_id = p_drop;
  update public.email_log        set person_id = p_keep where person_id = p_drop;
  update public.mailbox_messages set person_id = p_keep where person_id = p_drop;
  update public.network_posts    set author_person_id = p_keep where author_person_id = p_drop;
  delete from public.email_changes   where person_id = p_drop;
  delete from public.network_invites where person_id = p_drop;
  delete from public.event_signups s where s.person_id = p_drop
    and exists (select 1 from public.event_signups x where x.person_id = p_keep and x.event_id = s.event_id);
  update public.event_signups set person_id = p_keep where person_id = p_drop;
  delete from public.city_subscriptions s where s.person_id = p_drop
    and exists (select 1 from public.city_subscriptions x where x.person_id = p_keep and x.location_id is not distinct from s.location_id);
  update public.city_subscriptions set person_id = p_keep where person_id = p_drop;

  -- details: what the kept profile has, otherwise the other one's; the newer CV
  update public.people set
    phone = coalesce(k.phone, d.phone), linkedin = coalesce(k.linkedin, d.linkedin),
    universities = case when cardinality(k.universities) > 0 then k.universities else d.universities end,
    study_programs = case when cardinality(k.study_programs) > 0 then k.study_programs else d.study_programs end,
    companies = case when jsonb_array_length(k.companies) > 0 then k.companies else d.companies end,
    research_groups = case when jsonb_array_length(k.research_groups) > 0 then k.research_groups else d.research_groups end,
    publications = case when jsonb_array_length(k.publications) > 0 then k.publications else d.publications end,
    semester = coalesce(k.semester, d.semester), degree = coalesce(k.degree, d.degree),
    photo_url = coalesce(k.photo_url, d.photo_url),
    cv = case when coalesce(d.cv ->> 'uploadedAt', '') > coalesce(k.cv ->> 'uploadedAt', '') then d.cv else coalesce(k.cv, d.cv) end,
    no_group_emails = k.no_group_emails or d.no_group_emails,
    first_seen_at = least(k.first_seen_at, d.first_seen_at),
    from_website = k.from_website and d.from_website
  where id = p_keep;
  delete from public.people where id = p_drop;
end;
$$;

-- ── Team: delete a person ───────────────────────────────────────────────────
-- Their files (CVs, uploads), for the team area to delete first
create function public.person_files(p_person uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct path), '{}') from (
    select v ->> 'path' as path from public.submissions s, jsonb_each(s.answers) a(k, v)
    where s.person_id = p_person and jsonb_typeof(v) = 'object' and v ? 'path'
    union select cv ->> 'path' from public.people where id = p_person and cv ? 'path'
  ) x where path is not null and public.is_team();
$$;

-- Deletes the person with applications, sign-ups and network login; returns the login to delete
create function public.delete_person(p_person uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  if exists (select 1 from public.team_members where person_id = p_person) then raise exception 'delete_team_member'; end if;
  select user_id into v_user from public.network_accounts where person_id = p_person;
  delete from public.people where id = p_person;
  if not found then raise exception 'not_found'; end if;
  return v_user;
end;
$$;

-- For the edge function (service role): a login that no longer belongs to anyone
create function public.login_is_orphan(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.network_accounts where user_id = p_user)
     and not exists (select 1 from public.team_members where user_id = p_user)
     and not exists (select 1 from public.team_accounts where user_id = p_user);
$$;

revoke execute on function public.network_update_my_name(text, text), public.sync_person_name(), public.merge_people(uuid, uuid),
  public.person_files(uuid), public.delete_person(uuid), public.login_is_orphan(uuid) from public, anon, authenticated;
grant execute on function public.network_update_my_name(text, text), public.merge_people(uuid, uuid),
  public.person_files(uuid), public.delete_person(uuid) to authenticated;
grant execute on function public.login_is_orphan(uuid) to service_role;
