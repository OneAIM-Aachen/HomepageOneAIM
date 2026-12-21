-- Saving a team profile writes first and last name; signed-in team members may change
-- them (as the full name before; the trigger keeps "name" in step). Was missing.
grant update (first_name, last_name) on table public.team_members to authenticated;
