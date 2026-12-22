// Data layer of the team area, backed by Supabase.
// • loadAll() reads everything the team views need into one in-memory state;
//   components read it synchronously with useStore(select).
// • Every action writes to Supabase and then reloads, so all views stay in sync.
// • Tags are labels in the UI ("AIM Connect") and ids in the database
//   ("aim-connect"); the mapping happens only here and in rows.ts.
//
// The public pages (apply site, network site) don't use this state: their
// functions are in public.ts and members.ts.

import { useEffect, useMemo, useState } from "preact/hooks";
import {
  EMPTY_STATE, type Account, type Application, type Blueprint, type FeedbackForm, type FormOptions, type Person,
  type Pipeline, type PlannedDecision, type ReviewStage, type RoleEntry, type Scorecard, type ScoreSheet, type Slot,
  type State, type Submission, type Tags, type TeamMember,
} from "./types";
import {
  appTitle, baseFields, bookByLabel, dateRange, defaultSchedule, defaultScorecards, defaultTemplates, EMAIL_RE, firstDate,
  firstName, fmtDate, isAllCities, LOCKED_KINDS, nowLocal, today, withHomeCity,
} from "./fields";
import { areaUrl } from "./areas";
import { isDemo, isDemoId } from "./demoMode";
import { removeFile } from "./files";
import { groupBy } from "./lists";
import { sendQueuedEmails, type SendResult } from "./mail";
import { mapPost } from "./members";
import type { PublicApplication } from "./public";
import {
  idOf, isCityMail, mapApplication, mapBlueprint, mapCompany, mapDepartment, mapEventContacts, mapEventSignups,
  mapFeedbackForm, mapFeedbackResponse, mapInboxMessage, mapMailbox, mapMember, mapNetworkAccounts, mapPerson, mapRoleEntry,
  mapScorecard, mapSentEmail, mapSlot, mapSubmission, mapUniversity, type TagMaps,
} from "./rows";
import { callFunction, check, FILES_BUCKET, friendlyError, loadRows, supabase } from "./supabase";
import type { PostDraft } from "../components/network/Board";

// ── State ────────────────────────────────────────────────────────────────

let state: State = EMPTY_STATE;
/** Tag ids ↔ labels, filled by loadAll() */
let tagMaps: TagMaps = { program: new Map(), location: new Map(), semester: new Map() };

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());

export function getState(): State { return state; }

/** Reads from the state; re-renders on every change. The selector runs on each
 *  render, so selectors that depend on props (e.g. an id) always stay current. */
