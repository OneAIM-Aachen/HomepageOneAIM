-- AIM Code Munich WS 26/27 was added to the website's code list on `main` after the
-- other Tally rounds had moved into the database (20261116100000). Closed; history only.
insert into public.applications (slug, blueprint_name, program_id, location_id, semester_id, pipeline, published,
                                 opens_at, deadline, deadline_time, created_by_city)
select 'munich-aim-code-ws26', 'Tally form (before the team area)', 'aim-code', 'munich', 'ws26', 'screening', true,
       date '2026-10-21', date '2026-11-22', time '12:00', (select name from public.locations where id = 'munich')
where not exists (select 1 from public.applications
                  where program_id = 'aim-code' and location_id = 'munich' and semester_id = 'ws26')
  and not exists (select 1 from public.applications where slug = 'munich-aim-code-ws26');
