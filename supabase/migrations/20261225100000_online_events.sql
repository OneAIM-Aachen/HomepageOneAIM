-- Events for all cities are either in person or online
alter table public.website_events
  add column online boolean not null default false,
  add constraint online_without_city check (not online or city is null);

-- "Where" in the confirmation email says Online, and is left out when there is no place
create or replace function public.sign_up_for_event(p_event text, p_name text, p_email text, p_news boolean default false)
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
    || coalesce(E'\nWhere: ' || nullif(concat_ws(', ', nullif(e.venue, ''), case when e.online then 'Online' end, (select name from public.locations where id = e.city)), ''), '')
    || coalesce(E'\n\n' || nullif(e.text, ''), '')
    || coalesce(E'\n\n' || v_confirm, '')
    || E'\n\nCan''t make it? Please cancel here:\n' || public.apply_site_url('/signup?t=' || v_token)
    || E'\n\nSee you there!\nYour OneAIM team' end);
end;
$$;
