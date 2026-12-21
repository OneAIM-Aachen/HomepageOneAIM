-- LinkedIn addresses saved without https:// ("www.linkedin.com/in/…") were opened as a
-- page of our own site. Add the https:// (the pages also add it when showing a link).
update public.people set linkedin = 'https://' || ltrim(btrim(linkedin), '/')
 where linkedin is not null and btrim(linkedin) <> '' and btrim(linkedin) !~* '^https?://';
update public.team_members set linkedin = 'https://' || ltrim(btrim(linkedin), '/')
 where linkedin is not null and btrim(linkedin) <> '' and btrim(linkedin) !~* '^https?://';
