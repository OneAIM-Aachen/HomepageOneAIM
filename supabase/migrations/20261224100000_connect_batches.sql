-- ============================================================================
-- AIM Connect batches on the city pages: "upcoming", from the first program
-- date on "current", after the last one in the library of past batches. All of
-- it comes from the rounds (applications) and the partners of their semester.
--   • website_batch_partners: semester, and the program date a partner belongs to
--   • past and running batches as closed rounds; the SS 26 timelines and partners
--     were part of the website's code so far
-- ============================================================================

alter table public.website_batch_partners
  add column semester_id text references public.semesters (id) on update cascade,
  add column program_date text check (length(program_date) <= 80),   -- title of a program date; empty = with the partner visits
  drop constraint website_batch_partners_text_check,
  add constraint website_batch_partners_text_check check (length(text) <= 400);
-- The partners so far belong to the winter batches
update public.website_batch_partners set semester_id = 'ws26';
alter table public.website_batch_partners alter column semester_id set not null;

-- The order is now per city and semester
create or replace function public.move_batch_partner(p_id uuid, p_position int)
returns void language plpgsql security definer set search_path = '' as $$
declare v_city text; v_semester text;
begin
  if not public.is_team() then raise exception 'not_allowed'; end if;
  select city, semester_id into v_city, v_semester from public.website_batch_partners where id = p_id;
  with others as (
    select id, row_number() over (order by sort_order, name) as n
    from public.website_batch_partners where city = v_city and semester_id = v_semester and id <> p_id
  ), numbered as (
    select id, case when n >= p_position then n + 1 else n end as n from others
    union all
    select p_id, least(greatest(p_position, 1), (select count(*) + 1 from others))
  )
  update public.website_batch_partners p set sort_order = x.n from numbered x where x.id = p.id and p.sort_order <> x.n;
end;
$$;

-- Past and running batches. SS 26: the application dates are an estimate (Aachen: same as Munich)
insert into public.applications (slug, blueprint_name, program_id, location_id, semester_id, pipeline, published,
                                 opens_at, deadline, interviews_from, interviews_to, interviews_label, decision_by, starts_at, schedule, created_by_city)
select t.city || '-aim-connect-' || t.semester, 'Before the team area', 'aim-connect', t.city, t.semester, 'interview', true,
       t.opens_at, t.deadline, t.interviews_from, t.interviews_to, t.interviews_label, t.decision_by, t.starts_at, t.schedule,
       (select name from public.locations where id = t.city)
