-- sign_up_for_event() tells the website whether the person was already signed up,
-- so the pop-up doesn't promise a confirmation email that isn't sent.
-- Returns 'signed_up' (new sign-up, confirmation sent) or 'already' (no new email,
-- except the city-updates confirmation if they ticked it).
drop function public.sign_up_for_event(text, text, text, boolean);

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
  return case when v_token is null then 'already' else 'signed_up' end;
end;
$$;

revoke execute on function public.sign_up_for_event(text, text, text, boolean) from public;
grant execute on function public.sign_up_for_event(text, text, text, boolean) to anon, authenticated;
