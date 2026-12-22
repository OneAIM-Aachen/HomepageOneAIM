// Names of the positions in the team, as shown in the team area and on the network site.
import type { Department, RoleEntry, TeamMember, TeamRole } from "./types";

export const ROLE_LABEL: Record<TeamRole, string> = {
  president: "President", co_president: "Co-President", lead: "Team Lead", member: "Member",
};

/** Label of a past or current position. Leads are shown as "Team Lead | Events"; a custom position replaces the label. */
export function roleLabel(e: Pick<RoleEntry, "role" | "department" | "position">): string {
  if (e.position) return e.position;
  return e.role === "lead" && e.department ? `Team Lead | ${e.department}` : ROLE_LABEL[e.role];
}

/** Label of a member's current position */
export function subtitle(m: TeamMember, departments: Department[]): string {
  const department = departments.find(d => d.id === m.departmentId)?.name;
  return roleLabel({ role: m.role, department, position: m.position });
}

const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });
/** "2026-04-01" → "Apr 2026" */
export const fmtMonth = (iso: string) => monthFmt.format(new Date(`${iso.slice(0, 10)}T12:00:00`)).replace("Sept", "Sep");
