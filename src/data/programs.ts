// src/data/programs.ts
//
// Single source of all program data.
//
// A new entry below appears by itself as a card on the home page, in the
// "Programs" menu and on the news cards, and the application rounds of the
// program are shown. Its page src/pages/programs/<slug>.astro is written by hand.

/** Layout variant of the card in the bento grid on the home page. */
export type ProgramVariant = "feature" | "photo" | "gradient";

export interface Program {
  /** URL segment under /programs/ */
  slug: string;
  name: string;
  /** Short text for the card on the home page */
  text: string;
  variant: ProgramVariant;
  /** Optional labels on the card, e.g. ["Flagship"] or ["New"] */
  badges?: string[];
  /** Different card title on the home page, e.g. "AIM Innovate Impact Hub" */
  cardName?: string;
  image?: string;
  imageAlt?: string;
}

export const programs: Program[] = [
  {
    slug: "aim-connect",
    name: "AIM Connect",
    badges: ["Flagship"],
    variant: "feature",
    image: "/images/connect/landing-card.jpg",
    imageAlt: "AIM Connect group during a partner visit at LivaNova",
    text:
      "An exclusive add-on study program at the intersection of medicine, " +
      "entrepreneurship and technology, with insights from hospitals, research, " +
      "startups and industry.",
  },
  {
    slug: "aim-code",
    name: "AIM Code",
    variant: "photo",
    image: "/images/code/landing-card.jpg",
    imageAlt: "AIM Code lecture on healthcare innovation",
    text: "Free coding courses, from Python workshops to AI in healthcare.",
  },
  {
    slug: "aim-innovate",
    name: "AIM Innovate",
    badges: ["New"],
    cardName: "AIM Innovate Impact Hub",
    variant: "gradient",
    text:
      "From idea to startup: regulation, policy and strategy with entrepreneurs, " +
      "investors and experts.",
  },
];

export function getProgram(slug: string): Program | undefined {
  return programs.find(p => p.slug === slug);
}

/** Entries for the "Programs" dropdown in the header. */
export const programNavItems = programs.map(p => ({
  label: p.name,
  href: `/programs/${p.slug}`,
}));