from (values
    ('munich', 'ss26', date '2025-11-01', date '2026-01-01', null::date, null::date, null, null::date, date '2026-04-24',
     '[{"title":"Kickoff Weekend","from":"2026-04-24","to":"2026-04-26","text":"Three days in Berlin: intro talks, team building and the first partner sessions."},{"title":"Clinic: Visit","when":"Week 1","text":"Pick one department: neurosurgery, heart surgery, medical laboratory or pathology."},{"title":"Clinic: Focus Session","when":"Week 2","text":"Challenges of bringing technological innovation into everyday clinical practice."},{"title":"Startup: Visit","when":"Week 3","text":"Visit to Avelios Medical, the Munich hospital software startup."},{"title":"Research: Focus Session","when":"Week 4","text":"Visit to the CAMP chair (Computer Aided Medical Procedures) at TUM."},{"title":"Research: Visit","when":"Week 5","text":"Tour of the Interfaculty Center for Endocrine and Cardiovascular Disease Network Modeling and Clinical Transfer at LMU Munich."},{"title":"Corporate: Visit","when":"Week 6","text":"Deep dive into cardiopulmonary technology: manufacturing and technology behind a heart-lung machine."},{"title":"Startup: Focus Session","when":"Week 7","text":"Digital twins of the lung: Founding journey, lab to finding investors, and how patient-specific lung models could improve ventilation and drug delivery."},{"title":"Corporate: Focus Session","when":"Week 8","text":"Hands-on at Smith+Nephew: a hip replacement in virtual reality and robotic bone removal for a knee endoprosthesis."},{"title":"Makeathon","from":"2026-06-26","to":"2026-06-28","text":"An intensive build weekend in partnership with Strategy&: teams turned their projects into prototypes."},{"title":"Summit","from":"2026-06-30","text":"The closing event: final pitches in front of partners and guests."}]'::jsonb),
    ('aachen', 'ss26', date '2025-11-01', date '2026-01-01', null::date, null::date, null, null::date, date '2026-04-24',
     '[{"title":"Kickoff Weekend","from":"2026-04-24","to":"2026-04-26","text":"Getting to know the Berlin MedTech startup scene, from seed round to unicorn."},{"title":"Expert Session: Artificial Heart Pumps","when":"Week 1","text":"How mechanical pumps support failing hearts, straight from clinical practice."},{"title":"OR Visit: Artificial Heart Pumps","when":"Week 2","text":"Inside the operating room: heart pump surgery up close."},{"title":"Expert Session: Medical Robotics","when":"Week 3","text":"Guest lecture on the state of the art in medical robotics."},{"title":"Expert Session: Big Data for Medicine","when":"Week 4","text":"What large-scale health data can and cannot tell us about patients."},{"title":"MRI & AI Visit","when":"Week 5","text":"The development of AI in medical image analysis, plus a live MRI demonstration."},{"title":"Hands-on Workshop: Medical Robotics","when":"Week 6","text":"Steering OR robots yourself at RWTH''s Chair of Medical Engineering."},{"title":"Project Preparation Sessions","when":"Week 7–9","text":"Three sessions to get your team project ready for the Makeathon."},{"title":"Makeathon","from":"2026-06-26","to":"2026-06-28","text":"An intensive build weekend: 5 teams turned their projects into prototypes."},{"title":"OneAIM x CSI Summit","from":"2026-06-30","text":"The closing event: final pitches in front of partners and guests."}]'::jsonb),
    ('munich', 'ws26', date '2026-09-01', date '2026-09-13', date '2026-09-18', date '2026-09-22', null, date '2026-09-27', date '2026-10-16',
     '[{"title":"Kickoff Weekend in Berlin","from":"2026-10-16","to":"2026-10-18","text":"Get to know your cohort: team building and intro talks."},{"title":"Partner visits & workshops","when":"Tuesdays, 17:00","text":"One visit or workshop per week with our partners: hospitals, labs, companies and startups."},{"title":"Makeathon","from":"2026-12-11","to":"2026-12-13","text":"An intensive build weekend. Teams turn their projects into prototypes."},{"title":"Summit","from":"2026-12-15","text":"The closing event: final pitches in front of partners and guests."}]'::jsonb),
    ('aachen', 'ws26', date '2026-08-30', date '2026-09-22', date '2026-09-25', date '2026-09-27', null, date '2026-09-27', date '2026-10-23',
     '[{"title":"Kickoff Weekend in Berlin","from":"2026-10-23","to":"2026-10-25","text":"Get to know your cohort: team building and intro talks."},{"title":"Partner visits & workshops","when":"Weekly","text":"One visit or workshop per week with our partners: hospitals, labs, companies and startups."},{"title":"Makeathon","from":"2027-01-15","to":"2027-01-17","text":"An intensive build weekend. Teams turn their projects into prototypes."},{"title":"OneAIM x CSI Summit","from":"2027-01-19","text":"The closing event: final pitches in front of partners and guests."}]'::jsonb),
    ('frankfurt', 'ws26', date '2026-08-30', date '2026-09-25', null::date, null::date, 'Oct', date '2026-10-11', date '2026-10-24',
     '[{"title":"Kickoff Weekend in Frankfurt","from":"2026-10-24","to":"2026-10-25","text":"Get to know your cohort: team building and intro talks."},{"title":"Partner visits & workshops","when":"Weekly","text":"One visit or workshop per week with our partners: hospitals, labs, companies and startups."},{"title":"Makeathon","when":"January","text":"An intensive build weekend. Teams turn their projects into prototypes."},{"title":"Summit","when":"January","text":"The closing event: final pitches in front of partners and guests."}]'::jsonb)
) as t(city, semester, opens_at, deadline, interviews_from, interviews_to, interviews_label, decision_by, starts_at, schedule)
where not exists (select 1 from public.applications a
                  where a.program_id = 'aim-connect' and a.location_id = t.city and a.semester_id = t.semester);