export function useStore<T>(select: (s: State) => T): T {
  const [, rerender] = useState(0);
  useEffect(() => {
    const l = () => rerender(n => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  return select(state);
}

/** All people by id, for pages that look up many of them */
export function usePeopleById(): Map<string, Person> {
  const people = useStore(s => s.people);
  return useMemo(() => new Map(people.map(p => [p.id, p])), [people]);
}

// ── Snapshot between pages ───────────────────────────────────────────────
// Every page of the team area is a page load of its own. The last loaded state
// is kept in sessionStorage (this browser tab only, for the signed-in user), so
// the next page shows it at once while loadAll() refreshes it in the background.
// It is removed when signing out or in.

const SNAPSHOT = "oneaim-team-snapshot";
let snapshotUser: string | undefined;

function saveSnapshot() {
  if (!snapshotUser) return;
  const maps = {
    program: [...tagMaps.program], location: [...tagMaps.location], semester: [...tagMaps.semester],
  };
  try {
    sessionStorage.setItem(SNAPSHOT, JSON.stringify({ user: snapshotUser, at: Date.now(), state, maps }));
  } catch {
    clearSnapshot();   // too large for the browser's storage: pages just load as before
  }
}

/** Shows the state the previous page left for this user; true if there was one. Later loads keep it up to date. */
export function restoreSnapshot(userId: string): boolean {
  snapshotUser = userId;
  if (isDemo()) return false;
  try {
    const snap = JSON.parse(sessionStorage.getItem(SNAPSHOT) ?? "null");
    if (snap?.user !== userId) {
      clearSnapshot();
      return false;
    }
    state = snap.state;
    tagMaps = {
      program: new Map(snap.maps.program), location: new Map(snap.maps.location), semester: new Map(snap.maps.semester),
    };
    lastLoad = snap.at;
    notify();
    return true;
  } catch {
    clearSnapshot();
    return false;
  }
}

export function clearSnapshot() {
  try { sessionStorage.removeItem(SNAPSHOT); } catch { /* storage blocked */ }
}

// ── Live updates ─────────────────────────────────────────────────────────
// Supabase Realtime tells the browser when a table changes (someone saved a
// scorecard, an applicant booked a slot, …); the data is then reloaded in the
// background. Several changes in a row lead to one reload. Tabs in the
// background wait and reload once when they're shown again (also after a
// longer break, in case the connection was asleep).

const LIVE_TABLES = [
  "applications", "interview_slots", "submissions", "submission_scores", "submission_reviewers", "submission_comments",
  "people", "email_log", "mailbox_messages", "team_members", "team_departments", "network_posts", "blueprints", "scorecards",
  "feedback_forms", "feedback_responses",
];
let lastLoad = 0;
let live = false;
let reloadTimer: number | undefined;

export function startLive() {
  if (live || typeof window === "undefined") return;
  live = true;
  let missed = false;   // a change arrived while the tab was in the background
  const schedule = () => {
    clearTimeout(reloadTimer);
    reloadTimer = window.setTimeout(() => { loadAll().catch(() => undefined); }, 800);
  };
  const onChange = () => {
    if (document.visibilityState === "hidden") missed = true;
    else schedule();
  };
  const channel = supabase.channel("team-live");
  for (const table of LIVE_TABLES) channel.on("postgres_changes", { event: "*", schema: "public", table }, onChange);
  channel.subscribe();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (!missed && Date.now() - lastLoad <= 30_000) return;
    missed = false;
    schedule();
  });
}

// ── Loading ──────────────────────────────────────────────────────────────

const PAGE = 1000;

/**
 * Loads every row of a query in pages (Supabase returns at most 1,000 rows per
 * request). `ahead`: how many pages to ask for at once, for tables known to be long.
 */
async function all(query: () => any, ahead = 1): Promise<{ data: any[]; error: unknown }> {
  const page = (n: number) => query().range(n * PAGE, (n + 1) * PAGE - 1);
  const pages = await Promise.all(Array.from({ length: ahead }, (_, n) => page(n)));
  while (true) {
    const failed = pages.find(p => p.error);
    if (failed) return { data: [], error: failed.error };
    const last = pages[pages.length - 1].data ?? [];
    if (last.length < PAGE) return { data: pages.flatMap(p => p.data ?? []), error: null };
    pages.push(await page(pages.length));
  }
}

// Every column except the secret yearly check-in token (not readable by the team)
const MEMBER_COLUMNS = "id, user_id, person_id, email, name, first_name, last_name, location_id, role, department_id, position, "
  + "photo_url, member_since, about, linkedin, invited_at, reset_sent_at, created_at, updated_at, status, alumni_since, "
  + "next_check_at, check_sent_at, check_reminded_at, last_confirmed_at, on_website";

const queries = () => ({
  programs: supabase.from("programs").select("id, name").order("sort_order"),
  locations: supabase.from("locations").select("id, name").order("sort_order"),
  semesters: supabase.from("semesters").select("id, label").order("start_year").order("term"),   // SS before WS
  members: supabase.from("team_members").select(MEMBER_COLUMNS).order("name"),
  memberLogins: supabase.rpc("team_member_status"),
  roles: all(() => supabase.from("team_member_roles").select("*").order("started_on").order("created_at").order("id")),
  departments: supabase.from("team_departments").select("*").order("sort_order").order("name"),
  posts: all(() => supabase.from("network_posts").select("*").order("created_at", { ascending: false }).order("id")),
  networkAccounts: all(() => supabase.from("network_accounts").select("person_id, invited_at").order("person_id")),
  networkLogins: all(() => supabase.rpc("network_account_status")),
  blueprints: supabase.from("blueprints").select("*").order("updated_at", { ascending: false }),
  scorecards: supabase.from("scorecards").select("*").order("name"),
  applications: all(() => supabase.from("applications").select("*").order("created_at", { ascending: false }).order("id")),
  slots: all(() => supabase.from("interview_slots").select("*").order("starts_at").order("id")),
  submissions: all(() => supabase.from("submissions").select("*").order("submitted_at", { ascending: false }).order("id")),
  comments: all(() => supabase.from("submission_comments").select("*").order("created_at").order("id")),
  history: all(() => supabase.from("status_history").select("*").order("changed_at").order("id")),
  reviewers: all(() => supabase.from("submission_reviewers").select("submission_id, member_id")
    .order("assigned_at").order("member_id")),
  scores: all(() => supabase.from("submission_scores").select("*").order("created_at").order("id")),
  feedbackForms: supabase.from("feedback_forms").select("*").order("created_at"),
  feedbackResponses: all(() => supabase.from("feedback_responses").select("*").order("submitted_at").order("id")),
  people: all(() => supabase.from("people").select("*").order("name").order("id")),
  eventContacts: all(() => supabase.rpc("list_event_contacts")),
  eventSignups: all(() => supabase.from("event_signups").select("person_id, website_events(title, date)")),
  sentEmails: all(() => supabase.from("email_log").select("*").order("created_at", { ascending: false }).order("id")),
  inbox: all(() => supabase.from("mailbox_messages").select("*").order("received_at", { ascending: false }).order("id")),
  mailbox: supabase.from("mailbox_state").select("last_sync_at, last_error").maybeSingle(),
});

/** The long lists people pick from (about 5,000 universities) */
type Lists = Pick<State, "universities" | "studyPrograms" | "companies">;

async function loadLists(): Promise<Lists> {
  const rows = await loadRows({
    universities: all(() => supabase.from("universities").select("id, name, city, country, aliases")
      .order("name").order("id"), 6),
    studyPrograms: all(() => supabase.from("study_programs").select("id, name, category").order("category").order("name")),
    companies: all(() => supabase.from("companies").select("id, name, category, aliases").order("name").order("id")),
  });
  return {
    universities: rows.universities.map(mapUniversity),
    studyPrograms: rows.studyPrograms,
    companies: rows.companies.map(mapCompany),
  };
}

type QueryName = keyof ReturnType<typeof queries>;
/** Rows by query; everything but the mailbox state (one row) is a list */
type Rows = Record<Exclude<QueryName, "mailbox">, any[]> & { mailbox: any };

function tagMapsFrom(rows: Rows): TagMaps {
  return {
    program: new Map(rows.programs.map(p => [p.id, p.name])),
    location: new Map(rows.locations.map(l => [l.id, l.name])),
    semester: new Map(rows.semesters.map(s => [s.id, s.label])),
  };
}

/** Everything but the long lists, as the UI uses it */
function stateFrom(rows: Rows, tags: TagMaps): Omit<State, keyof Lists> {
  const logins = new Map(rows.memberLogins.map(r => [r.member_id, r]));
  const roles = groupBy(rows.roles, r => r.member_id);
  const slots = groupBy(rows.slots, r => r.application_id);
  const comments = groupBy(rows.comments, r => r.submission_id);
  const history = groupBy(rows.history, r => r.submission_id);
  const reviewers = groupBy(rows.reviewers, r => r.submission_id);
  const scores = groupBy(rows.scores, r => r.submission_id);
  return {
    tagLists: {
      programs: rows.programs.map(p => p.name),
      // Real cities only; "All cities" (joint rounds) is offered where a round's location is picked
      locations: rows.locations.filter(l => l.id !== "all").map(l => l.name),
      // In order: SS 26, WS 26/27, SS 27, …
      semesters: rows.semesters.map(s => s.label),
    },
    team: rows.members.map(m => {
      const positions = (roles.get(m.id) ?? []).map(r => mapRoleEntry(r, tags));
      return mapMember(m, logins.get(m.id), positions, tags);
    }),
    departments: rows.departments.map(d => mapDepartment(d, tags)),
    posts: rows.posts.map(mapPost),
    networkAccounts: mapNetworkAccounts(rows.networkAccounts, rows.networkLogins),
    blueprints: rows.blueprints.map(mapBlueprint),
    scorecards: rows.scorecards.map(mapScorecard),
    applications: rows.applications.map(a => mapApplication(a, (slots.get(a.id) ?? []).map(mapSlot), tags)),
    submissions: rows.submissions.map(s => mapSubmission(s, {
      comments: comments.get(s.id), history: history.get(s.id), reviewers: reviewers.get(s.id), scores: scores.get(s.id),
    })),
    feedbacks: rows.feedbackForms.map(mapFeedbackForm),
    feedbackResponses: rows.feedbackResponses.map(mapFeedbackResponse),
    people: rows.people.map(mapPerson),
    eventContacts: mapEventContacts(rows.eventContacts),
    eventSignups: mapEventSignups(rows.eventSignups),
    outbox: rows.sentEmails.map(mapSentEmail),
    inbox: rows.inbox.filter(m => !isCityMail(m)).map(mapInboxMessage),
    mailbox: mapMailbox(rows.mailbox),
  };
}

// Loads can overtake each other (page start, live update, own save). Each gets a
// number; one that finishes after a newer one is thrown away.
let started = 0;
let shown = 0;
// The same for the long lists, which not every load fetches
let listsStarted = 0;
let listsShown = 0;

async function load(withLists: boolean): Promise<void> {
  const run = ++started;
  if (withLists) listsStarted = run;
  const [rows, lists] = await Promise.all([loadRows(queries()), withLists ? loadLists() : null]);

  const tags = tagMapsFrom(rows);
  const { universities, studyPrograms, companies } = lists ?? state;
  let next: State = { ...stateFrom(rows, tags), universities, studyPrograms, companies };
  const demo = isDemo();
  if (demo) next = (await import("./demo")).withDemo(next);

  if (run < shown) return;   // a newer load is already on screen
  shown = run;
  if (lists) listsShown = run;
  state = next;
  tagMaps = tags;
  if (!demo) saveSnapshot();
  lastLoad = Date.now();
  notify();
}

/** Loads everything fresh. */
export const loadAll = (): Promise<void> => load(true);

/**
 * Refreshes the views after an own save. The long lists stay as they are: they
 * hardly change, and loading them is most of the wait. Only while a newer
 * version of them is still on its way (or failed) they're loaded too.
 */
const reload = (): Promise<void> => load(listsShown !== listsStarted);

/** Most actions: write to the database, then refresh the views. `true` = saved. */
async function save(query: PromiseLike<{ data: unknown; error: unknown }>, refresh = reload): Promise<true> {
  check(await query);
  await refresh();
  return true;
}

// ── Session ──────────────────────────────────────────────────────────────

/** The team account of a login; null for everyone who isn't on the team (any more) */
async function accountFor(userId: string, email: string): Promise<Account | null> {
  const [isTeam, member] = await Promise.all([
    supabase.rpc("is_team"),
    supabase.from("team_members").select("id, name, locations(name)").eq("user_id", userId).maybeSingle(),
  ]);
  if (isTeam.data !== true) return null;
  const m = member.data as any;
  if (m) return { id: userId, memberId: m.id, name: m.name, city: m.locations?.name ?? "", email };
  const { data } = await supabase.from("team_accounts").select("city").eq("user_id", userId).maybeSingle();
  return data ? { id: userId, name: `OneAIM ${data.city}`, city: data.city, email, legacy: true } : null;
}

/** Signs in; only team members (and, until those are set up, the city logins) are let in. */
export async function login(email: string, password: string): Promise<Account> {
  clearSnapshot();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) throw new Error("Email or password is wrong.");
  const acc = await accountFor(data.user.id, data.user.email ?? email);
  if (acc) return acc;
  await supabase.auth.signOut();
  const { data: city } = await supabase.from("team_accounts").select("city").eq("user_id", data.user.id).maybeSingle();
  throw new Error(city !== null
    ? "City logins are switched off. Please sign in with your personal account."
    : "This account is not (or no longer) an active OneAIM team account.");
}

