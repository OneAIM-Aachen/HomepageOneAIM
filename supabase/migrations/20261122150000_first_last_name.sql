-- ============================================================================
-- Names as first name(s) + last name
--   • people and team_members get first_name and last_name. The full name (name)
--     stays and is always "first last"; code that still writes only the full name
--     gets it split automatically (last word = last name, with prefixes such as
--     "van der" kept in the last name).
--   • Application forms: "Full name" becomes the two standard fields
--     "First name(s)" and "Last name" (all blueprints and applications).
--   • Answers of earlier applications get the two parts too, so they still show.
-- ============================================================================

create or replace function public.split_name(p_name text, out first_name text, out last_name text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  w text[] := regexp_split_to_array(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), ' ');
  n int;
  j int;
  particles text[] := array['van', 'von', 'de', 'der', 'den', 'del', 'della', 'di', 'da', 'du', 'dos', 'das',
                            'la', 'le', 'ten', 'ter', 'zu', 'zur', 'al', 'el', 'bin', 'ibn', 'op'];
begin
  if btrim(coalesce(p_name, '')) = '' then first_name := ''; last_name := ''; return; end if;
  n := cardinality(w);
  if n = 1 then first_name := w[1]; last_name := ''; return; end if;
  j := n;
  while j - 1 >= 2 and lower(w[j - 1]) = any (particles) loop j := j - 1; end loop;
  first_name := array_to_string(w[1:j - 1], ' ');
  last_name  := array_to_string(w[j:n], ' ');
end;
$$;

create or replace function public.sync_name_parts()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Full name changed by code that doesn't know the parts: split it again
  if tg_op = 'UPDATE' and new.name is distinct from old.name
     and new.first_name is not distinct from old.first_name and new.last_name is not distinct from old.last_name then
    new.first_name := null; new.last_name := null;
  end if;
  if btrim(coalesce(new.first_name, '')) <> '' or btrim(coalesce(new.last_name, '')) <> '' then
    new.first_name := btrim(regexp_replace(coalesce(new.first_name, ''), '\s+', ' ', 'g'));
    new.last_name  := btrim(regexp_replace(coalesce(new.last_name, ''), '\s+', ' ', 'g'));
    new.name := btrim(new.first_name || ' ' || new.last_name);
  else
    select s.first_name, s.last_name into new.first_name, new.last_name from public.split_name(new.name) s;
  end if;
  return new;
end;
$$;

alter table public.people       add column first_name text, add column last_name text;
alter table public.team_members add column first_name text, add column last_name text;

create trigger people_name_parts before insert or update of name, first_name, last_name on public.people
  for each row execute function public.sync_name_parts();
create trigger team_members_name_parts before insert or update of name, first_name, last_name on public.team_members
  for each row execute function public.sync_name_parts();

-- existing names: split once
update public.people       set first_name = null, last_name = null;   -- the trigger splits the full name
update public.team_members set first_name = null, last_name = null;

-- ── Standard fields of application forms ─────────────────────────────────────
create or replace function public.ensure_core_fields(f jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  core jsonb := '[
    {"id":"firstName","kind":"firstName","label":"First name(s)","help":"Including middle names, e.g. Anna Lena","required":true},
    {"id":"lastName","kind":"lastName","label":"Last name","help":"Including prefixes, e.g. van der Berg","required":true},
    {"id":"email","kind":"email","label":"Email address","required":true},
    {"id":"university","kind":"university","label":"University affiliations","help":"List every university you are or were affiliated with: your degree program(s), exchange semesters, research internships, theses abroad, etc.","required":true},
    {"id":"studyProgram","kind":"studyProgram","label":"Study program(s)","required":true},
    {"id":"company","kind":"company","label":"Company affiliations","help":"Add every company you work or worked at, with your position and when: internships, working student jobs, work experience, etc.","required":true},
    {"id":"semester","kind":"semester","label":"Current semester","required":true},
    {"id":"degree","kind":"degree","label":"Degree level","required":true}
  ]';
  kinds text[] := array['firstName', 'lastName', 'email', 'university', 'studyProgram', 'company', 'semester', 'degree'];
  -- the former single full-name field is replaced by first + last name
  dropped text[] := array['name'];
begin
  if f is null or jsonb_typeof(f) <> 'array' then f := '[]'; end if;
  return
    -- core fields: existing one (first of its kind) or the default, in fixed order
    (select coalesce(jsonb_agg(
              case
                when c ->> 'kind' in ('university', 'company') then coalesce(ex - 'options', '{}'::jsonb) || (c - 'id') || jsonb_build_object('id', coalesce(ex ->> 'id', c ->> 'id'))
                when ex is not null then (ex - 'options') || '{"required": true}'::jsonb
                else c
              end order by n), '[]'::jsonb)
     from jsonb_array_elements(core) with ordinality as t(c, n)
     left join lateral (
       select e as ex from jsonb_array_elements(f) with ordinality as u(e, m)
       where e ->> 'kind' = c ->> 'kind' order by m limit 1
     ) x on true)
    ||
    -- all other fields, in their order (duplicates of core kinds dropped)
    coalesce((select jsonb_agg(e order by m) from jsonb_array_elements(f) with ordinality as u(e, m)
              where not (e ->> 'kind' = any (kinds || dropped))), '[]'::jsonb);
end;
$$;

update public.blueprints set fields = fields where kind = 'application';
update public.applications set fields = fields;

-- Earlier answers: add the two parts next to the full name
update public.submissions s
set answers = s.answers || (select jsonb_build_object('firstName', x.first_name, 'lastName', x.last_name)
                            from public.split_name(s.answers ->> 'name') x)
where s.answers ? 'name' and not s.answers ? 'firstName';

-- ── Submitting: first + last name ───────────────────────────────────────────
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
    raise exception 'email_name_mismatch';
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
