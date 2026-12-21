-- Emails for event sign-ups and "tell me when it opens" (used in the next migration;
-- a new enum value can't be used in the transaction that adds it)
alter type public.email_template add value if not exists 'event_signup';
alter type public.email_template add value if not exists 'round_alert';
