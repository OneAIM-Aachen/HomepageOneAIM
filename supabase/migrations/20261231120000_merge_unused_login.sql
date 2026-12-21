-- CRM merge: a network login that was never used (invited, no password set) no longer
-- blocks a merge. It is removed and the merge goes ahead; logins in use are never merged.
drop function public.merge_people(uuid, uuid);
create function public.merge_people(p_keep uuid, p_drop uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare k public.people; d public.people; v_unused uuid; v_keep_login boolean;
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  select * into k from public.people where id = p_keep;
  select * into d from public.people where id = p_drop;
  if k.id is null or d.id is null or k.id = d.id then raise exception 'not_found'; end if;
  -- one login per person. Team profiles: the team profile has to be the one that is kept.
  -- Network logins: an unused one (invited, password never set) is removed if the kept
  -- profile has a login; two logins in use can't be merged.
  if exists (select 1 from public.team_members where person_id = p_drop) then
    if exists (select 1 from public.network_accounts where person_id = p_keep)
       or exists (select 1 from public.team_members where person_id = p_keep) then raise exception 'merge_two_logins'; end if;
    raise exception 'merge_keep_login';
  end if;
  select user_id into v_unused from public.network_accounts where person_id = p_drop;
  if found then
    v_keep_login := exists (select 1 from public.network_accounts where person_id = p_keep)
                 or exists (select 1 from public.team_members where person_id = p_keep);
    if public.has_login(p_drop) then
      if public.has_login(p_keep) then raise exception 'merge_two_logins'; end if;
      raise exception 'merge_keep_login';
    end if;
    if not v_keep_login then raise exception 'merge_keep_login'; end if;   -- keep the invite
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
  delete from public.people where id = p_drop;   -- also removes an unused network login's row
  return v_unused;   -- the removed login (deleted afterwards by the team-accounts function)
end;
$$;
revoke execute on function public.merge_people(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_people(uuid, uuid) to authenticated;
