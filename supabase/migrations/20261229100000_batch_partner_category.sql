-- AIM Connect city programs: every partner of a batch belongs to one of three parts of the semester.
--   kickoff = Kickoff, visit = semester visits (visits, workshops, sessions), finale = Makeathon / Summit
-- program_date stays: a partner whose date matches a program date of the round is shown exactly there.
alter table public.website_batch_partners
  add column category text not null default 'visit' check (category in ('kickoff', 'visit', 'finale'));

update public.website_batch_partners set category = case
  when program_date ~* 'kick' then 'kickoff'
  when program_date ~* 'makeathon|summit' then 'finale'
  else 'visit' end;
