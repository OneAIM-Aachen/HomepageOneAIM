-- ============================================================================
-- Events: in person / online / hybrid, a meeting link and an editable
-- confirmation email
-- • format replaces the online flag; "online" stays as a value computed from
--   it (online or hybrid), so everything that reads it keeps working.
-- • meeting_url (Zoom, Google Meet, …) is only sent in the confirmation
--   email, never published on the website.
-- • confirm_subject / confirm_body: the team's own confirmation email with
--   placeholders. Empty = the standard text. The cancel link (and the meeting
--   link, if there is one) is always added if the text leaves it out.
-- • website_content lists the public event fields explicitly, so new private
--   columns can't end up on the website by accident.
-- ============================================================================

alter table public.website_events
  add column format text not null default 'in_person' check (format in ('in_person', 'online', 'hybrid')),
  add column meeting_url text check (meeting_url is null or meeting_url ~ '^https://[^\s]+$'),
  add column confirm_subject text check (confirm_subject is null or length(confirm_subject) <= 200),
  add column confirm_body text check (confirm_body is null or length(confirm_body) <= 5000);

update public.website_events set format = 'online' where online;
alter table public.website_events drop column online;
alter table public.website_events add column online boolean generated always as (format <> 'in_person') stored;

-- ── Public website content: events with an explicit list of public fields ──
create or replace function public.website_content()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'news', (select coalesce(jsonb_agg(to_jsonb(n) - 'id' - 'published' - 'created_at' - 'updated_at' order by n.date desc, n.created_at desc), '[]')
             from public.website_news n where n.published),
    'publications', (select coalesce(jsonb_agg(to_jsonb(p) - 'id' - 'published' - 'created_at' - 'updated_at' order by p.year desc, p.created_at desc), '[]')
                     from public.website_publications p where p.published),
    'events', (select coalesce(jsonb_agg(jsonb_build_object(
                  'slug', e.slug, 'title', e.title, 'date', e.date, 'end_date', e.end_date, 'date_label', e.date_label,
                  'start_time', e.start_time, 'end_time', e.end_time, 'city', e.city, 'format', e.format, 'online', e.online,
                  'venue', e.venue, 'text', e.text, 'image_url', e.image_url, 'image_alt', e.image_alt,
                  'signup', e.signup, 'register_url', e.register_url) order by e.date desc), '[]')
               from public.website_events e where e.published),
    'partners', (select coalesce(jsonb_agg(to_jsonb(p) - 'id' - 'published' - 'created_at' - 'updated_at' - 'sort_order' order by p.sort_order, p.name), '[]')
                 from public.website_partners p where p.published),
    'batch_partners', (select coalesce(jsonb_agg(to_jsonb(p) - 'id' - 'published' - 'created_at' - 'updated_at' - 'sort_order' order by p.city, p.sort_order, p.name), '[]')
                       from public.website_batch_partners p where p.published),
    'team', (select coalesce(jsonb_agg(jsonb_build_object(
                      'name', m.name, 'city', m.location_id, 'role', m.role, 'department', d.name, 'position', m.position,
                      'photo', m.photo_url, 'alumni', m.status = 'alumni',
                      'linkedin', (select l from (values (pe.linkedin), (m.linkedin)) v(l) where l ~* '^https?://' limit 1)
                    ) order by d.sort_order nulls last, d.name, m.name), '[]')
             from public.team_members m
             left join public.team_departments d on d.id = m.department_id
             left join public.people pe on pe.id = m.person_id
             where m.on_website)
  );
$$;

-- ── "Where" of an event, one definition for all emails ──
create or replace function public.event_where_label(e public.website_events)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(concat_ws(', ', nullif(btrim(e.venue), ''),
    case e.format when 'online' then 'Online'
      when 'hybrid' then case when nullif(btrim(e.venue), '') is null then 'On site and online' else 'also online' end end,
    (select name from public.locations where id = e.city)), '');
$$;
revoke execute on function public.event_where_label(public.website_events) from public, anon, authenticated;

