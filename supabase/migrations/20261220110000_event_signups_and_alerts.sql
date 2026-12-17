-- ============================================================================
-- Two short forms on the main website:
--   • Event sign-up (name, email): confirmed at once, with a link to cancel.
--     Switched on per event in the team area (Website → Events).
--   • "Tell me when it opens" (email): after a click on the link in a first email
--     (double opt-in) ONE email when the next round opens, then the entry is deleted.
-- The links lead to /signup?t=<token> on the apply site.
-- ============================================================================

alter table public.website_events add column signup boolean not null default false;
comment on column public.website_events.signup is
  'Sign-up on our own website (event_signups). Otherwise register_url, or no sign-up.';

create table public.event_signups (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.website_events (id) on delete cascade,
  name       text not null,
  email      text not null,
  token      uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique (event_id, email)
);

create table public.round_alerts (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  location_id  text not null references public.locations (id) on update cascade on delete cascade,
  program_id   text references public.programs (id) on update cascade on delete cascade,   -- empty = any program
  token        uuid not null unique default gen_random_uuid(),
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique nulls not distinct (email, location_id, program_id)
);

alter table public.event_signups enable row level security;
alter table public.round_alerts  enable row level security;
revoke all on table public.event_signups, public.round_alerts from anon, authenticated;
grant select, delete on table public.event_signups to authenticated;
create policy "team reads and removes sign-ups" on public.event_signups for all to authenticated
  using ((select public.is_team())) with check ((select public.is_team()));

-- ── Spam protection: own limit per form and internet connection ─────────────
-- Events allow more, because a whole lecture hall may share one Wi-Fi.
alter table public.submission_rate add column form text not null default 'submissions';

create or replace function public.limit_submissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  -- set by Supabase's own network, can't be chosen by the sender
  v_ip text := v_headers ->> 'cf-connecting-ip';
  v_max int := coalesce(tg_argv[0]::int, 10);   -- per hour
begin
  if v_ip is null or public.is_team() then return new; end if;
  perform pg_advisory_xact_lock(hashtext('submission_rate:' || v_ip));
  delete from public.submission_rate where created_at < now() - interval '24 hours';
  if (select count(*) from public.submission_rate
      where ip = v_ip and form = tg_table_name and created_at > now() - interval '1 hour') >= v_max then
    raise exception 'too_many_submissions';
  end if;
  insert into public.submission_rate (ip, form) values (v_ip, tg_table_name);
  return new;
end;
$$;

create trigger event_signups_rate_limit before insert on public.event_signups
  for each row execute function public.limit_submissions('100');
create trigger round_alerts_rate_limit before insert on public.round_alerts
  for each row execute function public.limit_submissions('10');

-- ── Helpers ─────────────────────────────────────────────────────────────────
create or replace function public.apply_site_url(p_path text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(rtrim(nullif(apply_url, ''), '/'), rtrim(apply_base_url, '/') || '/apply') || p_path
  from public.email_settings;
$$;

create or replace function public.clean_email(p_email text)
returns text language plpgsql immutable set search_path = '' as $$
declare v text := lower(btrim(coalesce(p_email, '')));
begin
  if v !~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$' or length(v) > 200 then raise exception 'invalid_email'; end if;
  return v;
end;
$$;

create or replace function public.event_date_label(e public.website_events)
returns text language sql immutable set search_path = '' as $$
  select coalesce(e.date_label, to_char(e.date, 'FMDD Mon YYYY') || coalesce(' to ' || to_char(nullif(e.end_date, e.date), 'FMDD Mon YYYY'), ''));
$$;

create or replace function public.alert_label(p_location text, p_program text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select name from public.programs where id = p_program), 'OneAIM programs') || ' in ' || name
  from public.locations where id = p_location;
$$;

