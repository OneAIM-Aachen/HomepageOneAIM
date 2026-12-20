import type { ProgramDate } from "./types";
// Content of the main website (one-aim.org): news, publications, events and
// partners. Loaded only on the Website page; the main website reads the same
// tables through website_content().
import { friendlyError, supabase } from "./supabase";

interface Entry { id: string; slug: string; published: boolean }
export interface NewsRow extends Entry {
  title: string; date: string; excerpt: string; body: string; image_url: string | null; image_alt: string | null;
  cities: string[]; programs: string[]; tags: string[];
}
export interface PublicationRow extends Entry {
  title: string; authors: string[]; year: number; kind: string | null; badge: string | null; description: string; body: string;
  image_url: string | null; image_alt: string | null; link_label: string | null; link_url: string | null;
}
export interface EventRow extends Entry {
  title: string; date: string; end_date: string | null; date_label: string | null; start_time: string | null; end_time: string | null; city: string | null; venue: string | null;
  /** In person, online or hybrid ("online" below is computed from it by the database) */
  format: "in_person" | "online" | "hybrid";
  readonly online?: boolean;
  /** Zoom / Google Meet link: only in the confirmation email, never on the website */
  meeting_url: string | null;
  /** Own confirmation email (placeholders); empty = the standard text */
  confirm_subject: string | null; confirm_body: string | null;
  text: string | null; image_url: string | null; image_alt: string | null; register_url: string | null; signup: boolean;
  /** When the "New event" email went to the city's subscribers (null = not yet) */
  announced_at?: string | null;
}
export interface PartnerRow extends Entry {
  name: string; type: "partner" | "sponsor"; on_landing: boolean; logo_url: string | null; website: string | null; sort_order: number;
}
/** Part of the semester an AIM Connect partner belongs to */
export type PartnerCategory = "kickoff" | "visit" | "finale";
export const PARTNER_CATEGORIES: { id: PartnerCategory; label: string; help: string }[] = [
  { id: "kickoff", label: "Kickoff", help: "Talks and hosts at the kickoff weekend" },
  { id: "visit", label: "Semester visits", help: "Visits, workshops and sessions during the semester" },
  { id: "finale", label: "Makeathon / Summit", help: "Partners of the Makeathon and the Summit" },
];

/** Partner of an AIM Connect batch on a city page; program_date = title of one of the round's program dates */
export interface BatchPartnerRow extends Entry {
  city: string; semester_id: string; program_date: string | null; category: PartnerCategory; label: string | null; session: string | null; subtitle: string | null; name: string; text: string; logo_url: string | null; wide: boolean; sort_order: number;
}
export interface Rows {
  website_news: NewsRow; website_publications: PublicationRow; website_events: EventRow; website_partners: PartnerRow;
  website_batch_partners: BatchPartnerRow;
}
export type Table = keyof Rows;
export type Draft<T extends Table> = Omit<Rows[T], "id" | "slug" | "published"> & Partial<Entry>;

export interface EventSignup { id: string; event_id: string; name: string; email: string; created_at: string }

export interface WebsiteData {
  signups: EventSignup[];
  website_news: NewsRow[]; website_publications: PublicationRow[]; website_events: EventRow[]; website_partners: PartnerRow[];
  website_batch_partners: BatchPartnerRow[];
  locations: { id: string; name: string }[];
  programs: { id: string; name: string }[];
  /** Chronological */
  semesters: { id: string; label: string }[];
  /** Program dates of the AIM Connect rounds, for the partners */
  batches: {
    id: string; location_id: string; semester_id: string; schedule: ProgramDate[];
    opens_at: string | null; deadline: string | null; interviews_from: string | null; interviews_to: string | null; decision_by: string | null;
  }[];
}

function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw new Error(friendlyError(r.error));
  return r.data;
}