/** Who acted, as stored with applications and replies: "Name (City)". */
export const actorLabel = (acc: Account) => (acc.legacy ? acc.city : `${acc.name} (${acc.city})`);

/** "Forgot password?": emails a link if the address belongs to a team member. */
export async function requestPasswordLink(email: string) {
  const { error } = await supabase.functions.invoke("team-accounts", { body: { action: "reset", email: email.trim() } });
  if (error) throw new Error("Could not send the link. Please try again later.");
}

/** Redeems an invitation / password link from an email (welcome page). */
export async function redeemLink(tokenHash: string, type: "invite" | "recovery"): Promise<Account | null> {
  clearSnapshot();
  await supabase.auth.signOut();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.user) {
    throw new Error("This link has expired or was already used. Use “Forgot password?” on the login page to get a new one.");
  }
  return accountFor(data.user.id, data.user.email ?? "");
}

export async function logout() {
  snapshotUser = undefined;
  clearSnapshot();
  await supabase.auth.signOut();
}

export async function currentAccount(): Promise<Account | null> {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  return user ? accountFor(user.id, user.email ?? "") : null;
}

export async function changePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

// ── Tags ─────────────────────────────────────────────────────────────────

export type TagListKey = keyof State["tagLists"];

/** Which of the tag maps belongs to a tag list; the tables have the lists' names */
const TAG_MAP: Record<TagListKey, keyof TagMaps> = { programs: "program", locations: "location", semesters: "semester" };

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function semesterRow(name: string) {
  const parts = name.match(/^(WS|SS)\s*(\d{2})/i);
  if (!parts) throw new Error('Use the format "WS 27/28" or "SS 28".');
  const term = parts[1]!.toUpperCase();
  return { id: `${term.toLowerCase()}${parts[2]}`, term, start_year: 2000 + Number(parts[2]) };
}

export async function addTag(list: TagListKey, value: string) {
  const name = value.trim();
  if (!name) return;
  if (list === "semesters") return save(supabase.from("semesters").insert(semesterRow(name)));
  return save(supabase.from(list).insert({ id: slugify(name), name, sort_order: state.tagLists[list].length + 1 }));
}

export const removeTag = (list: TagListKey, value: string) =>
  save(supabase.from(list).delete().eq("id", idOf(tagMaps[TAG_MAP[list]], value)));

/** Key of a city ("Aachen" → "aachen"), e.g. for image folders */
export const cityKey = (city: string) => idOf(tagMaps.location, city);

// ── Blueprints ───────────────────────────────────────────────────────────

const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 8);

/** Copy of a form. Core fields keep their ids; the database adds any that are missing (application forms only). */
const copyFields = (fields: Blueprint["fields"]) =>
  structuredClone(fields).map(f => ({ ...f, id: LOCKED_KINDS.includes(f.kind) ? f.id : `f_${newId()}` }));

/** New blueprint, empty or as a copy of `from`. Returns its id. */
export async function createBlueprint(
  name: string, from?: Blueprint, kind: Blueprint["kind"] = from?.kind ?? "application",
): Promise<string> {
  const emptyForm = kind === "feedback" ? [] : baseFields();
  const row = check(await supabase.from("blueprints").insert({
    name: name.trim() || "Untitled blueprint",
    description: from?.description ?? "",
    fields: from ? copyFields(from.fields) : emptyForm,
    kind,
  }).select("id").single()) as { id: string };
  await reload();
  return row.id;
}

export const saveBlueprint = (bp: Blueprint) =>
  save(supabase.from("blueprints").update({ name: bp.name, description: bp.description, fields: bp.fields }).eq("id", bp.id));

export const deleteBlueprint = (id: string) => save(supabase.from("blueprints").delete().eq("id", id));

export function saveScorecardTemplate(c: Scorecard) {
  const row = { name: c.name.trim(), description: c.description?.trim() ?? "", criteria: c.criteria };
  const table = supabase.from("scorecards");
  return save(c.id ? table.update(row).eq("id", c.id) : table.insert(row));
}

export const deleteScorecardTemplate = (id: string) => save(supabase.from("scorecards").delete().eq("id", id));

// ── Applications ─────────────────────────────────────────────────────────

