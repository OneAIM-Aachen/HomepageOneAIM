-- ============================================================================
-- "Keep me posted about other OneAIM programs and events in my city":
-- optional box in the event sign-up. After a click on the link in the
-- confirmation email (double opt-in) the person appears in the CRM as an event
-- contact, one entry per email and city. They stay until they unsubscribe:
-- every group email to them carries the link (/signup?t=<token>).
-- ============================================================================

create table public.event_contacts (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  name         text not null,
  location_id  text references public.locations (id) on update cascade on delete cascade,   -- empty = event for all cities
  events       text[] not null default '{}',   -- titles of the events they signed up for
  token        uuid not null unique default gen_random_uuid(),
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique nulls not distinct (email, location_id)
);
alter table public.event_contacts enable row level security;
revoke all on table public.event_contacts from anon, authenticated;
grant select, delete on table public.event_contacts to authenticated;
create policy "team reads and removes event contacts" on public.event_contacts for all to authenticated
  using ((select public.is_team())) with check ((select public.is_team()));

-- Applicants who unsubscribed: group emails leave them out
alter table public.people add column no_group_emails boolean not null default false;

-- ── Event sign-up, now with the optional box ────────────────────────────────
drop function public.sign_up_for_event(text, text, text);
create function public.sign_up_for_event(p_event text, p_name text, p_email text, p_news boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e public.website_events;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_email text := public.clean_email(p_email);
  v_token uuid;
  v_news uuid;
  v_ask boolean := false;   -- confirmation link needed?
  v_confirm text;
begin
  select * into e from public.website_events
  where slug = p_event and published and signup and coalesce(end_date, date) >= public.today_berlin();
  if not found then raise exception 'signup_closed'; end if;
  -- the name appears in the email: no links
  if length(v_name) not between 2 and 80 or v_name ~ '[@/:<>]|www\.' then raise exception 'invalid_name'; end if;

  insert into public.event_signups (event_id, name, email) values (e.id, v_name, v_email)
  on conflict do nothing returning token into v_token;

  if p_news then
    insert into public.event_contacts as c (email, name, location_id, events) values (v_email, v_name, e.city, array[e.title])
    on conflict (email, location_id) do update set
      events = case when e.title = any (c.events) then c.events else c.events || e.title end,
      -- not confirmed yet (email lost?): send the link again, at most every 10 minutes
      requested_at = case when c.confirmed_at is null and c.requested_at < now() - interval '10 minutes' then now() else c.requested_at end
    returning token, confirmed_at is null and requested_at = now() into v_news, v_ask;
  end if;
  if v_ask then
    v_confirm := 'You''d also like to hear about other OneAIM programs and events'
      || coalesce(' in ' || (select name from public.locations where id = e.city), '')
      || E'. Please confirm that here, otherwise we won''t write to you:\n' || public.apply_site_url('/signup?t=' || v_news);
  end if;
  if v_token is null and not v_ask then return; end if;

  insert into public.email_log (template, to_email, to_name, queued_by, subject, body)
  values ('event_signup', v_email, v_name, 'Website',
    case when v_token is null then 'Please confirm: OneAIM programs and events' else 'You''re in: ' || e.title end,
    'Hi ' || v_name || E',\n\n' || case when v_token is null then v_confirm || E'\n\nBest,\nYour OneAIM team' else
    'you''re signed up for "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
    || coalesce(E'\nWhere: ' || concat_ws(', ', e.venue, (select name from public.locations where id = e.city)), '')
    || coalesce(E'\n\n' || nullif(e.text, ''), '')
    || coalesce(E'\n\n' || v_confirm, '')
    || E'\n\nCan''t make it? Please cancel here:\n' || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nSee you there!\nYour OneAIM team' end);
end;
$$;

-- ── The page behind the links ───────────────────────────────────────────────
create or replace function public.get_signup(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', 'event', 'title', e.title, 'date', public.event_date_label(e),
                            'over', coalesce(e.end_date, e.date) < public.today_berlin())
  from public.event_signups s join public.website_events e on e.id = s.event_id where s.token = p_token
  union all
  select jsonb_build_object('kind', 'alert', 'title', public.alert_label(location_id, program_id))
  from public.round_alerts where token = p_token
  union all
  select jsonb_build_object('kind', 'news', 'title', coalesce((select ' in ' || name from public.locations where id = c.location_id), ''))
  from public.event_contacts c where c.token = p_token;
$$;

create function public.confirm_event_contact(p_token uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  update public.event_contacts set confirmed_at = now() where token = p_token and confirmed_at is null returning email into v_email;
  if v_email is not null then
    update public.people set no_group_emails = false where lower(email::text) = v_email and no_group_emails;
  end if;
end;
$$;

create or replace function public.cancel_signup(p_token uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  delete from public.event_signups where token = p_token;
  delete from public.round_alerts where token = p_token;
  select email into v_email from public.event_contacts where token = p_token;
  if v_email is not null then
    -- all cities, and the group emails with their link (also those still waiting to be sent)
    delete from public.email_log l using public.event_contacts c
      where c.email = v_email and l.template = 'reply' and lower(l.to_email::text) = v_email and position(c.token::text in l.body) > 0;
    delete from public.event_contacts where email = v_email;
    update public.people set no_group_emails = true where lower(email::text) = v_email;
  end if;
end;
$$;

-- ── For the CRM: confirmed contacts with their unsubscribe link ─────────────
create function public.list_event_contacts()
returns table (email text, name text, location text, events text[], confirmed_at timestamptz, unsubscribe_url text)
language sql stable security definer set search_path = '' as $$
  select c.email, c.name, l.name, c.events, c.confirmed_at, public.apply_site_url('/signup?t=' || c.token)
  from public.event_contacts c left join public.locations l on l.id = c.location_id
  where c.confirmed_at is not null and public.is_team()
  order by c.confirmed_at;
$$;

create or replace function public.clean_up_signups()
returns void language sql security definer set search_path = '' as $$
  -- sign-ups: 3 months after the event; alerts: unconfirmed after a week, all after a year; contacts: unconfirmed after a week
  delete from public.event_signups s using public.website_events e
    where e.id = s.event_id and coalesce(e.end_date, e.date) < public.today_berlin() - 90;
  delete from public.round_alerts where (confirmed_at is null and requested_at < now() - interval '7 days')
    or requested_at < now() - interval '1 year';
  delete from public.event_contacts where confirmed_at is null and requested_at < now() - interval '7 days';
  delete from public.email_log where template in ('event_signup', 'round_alert') and created_at < now() - interval '90 days';
$$;

revoke execute on function public.sign_up_for_event(text, text, text, boolean), public.confirm_event_contact(uuid), public.list_event_contacts()
  from public, anon, authenticated;
grant execute on function public.sign_up_for_event(text, text, text, boolean), public.confirm_event_contact(uuid) to anon, authenticated;
grant execute on function public.list_event_contacts() to authenticated;
