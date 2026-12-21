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

import { callDatabase, liveRounds } from "./applications";
import { cityData, type CitySlug } from "./cityData";
import { events } from "./eventsData";
import { imageSrc } from "./media";
import { newsItems } from "./newsData";
import { batchPartners, partners } from "./partners";
import { publications } from "./publicationsData";
import { teamMembers } from "./teamData";

const fill = <T>(list: T[], items: T[]) => { list.splice(0, list.length, ...items); };
/** Does the city have a page on the website? */
const isCity = (c: unknown): c is CitySlug => typeof c === "string" && c in cityData;

/* eslint-disable @typescript-eslint/no-explicit-any */
function apply(c: any) {
  fill(newsItems, c.news.map((n: any) => ({
    id: n.slug, title: n.title, date: n.date, excerpt: n.excerpt, body: n.body || undefined,
    image: imageSrc(n.image_url), imageAlt: n.image_alt ?? undefined,
    cities: n.cities.filter(isCity), programs: n.programs, tags: n.tags,
  })));
  fill(publications, c.publications.map((p: any) => ({
    id: p.slug, title: p.title, authors: p.authors, year: p.year, description: p.description, body: p.body || undefined,
    image: imageSrc(p.image_url), imageAlt: p.image_alt ?? undefined, kind: p.kind ?? undefined, badge: p.badge ?? undefined,
    link: p.link_url ? { label: p.link_label || "Open", href: p.link_url } : undefined,
  })));
  fill(events, c.events.filter((e: any) => !e.city || isCity(e.city)).map((e: any) => ({
    id: e.slug, title: e.title, date: e.date, endDate: e.end_date ?? undefined, dateLabel: e.date_label ?? undefined,
    startTime: e.start_time?.slice(0, 5), endTime: e.end_time?.slice(0, 5),
    city: e.city ?? undefined, online: e.online === true,
    location: e.venue ? (e.format === "hybrid" ? `${e.venue} · also online` : e.venue) : e.format === "hybrid" ? "On site and online" : e.format === "online" ? "Online" : undefined, text: e.text ?? undefined,
    image: imageSrc(e.image_url), imageAlt: e.image_alt ?? undefined,
    signup: e.signup === true, registerUrl: e.register_url ?? undefined,
  })));
  fill(partners, c.partners.filter((p: any) => p.logo_url).map((p: any) => ({
    id: p.slug, type: p.type, name: p.name, onLanding: p.on_landing, logo: imageSrc(p.logo_url)!, website: p.website ?? undefined,
  })));
  fill(batchPartners, (c.batch_partners ?? []).filter((p: any) => isCity(p.city) && (p.name?.trim() || p.session?.trim())).map((p: any) => ({
    city: p.city, term: p.semester_id, date: p.program_date ?? undefined, category: p.category ?? "visit", label: p.label || undefined, session: p.session || undefined, subtitle: p.subtitle || undefined, name: p.name, text: p.text, logo: imageSrc(p.logo_url), wide: p.wide,
  })));
  fill(teamMembers, c.team.filter((m: any) => isCity(m.city)).map((m: any) => ({
    name: m.name, city: m.city, role: m.role, department: m.department ?? undefined, position: m.position ?? undefined,
    photo: imageSrc(m.photo), linkedIn: m.linkedin ?? undefined, alumni: m.alumni,
  })));
}
/* eslint-enable @typescript-eslint/no-explicit-any */

let loadedAt = 0;

/** Loads all content. Returns false when there is none (database not reachable since the server started). */
export async function liveContent(astro?: { response: { headers: Headers } }): Promise<boolean> {
  if (Date.now() - loadedAt >= 60_000) {
    try {
      apply(await callDatabase("website_content"));
      loadedAt = Date.now();
    } catch (e) {
      console.error("Could not load the website content:", e);   // the last known content stays
    }
  }
  await liveRounds(astro);
  // Nothing loaded yet: don't let Netlify keep this page
  if (!loadedAt) astro?.response.headers.set("Netlify-CDN-Cache-Control", "no-store");
  return loadedAt > 0;
}