/** An application as it's stored in the database */
function applicationRow(a: Application) {
  return {
    slug: a.slug,
    title: a.title?.trim() || null,
    blueprint_name: a.blueprintName,
    fields: withHomeCity(a.fields, isAllCities(a), state.tagLists.locations),
    program_id: idOf(tagMaps.program, a.tags.program),
    location_id: idOf(tagMaps.location, a.tags.location),
    semester_id: idOf(tagMaps.semester, a.tags.semester),
    pipeline: a.pipeline,
    published: a.published,
    opens_at: a.dates.opensAt,
    deadline: a.dates.deadline,
    deadline_time: null,      // always closes at the end of the deadline day
    interviews_from: a.dates.interviewsFrom || null,
    interviews_to: a.dates.interviewsTo || null,
    interviews_label: null,   // interview period comes from the from/to dates
    decision_by: a.dates.decisionBy || null,
    starts_at: firstDate(a.schedule) ?? null,
    schedule: a.schedule.map(d => ({
      title: d.title.trim(),
      from: d.from || undefined,
      to: d.to || undefined,
      when: d.when?.trim() || undefined,
      text: d.text?.trim() || undefined,
    })),
    spots: a.spots ?? null,
    fee: a.fee?.trim() || null,
    fee_includes: a.feeIncludes?.trim() || null,
    intro: a.intro,
    image_path: a.image || null,
    templates: a.templates,
    scorecards: a.scorecards,
  };
}

/** Free address for a new application, e.g. "aachen-aim-connect-ws26", then "…-2" */
function freeSlug(location: string, program: string, semester: string): string {
  const base = [location, program, semester].join("-");
  const taken = new Set(state.applications.map(a => a.slug));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

export interface NewApplication {
  blueprintId: string;
  tags: Tags;
  pipeline: Pipeline;
  title?: string;
  createdBy: string;
}

/** New application from a blueprint: open for 30 days, not published yet. Returns its id. */
export async function createApplication(input: NewApplication): Promise<string> {
  const bp = state.blueprints.find(b => b.id === input.blueprintId)!;
  const location = idOf(tagMaps.location, input.tags.location);
  const program = idOf(tagMaps.program, input.tags.program);
  const semester = idOf(tagMaps.semester, input.tags.semester);
  const opensAt = today();
  const in30Days = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const draft: Application = {
    id: "",
    slug: freeSlug(location, program, semester),
    title: input.title?.trim() || undefined,
    blueprintName: bp.name,
    fields: structuredClone(bp.fields),   // a copy, so later changes to the blueprint don't touch this round
    tags: { ...input.tags },
    pipeline: input.pipeline,
    published: false,
    dates: { opensAt, deadline: in30Days },
    schedule: defaultSchedule(program),
    intro: bp.description,
    templates: defaultTemplates(input.pipeline),
    scorecards: defaultScorecards(state.scorecards, input.pipeline),
    slots: [],
    createdAt: opensAt,
    createdBy: input.createdBy,
  };
  const { data: auth } = await supabase.auth.getUser();
  const row = check(await supabase.from("applications")
    .insert({ ...applicationRow(draft), blueprint_id: bp.id, created_by: auth.user?.id, created_by_city: input.createdBy })
    .select("id").single()) as { id: string };
  await reload();
  return row.id;
}

/** Saves everything except interview slots (those have their own actions). */
export const saveApplication = (app: Application) =>
  save(supabase.from("applications").update(applicationRow(app)).eq("id", app.id));

export const deleteApplication = (id: string) => save(supabase.from("applications").delete().eq("id", id));

/** A team-side application as the public apply page gets it (for the team's preview) */
export function asPublicApplication(app: Application, phase: PublicApplication["phase"]): PublicApplication {
  return {
    ...app, programId: idOf(tagMaps.program, app.tags.program), locationId: idOf(tagMaps.location, app.tags.location), phase,
  };
}

// ── Interview slots ──────────────────────────────────────────────────────

export const addSlots = (applicationId: string, slots: Omit<Slot, "id" | "interviewerIds">[]) =>
  save(supabase.from("interview_slots").insert(slots.map(s => ({
    application_id: applicationId,
    starts_at: new Date(s.start).toISOString(),
    duration_min: s.durationMin,
    location: s.location,
    capacity: s.capacity,
    mode: s.mode,
    meeting_link: s.meetingLink?.trim() || null,
  }))));

export function updateSlot(slotId: string, patch: Partial<Pick<Slot, "location" | "meetingLink" | "mode">>) {
  const row: Record<string, unknown> = {};
  if (patch.location !== undefined) row.location = patch.location;
  if (patch.mode !== undefined) row.mode = patch.mode;
  if ("meetingLink" in patch) row.meeting_link = patch.meetingLink?.trim() || null;
  return save(supabase.from("interview_slots").update(row).eq("id", slotId));
}

export const removeSlots = (slotIds: string[]) => save(supabase.from("interview_slots").delete().in("id", slotIds));

export const slotComplete = (s: Slot) => (s.mode === "online" ? !!s.meetingLink : s.location.trim().length > 0);

export const slotIsPast = (s: Slot) => s.start <= nowLocal();

/** How many applicants booked this slot */
const slotTaken = (app: Application, slotId: string): number =>
  state.submissions.filter(x => x.applicationId === app.id && x.slotId === slotId).length;

/** Why this application can't invite yet (same rule as the database), or null. */
export function inviteBlocker(app: Application): string | null {
  const now = nowLocal();
  const future = app.slots.filter(s => s.start > now);
  if (app.slots.length && !future.length) return friendlyError("slots_in_past");
  if (!future.some(s => slotTaken(app, s.id) < s.capacity)) return friendlyError("no_free_slots");
  if (future.some(s => !slotComplete(s))) return friendlyError("slots_incomplete");
  return null;
}

/** Re-sends the interview confirmation (time, place, meeting link). */
export async function sendInterviewDetails(subId: string): Promise<SendResult> {
  check(await supabase.rpc("send_interview_details", { p_submission_id: subId }));
  const mail = await sendQueuedEmails();
  await reload();
  return mail;
}

/** Adds one interviewer to several slots at once. Returns how many slots changed. */
export async function addInterviewerToSlots(slotIds: string[], memberId: string): Promise<number> {
  const slots = state.applications.flatMap(a => a.slots)
    .filter(s => slotIds.includes(s.id) && !s.interviewerIds.includes(memberId));
  for (const s of slots) {
    const interviewer_ids = [...s.interviewerIds, memberId];
    check(await supabase.from("interview_slots").update({ interviewer_ids }).eq("id", s.id));
  }
  await reload();
  return slots.length;
}

export const setInterviewers = (slotId: string, memberIds: string[]) =>
  save(supabase.from("interview_slots").update({ interviewer_ids: memberIds }).eq("id", slotId));

export const clearInterviewers = (slotIds: string[]) =>
  save(supabase.from("interview_slots").update({ interviewer_ids: [] }).in("id", slotIds));

// ── Email texts (preview only – sending happens in the database queue) ───

export const feedbackLink = (sub: Pick<Submission, "feedbackToken">, feedbackId: string): string =>
  areaUrl("apply", `/feedback?t=${sub.feedbackToken}&f=${feedbackId}`);

export const bookingLink = (sub: Pick<Submission, "bookingToken">): string =>
  areaUrl("apply", `/book?t=${sub.bookingToken}`);

const slotFmt = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit",
});

