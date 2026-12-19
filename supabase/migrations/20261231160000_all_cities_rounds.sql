-- Joint rounds for all cities: the reserved location "all" ("All cities").
-- • A round with location "all" counts for every city (filters, city pages, lists).
-- • Applicants pick their city on the form (field "home_city", added by the portal).
-- • "Applications are open" goes to everyone who follows any city (each person once).
-- • Emails are signed by "OneAIM" instead of a city team (send-emails function).
-- • Nobody subscribes to "all" itself and it isn't offered as a city anywhere else.

insert into public.locations (id, name, sort_order) values ('all', 'All cities', 1000)
on conflict (id) do nothing;

-- Automatic title "AIM Connect – SS 27 (all cities)" (the usual "<program> <city> – <semester>"
-- would read "AIM Connect All cities – SS 27"). Kept up to date while nobody typed their own title.
create or replace function public.all_cities_title(p_program text, p_semester text)
returns text language sql stable security definer set search_path = '' as $$
  select (select name from public.programs where id = p_program) || ' – '
      || (select label from public.semesters where id = p_semester) || ' (all cities)';
$$;

create or replace function public.applications_all_cities_title()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old_auto text := case when tg_op = 'UPDATE' and old.location_id = 'all'
                          then public.all_cities_title(old.program_id, old.semester_id) end;
begin
  if new.location_id = 'all' then
    if coalesce(new.title, '') = '' or new.title = v_old_auto then
      new.title := public.all_cities_title(new.program_id, new.semester_id);
    end if;
  elsif v_old_auto is not null and new.title = v_old_auto then
    new.title := null;   -- moved to one city: back to the normal automatic title
  end if;
  return new;
end;
$$;

drop trigger if exists applications_all_cities_title on public.applications;
create trigger applications_all_cities_title before insert or update of location_id, program_id, semester_id, title
  on public.applications for each row execute function public.applications_all_cities_title();

revoke execute on function public.all_cities_title(text, text), public.applications_all_cities_title() from public, anon, authenticated;

-- Not a city to follow: the apply site's and website's city choices leave it out
create or replace function public.public_locations()
returns table (id text, name text)
language sql stable security definer set search_path = '' as $$
  select id, name from public.locations where id <> 'all' order by sort_order, name;
$$;
revoke all on function public.public_locations() from public;
grant execute on function public.public_locations() to anon, authenticated;

create or replace function public.subscribe_city_updates(p_location text, p_name text, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.people;
  v_token uuid;
begin
  if p_location = 'all' or not exists (select 1 from public.locations where id = p_location) then raise exception 'not_found'; end if;
  p := public.website_person(p_email, p_name);
  v_token := public.request_city_subscription(p.id, p_location);
  if v_token is null then return; end if;   -- already on the list (or link just sent)

  insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body)
  values ('round_alert', p.id, p.email, p.name, 'Website', 'Please confirm: ' || public.city_label(p_location),
    'Hi ' || p.name || E',\n\nyou''d like to hear from ' || public.city_label(p_location)
    || E': when applications open and about upcoming events.\n\nPlease confirm your email address here:\n'
    || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nIf this wasn''t you, just ignore this email.\n\nBest,\nYour OneAIM team');
end;
$$;

-- "Applications are open": a round for all cities goes to everyone who follows any city
create or replace function public.send_city_updates()
returns void language plpgsql security definer set search_path = '' as $$
declare
  a record;
  e public.website_events;
  v_site text := (select rtrim(website_url, '/') from public.email_settings);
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
      || E'\n\nGood luck!\nYour OneAIM team'
    from public.city_list(nullif(a.location_id, 'all')) r;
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
      || E'\n\nSee you there!\nYour OneAIM team'
    from public.city_list(e.city) r;
  end loop;
end;
$$;
