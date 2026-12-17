-- AIM Connect city programs: a short text per partner, shown with it in the list (e.g. "Week 3")
alter table public.website_batch_partners
  add column label text check (length(label) <= 40);
