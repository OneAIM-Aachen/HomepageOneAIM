// Content of the main website, edited in the team area and loaded from the
// database when a page is opened: news, publications, events, partners (team
// area: Website), the team list (team area: Team overview) and the
// application rounds (Applications).
// There are no lists to maintain in here.
//
// A page using any of it needs, at the top:
//   export const prerender = false;
//   await liveContent(Astro);
// Netlify then keeps the page for 5 minutes and refreshes it in the background.

import { liveRounds } from "./applications";
import { cityData, type CitySlug } from "./cityData";
import { callDatabase } from "./database";
import { events, type OneAimEvent } from "./eventsData";
import { imageSrc } from "./media";
import { newsItems, type NewsItem } from "./newsData";
import { batchPartners, partners, type BatchPartner, type Partner } from "./partners";
import { publications, type Publication } from "./publicationsData";
import { teamMembers, type TeamMember } from "./teamData";

const fill = <T>(list: T[], items: T[]) => { list.splice(0, list.length, ...items); };
/** Does the city have a page on the website? */
const isCity = (c: unknown): c is CitySlug => typeof c === "string" && c in cityData;

// Rows as the database function "website_content" sends them
/* eslint-disable @typescript-eslint/no-explicit-any */

const toNewsItem = (row: any): NewsItem => ({
  id: row.slug,
  title: row.title,
  date: row.date,
  excerpt: row.excerpt,
  body: row.body || undefined,
  image: imageSrc(row.image_url),
  imageAlt: row.image_alt ?? undefined,
  cities: row.cities.filter(isCity),
  programs: row.programs,
  tags: row.tags,
});

const toPublication = (row: any): Publication => ({
  id: row.slug,
  title: row.title,
  authors: row.authors,
  year: row.year,
  description: row.description,
  body: row.body || undefined,
  image: imageSrc(row.image_url),
  imageAlt: row.image_alt ?? undefined,
  kind: row.kind ?? undefined,
  badge: row.badge ?? undefined,
  link: row.link_url ? { label: row.link_label || "Open", href: row.link_url } : undefined,
});

function eventLocation(row: any): string | undefined {
  if (row.venue) return row.format === "hybrid" ? `${row.venue} · also online` : row.venue;
  if (row.format === "hybrid") return "On site and online";
  if (row.format === "online") return "Online";
  return undefined;
}

const toEvent = (row: any): OneAimEvent => ({
  id: row.slug,
  title: row.title,
  date: row.date,
  endDate: row.end_date ?? undefined,
  dateLabel: row.date_label ?? undefined,
  startTime: row.start_time?.slice(0, 5),
  endTime: row.end_time?.slice(0, 5),
  city: row.city ?? undefined,
  online: row.online === true,
  location: eventLocation(row),
  text: row.text ?? undefined,
  image: imageSrc(row.image_url),
  imageAlt: row.image_alt ?? undefined,
  signup: row.signup === true,
  registerUrl: row.register_url ?? undefined,
});

const toPartner = (row: any): Partner => ({
  id: row.slug,
  type: row.type,
  name: row.name,
  onLanding: row.on_landing,
  logo: imageSrc(row.logo_url)!,
  website: row.website ?? undefined,
});

const toBatchPartner = (row: any): BatchPartner => ({
  city: row.city,
  term: row.semester_id,
  date: row.program_date ?? undefined,
  category: row.category ?? "visit",
  label: row.label || undefined,
  session: row.session || undefined,
  subtitle: row.subtitle || undefined,
  name: row.name,
  text: row.text,
  logo: imageSrc(row.logo_url),
  wide: row.wide,
});

const toTeamMember = (row: any): TeamMember => ({
  name: row.name,
  city: row.city,
  role: row.role,
  department: row.department ?? undefined,
  position: row.position ?? undefined,
  photo: imageSrc(row.photo),
  linkedIn: row.linkedin ?? undefined,
  alumni: row.alumni,
});

function apply(content: any) {
  const hasPageOrNoCity = (event: any) => !event.city || isCity(event.city);
  const hasCityAndText = (partner: any) => isCity(partner.city) && (partner.name?.trim() || partner.session?.trim());

  fill(newsItems, content.news.map(toNewsItem));
  fill(publications, content.publications.map(toPublication));
  fill(events, content.events.filter(hasPageOrNoCity).map(toEvent));
  fill(partners, content.partners.filter((partner: any) => partner.logo_url).map(toPartner));
  fill(batchPartners, (content.batch_partners ?? []).filter(hasCityAndText).map(toBatchPartner));
  fill(teamMembers, content.team.filter((member: any) => isCity(member.city)).map(toTeamMember));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

let loadedAt = 0;

async function refreshContent() {
  if (Date.now() - loadedAt < 60_000) return;
  try {
    apply(await callDatabase("website_content"));
    loadedAt = Date.now();
  } catch (e) {
    console.error("Could not load the website content:", e);   // the last known content stays
  }
}

/** Loads all content. Returns false when there is none (database not reachable since the server started). */
export async function liveContent(astro?: { response: { headers: Headers } }): Promise<boolean> {
  await Promise.all([refreshContent(), liveRounds(astro)]);
  // Nothing loaded yet: don't let Netlify keep this page
  if (!loadedAt) astro?.response.headers.set("Netlify-CDN-Cache-Control", "no-store");
  return loadedAt > 0;
}