function interviewVars(app: Application, sub?: Submission): Record<string, string> {
  const slot = sub?.slotId ? app.slots.find(s => s.id === sub.slotId) : app.slots[0];
  if (!slot) {
    return {
      "{interview_time}": "Monday, 9 November, 18:00 (15 min)",
      "{interview_place}": "Online",
      "{meeting_link}": "https://zoom.us/j/…",
    };
  }
  return {
    "{interview_time}": `${slotFmt.format(new Date(slot.start))} (${slot.durationMin} min, German time)`,
    "{interview_place}": slot.location || "Online",
    "{meeting_link}": slot.meetingLink || "follows in a separate email",
  };
}

/** {interview_dates} and {book_by}, worked out like in send-emails */
function interviewDateVars(app: Application): Record<string, string> {
  const days = app.slots.map(s => s.start.slice(0, 10)).sort();
  const { interviewsFrom: from, interviewsTo: to } = app.dates;
  return {
    "{interview_dates}": dateRange(from, to) || dateRange(days[0], days[days.length - 1]) || "in the coming weeks",
    "{book_by}": bookByLabel(days[0] ?? from, today()),
  };
}

type Recipient = Pick<Person, "name"> & { firstName?: string };

/** Fills the placeholders of an email template for one person; without `sub` with example values. */
export function renderTemplate(text: string, app: Application, person: Recipient, sub?: Submission): string {
  const vars: Record<string, string> = {
    "{first_name}": firstName(person.name, person.firstName),
    "{full_name}": person.name,
    "{application}": appTitle(app),
    "{program}": app.tags.program,
    "{location}": isAllCities(app) ? "" : app.tags.location,
    "{semester}": app.tags.semester,
    "{deadline}": fmtDate(app.dates.deadline),
    "{start_date}": app.dates.startsAt ? fmtDate(app.dates.startsAt) : "soon (date to be announced)",
    ...interviewDateVars(app),
    "{booking_link}": sub ? bookingLink(sub) : areaUrl("apply", "/book?t=…"),
    "{feedback_link}": areaUrl("apply", "/feedback?t=…"),
    ...interviewVars(app, sub),
  };
  const out = text.replace(/\{[a-z_]+\}/g, m => vars[m] ?? m).replace(/\bby as soon as possible\b/g, "as soon as possible");
  // Joint rounds: the empty {location} leaves "OneAIM  team" behind (same as the email sender)
  return isAllCities(app) ? out.replace(/ {2,}/g, " ").replace(/ +$/gm, "") : out;
}

/** Fills {first_name} / {full_name} for one recipient of a group email. */
export const personalize = (text: string, p: Recipient): string =>
  text.replace(/\{first_name\}/g, firstName(p.name, p.firstName)).replace(/\{full_name\}/g, p.name);

// ── Decisions ────────────────────────────────────────────────────────────

export type Decision = "invite" | "accept" | "reject" | "reset" | "withdraw";

/** Validated in the database (decide()), which also queues the matching emails. Returns how many changed. */
const decideInDatabase = async (subIds: string[], decision: Decision, sendMail: boolean) =>
  check(await supabase.rpc("decide", { p_submission_ids: subIds, p_decision: decision, p_send_email: sendMail })) as number;

/** Accepted people join the network: sends their welcome email right away. */
const sendWelcomeEmails = () => supabase.functions.invoke("team-accounts", { body: { action: "network_queue" } });

/** `changed`: how many applicants. The rest is about their emails; empty if none was due. */
export interface DecideResult extends SendResult { changed: number }

/** Decides on applicants; the matching emails are sent right away. */
export async function decide(subIds: string[], decision: Decision, sendMail = true): Promise<DecideResult> {
  const changed = await decideInDatabase(subIds, decision, sendMail);
  const mailDue = sendMail && changed > 0 && decision !== "reset";
  const mail = mailDue ? await sendQueuedEmails() : {};
  if (decision === "accept") await sendWelcomeEmails();
  await reload();
  return { ...mail, changed };
}

/** Applicants and what is planned for them (null = nothing any more) */
export interface Plan { ids: string[]; decision: PlannedDecision | null }

/** Plans decisions without changing the status or sending anything (batch
 *  overview). Demo applicants are planned only in this browser. */
export async function planDecisions(plans: Plan[]): Promise<true> {
  let saved = false;
  try {
    for (const { ids, decision } of plans) {
      const real = ids.filter(id => !isDemoId(id));
      if (real.length) {
        check(await supabase.from("submissions").update({ planned_decision: decision }).in("id", real));
        saved = true;
      }
      planDemo(ids.filter(isDemoId), decision);
    }
  } finally {
    // Also when a later group failed: the earlier ones are saved
    if (saved) await reload();
  }
  return true;
}

export const planDecision = (ids: string[], decision: PlannedDecision | null) => planDecisions([{ ids, decision }]);

function planDemo(ids: string[], decision: PlannedDecision | null) {
  if (!ids.length) return;
  const planned = { plannedDecision: decision ?? undefined, plannedBy: decision ? "Demo" : undefined };
  state = { ...state, submissions: state.submissions.map(x => (ids.includes(x.id) ? { ...x, ...planned } : x)) };
  notify();
}

export interface BatchResult extends SendResult { applied: number }

/** Applies every planned decision of these applicants (grouped by decision); emails go out together. */
export async function applyPlannedDecisions(subs: Submission[], sendMail: boolean): Promise<BatchResult> {
  const groups: PlannedDecision[] = ["invite", "accept", "reject"];
  let applied = 0;
  for (const decision of groups) {
    const ids = subs.filter(x => x.plannedDecision === decision && !isDemoId(x.id)).map(x => x.id);
    if (ids.length) applied += await decideInDatabase(ids, decision, sendMail);
  }
  const mailDue = sendMail && applied > 0;
  const mail = mailDue ? await sendQueuedEmails() : {};
  if (mailDue && subs.some(x => x.plannedDecision === "accept")) await sendWelcomeEmails();
  await reload();
  return { ...mail, applied };
}

// ── Review: notes, reviewers, scorecards ─────────────────────────────────

/** The database adds who wrote it from the login. */
export async function addComment(subId: string, text: string) {
  if (!text.trim()) return;
  return save(supabase.from("submission_comments").insert({ submission_id: subId, body: text.trim() }));
}

/** Assigns team members to review the applicants (keeps existing assignments). */
export function assignReviewers(subIds: string[], memberIds: string[]) {
  const rows = subIds.flatMap(submission_id => memberIds.map(member_id => ({ submission_id, member_id })));
  return save(supabase.from("submission_reviewers")
    .upsert(rows, { onConflict: "submission_id,member_id", ignoreDuplicates: true }));
}

export const unassignReviewer = (subId: string, memberId: string) =>
  save(supabase.from("submission_reviewers").delete().eq("submission_id", subId).eq("member_id", memberId));

