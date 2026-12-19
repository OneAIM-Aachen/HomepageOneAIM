-- Emails from the portal like in a normal mail program: several recipients and Cc
-- (Reply all, Forward). to_email stays the first recipient (conversation, person).
alter table public.email_log
  add column if not exists more_to   text[] not null default '{}',
  add column if not exists cc_emails text[] not null default '{}';
