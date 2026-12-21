-- ============================================================================
-- CRM profiles for team members without an email yet
-- • A network/CRM profile (people) may have no email. Team members added
--   without an email get one right away (name, photo, LinkedIn), so they show
--   up in the CRM with their city.
-- • "Add email & invite" later puts the email on that same profile. If someone
--   already has a profile with that email (e.g. they applied before), the
--   member is linked to it and the empty placeholder is merged into it.
-- • No emails are sent by any of this.
-- ============================================================================

alter table public.people alter column email drop not null;

create or replace function public.link_member_person()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id    uuid;
  v_name  text;
  v_photo text := case when new.photo_url ~ '^https://' then new.photo_url end;
  ph      public.people;   -- the member's profile so far
begin
  -- No email yet: a profile with the name only (once)
  if new.email is null then
    if new.person_id is null then
      insert into public.people (name, linkedin, photo_url) values (btrim(new.name), new.linkedin, v_photo) returning id into v_id;
      new.person_id := v_id;
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.email is not distinct from old.email then
    return new;
  end if;

  select * into ph from public.people where id = new.person_id;
  select id, name into v_id, v_name from public.people where email = new.email;

  if v_id is null then
    if ph.id is not null and ph.email is null then
      -- The profile without email gets the email
      update public.people set email = new.email where id = ph.id;
      return new;
    end if;
    insert into public.people (email, name, linkedin, photo_url) values (new.email, btrim(new.name), new.linkedin, v_photo) returning id into v_id;
  elsif public.normalize_name(v_name) <> public.normalize_name(new.name) then
    raise exception 'member_name_mismatch:%', v_name;
  else
    update public.people set linkedin = coalesce(linkedin, new.linkedin, ph.linkedin), photo_url = coalesce(photo_url, ph.photo_url, v_photo),
      phone = coalesce(phone, ph.phone) where id = v_id;
    if ph.id is not null and ph.email is null and ph.id <> v_id then
      -- Anything that was already linked to the placeholder moves along
      update public.submissions      set person_id = v_id where person_id = ph.id;
      update public.email_log        set person_id = v_id where person_id = ph.id;
      update public.mailbox_messages set person_id = v_id where person_id = ph.id;
      update public.network_posts    set author_person_id = v_id where author_person_id = ph.id;
    end if;
  end if;
  new.person_id := v_id;
  return new;
end;
$$;

drop trigger team_members_person on public.team_members;
create trigger team_members_person before insert or update of email on public.team_members
  for each row execute function public.link_member_person();

-- The placeholder profile is removed once the member is linked to another one
create or replace function public.drop_member_placeholder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.person_id is not null and old.person_id is distinct from new.person_id then
    delete from public.people p where p.id = old.person_id and p.email is null
      and not exists (select 1 from public.team_members m where m.person_id = p.id)
      and not exists (select 1 from public.submissions s where s.person_id = p.id);
  end if;
  return null;
end;
$$;
revoke execute on function public.drop_member_placeholder() from public, anon, authenticated;

create trigger team_members_drop_placeholder after update of person_id on public.team_members
  for each row execute function public.drop_member_placeholder();

-- Existing members without email: create their profiles now
do $$
declare m record; v_id uuid;
begin
  for m in select id, name, linkedin, photo_url from public.team_members where person_id is null and email is null loop
    insert into public.people (name, linkedin, photo_url)
    values (btrim(m.name), m.linkedin, case when m.photo_url ~ '^https://' then m.photo_url end)
    returning id into v_id;
    update public.team_members set person_id = v_id where id = m.id;
  end loop;
end;
$$;
