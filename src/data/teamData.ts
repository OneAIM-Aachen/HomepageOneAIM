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

/** Shown instead of a photo: "Jane Doe" → "JD" */
export function initials(name: string): string {
  const firstLetters = name.split(/\s+/).map(part => part[0] ?? "");
  return firstLetters.join("").slice(0, 2).toUpperCase();
}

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
function rank(m: TeamMember): number {
  if (m.alumni) return 5;
  if (m.role === "president") return 0;
  if (m.role === "co_president") return 1;
  if (isFounder(m)) return 2;
  if (m.role === "lead") return 3;
  return 4;
}

/** Everyone shown on the website, in display order. */
export function getVisibleMembers(): TeamMember[] {
  return [...teamMembers].sort((a, b) => rank(a) - rank(b));
}

export function getVisibleMembersByCity(city: CitySlug): TeamMember[] {
  return getVisibleMembers().filter(m => m.city === city);
}
