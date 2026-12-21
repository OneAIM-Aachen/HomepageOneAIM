-- Events have no recap link: a photo is enough, it moves along to "Past events".
alter table public.website_events drop column recap_url;
