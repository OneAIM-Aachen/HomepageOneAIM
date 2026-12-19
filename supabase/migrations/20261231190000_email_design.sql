-- ============================================================================
-- Email design (logo, card, footer) and one-click unsubscribe
--   • email_log.layout: how the email is framed when sent
--       personal   – automatic emails (default): logo above a white card
--       reply      – written in the portal: like a normal email, logo as signature
--       newsletter – city updates and group emails: dark header + unsubscribe footer
--     email_log.header: the dark header's lines {city, kicker, title}
--     email_log.unsubscribe_token: city subscription token for the unsubscribe link
--   • unsubscribe_updates / undo_unsubscribe: the link in the footer and the
--     one-click button of mail programs. Unsubscribing = no more group emails
--     (city updates included); the subscriptions stay so "Undo" can restore them.
-- ============================================================================

alter table public.email_log
  add column layout text check (layout in ('personal', 'reply', 'newsletter')),
  add column header jsonb,
  add column unsubscribe_token uuid;
comment on column public.email_log.layout is 'personal (default), reply or newsletter: frame of the email when sent';

-- City updates: newsletter layout with the subscriber's own unsubscribe token
create or replace function public.send_city_updates()
returns void language plpgsql security definer set search_path = '' as $$
declare
  a record;
  e public.website_events;
  v_site text := (select rtrim(website_url, '/') from public.email_settings);
begin
  for a in
    select x.id, x.slug, x.deadline, x.location_id, l.name as city,
           coalesce(nullif(x.title, ''), p.name || ' ' || l.name || ' – ' || s.label) as title,
           p.name || ' – ' || s.label as short_title
    from public.applications x
    join public.programs p on p.id = x.program_id join public.locations l on l.id = x.location_id join public.semesters s on s.id = x.semester_id
    where x.announced_at is null and public.is_application_open(x.id)
    for update of x skip locked
  loop
    update public.applications set announced_at = now() where id = a.id;
    insert into public.email_log (template, application_id, person_id, to_email, to_name, queued_by, subject, body, layout, header, unsubscribe_token)
    select 'round_alert', a.id, r.person_id, r.email, r.name, 'Website', 'Applications are open: ' || a.title,
      'Hi ' || coalesce((select nullif(first_name, '') from public.people where id = r.person_id), r.name) || E',\n\napplications for ' || a.title || ' are open until ' || to_char(a.deadline, 'FMDD Mon YYYY')
      || E'.\n\nApply here:\n' || public.apply_site_url('/form?a=' || a.slug)
      || E'\n\nGood luck!\nYour OneAIM team',
      'newsletter', jsonb_build_object('city', a.city, 'kicker', 'Applications open', 'title', a.short_title || ' is open'), r.token
    from public.city_list(nullif(a.location_id, 'all')) r;
  end loop;

  for e in
    select * from public.website_events
    where published and announced_at is null and coalesce(end_date, date) >= public.today_berlin()
    for update skip locked
  loop
    update public.website_events set announced_at = now() where id = e.id;
    insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body, layout, header, unsubscribe_token)
    select 'round_alert', r.person_id, r.email, r.name, 'Website', 'New event: ' || e.title,
      'Hi ' || coalesce((select nullif(first_name, '') from public.people where id = r.person_id), r.name) || E',\n\nwe''d like to invite you: "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
      || coalesce(E'\nWhere: ' || nullif(concat_ws(', ', nullif(e.venue, ''), case when e.online then 'Online' end, (select name from public.locations where id = e.city)), ''), '')
      || coalesce(E'\n\n' || nullif(e.text, ''), '')
      || E'\n\n' || case when e.signup then E'Sign up here:\n' || v_site || '/events#signup-' || e.slug
                         when e.register_url is not null then E'Sign up here:\n' || e.register_url
                         else E'More on our website:\n' || v_site || '/events' end
      || E'\n\nSee you there!\nYour OneAIM team',
      'newsletter', jsonb_build_object('city', coalesce((select name from public.locations where id = e.city), 'All cities'), 'kicker', 'New event', 'title', e.title), r.token
    from public.city_list(e.city) r;
  end loop;
end;
$$;

-- Unsubscribe by the token in the email: no more group emails, queued ones are dropped
create function public.unsubscribe_updates(p_token uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_person uuid;
begin
  select person_id into v_person from public.city_subscriptions where token = p_token;
  if v_person is null then return null; end if;
  update public.people set no_group_emails = true where id = v_person;
  delete from public.email_log where person_id = v_person and status = 'queued' and layout = 'newsletter';
  return jsonb_build_object('cities', (
    select coalesce(jsonb_agg(coalesce(l.name, 'All cities') order by l.name nulls first), '[]')
    from public.city_subscriptions c left join public.locations l on l.id = c.location_id
    where c.person_id = v_person and c.confirmed_at is not null));
end;
$$;

-- "Undo" on the unsubscribe page
create function public.undo_unsubscribe(p_token uuid)
returns void language sql security definer set search_path = '' as $$
  update public.people set no_group_emails = false
  where id = (select person_id from public.city_subscriptions where token = p_token and confirmed_at is not null);
$$;

-- Signing up again after unsubscribing: ask for confirmation again (sends the link)
create or replace function public.request_city_subscription(p_person uuid, p_location text)
returns uuid language sql security definer set search_path = '' as $$
  insert into public.city_subscriptions as c (person_id, location_id) values (p_person, p_location)
  on conflict (person_id, location_id) do update
    set requested_at = now(),
        confirmed_at = case when (select no_group_emails from public.people where id = c.person_id) then null else c.confirmed_at end
    -- not confirmed yet (email lost?) or unsubscribed: send the link, at most every 10 minutes
    where (c.confirmed_at is null or (select no_group_emails from public.people where id = c.person_id))
      and c.requested_at < now() - interval '10 minutes'
  returning token;
$$;

revoke execute on function public.unsubscribe_updates(uuid), public.undo_unsubscribe(uuid) from public;
grant execute on function public.unsubscribe_updates(uuid), public.undo_unsubscribe(uuid) to anon, authenticated;