-- ── Sign-up confirmation: the team's text or the standard one ──
create or replace function public.event_confirmation(e public.website_events, p public.people, p_cancel_url text)
returns table (subject text, body text)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_first text := coalesce(nullif(p.first_name, ''), p.name);
  v_where text := public.event_where_label(e);
  v_link  text := case when e.format <> 'in_person' then nullif(btrim(e.meeting_url), '') end;
  v_body  text;
begin
  if nullif(btrim(e.confirm_body), '') is null then
    v_body := 'Hi ' || v_first || E',\n\nyou''re signed up for "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
      || coalesce(E'\nWhere: ' || v_where, '')
      || coalesce(E'\n\nJoin online here:\n' || v_link, '')
      || coalesce(E'\n\n' || nullif(e.text, ''), '')
      || E'\n\nCan''t make it? Please cancel here:\n' || p_cancel_url
      || E'\n\nSee you there!\nYour OneAIM team';
  else
    v_body := replace(replace(replace(replace(replace(replace(e.confirm_body,
      '{first_name}', v_first), '{event}', e.title), '{when}', public.event_date_label(e)),
      '{where}', coalesce(v_where, '')), '{meeting_link}', coalesce(v_link, '')), '{cancel_link}', p_cancel_url);
    -- Never without the meeting link or a way to cancel
    if v_link is not null and position(v_link in v_body) = 0 then
      v_body := v_body || E'\n\nJoin online here:\n' || v_link;
    end if;
    if position(p_cancel_url in v_body) = 0 then
      v_body := v_body || E'\n\nCan''t make it? Please cancel here:\n' || p_cancel_url;
    end if;
  end if;
  subject := coalesce(replace(nullif(btrim(e.confirm_subject), ''), '{event}', e.title), 'You''re in: ' || e.title);
  body := v_body;
  return next;
end;
$$;
revoke execute on function public.event_confirmation(public.website_events, public.people, text) from public, anon, authenticated;

create or replace function public.sign_up_for_event(p_event text, p_name text, p_email text, p_news boolean default false)
returns text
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
  c record;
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
  if v_token is null and v_news is null then return 'already'; end if;

  if v_token is null then
    insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body, event_id)
    values ('event_signup', p.id, p.email, p.name, 'Website', 'Please confirm: ' || public.city_label(e.city),
      'Hi ' || coalesce(nullif(p.first_name, ''), p.name) || E',\n\n' || v_confirm || E'\n\nBest,\nYour OneAIM team', null);
  else
    select * into c from public.event_confirmation(e, p, public.apply_site_url('/signup?t=' || v_token));
    insert into public.email_log (template, person_id, to_email, to_name, queued_by, subject, body, event_id)
    values ('event_signup', p.id, p.email, p.name, 'Website', c.subject,
      c.body || coalesce(E'\n\n' || v_confirm, ''),
      e.id);   -- calendar file only with the sign-up itself
  end if;
  return case when v_token is null then 'already' else 'signed_up' end;
end;
$$;
revoke execute on function public.sign_up_for_event(text, text, text, boolean) from public;
grant execute on function public.sign_up_for_event(text, text, text, boolean) to anon, authenticated;

-- Preview for the team portal: the email exactly as a sign-up would get it,
-- from the editor's current (also unsaved) values
create or replace function public.preview_event_confirmation(p jsonb)
returns table (subject text, body text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare e public.website_events; pe public.people;
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  e := jsonb_populate_record(null::public.website_events, p - 'online');
  e.format := coalesce(e.format, 'in_person');
  pe.name := 'Alex Example'; pe.first_name := 'Alex';
  return query select * from public.event_confirmation(e, pe, public.apply_site_url('/signup?t=00000000-0000-0000-0000-000000000000'));
end;
$$;
revoke execute on function public.preview_event_confirmation(jsonb) from public, anon;
grant execute on function public.preview_event_confirmation(jsonb) to authenticated;