-- ── Public: event sign-up ───────────────────────────────────────────────────
-- Signing up twice changes nothing and sends no second email.
create or replace function public.sign_up_for_event(p_event text, p_name text, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e public.website_events;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_email text := public.clean_email(p_email);
  v_token uuid;
begin
  select * into e from public.website_events
  where slug = p_event and published and signup and coalesce(end_date, date) >= public.today_berlin();
  if not found then raise exception 'signup_closed'; end if;
  -- the name appears in the email: no links
  if length(v_name) not between 2 and 80 or v_name ~ '[@/:<>]|www\.' then raise exception 'invalid_name'; end if;

  insert into public.event_signups (event_id, name, email) values (e.id, v_name, v_email)
  on conflict do nothing returning token into v_token;
  if v_token is null then return; end if;

  insert into public.email_log (template, to_email, to_name, queued_by, subject, body)
  values ('event_signup', v_email, v_name, 'Website', 'You''re in: ' || e.title,
    'Hi ' || v_name || E',\n\nyou''re signed up for "' || e.title || E'".\n\nWhen: ' || public.event_date_label(e)
    || coalesce(E'\nWhere: ' || concat_ws(', ', e.venue, (select name from public.locations where id = e.city)), '')
    || coalesce(E'\n\n' || nullif(e.text, ''), '')
    || E'\n\nCan''t make it? Please cancel here:\n' || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nSee you there!\nYour OneAIM team');
end;
$$;

-- ── Public: "tell me when it opens" ─────────────────────────────────────────
create or replace function public.request_round_alert(p_location text, p_program text, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text := public.clean_email(p_email);
  v_token uuid;
begin
  if not exists (select 1 from public.locations where id = p_location)
     or (p_program is not null and not exists (select 1 from public.programs where id = p_program)) then
    raise exception 'not_found';
  end if;
  insert into public.round_alerts (email, location_id, program_id) values (v_email, p_location, p_program)
  -- asked again without having confirmed (email lost?): send the link once more, at most every 10 minutes
  on conflict (email, location_id, program_id) do update set requested_at = now()
    where public.round_alerts.confirmed_at is null and public.round_alerts.requested_at < now() - interval '10 minutes'
  returning token into v_token;
  if v_token is null then return; end if;

  insert into public.email_log (template, to_email, to_name, queued_by, subject, body)
  values ('round_alert', v_email, v_email, 'Website', 'Please confirm: ' || public.alert_label(p_location, p_program),
    E'Hi,\n\nyou asked us to tell you when applications open: ' || public.alert_label(p_location, p_program)
    || E'.\n\nPlease confirm your email address here:\n' || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nYou then get one email when applications open, nothing else. If this wasn''t you, just ignore this email.\n\nBest,\nYour OneAIM team');
end;
$$;

-- ── Public: the page behind the links in these emails ───────────────────────
create or replace function public.get_signup(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', 'event', 'title', e.title, 'date', public.event_date_label(e),
                            'over', coalesce(e.end_date, e.date) < public.today_berlin())
  from public.event_signups s join public.website_events e on e.id = s.event_id where s.token = p_token
  union all
  select jsonb_build_object('kind', 'alert', 'title', public.alert_label(location_id, program_id))
  from public.round_alerts where token = p_token;
$$;

create or replace function public.confirm_round_alert(p_token uuid)
returns void language sql security definer set search_path = '' as $$
  update public.round_alerts set confirmed_at = now() where token = p_token and confirmed_at is null;
$$;

create or replace function public.cancel_signup(p_token uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.event_signups where token = p_token;
  delete from public.round_alerts where token = p_token;
end;
$$;

-- ── Sending the alerts, and deleting what is no longer needed ───────────────
create or replace function public.send_round_alerts()
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select al.id, al.email, a.id as application_id, a.slug, a.deadline,
           coalesce(nullif(a.title, ''), p.name || ' ' || l.name || ' – ' || s.label) as title
    from public.round_alerts al
    cross join lateral (
      select * from public.applications x
      where public.is_application_open(x.id) and x.location_id = al.location_id
        and (al.program_id is null or x.program_id = al.program_id)
      order by x.deadline limit 1
    ) a
    join public.programs p on p.id = a.program_id
    join public.locations l on l.id = a.location_id
    join public.semesters s on s.id = a.semester_id
    where al.confirmed_at is not null
    for update of al skip locked
  loop
    insert into public.email_log (template, application_id, to_email, to_name, queued_by, subject, body)
    values ('round_alert', r.application_id, r.email, r.email, 'Website', 'Applications are open: ' || r.title,
      E'Hi,\n\nyou asked us to tell you: applications for ' || r.title || ' are open until '
      || to_char(r.deadline, 'FMDD Mon YYYY') || E'.\n\nApply here:\n' || public.apply_site_url('/form?a=' || r.slug)
      || E'\n\nThis was the only email, you are off the list now.\n\nGood luck!\nYour OneAIM team');
    delete from public.round_alerts where id = r.id;
  end loop;
end;
$$;

create or replace function public.clean_up_signups()
returns void language sql security definer set search_path = '' as $$
  -- sign-ups: 3 months after the event; alerts: unconfirmed after a week, all after a year
  delete from public.event_signups s using public.website_events e
    where e.id = s.event_id and coalesce(e.end_date, e.date) < public.today_berlin() - 90;
  delete from public.round_alerts where (confirmed_at is null and requested_at < now() - interval '7 days')
    or requested_at < now() - interval '1 year';
  delete from public.email_log where template in ('event_signup', 'round_alert') and created_at < now() - interval '90 days';
$$;

select cron.schedule('send-round-alerts', '*/15 7-19 * * *', $$ select public.send_round_alerts() $$);   -- daytime only
select cron.schedule('clean-up-signups', '40 3 * * *', $$ select public.clean_up_signups() $$);

-- ── Who may call what ───────────────────────────────────────────────────────
revoke execute on function
  public.apply_site_url(text), public.clean_email(text), public.event_date_label(public.website_events), public.alert_label(text, text),
  public.send_round_alerts(), public.clean_up_signups(),
  public.sign_up_for_event(text, text, text), public.request_round_alert(text, text, text),
  public.get_signup(uuid), public.confirm_round_alert(uuid), public.cancel_signup(uuid)
from public, anon, authenticated;
grant execute on function
  public.sign_up_for_event(text, text, text), public.request_round_alert(text, text, text),
  public.get_signup(uuid), public.confirm_round_alert(uuid), public.cancel_signup(uuid)
to anon, authenticated;
