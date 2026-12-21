-- Account emails (team invite, network welcome, password links, email-change notices)
-- are sent directly by the team-accounts function; they now also appear in the
-- email history (with the personal links removed).
alter type public.email_template add value if not exists 'account';