/** Your own scorecard for this applicant and stage (created or updated). */
export async function saveScoreSheet(
  subId: string, stage: ReviewStage, scores: Record<string, number>, note: string, acc: Account,
) {
  if (!acc.memberId) throw new Error(friendlyError("personal_account_needed"));
  const row = { submission_id: subId, member_id: acc.memberId, stage, scores, note: note.trim() || null };
  return save(supabase.from("submission_scores").upsert(row, { onConflict: "submission_id,member_id,stage" }));
}

export const deleteScoreSheet = (id: string) => save(supabase.from("submission_scores").delete().eq("id", id));

/** Weighted average of one sheet (1–5), or undefined if nothing is rated */
export function sheetScore(card: Scorecard | undefined, sheet: Pick<ScoreSheet, "scores">): number | undefined {
  const criteria = card?.criteria ?? Object.keys(sheet.scores).map(id => ({ id, weight: 1 }));
  let sum = 0, weights = 0;
  for (const c of criteria) {
    const score = sheet.scores[c.id];
    if (typeof score !== "number") continue;
    sum += score * (c.weight || 1);
    weights += c.weight || 1;
  }
  return weights ? sum / weights : undefined;
}

export interface ApplicantScore { screening?: number; interview?: number; overall?: number; sheets: number }

/** Average over all team members' sheets: per stage, and overall (interview counts when there is one) */
export function applicantScore(app: Application, sub: Submission): ApplicantScore {
  const average = (stage: ReviewStage) => {
    const scores = sub.scoreSheets.filter(x => x.stage === stage)
      .map(x => sheetScore(app.scorecards[stage], x))
      .filter(x => x !== undefined);
    return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : undefined;
  };
  const screening = average("screening"), interview = average("interview");
  return { screening, interview, overall: interview ?? screening, sheets: sub.scoreSheets.length };
}

// ── Participant feedback ─────────────────────────────────────────────────

/** A feedback form before it's saved the first time (send time as local date-time) */
type NewFeedback = Omit<FeedbackForm, "id" | "sentAt" | "createdAt">;

const feedbackRow = (f: NewFeedback) => ({
  application_id: f.applicationId,
  name: f.name.trim(),
  blueprint_name: f.blueprintName,
  intro: f.intro,
  fields: f.fields,
  subject: f.subject,
  body: f.body,
  send_at: f.sendAt ? new Date(f.sendAt).toISOString() : null,
});

/** New feedback of an application. Returns its id. */
export async function createFeedback(f: NewFeedback): Promise<string> {
  const row = check(await supabase.from("feedback_forms").insert(feedbackRow(f)).select("id").single()) as { id: string };
  await reload();
  return row.id;
}

export const saveFeedback = (f: FeedbackForm) =>
  save(supabase.from("feedback_forms").update(feedbackRow(f)).eq("id", f.id));

export const deleteFeedback = (id: string) => save(supabase.from("feedback_forms").delete().eq("id", id));

/** Sends the link right away to every accepted participant who hasn't got it yet. Returns how many. */
export async function sendFeedbackNow(feedbackId: string): Promise<number> {
  const count = check(await supabase.rpc("send_feedback_now", { p_feedback: feedbackId })) as number;
  await sendQueuedEmails();
  await reload();
  return count;
}

// ── Email settings (Settings → Email) ────────────────────────────────────

export interface EmailSettings {
  sender_name: string;
  sender_email: string;
  reply_to: string | null;
  test_mode: boolean;
  test_recipient: string | null;
  apply_base_url: string;
  daily_limit: number;
}

export async function loadEmailSettings(): Promise<EmailSettings> {
  const columns = "sender_name, sender_email, reply_to, test_mode, test_recipient, apply_base_url, daily_limit";
  return check(await supabase.from("email_settings").select(columns).single()) as EmailSettings;
}

export async function saveEmailSettings(s: EmailSettings) {
  check(await supabase.from("email_settings").update({
    ...s,
    reply_to: s.reply_to?.trim() || null,
    test_recipient: s.test_recipient?.trim() || null,
  }).eq("id", true));
}

/**
 * Links in emails (interview booking) must point to a public address.
 * If they still point to localhost and the team area runs on a real site
 * (e.g. the Netlify test site), switch them to this site's address.
 */
export async function fixEmailLinkBase(): Promise<string | null> {
  const here = window.location.origin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(here)) return null;   // local development
  const { data } = await supabase.from("email_settings").select("apply_base_url").maybeSingle();
  const current: string = data?.apply_base_url ?? "";
  if (!/localhost|127\.0\.0\.1/.test(current)) return null;
  const { error } = await supabase.from("email_settings").update({ apply_base_url: here }).eq("id", true);
  return error ? null : here;
}

// ── Emails page: mailbox and replies ─────────────────────────────────────

/** Runs the sender now (it also runs automatically). */
export async function sendQueuedNow(): Promise<SendResult> {
  const { data, error } = await supabase.functions.invoke("send-emails", { body: {} });
  if (error) throw new Error("Could not reach the email sender.");
  await reload();
  return data;
}

/** Reads new mail from the mailbox now (also runs every 2 minutes). */
export async function syncMailboxNow(): Promise<{ synced?: number; skipped?: string; error?: string; more?: boolean }> {
  const { data, error } = await supabase.functions.invoke("sync-mailbox", { body: {} });
  await reload();
  if (error && !data) throw new Error("Could not reach the mailbox sync.");
  return data ?? {};
}

export async function markRead(messageIds: string[]) {
  if (!messageIds.length) return;
  return save(supabase.from("mailbox_messages").update({ read_at: new Date().toISOString() }).in("id", messageIds));
}

export const markUnread = (messageId: string) =>
  save(supabase.from("mailbox_messages").update({ read_at: null }).eq("id", messageId));

/** Links an incoming email to an application of a person (or unlinks with null). */
export function linkMessage(messageId: string, submissionId: string | null) {
  const sub = submissionId ? state.submissions.find(x => x.id === submissionId) : undefined;
  return save(supabase.from("mailbox_messages").update({
    submission_id: submissionId,
    ...(sub ? { person_id: sub.personId } : {}),
    matched_by: submissionId ? "manual" : "sender",
  }).eq("id", messageId));
}

export interface ReplyInput {
  toEmail: string;
  toName: string;
  subject: string;
  body: string;
  personId?: string;
  submissionId?: string;
  applicationId?: string;
  /** Message we answer (its Message-ID) and the thread's references */
  inReplyTo?: string;
  references?: string[];
  /** Further recipients and Cc */
  moreTo?: string[];
  cc?: string[];
}