insert into public.website_batch_partners (slug, city, semester_id, program_date, name, text, logo_url, wide, sort_order, published) values
  ('munich-ss26-amboss', 'munich', 'ss26', 'Kickoff Weekend', 'AMBOSS', 'Madjid Salimi (Founder & CEO), Valentin von Seggern (Head of AI)', '/images/partners/amboss-icon.svg', false, 1, true),
  ('munich-ss26-heidi-health', 'munich', 'ss26', 'Kickoff Weekend', 'Heidi Health', 'Franz Lesche', '/images/partners/heidi-health-icon.svg', false, 2, true),
  ('munich-ss26-charite', 'munich', 'ss26', 'Kickoff Weekend', 'Charité', 'Laura Velezmoro', '/images/partners/charite-icon.jpg', false, 3, true),
  ('munich-ss26-heal-capital', 'munich', 'ss26', 'Kickoff Weekend', 'Heal Capital', 'Dr. Lucas Mittelmeier', '/images/partners/heal-capital-icon.jpg', false, 4, true),
  ('munich-ss26-elucid', 'munich', 'ss26', 'Kickoff Weekend', 'Elucid', 'Julius Emmerich (Founder & CEO)', '/images/partners/elucid.svg', false, 5, true),
  ('munich-ss26-lmu-klinikum', 'munich', 'ss26', 'Clinic: Visit', 'LMU Klinikum', '', '/images/partners/lmu-klinikum-icon.png', false, 6, true),
  ('munich-ss26-lmu-klinikum-2', 'munich', 'ss26', 'Clinic: Focus Session', 'LMU Klinikum', 'Prof. Konstantinos Dimitriadis', '/images/partners/lmu-klinikum-icon.png', false, 7, true),
  ('munich-ss26-avelios-medical', 'munich', 'ss26', 'Startup: Visit', 'Avelios Medical', 'Dr. Sebastian Krammer (Co-Founder & CMO)', '/images/partners/avelios-icon.png', false, 8, true),
  ('munich-ss26-camp-tum', 'munich', 'ss26', 'Research: Focus Session', 'CAMP, TUM', 'Prof. Nassir Navab', '/images/partners/tum.png', false, 9, true),
  ('munich-ss26-icon-lmu-munich', 'munich', 'ss26', 'Research: Visit', 'ICON, LMU Munich', 'PD Dr. med. Sebastian Clauss (Managing Director & Scientific Coordinator)', '/images/partners/icon-lmu.jpg', false, 10, true),
  ('munich-ss26-livanova', 'munich', 'ss26', 'Corporate: Visit', 'LivaNova', 'Timón D. Riedel, Christian Hofstetter, Lena Kohnen', '/images/partners/livanova-icon.jpeg', false, 11, true),
  ('munich-ss26-ebenbuild', 'munich', 'ss26', 'Startup: Focus Session', 'Ebenbuild', 'Dr. Kei Wieland Müller (CEO & Co-Founder), Dr. Maximilian Grill (CCO)', '/images/partners/ebenbuild-icon.png', false, 12, true),
  ('munich-ss26-smith-nephew', 'munich', 'ss26', 'Corporate: Focus Session', 'Smith+Nephew', 'Dr. Martin Alston Bauer, Clara Maier, Klaudja Ograja', '/images/partners/smith-nephew-icon.png', false, 13, true),
  ('munich-ss26-strategy-and', 'munich', 'ss26', 'Makeathon', 'Strategy&', 'Makeathon partner', '/images/partners/strategyand.png', true, 14, true),
  ('aachen-ss26-amboss', 'aachen', 'ss26', 'Kickoff Weekend', 'AMBOSS', 'Madjid Salimi (Founder & CEO), Valentin von Seggern (Head of AI)', '/images/partners/amboss-icon.svg', false, 1, true),
  ('aachen-ss26-synagenai', 'aachen', 'ss26', 'Kickoff Weekend', 'SynagenAI', 'Christiane Höper (CMO), Dyke Ferber (CTO)', '/images/partners/synagen-ai-icon.svg', false, 2, true),
  ('aachen-ss26-elucid', 'aachen', 'ss26', 'Kickoff Weekend', 'Elucid', 'Julius Emmerich (Founder & CEO)', '/images/partners/elucid.svg', false, 3, true),
  ('aachen-ss26-uniklinik-rwth-aachen', 'aachen', 'ss26', 'Expert Session: Artificial Heart Pumps', 'Uniklinik RWTH Aachen', 'PD Dr. Jörg Schröder', '/images/partners/uk-aachen.svg', false, 4, true),
  ('aachen-ss26-uniklinik-rwth-aachen-2', 'aachen', 'ss26', 'OR Visit: Artificial Heart Pumps', 'Uniklinik RWTH Aachen', '', '/images/partners/uk-aachen.svg', false, 5, true),
  ('aachen-ss26-imperial-college-london', 'aachen', 'ss26', 'Expert Session: Medical Robotics', 'Imperial College London', 'Prof. Ferdinando Rodriguez y Baena (Director, Hamlyn Centre for Medical Robotics)', '/images/partners/imperial-crest.png', false, 6, true),
  ('aachen-ss26-uniklinik-rwth-aachen-3', 'aachen', 'ss26', 'Expert Session: Big Data for Medicine', 'Uniklinik RWTH Aachen', 'Prof. Caroline Schneider (Professor for Big Data in Medicine, Forbes 30 Under 30)', '/images/partners/uk-aachen.svg', false, 7, true),
  ('aachen-ss26-rwth-aachen', 'aachen', 'ss26', 'MRI & AI Visit', 'RWTH Aachen', 'Prof. Daniel Truhn (Professor for AI in Medicine)', '/images/partners/rwth-aachen.svg', false, 8, true),
  ('aachen-ss26-meditec', 'aachen', 'ss26', 'Hands-on Workshop: Medical Robotics', 'mediTEC', 'Prof. Klaus Radermacher', '/images/partners/meditec-icon.png', false, 9, true),
  ('aachen-ss26-digitalhub-aachen', 'aachen', 'ss26', 'Project Preparation Sessions', 'digitalHUB Aachen', 'How to: User interview, with Malvine Klecha', '/images/partners/digitalhub-aachen-icon.svg', false, 10, true),
  ('aachen-ss26-alpamayo', 'aachen', 'ss26', 'Project Preparation Sessions', 'Alpamayo', 'How to: Code with AI, with Christoph Netsch (Co-Founder)', '/images/partners/alpamayo-icon.svg', false, 11, true),
  ('aachen-ss26-with-love-and-data', 'aachen', 'ss26', 'Project Preparation Sessions', 'With Love and Data', 'How to: Start-up pitch, with Alex Jacobi (Serial Founder)', '/images/partners/withloveanddata-icon.png', false, 12, true),
  ('aachen-ss26-csi', 'aachen', 'ss26', 'OneAIM x CSI Summit', 'CSI', 'Host', '/images/partners/csi_logo.svg', true, 13, true);
