-- Same form field label everywhere: the AIM Code and AIM Connect blueprints
-- still said "Study program" from the seed data.
update public.blueprints b
set fields = (
  select jsonb_agg(
           case when f->>'kind' = 'studyProgram' and f->>'label' = 'Study program'
                then jsonb_set(f, '{label}', '"Study program(s)"')
                else f end
           order by i)
  from jsonb_array_elements(b.fields) with ordinality as e(f, i)
)
where exists (
  select 1 from jsonb_array_elements(b.fields) f
  where f->>'kind' = 'studyProgram' and f->>'label' = 'Study program'
);
