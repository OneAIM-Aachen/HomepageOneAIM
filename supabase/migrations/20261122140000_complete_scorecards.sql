-- A scorecard can only be saved when every category is rated (1–5).
create or replace function public.check_score_sheet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.member_id := (select id from public.team_members where user_id = auth.uid());
  if new.member_id is null then raise exception 'personal_account_needed'; end if;
  if exists (select 1 from jsonb_each(new.scores) e
             where jsonb_typeof(e.value) <> 'number' or (e.value)::numeric not in (1, 2, 3, 4, 5)) then
    raise exception 'invalid_option:score';
  end if;
  -- every category of the application's scorecard for this stage needs a score
  if exists (
    select 1
    from public.submissions s
    join public.applications a on a.id = s.application_id
    cross join lateral jsonb_array_elements(coalesce(a.scorecards -> new.stage -> 'criteria', '[]'::jsonb)) c
    where s.id = new.submission_id and not (new.scores ? (c ->> 'id'))
  ) then
    raise exception 'scorecard_incomplete';
  end if;
  return new;
end;
$$;
