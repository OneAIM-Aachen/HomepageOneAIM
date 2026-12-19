-- Deleting a person in the CRM also deletes their email conversation (received and sent
-- emails), so nothing about them stays under "Emails".
create or replace function public.delete_person(p_person uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_email text;
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  if exists (select 1 from public.team_members where person_id = p_person) then raise exception 'delete_team_member'; end if;
  select lower(email) into v_email from public.people where id = p_person;
  if not found then raise exception 'not_found'; end if;
  select user_id into v_user from public.network_accounts where person_id = p_person;
  delete from public.mailbox_messages where person_id = p_person or lower(from_email) = v_email;
  delete from public.email_log where person_id = p_person or lower(to_email) = v_email;
  delete from public.people where id = p_person;
  return v_user;
end;
$$;
