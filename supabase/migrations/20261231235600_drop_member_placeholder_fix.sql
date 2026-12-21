-- The placeholder clean-up has to run on every update: the member's profile
-- link is changed by the email trigger, not by the update itself, so a
-- trigger "of person_id" never fired.
drop trigger team_members_drop_placeholder on public.team_members;
create trigger team_members_drop_placeholder after update on public.team_members
  for each row when (old.person_id is distinct from new.person_id)
  execute function public.drop_member_placeholder();

-- Placeholders left behind so far (no email, no team member, no applications)
delete from public.people p where p.email is null
  and not exists (select 1 from public.team_members m where m.person_id = p.id)
  and not exists (select 1 from public.submissions s where s.person_id = p.id);
