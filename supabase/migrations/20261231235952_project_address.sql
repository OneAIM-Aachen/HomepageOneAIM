-- Each database knows its own address (vault secret "project_url"), so the timer
-- jobs and the email trigger call the edge functions of the same project.
-- Before, the test project's address was written into the jobs.
-- A new project: after the migrations, set its address once:
--   select vault.update_secret((select id from vault.secrets where name = 'project_url'), 'https://<ref>.supabase.co');

do $$
declare v_url text;
begin
  if not exists (select 1 from vault.secrets where name = 'project_url') then
    -- taken from the existing job (the address the project used so far)
    select substring(command from '(https://[a-z0-9]+\.supabase\.co)') into v_url from cron.job where jobname = 'sync-mailbox';
    perform vault.create_secret(coalesce(v_url, ''), 'project_url', 'Address of this Supabase project, used by the timer jobs');
  end if;
end $$;

create or replace function public.edge_url(p_function text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select rtrim(decrypted_secret, '/') || '/functions/v1/' || p_function from vault.decrypted_secrets where name = 'project_url';
$$;
revoke execute on function public.edge_url(text) from public, anon, authenticated;

create or replace function public.kick_email_sender()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(url := public.edge_url('send-emails'), headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb);
  return null;
end;
$$;
revoke execute on function public.kick_email_sender() from public, anon, authenticated;

select cron.schedule('send-queued-emails', '*/2 * * * *', $$ select net.http_post(
  url := public.edge_url('send-emails'), headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb) $$);
select cron.schedule('sync-mailbox', '*/2 * * * *', $$ select net.http_post(
  url := public.edge_url('sync-mailbox'), headers := public.cron_headers(), body := '{}'::jsonb) $$);
select cron.schedule('team-checkins', '0 9 * * *', $$ select net.http_post(
  url := public.edge_url('team-accounts'), headers := public.cron_headers(), body := '{"action": "checkins"}'::jsonb) $$);
select cron.schedule('network-welcome', '*/5 * * * *', $$ select net.http_post(
  url := public.edge_url('team-accounts'), headers := public.cron_headers(), body := '{"action": "network_queue"}'::jsonb) $$);
select cron.schedule('bank-sync', '15 1,7,13,19 * * *', $$ select net.http_post(
  url := public.edge_url('bank'), headers := public.cron_headers(), body := '{"action": "sync_all"}'::jsonb) $$);
