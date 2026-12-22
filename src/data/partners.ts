// Partners and sponsors: type and helpers. Maintained in the team area
// (Website → Partners, including the order) and loaded by liveContent().

export interface Partner {
  id: string;
  /** Group on /partners */
  type: "partner" | "sponsor";
  name: string;
  logo: string;
  website?: string;
  /** In the logo band on the home page */
  onLanding?: boolean;
}

/** Filled by liveContent() */
export const partners: Partner[] = [];

export const getSponsors = () => partners.filter(p => p.type === "sponsor");
export const getPartnersOnly = () => partners.filter(p => p.type === "partner");
/** Logo band on the home page */
export const getLandingPartners = () => partners.filter(p => p.onLanding);

/** Partner of an AIM Connect batch on a city page (team area: Website → AIM Connect partners) */
export interface BatchPartner {
  city: string;
  /** Semester of the batch: "ws26" */
  term: string;
  /** Title of the program date they belong to (exact place in the timeline) */
  date?: string;
  /** Part of the semester: kickoff, semester visits or Makeathon/Summit */
  category: "kickoff" | "visit" | "finale";
  /** Date or week, e.g. "Week 3" */
  label?: string;
  /** Session name and subtitle, e.g. "Clinic visit" / "Robotic surgery in the OR" */
  session?: string;
  subtitle?: string;
  name: string;
  text: string;
  logo?: string;
  /** Wide tile for logos that are a word */
  wide?: boolean;
}

/** Filled by liveContent(), in the order of each city's list */
export const batchPartners: BatchPartner[] = [];

export const getBatchPartners = (city: string, term: string) =>
  batchPartners.filter(p => p.city === city && p.term === term);
