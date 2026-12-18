-- City update emails greet with the first name, like all other emails
create or replace function public.send_city_updates()
returns void language plpgsql security definer set search_path = '' as $$
declare
  a record;
  e public.website_events;
  v_site text := (select rtrim(website_url, '/') from public.email_settings);
  v_bye text := E'\n\n--\nYou get this email because you asked us to keep you posted. Unsubscribe:\n';
begin
  for a in
    select x.id, x.slug, x.deadline, x.location_id,
           coalesce(nullif(x.title, ''), p.name || ' ' || l.name || ' – ' || s.label) as title
    from public.applications x
    join public.programs p on p.id = x.program_id join public.locations l on l.id = x.location_id join public.semesters s on s.id = x.semester_id
    where x.announced_at is null and public.is_application_open(x.id)
    for update of x skip locked
  loop
    update public.applications set announced_at = now() where id = a.id;
    insert into public.email_log (template, application_id, person_id, to_email, to_name, queued_by, subject, body)
    select 'round_alert', a.id, r.person_id, r.email, r.name, 'Website', 'Applications are open: ' || a.title,
      'Hi ' || coalesce((select nullif(first_name, '') from public.people where id = r.person_id), r.name) || E',\n\napplications for ' || a.title || ' are open until ' || to_char(a.deadline, 'FMDD Mon YYYY')
      || E'.\n\nApply here:\n' || public.apply_site_url('/form?a=' || a.slug)
      || E'\n\nGood luck!\nYour OneAIM team' || v_bye || public.apply_site_url('/signup?t=' || r.token)
    from public.city_list(a.location_id) r;
  end loop;

  for e in
    select * from public.website_events
    where published and announced_at is null and coalesce(end_date, date) >= public.today_berlin()
    for update skip locked
  loop
    update public.website_events set announced_at = now() where id = e.id;
    insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body)
    select 'round_alert', r.person_id, r.email, r.name, 'Website', 'New event: ' || e.title,
      'Hi ' || coalesce((select nullif(first_name, '') from public.people where id = r.person_id), r.name) || E',\n\nwe''d like to invite you: "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
      || coalesce(E'\nWhere: ' || nullif(concat_ws(', ', nullif(e.venue, ''), case when e.online then 'Online' end, (select name from public.locations where id = e.city)), ''), '')
      || coalesce(E'\n\n' || nullif(e.text, ''), '')
      || E'\n\n' || case when e.signup then E'Sign up here:\n' || v_site || '/events#signup-' || e.slug
                         when e.register_url is not null then E'Sign up here:\n' || e.register_url
                         else E'More on our website:\n' || v_site || '/events' end
      || E'\n\nSee you there!\nYour OneAIM team' || v_bye || public.apply_site_url('/signup?t=' || r.token)
    from public.city_list(e.city) r;
  end loop;
end;
$$;
