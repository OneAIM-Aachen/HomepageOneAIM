-- Accepted again, but never set a network password: send the network welcome
-- (set-password link) again with the new acceptance. Before, only people without
-- any network account got one, so an old unused invite was never repeated.
-- Not twice within a day (e.g. accepted in two programs at the same time).
create or replace function public.queue_network_welcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted'
     and (select pipeline from public.applications where id = new.application_id) <> 'instant'
     and not exists (select 1 from public.network_accounts n join public.password_set s on s.user_id = n.user_id
                     where n.person_id = new.person_id)
     and not exists (select 1 from public.team_members where person_id = new.person_id and user_id is not null)
     and not exists (select 1 from public.network_invites where person_id = new.person_id
                     and sent_at > now() - interval '1 day') then
    insert into public.network_invites (person_id, reason) values (new.person_id, 'accepted')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

revoke execute on function public.queue_network_welcome() from public, anon, authenticated;
