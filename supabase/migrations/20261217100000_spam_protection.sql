-- Spam protection for the public application form.
-- At most 10 applications per hour from one internet connection (IP address). The
-- limit is generous enough for people sharing a connection (dorm, campus Wi-Fi).
-- Addresses are only kept for 24 hours. Team members are not limited.
create table public.submission_rate (
  ip         text not null,
  created_at timestamptz not null default now()
);
create index submission_rate_ip on public.submission_rate (ip, created_at);
alter table public.submission_rate enable row level security;
revoke all on table public.submission_rate from anon, authenticated;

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
begin
  if v_ip is null or public.is_team() then return new; end if;
  perform pg_advisory_xact_lock(hashtext('submission_rate:' || v_ip));
  delete from public.submission_rate where created_at < now() - interval '24 hours';
  if (select count(*) from public.submission_rate where ip = v_ip and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'too_many_submissions';
  end if;
  insert into public.submission_rate (ip) values (v_ip);
  return new;
end;
$$;
revoke execute on function public.limit_submissions() from public, anon, authenticated;

create trigger submissions_rate_limit before insert on public.submissions
  for each row execute function public.limit_submissions();

-- Addresses also disappear when nobody applies for a while
select cron.schedule('submission-rate-cleanup', '17 * * * *',
  $$ delete from public.submission_rate where created_at < now() - interval '24 hours' $$);
