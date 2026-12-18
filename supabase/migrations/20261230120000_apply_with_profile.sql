-- ============================================================================
-- Application form: "Sign in with your OneAIM profile"
--   • apply_account_hint: do this email AND name belong to a profile with a login
--     (network or team)? Only then the form offers to sign in. Without the
--     matching name nothing is revealed.
--   • my_apply_profile: the signed-in person's saved details, to prefill the form
--     (name and email are then fixed, everything else stays editable).
-- ============================================================================

create function public.apply_account_hint(p_email text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.people p
    where p.email = lower(btrim(coalesce(p_email, '')))
      and public.normalize_name(p.name) = public.normalize_name(p_name)
      and (exists (select 1 from public.network_accounts a where a.person_id = p.id and a.user_id is not null)
        or exists (select 1 from public.team_members m where m.person_id = p.id and m.user_id is not null)));
$$;

create function public.my_apply_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', p.name, 'firstName', p.first_name, 'lastName', p.last_name, 'email', p.email::text,
    'phone', p.phone, 'linkedin', p.linkedin, 'universities', p.universities, 'studyPrograms', p.study_programs,
    'companies', p.companies, 'researchGroups', p.research_groups, 'publications', p.publications,
    'semester', p.semester, 'degree', p.degree)
  from public.people p where p.id = public.my_person_id();
$$;

revoke execute on function public.apply_account_hint(text, text), public.my_apply_profile() from public, anon, authenticated;
grant execute on function public.apply_account_hint(text, text) to anon, authenticated;
grant execute on function public.my_apply_profile() to authenticated;
