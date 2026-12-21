-- The phone number is mandatory in every application form (participants are
-- added to the WhatsApp group of their program). Same as the other core fields:
-- always there, can't be removed or made optional. Feedback forms are not affected.
create or replace function public.ensure_core_fields(f jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  core jsonb := '[
    {"id":"firstName","kind":"firstName","label":"First name(s)","help":"Including middle names, e.g. Anna Lena","required":true},
    {"id":"lastName","kind":"lastName","label":"Last name","help":"Including prefixes, e.g. van der Berg","required":true},
    {"id":"email","kind":"email","label":"Email address","required":true},
    {"id":"phone","kind":"phone","label":"Phone number","help":"We add everyone who takes part to the WhatsApp group of the program.","required":true},
    {"id":"university","kind":"university","label":"University affiliations","help":"List every university you are or were affiliated with: your degree program(s), exchange semesters, research internships, theses abroad, etc.","required":true},
    {"id":"studyProgram","kind":"studyProgram","label":"Study program(s)","required":true},
    {"id":"company","kind":"company","label":"Company affiliations","help":"Add every company you work or worked at, with your position and when: internships, working student jobs, work experience, etc.","required":true},
    {"id":"semester","kind":"semester","label":"Current semester","required":true},
    {"id":"degree","kind":"degree","label":"Degree level","required":true}
  ]';
  kinds text[] := array['firstName', 'lastName', 'email', 'phone', 'university', 'studyProgram', 'company', 'semester', 'degree'];
  -- the former single full-name field is replaced by first + last name
  dropped text[] := array['name'];
begin
  if f is null or jsonb_typeof(f) <> 'array' then f := '[]'; end if;
  return
    -- core fields: existing one (first of its kind) or the default, in fixed order
    (select coalesce(jsonb_agg(
              case
                when c ->> 'kind' in ('university', 'company') then coalesce(ex - 'options', '{}'::jsonb) || (c - 'id') || jsonb_build_object('id', coalesce(ex ->> 'id', c ->> 'id'))
                when c ->> 'kind' = 'phone' then c || coalesce(ex - 'options', '{}'::jsonb) || '{"required": true}'::jsonb
                when ex is not null then (ex - 'options') || '{"required": true}'::jsonb
                else c
              end order by n), '[]'::jsonb)
     from jsonb_array_elements(core) with ordinality as t(c, n)
     left join lateral (
       select e as ex from jsonb_array_elements(f) with ordinality as u(e, m)
       where e ->> 'kind' = c ->> 'kind' order by m limit 1
     ) x on true)
    ||
    -- all other fields, in their order (duplicates of core kinds dropped)
    coalesce((select jsonb_agg(e order by m) from jsonb_array_elements(f) with ordinality as u(e, m)
              where not (e ->> 'kind' = any (kinds || dropped))), '[]'::jsonb);
end;
$$;

update public.blueprints set fields = fields where kind = 'application';
update public.applications set fields = fields;
