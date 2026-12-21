-- Website sign-up and city-update emails:
-- • "You're in" email remembers its event, so send-emails can attach a calendar file
-- • greetings use the first name, like the other emails
-- • an address already confirmed for one city is added to further cities directly
--   (short note instead of another confirmation link)
-- • "New event" emails skip people who already signed up for that event

alter table public.email_log add column if not exists event_id uuid references public.website_events(id) on delete set null;

/** Adds a city directly when the person already confirmed their address for another
    city (and hasn't unsubscribed). True if the city was added now. */
create or replace function public.add_city_if_confirmed(p_person uuid, p_location text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_added uuid;
begin
  if not exists (
    select 1 from public.city_subscriptions c join public.people p on p.id = c.person_id
    where c.person_id = p_person and c.confirmed_at is not null and not p.no_group_emails
  ) then return false; end if;
  insert into public.city_subscriptions as c (person_id, location_id, confirmed_at) values (p_person, p_location, now())
  on conflict (person_id, location_id) do update set confirmed_at = now(), requested_at = now()
    where c.confirmed_at is null
  returning id into v_added;
  return v_added is not null;
end;
$$;
revoke all on function public.add_city_if_confirmed(uuid, text) from public, anon, authenticated;

create or replace function public.subscribe_city_updates(p_location text, p_name text, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.people;
  v_token uuid;
  v_hi text;
begin
  if p_location = 'all' or not exists (select 1 from public.locations where id = p_location) then raise exception 'not_found'; end if;
  p := public.website_person(p_email, p_name);
  v_hi := 'Hi ' || coalesce(nullif(p.first_name, ''), p.name) || E',\n\n';

  -- Address already confirmed for another city: no second confirmation
  if public.add_city_if_confirmed(p.id, p_location) then
    insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body)
    values ('round_alert', p.id, p.email, p.name, 'Website', 'You''re now also on the list: ' || public.city_label(p_location),
      v_hi || 'you''re now also on the list of ' || public.city_label(p_location)
      || E': we''ll let you know when applications open and about upcoming events.\n\nEvery email has a link to unsubscribe.\n\nBest,\nYour OneAIM team');
    return;
  end if;

  v_token := public.request_city_subscription(p.id, p_location);
  if v_token is null then return; end if;   -- already on the list (or link just sent)

  insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body)
  values ('round_alert', p.id, p.email, p.name, 'Website', 'Please confirm: ' || public.city_label(p_location),
    v_hi || 'you''d like to hear from ' || public.city_label(p_location)
    || E': when applications open and about upcoming events.\n\nPlease confirm your email address here:\n'
    || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nIf this wasn''t you, just ignore this email.\n\nBest,\nYour OneAIM team');
end;
$$;

create or replace function public.sign_up_for_event(p_event text, p_name text, p_email text, p_news boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.website_events;
  p public.people;
  v_token uuid;
  v_news uuid;
  v_confirm text;
begin
  select * into e from public.website_events
  where slug = p_event and published and signup and coalesce(end_date, date) >= public.today_berlin();
  if not found then raise exception 'signup_closed'; end if;
  p := public.website_person(p_email, p_name);

  insert into public.event_signups (event_id, person_id) values (e.id, p.id)
  on conflict do nothing returning token into v_token;
  if p_news then
    if public.add_city_if_confirmed(p.id, e.city) then
      v_confirm := 'You''re now also on the list of ' || public.city_label(e.city) || ' (application openings and events).';
    else
      v_news := public.request_city_subscription(p.id, e.city);
    end if;
  end if;
  if v_news is not null then
    v_confirm := 'You''d also like to hear from ' || public.city_label(e.city)
      || E' (application openings and events). Please confirm that here, otherwise we won''t write to you:\n'
      || public.apply_site_url('/signup?t=' || v_news);
  end if;
  if v_token is null and v_news is null then return; end if;

  insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body, event_id)
  values ('event_signup', p.id, p.email, p.name, 'Website',
    case when v_token is null then 'Please confirm: ' || public.city_label(e.city) else 'You''re in: ' || e.title end,
    'Hi ' || coalesce(nullif(p.first_name, ''), p.name) || E',\n\n' || case when v_token is null then v_confirm || E'\n\nBest,\nYour OneAIM team' else
    'you''re signed up for "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
    || coalesce(E'\nWhere: ' || nullif(concat_ws(', ', nullif(e.venue, ''), case when e.online then 'Online' end, (select name from public.locations where id = e.city)), ''), '')
    || coalesce(E'\n\n' || nullif(e.text, ''), '')
    || coalesce(E'\n\n' || v_confirm, '')
    || E'\n\nCan''t make it? Please cancel here:\n' || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nSee you there!\nYour OneAIM team' end,
    -- calendar file only with the sign-up itself
    case when v_token is not null then e.id end);
end;
$$;

create or replace function public.send_city_updates()
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
      || E'\n\n' || case when e.signup then E'Sign up here:\n' || v_site || '/' || coalesce(e.city, '') || '#signup-' || e.slug
                         when e.register_url is not null then E'Sign up here:\n' || e.register_url
                         else E'More on our website:\n' || v_site || '/' || coalesce(e.city, '') || '#event-' || e.slug end
      || E'\n\nSee you there!\nYour OneAIM team',
      'newsletter', jsonb_build_object('city', coalesce((select name from public.locations where id = e.city), 'All cities'), 'kicker', 'New event', 'title', e.title), r.token
    from public.city_list(e.city) r
    -- already signed up for this event: no invitation to it
    where not exists (
      select 1 from public.event_signups s join public.people sp on sp.id = s.person_id
      where s.event_id = e.id and lower(sp.email::text) = lower(r.email)
    );
  end loop;
end;
$$;
