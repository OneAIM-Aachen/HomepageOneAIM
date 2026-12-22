// Role and department of a team member: in their profile and when inviting someone.
import type { TeamRole } from "../../lib/types";
import { useStore } from "../../lib/store";
import { ROLE_LABEL } from "../../lib/teamRoles";
import { Field } from "../ui/Ui";

const ROLES = Object.keys(ROLE_LABEL) as TeamRole[];

export function RoleOptions() {
  return <>{ROLES.map(role => <option value={role}>{ROLE_LABEL[role]}</option>)}</>;
}

export function RoleFields({ city, role, departmentId, onChange }: {
  city: string; role: TeamRole; departmentId?: string;
  onChange: (patch: { role?: TeamRole; departmentId?: string }) => void;
}) {
  const departments = useStore(x => x.departments.filter(d => d.city === city));
  const isPresident = role === "president" || role === "co_president";
  return (
    <div class="grid-2">
      <Field label="Role" required>
        <select class="input" value={role} onChange={e => onChange({ role: e.currentTarget.value as TeamRole })}>
          <RoleOptions />
        </select>
      </Field>
      <Field label="Department" help={isPresident
        ? "Presidents stand above the departments."
        : "Optional: people without a department are listed under “Other members”."}>
        <select class="input" value={isPresident ? "" : departmentId ?? ""} disabled={isPresident}
          onChange={e => onChange({ departmentId: e.currentTarget.value || undefined })}>
          <option value="">No department</option>
          {departments.map(d => <option value={d.id}>{d.name}</option>)}
        </select>
      </Field>
    </div>
  );
}