export async function loadWebsite(): Promise<WebsiteData> {
  const [news, pubs, events, partners, batch, locations, programs, signups, semesters, batches] = await Promise.all([
    supabase.from("website_news").select("*").order("date", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("website_publications").select("*").order("year", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("website_events").select("*").order("date", { ascending: false }),
    supabase.from("website_partners").select("*").order("sort_order").order("name"),
    supabase.from("website_batch_partners").select("*").order("semester_id").order("city").order("sort_order").order("name"),
    supabase.from("locations").select("id, name").order("sort_order"),
    supabase.from("programs").select("id, name").order("sort_order"),
    supabase.from("event_signups").select("id, event_id, created_at, people(name, email)").order("created_at"),
    supabase.from("semesters").select("id, label, term, start_year").order("start_year").order("term"),   // SS before WS
    supabase.from("applications").select("id, location_id, semester_id, schedule, opens_at, deadline, interviews_from, interviews_to, decision_by").eq("program_id", "aim-connect").order("deadline", { ascending: false }),
  ]);
  const terms = (check(semesters) ?? []).map(s => s.id as string);
  return {
    website_news: check(news) ?? [], website_publications: check(pubs) ?? [], website_events: check(events) ?? [],
    website_partners: check(partners) ?? [], website_batch_partners: ((check(batch) ?? []) as BatchPartnerRow[]).sort((a, b) => terms.indexOf(b.semester_id) - terms.indexOf(a.semester_id)), locations: check(locations) ?? [], programs: check(programs) ?? [],
    signups: ((check(signups) ?? []) as unknown as { id: string; event_id: string; created_at: string; people: { name: string; email: string } | null }[])
      .map(({ people, ...x }) => ({ ...x, name: people?.name ?? "", email: people?.email ?? "" })), semesters: check(semesters) ?? [], batches: check(batches) ?? [],
  };
}

/** "Jürgen's Summit 2026" → "juergens-summit-2026" */
export const slugOf = (s: string) => s.toLowerCase()
  .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/['’]/g, "")
  .normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/, "") || "entry";

/** Saves an entry; new ones get their address from the title. The address never changes afterwards, so links keep working. */
export async function saveEntry<T extends Table>(table: T, draft: Draft<T>, taken: string[]): Promise<string> {
  const { id, ...row } = draft as Record<string, unknown> & { id?: string };
  delete row.online;   // computed by the database from the event's format
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === "string") row[k] = v.trim() || (["excerpt", "body", "description", ...(table === "website_batch_partners" ? ["text"] : [])].includes(k) ? "" : null);
  }
  if (id) {
    delete row.sort_order;
    delete row.announced_at;   // set by the database when the "New event" email goes out; never overwrite it
    check(await supabase.from(table).update(row).eq("id", id));
    return id;
  }
  const base = slugOf(String(row.title ?? row.name ?? ""));
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = `${base}-${i}`;
  return (check(await supabase.from(table).insert({ ...row, slug }).select("id").single()) as { id: string }).id;
}

/** The sign-up confirmation exactly as the database will send it (also for unsaved changes) */
export async function previewEventConfirmation(d: Record<string, unknown>): Promise<{ subject: string; body: string }> {
  const rows = check(await supabase.rpc("preview_event_confirmation", { p: d })) as { subject: string; body: string }[];
  return rows[0] ?? { subject: "", body: "" };
}

export async function setPublished(table: Table, id: string, published: boolean) {
  check(await supabase.from(table).update({ published }).eq("id", id));
}

export async function deleteEntry(table: Table, id: string) {
  check(await supabase.from(table).delete().eq("id", id));
}

/** Place in the partner list, 1 = first */
export async function movePartner(id: string, position: number, list: "website" | "batch" = "website") {
  check(await supabase.rpc(`move_${list}_partner`, { p_id: id, p_position: position }));
}

/** How many people get the "New event" email for an event in this city (null = all cities) */
export async function cityListCount(city: string | null): Promise<number> {
  return (check(await supabase.rpc("city_list_count", { p_location: city })) as number | null) ?? 0;
}

/** Takes someone off the list of an event (no email is sent) */
export async function removeSignup(id: string) {
  check(await supabase.from("event_signups").delete().eq("id", id));
}
