-- One application per program, city and semester (e.g. only one AIM Connect Aachen SS 27).
create unique index applications_one_per_batch on public.applications (program_id, location_id, semester_id);
