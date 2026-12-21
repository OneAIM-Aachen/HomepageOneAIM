// Team list of the main website: type and helpers. Maintained in the team area
// (Team overview → profile, "Show on one-aim.org") and loaded by liveContent().

import type { CitySlug } from "./cityData";

export interface TeamMember {
  name: string;
  city: CitySlug;
  role: "president" | "co_president" | "lead" | "member";
  department?: string;
  /** Replaces the line derived from role and department */
  position?: string;
  photo?: string;
  linkedIn?: string;
  /** Former member who stays visible, shown at the end */
  alumni: boolean;
}

/** Filled by liveContent() */
export const teamMembers: TeamMember[] = [];

export const isPresident = (m: TeamMember) => !m.alumni && (m.role === "president" || m.role === "co_president");
const isFounder = (m: TeamMember) => /founder/i.test(m.position ?? "");

/** Line below the name: "President | Board", "Team Lead | Marketing", "Marketing", "Alumni" */
export function roleLine(m: TeamMember): string {
  if (m.position) return m.position;
  if (m.alumni) return "Alumni";
  if (m.role === "president") return "President | Board";
  if (m.role === "co_president") return "Co-President | Board";
  if (m.role === "lead") return m.department ? `Team Lead | ${m.department}` : "Team Lead";
  return m.department ?? "Member";
}

/** presidents → founders → team leads → everyone else → alumni (always last, founders included) */
const rank = (m: TeamMember): number =>
  m.alumni ? 5 : isPresident(m) ? (m.role === "president" ? 0 : 1) : isFounder(m) ? 2 : m.role === "lead" ? 3 : 4;

/** Everyone shown on the website, in display order. */
export function getVisibleMembers(): TeamMember[] {
  return [...teamMembers].sort((a, b) => rank(a) - rank(b));
}

export function getVisibleMembersByCity(city: CitySlug): TeamMember[] {
  return getVisibleMembers().filter(m => m.city === city);
}
