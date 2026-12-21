// Publications: type and helper. Written in the team area
// (Website → Publications) and loaded by liveContent().

export interface Publication {
  /** Address: /publications/<id> */
  id: string;
  title: string;
  authors: string[];
  year: number;
  /** Short description – spotlight and list */
  description: string;
  image?: string;
  imageAlt?: string;
  /** "Book", "Course material", "Paper" … */
  kind?: string;
  /** Label in the spotlight, e.g. "New release" */
  badge?: string;
  /** Publisher, DOI, download … */
  link?: { label: string; href: string };
  /** Full text, see src/lib/richText.ts for the formatting */
  body?: string;
}

/** Filled by liveContent() */
export const publications: Publication[] = [];

/** All publications, newest first. */
export function getSortedPublications(): Publication[] {
  return [...publications].sort((a, b) => b.year - a.year);
}
