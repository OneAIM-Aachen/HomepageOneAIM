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
