-- AIM Connect city programs are edited as a table: date/week (label), session name, subtitle,
-- association/company (name), logo, person(s) (text). Rows can be filled in step by step,
-- so company and logo may still be empty; the website only shows rows with a session or a company.
alter table public.website_batch_partners
  add column session text check (length(session) <= 120),
  add column subtitle text check (length(subtitle) <= 200),
  drop constraint website_batch_partners_name_check,
  add constraint website_batch_partners_name_check check (length(name) <= 120),
  alter column name set default '',
  alter column text set default '',
  alter column logo_url drop not null;

-- So far the program date was the session
update public.website_batch_partners set session = program_date where session is null and program_date is not null;