/** Sends a free-text email from the portal (same sender address, same thread). */
export async function sendReply(r: ReplyInput, by: string): Promise<SendResult> {
  const to = r.toEmail.trim();
  const moreTo = (r.moreTo ?? []).map(x => x.trim());
  const cc = (r.cc ?? []).map(x => x.trim());
  const invalid = [to, ...moreTo, ...cc].find(x => !EMAIL_RE.test(x));
  if (invalid === "") throw new Error("Please enter a recipient.");
  if (invalid) throw new Error(`“${invalid}” is not a valid email address.`);
  if (!r.subject.trim() || !r.body.trim()) throw new Error("Subject and message can't be empty.");
  check(await supabase.from("email_log").insert({
    template: "reply",
    to_email: to,
    to_name: r.toName.trim() || to,
    more_to: moreTo,
    cc_emails: cc,
    subject: r.subject.trim(),
    body: r.body,
    person_id: r.personId ?? null,
    submission_id: r.submissionId ?? null,
    application_id: r.applicationId ?? null,
    in_reply_to: r.inReplyTo ?? null,
    references_ids: r.references ?? [],
    queued_by: by,
  }));
  const mail = await sendQueuedEmails();
  await reload();
  return mail;
}

/** An email as it's shown in a preview, with its design (newsletter: dark header) */
export interface TestEmail {
  subject: string;
  body: string;
  layout?: "personal" | "newsletter";
  header?: { city?: string; kicker?: string; title?: string };
  location?: string;
}

/** "Send a test to me": this exact email (already filled in) in the email design, only to the
 *  signed-in team member's own address (send-emails checks the login). */
export const sendTestEmail = (mail: TestEmail) =>
  callFunction<{ to: string }>("send-emails", { action: "test", ...mail }, {
    messages: { not_allowed: "Only signed-in team members can send test emails." },
    fallback: code => `The test email could not be sent${code ? ` (${code})` : ""}.`,
  });

// ── CRM: people ──────────────────────────────────────────────────────────

/** Someone who gets a group email; `id` only for people with a profile */
export type GroupRecipient = Pick<Person, "email" | "name"> & { id?: string; unsubscribeUrl?: string };

/**
 * Group email from the CRM: one personal email per person, through the same
 * queue as all other emails (daily limit: the rest goes out the next days).
 */
export async function sendGroupEmail(
  people: GroupRecipient[], subject: string, body: string, by: string, city: string,
): Promise<{ queued: number }> {
  if (!subject.trim() || !body.trim()) throw new Error("Subject and message can't be empty.");
  const rows = people.map(p => {
    const title = personalize(subject.trim(), p);
    return {
      template: "reply", to_email: p.email, to_name: p.name, subject: title, body: personalize(body, p),
      // Sent like a newsletter: dark header, unsubscribe link (if they're on the city updates)
      layout: "newsletter", header: { city, kicker: "News", title },
      person_id: p.id ?? null, queued_by: by,
    };
  });
  for (let i = 0; i < rows.length; i += 500) check(await supabase.from("email_log").insert(rows.slice(i, i + 500)));
  await sendQueuedEmails();
  await reload();
  return { queued: rows.length };
}

/** Takes someone off the city updates (all cities), e.g. when they ask by email. */
export async function removeEventContact(email: string): Promise<true> {
  const person = check(await supabase.from("people").select("id").eq("email", email).maybeSingle()) as { id: string } | null;
  if (person) check(await supabase.from("city_subscriptions").delete().eq("person_id", person.id));
  await reload();
  return true;
}

/** Copies the details of an application to the person's profile */
export const takeOverSubmissionDetails = (submissionId: string) =>
  save(supabase.rpc("use_submission_details", { p_submission: submissionId }));

/** Corrects a person's name (team profile follows) */
export async function updatePersonName(personId: string, first: string, last: string) {
  if (!first.trim()) throw new Error("Please enter the first name.");
  return save(supabase.from("people").update({ first_name: first.trim(), last_name: last.trim() }).eq("id", personId));
}

export type PersonPatch = Partial<Pick<Person,
  "phone" | "linkedin" | "universities" | "studyPrograms" | "companies" | "researchGroups" | "publications" | "semester"
  | "degree">>;

/** Personal details live on the network profile (shared with applications). */
export function updatePersonDetails(personId: string, p: PersonPatch) {
  const row: Record<string, unknown> = {};
  if ("phone" in p) row.phone = p.phone?.trim() || null;
  if ("linkedin" in p) row.linkedin = p.linkedin?.trim() || null;
  if (p.universities) row.universities = p.universities;
  if (p.studyPrograms) row.study_programs = p.studyPrograms;
  if (p.companies) row.companies = p.companies;
  if (p.researchGroups) row.research_groups = p.researchGroups;
  if (p.publications) row.publications = p.publications;
  if ("semester" in p) row.semester = p.semester || null;
  if ("degree" in p) row.degree = p.degree || null;
  return save(supabase.from("people").update(row).eq("id", personId));
}

/** Deletes a network login nobody uses any more; the profile is gone already, so a failure is not shown. */
const removeLogin = (userId: string) =>
  supabase.functions.invoke("team-accounts", { body: { action: "delete_login", user_id: userId } });

/** Two profiles of the same person (different emails) become one; `keep` keeps name and email */
export async function mergePeople(keep: string, drop: string): Promise<true> {
  // An unused network login of the removed profile (invited, password never set) is deleted
  const login = check(await supabase.rpc("merge_people", { p_keep: keep, p_drop: drop })) as string | null;
  if (login) await removeLogin(login);
  await reload();
  return true;
}

/** Deletes a person completely: applications, sign-ups, files and network login */
export async function deletePerson(personId: string): Promise<true> {
  const files = (check(await supabase.rpc("person_files", { p_person: personId })) ?? []) as string[];
  const login = check(await supabase.rpc("delete_person", { p_person: personId })) as string | null;
  for (const f of files) await removeFile(f, FILES_BUCKET);
  if (login) await removeLogin(login);
  await reload();
  return true;
}

// ── Lists: universities, study programs, companies (Settings) ────────────

export function formOptionsFromState(s: State): FormOptions {
  return {
    universities: s.universities.map(u => ({ name: u.name, country: u.country, aliases: u.aliases })),
    studyPrograms: s.studyPrograms.map(p => ({ name: p.name, category: p.category })),
    companies: s.companies.map(c => ({ name: c.name, category: c.category, aliases: c.aliases })),
  };
}

export async function addUniversity(name: string, city?: string, country?: string) {
  if (!name.trim()) return;
  const row = { name: name.trim(), city: city?.trim() || null, country: country?.trim() || null };
  return save(supabase.from("universities").insert(row), loadAll);
}

export async function addStudyProgram(name: string, category: string) {
  if (!name.trim()) return;
  return save(supabase.from("study_programs").insert({ name: name.trim(), category: category.trim() || "Other" }), loadAll);
}

export async function addCompany(name: string, category: string) {
  if (!name.trim()) return;
  return save(supabase.from("companies").insert({ name: name.trim(), category: category.trim() || "Other" }), loadAll);
}

export type ListKind = "university" | "studyProgram" | "company";
const LIST_TABLE: Record<ListKind, string> = {
  university: "universities", studyProgram: "study_programs", company: "companies",
};

