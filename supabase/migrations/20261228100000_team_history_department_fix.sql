-- Team history: entries that only differ by a missing department are one position.
-- Data fixes (departments emptied in October, filled in from the old website in December)
-- had split one position into several, e.g. "Member · Munich" next to "Member · Munich · Finance & Legal".

create or replace function public.track_member_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_berlin();
  v_open  uuid;
  v_start date;
begin
  select id, started_on into v_open, v_start from public.team_member_roles
  where member_id = new.id and ended_on is null order by started_on desc limit 1;

  -- Leaving the team: close the current position
  if new.status = 'alumni' then
    if tg_op = 'UPDATE' and old.status = 'active' and v_open is not null then
      update public.team_member_roles set ended_on = greatest(v_start, coalesce(new.alumni_since, v_today)) where id = v_open;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and old.status = 'active'
     and new.location_id = old.location_id and new.role = old.role
     and new.department_id is not distinct from old.department_id and new.position is not distinct from old.position then
    return new;   -- nothing about the position changed
  end if;

  -- Only a missing department filled in, or a department removed (deleted): same position, so the
  -- current entry is corrected instead of starting a new one
  if v_open is not null and tg_op = 'UPDATE' and old.status = 'active'
     and new.location_id = old.location_id and new.role = old.role and new.position is not distinct from old.position
     and (old.department_id is null or new.department_id is null) then
    update public.team_member_roles set department_id = new.department_id,
      department = coalesce((select name from public.team_departments where id = new.department_id), case when new.department_id is null then null else department end)
    where id = v_open;
    return new;
  end if;

  if v_open is not null and v_start >= v_today then
    -- Changed again on the same day: correct the current entry
    update public.team_member_roles set location_id = new.location_id, role = new.role, department_id = new.department_id,
      department = (select name from public.team_departments where id = new.department_id), position = new.position
    where id = v_open;
  else
    if v_open is not null then
      update public.team_member_roles set ended_on = v_today - 1 where id = v_open;
    end if;
    insert into public.team_member_roles (member_id, location_id, role, department_id, department, position, started_on)
    values (new.id, new.location_id, new.role, new.department_id,
            (select name from public.team_departments where id = new.department_id), new.position, v_today);
  end if;
  return new;
end;
$$;

-- Merge them: same city, role and position, every department either empty or the latest one.
-- Real changes (other city, role, position or department) stay as they are.
with r as (
  select tr.*, row_number() over (partition by member_id order by started_on, created_at) as n
  from public.team_member_roles tr
), g as (
  select member_id,
         min(started_on) as started_on,
         case when bool_or(ended_on is null) then null else max(ended_on) end as ended_on,
         (array_agg(department_id order by started_on desc, created_at desc) filter (where department_id is not null or department is not null))[1] as department_id,
         (array_agg(department order by started_on desc, created_at desc) filter (where department_id is not null or department is not null))[1] as department,
         (array_agg(id order by n))[1] as keep_id
  from r
  group by member_id
  having count(*) > 1
     and count(distinct (location_id, role, coalesce(position, ''))) = 1
     and count(distinct coalesce(department_id::text, department)) filter (where department_id is not null or department is not null) <= 1
)
, kept as (
  update public.team_member_roles t
  set started_on = g.started_on, ended_on = g.ended_on, department_id = g.department_id, department = g.department
  from g where t.id = g.keep_id
  returning t.member_id, t.id
)
delete from public.team_member_roles t
using kept where t.member_id = kept.member_id and t.id <> kept.id;
