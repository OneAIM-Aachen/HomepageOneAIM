// src/components/navigation/navData.ts
//
// Entries of the menu bar (Header.astro). Cities and programs come from cityData.ts and
// programs.ts, so a new one appears here by itself. Contact and the legal pages are only
// in the footer (Footer.astro).

import { cities } from "../../data/cityData";
import { programNavItems } from "../../data/programs";

export interface NavItem {
  label: string;
  /** Empty for a group: it only opens its sub-entries */
  href: string;
  /** Sub-entries, shown as a dropdown */
  children?: NavItem[];
  /** Opens in a new tab (separate sites such as the members network) */
  newTab?: boolean;
}

const locationItems: NavItem[] = cities.map(city => ({
  label: city.displayName,
  href: `/${city.slug}`,
}));

/** The members network has its own address (docs/deployment.md); without it no entry */
const networkUrl = import.meta.env.PUBLIC_NETWORK_URL?.replace(/\/$/, "");

const communityItems: NavItem[] = [
  { label: "Partners & Sponsors", href: "/partners" },
  { label: "Team", href: "/team" },
  ...(networkUrl ? [{ label: "Members network", href: `${networkUrl}/`, newTab: true }] : []),
];

export const globalNavItems: NavItem[] = [
  { label: "Locations", href: "", children: locationItems },
  { label: "Programs", href: "", children: programNavItems },
  { label: "Community", href: "", children: communityItems },
  { label: "News", href: "/news" },
  { label: "Publications", href: "/publications" },
];