export const removeListEntry = (kind: ListKind, id: string) =>
  save(supabase.from(LIST_TABLE[kind]).delete().eq("id", id), loadAll);

/** "Deny": removes a value entered via "Other" from every profile that has it. Returns how many. */
export async function removeProfileValue(kind: ListKind, value: string): Promise<number> {
  const count = check(await supabase.rpc("remove_profile_value", { p_kind: kind, p_value: value })) as number;
  await loadAll();
  return count;
}

/** Replaces a value entered via "Other" with a list entry for everyone who entered it. Returns how many. */
export async function mergeProfileValue(kind: ListKind, from: string, to: string): Promise<number> {
  const count = check(await supabase.rpc("merge_profile_value", { p_kind: kind, p_from: from, p_to: to })) as number;
  await loadAll();
  return count;
}

// ── Team ─────────────────────────────────────────────────────────────────

/** Actions with logins and invitations run in the edge function team-accounts. */
async function teamCall<T>(body: object): Promise<T> {
  const answer = await callFunction<T>("team-accounts", body);
  await reload();
  return answer;
}

/** The action worked, but its email couldn't be sent */
interface MailResult { mailError?: string }

export interface InviteInput {
  firstName: string;
  lastName: string;
  email: string;
  city: string;
  role: TeamMember["role"];
  departmentId?: string;
  position?: string;
}

/** Creates the login + team profile and emails the invitation. */
export function inviteMember(i: InviteInput) {
  const first = i.firstName.trim(), last = i.lastName.trim();
  return teamCall<{ id: string } & MailResult>({
    action: "invite",
    first_name: first,
    last_name: last,
    name: `${first} ${last}`,
    email: i.email.trim().toLowerCase(),
    location_id: idOf(tagMaps.location, i.city),
    role: i.role,
    department_id: i.departmentId || null,
    position: i.position?.trim() || null,
  });
}

/** Gives a profile without login (e.g. imported from the website) its email and sends the invitation. */
export const activateMember = (memberId: string, email: string) =>
  teamCall<MailResult>({ action: "activate", member_id: memberId, email: email.trim().toLowerCase() });

export const resendInvite = (memberId: string) => teamCall({ action: "resend", member_id: memberId });

/** Sends the yearly "still active?" email right away. */
export const checkinNow = (memberId: string) => teamCall({ action: "checkin_now", member_id: memberId });

/** Changes a person's email right away: login, network profile and team profile. */
export const changePersonEmail = (personId: string, email: string) =>
  teamCall<MailResult>({ action: "change_email", person_id: personId, email: email.trim().toLowerCase() });

/** Login for the network site + welcome email ("you're part of the OneAIM network"). */
export const inviteToNetworkSite = (personId: string) => teamCall({ action: "network_invite", person_id: personId });

export type MemberPatch = Partial<Pick<TeamMember,
  "firstName" | "lastName" | "city" | "role" | "departmentId" | "position" | "photo" | "memberSince" | "about" | "linkedin"
  | "onWebsite">>;

export function updateMember(id: string, p: MemberPatch) {
  const row: Record<string, unknown> = {};
  if (p.firstName !== undefined || p.lastName !== undefined) {
    row.first_name = p.firstName?.trim() ?? "";
    row.last_name = p.lastName?.trim() ?? "";
  }
  if (p.city !== undefined) row.location_id = idOf(tagMaps.location, p.city);
  if (p.role !== undefined) row.role = p.role;
  if ("departmentId" in p) row.department_id = p.departmentId || null;
  if ("position" in p) row.position = p.position?.trim() || null;
  if ("photo" in p) row.photo_url = p.photo || null;
  if ("memberSince" in p) row.member_since = p.memberSince || null;
  if ("about" in p) row.about = p.about?.trim() || null;
  if ("linkedin" in p) row.linkedin = p.linkedin?.trim() || null;
  if (p.onWebsite !== undefined) row.on_website = p.onWebsite;
  return save(supabase.from("team_members").update(row).eq("id", id));
}

/** Alumni leave the organigram and lose portal access; history and profile stay. */
export const setMemberStatus = (id: string, status: TeamMember["status"]) =>
  save(supabase.from("team_members").update({ status }).eq("id", id));

/** Adds a position to a member's history, or changes one (with id). */
export function saveRoleEntry(memberId: string, e: Omit<RoleEntry, "id"> & { id?: string }) {
  const row = {
    member_id: memberId,
    location_id: idOf(tagMaps.location, e.city),
    role: e.role,
    department_id: e.departmentId || null,
    department: e.department?.trim() || null,
    position: e.position?.trim() || null,
    started_on: e.from,
    ended_on: e.to || null,
  };
  const table = supabase.from("team_member_roles");
  return save(e.id ? table.update(row).eq("id", e.id) : table.insert(row));
}

export const removeRoleEntry = (id: string) => save(supabase.from("team_member_roles").delete().eq("id", id));

export function addDepartment(city: string, name: string) {
  const order = Math.max(0, ...state.departments.filter(d => d.city === city).map(d => d.order)) + 1;
  return save(supabase.from("team_departments")
    .insert({ location_id: idOf(tagMaps.location, city), name: name.trim(), sort_order: order }));
}

export const renameDepartment = (id: string, name: string) =>
  save(supabase.from("team_departments").update({ name: name.trim() }).eq("id", id));

/** Members of the department stay in the team, without a department. */
export const removeDepartment = (id: string) => save(supabase.from("team_departments").delete().eq("id", id));

// ── Network board ────────────────────────────────────────────────────────

const postRow = (d: PostDraft) => ({
  kind: d.kind,
  title: d.title.trim(),
  organization: d.organization?.trim() || null,
  location: d.location?.trim() || null,
  date_on: d.date || null,
  link: d.link?.trim() || null,
  body: d.body.trim(),
});

/** Team post: published right away. */
export function createPost(d: PostDraft, acc: Account) {
  const by = acc.legacy ? `OneAIM ${acc.city}` : acc.name;
  return save(supabase.from("network_posts").insert({
    ...postRow(d),
    status: "published",
    author_name: by,
    author_is_team: true,
    author_person_id: state.team.find(m => m.id === acc.memberId)?.personId ?? null,
    reviewed_by: by,
    reviewed_at: new Date().toISOString(),
  }));
}

export const updatePost = (id: string, d: PostDraft) =>
  save(supabase.from("network_posts").update(postRow(d)).eq("id", id));

/** Approve (publish) or decline a member's post; also used to take a post down. */
export const reviewPost = (id: string, status: "published" | "rejected" | "pending", acc: Account, note?: string) =>
  save(supabase.from("network_posts").update({
    status, review_note: note?.trim() || null, reviewed_by: actorLabel(acc), reviewed_at: new Date().toISOString(),
  }).eq("id", id));

export const deletePost = (id: string) => save(supabase.from("network_posts").delete().eq("id", id));
