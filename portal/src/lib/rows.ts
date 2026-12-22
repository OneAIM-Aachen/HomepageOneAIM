// Database rows → the types the UI uses (lib/types.ts), one function per table.
// Used by loadAll() in store.ts. The rows come untyped from Supabase; their
// columns are described in supabase/migrations.
import type {
  Application, Blueprint, Comment, Department, EventContact, FeedbackForm, FeedbackResponse, InboxMessage, ListCompany,
  ListUniversity, MailboxStatus, Person, RoleEntry, ScoreSheet, Scorecard, SentEmail, Slot, State, Submission, TeamMember,
} from "./types";
import { defaultTemplates } from "./fields";

// ── Tags ─────────────────────────────────────────────────────────────────

/** Database id → label, e.g. "aim-connect" → "AIM Connect" */
export interface TagMaps {
  program: Map<string, string>;
  location: Map<string, string>;
  semester: Map<string, string>;
}

export const label = (tags: Map<string, string>, id: string): string => tags.get(id) ?? id;
export const idOf = (tags: Map<string, string>, name: string): string => [...tags].find(([, v]) => v === name)?.[0] ?? name;

// ── Helpers ──────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
/** Timestamp of the database → "YYYY-MM-DDTHH:mm" in local time (slots, send times) */
export function toLocal(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── Applications and applicants ──────────────────────────────────────────

export const mapSlot = (r: any): Slot => ({
  id: r.id,
  start: toLocal(r.starts_at),
  durationMin: r.duration_min,
  location: r.location,
  capacity: r.capacity,
  mode: r.mode,
  meetingLink: r.meeting_link ?? undefined,
  interviewerIds: r.interviewer_ids ?? [],
});

export function mapApplication(r: any, slots: Slot[], tags: TagMaps): Application {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title ?? undefined,
    blueprintName: r.blueprint_name,
    fields: r.fields ?? [],
    tags: {
      semester: label(tags.semester, r.semester_id),
      program: label(tags.program, r.program_id),
      location: label(tags.location, r.location_id),
    },
    pipeline: r.pipeline,
    published: r.published,
    announcedAt: r.announced_at ?? undefined,
    dates: {
      opensAt: r.opens_at,
      deadline: r.deadline,
      interviewsFrom: r.interviews_from ?? undefined,
      interviewsTo: r.interviews_to ?? undefined,
      decisionBy: r.decision_by ?? undefined,
      startsAt: r.starts_at ?? undefined,
    },
    schedule: r.schedule ?? [],
    spots: r.spots ?? undefined,
    fee: r.fee ?? undefined,
    feeIncludes: r.fee_includes ?? undefined,
    intro: r.intro ?? "",
    image: r.image_path ?? undefined,
    // Imported rounds have no templates yet → defaults
    templates: { ...defaultTemplates(r.pipeline), ...(r.templates ?? {}) },
    scorecards: r.scorecards ?? {},
    slots,
    createdAt: r.created_at,
    createdBy: r.created_by_city ?? "",
  };
}

const mapScoreSheet = (r: any): ScoreSheet => ({
  id: r.id,
  memberId: r.member_id,
  stage: r.stage,
  scores: r.scores ?? {},
  note: r.note ?? undefined,
  updatedAt: r.updated_at,
});

const mapComment = (r: any): Comment => ({
  author: r.author_city,
  text: r.body,
  at: r.created_at,
  stage: r.stage ?? undefined,
  memberId: r.author_member_id ?? undefined,
});

/** `more`: the rows of the other tables that belong to this applicant */
export function mapSubmission(
  r: any, more: { comments?: any[]; history?: any[]; reviewers?: any[]; scores?: any[] },
): Submission {
  return {
    id: r.id,
    applicationId: r.application_id,
    personId: r.person_id,
    answers: r.answers ?? {},
    status: r.status,
    score: r.score ?? undefined,
    bookingToken: r.booking_token,
    feedbackToken: r.feedback_token,
    profilePendingAt: r.profile_pending_at ?? undefined,
    slotId: r.slot_id ?? undefined,
    submittedAt: r.submitted_at,
    comments: (more.comments ?? []).map(mapComment),
    plannedDecision: r.planned_decision ?? undefined,
    plannedBy: r.planned_by ?? undefined,
    reviewerIds: (more.reviewers ?? []).map(x => x.member_id),
    scoreSheets: (more.scores ?? []).map(mapScoreSheet),
    history: (more.history ?? []).map(h => ({ status: h.status, at: h.changed_at, by: h.changed_by })),
  };
}

export const mapFeedbackForm = (r: any): FeedbackForm => ({
  id: r.id,
  applicationId: r.application_id,
  name: r.name,
  blueprintName: r.blueprint_name,
  intro: r.intro ?? "",
  fields: r.fields ?? [],
  subject: r.subject ?? "",
  body: r.body ?? "",
  sendAt: r.send_at ? toLocal(r.send_at) : undefined,
  sentAt: r.sent_at ?? undefined,
  createdAt: r.created_at,
});

export const mapFeedbackResponse = (r: any): FeedbackResponse => ({
  id: r.id, feedbackId: r.feedback_id, submissionId: r.submission_id, answers: r.answers ?? {}, submittedAt: r.submitted_at,
});

export const mapBlueprint = (r: any): Blueprint => ({
  id: r.id,
  kind: r.kind ?? "application",
  name: r.name,
  description: r.description,
  fields: r.fields ?? [],
  updatedAt: r.updated_at,
});

export const mapScorecard = (r: any): Scorecard => ({
  id: r.id, name: r.name, description: r.description, criteria: r.criteria ?? [],
});

// ── People ───────────────────────────────────────────────────────────────

export const mapPerson = (r: any): Person => ({
  id: r.id,
  email: r.email ?? "",
  name: r.name,
  firstName: r.first_name ?? "",
  lastName: r.last_name ?? "",
  phone: r.phone ?? undefined,
  linkedin: r.linkedin ?? undefined,
  universities: r.universities ?? [],
  studyPrograms: r.study_programs ?? [],
  companies: r.companies ?? [],
  researchGroups: r.research_groups ?? [],
  publications: r.publications ?? [],
  semester: r.semester ?? undefined,
  degree: r.degree ?? undefined,
  cv: r.cv ?? undefined,
  firstSeen: r.first_seen_at,
  noGroupEmails: r.no_group_emails,
});

/** Logins of the network site by person id. `statusRows`: who has set a password. */
export function mapNetworkAccounts(rows: any[], statusRows: any[]): State["networkAccounts"] {
  const active = new Set(statusRows.filter(s => s.active).map(s => s.person_id));
  return Object.fromEntries(rows.map(r => [
    r.person_id, { invitedAt: r.invited_at ?? undefined, active: active.has(r.person_id) },
  ]));
}

/** The database returns one row per city; here it's one contact per email with all their cities. */
export function mapEventContacts(rows: any[]): EventContact[] {
  const byEmail = new Map<string, EventContact>();
  for (const r of rows) {
    const contact: EventContact = byEmail.get(r.email) ?? {
      email: r.email, name: r.name, cities: [], anyCity: false, events: [],
      since: r.confirmed_at, unsubscribeUrl: r.unsubscribe_url,
    };
    if (r.location) contact.cities.push(r.location);
    else contact.anyCity = true;
    contact.events = [...new Set([...contact.events, ...r.events])];
    byEmail.set(r.email, contact);
  }
  return [...byEmail.values()];
}

/** Sign-ups whose event was deleted are left out. */
export const mapEventSignups = (rows: any[]): State["eventSignups"] =>
  rows.filter(r => r.website_events)
    .map(r => ({ personId: r.person_id, title: r.website_events.title, date: r.website_events.date }));

// ── Team ─────────────────────────────────────────────────────────────────

export const mapDepartment = (r: any, tags: TagMaps): Department => ({
  id: r.id, city: label(tags.location, r.location_id), name: r.name, order: r.sort_order,
});

export const mapRoleEntry = (r: any, tags: TagMaps): RoleEntry => ({
  id: r.id,
  city: label(tags.location, r.location_id),
  role: r.role,
  departmentId: r.department_id ?? undefined,
  department: r.department ?? undefined,
  position: r.position ?? undefined,
  from: r.started_on,
  to: r.ended_on ?? undefined,
});

/** `login`: password set and last sign-in, from the login system */
export const mapMember = (r: any, login: any, history: RoleEntry[], tags: TagMaps): TeamMember => ({
  id: r.id,
  personId: r.person_id ?? undefined,
  email: r.email ?? undefined,
  linkedin: r.linkedin ?? undefined,
  name: r.name,
  firstName: r.first_name ?? "",
  lastName: r.last_name ?? "",
  city: label(tags.location, r.location_id),
  role: r.role,
  departmentId: r.department_id ?? undefined,
  position: r.position ?? undefined,
  photo: r.photo_url ?? undefined,
  memberSince: r.member_since ?? undefined,
  about: r.about ?? undefined,
  invitedAt: r.invited_at ?? undefined,
  active: !!login?.has_password,
  lastSignInAt: login?.last_sign_in_at ?? undefined,
  onWebsite: r.on_website,
  status: r.status,
  alumniSince: r.alumni_since ?? undefined,
  nextCheckAt: r.next_check_at ?? undefined,
  checkSentAt: r.check_sent_at ?? undefined,
  checkRemindedAt: r.check_reminded_at ?? undefined,
  lastConfirmedAt: r.last_confirmed_at ?? undefined,
  history,
});

// ── Emails ───────────────────────────────────────────────────────────────

export const mapSentEmail = (r: any): SentEmail => ({
  id: r.id,
  to: r.to_email,
  toName: r.to_name,
  subject: r.subject ?? "",
  body: r.body ?? "",
  type: r.template,
  status: r.status,
  error: r.error ?? undefined,
  queuedBy: r.queued_by,
  applicationId: r.application_id ?? undefined,
  submissionId: r.submission_id ?? undefined,
  feedbackId: r.feedback_id ?? undefined,
  at: r.created_at,
  personId: r.person_id ?? undefined,
  messageId: r.provider_message_id ?? undefined,
  references: [...(r.references_ids ?? []), ...(r.in_reply_to ? [r.in_reply_to] : [])],
  moreTo: r.more_to ?? [],
  cc: r.cc_emails ?? [],
});

export const mapInboxMessage = (r: any): InboxMessage => ({
  id: r.id,
  messageId: r.message_id ?? undefined,
  references: r.references_ids ?? [],
  fromEmail: r.from_email ?? undefined,
  fromName: r.from_name ?? undefined,
  to: r.to_text ?? undefined,
  cc: r.cc_text ?? undefined,
  subject: r.subject,
  body: r.body_text,
  attachments: r.attachments ?? [],
  receivedAt: r.received_at,
  personId: r.person_id ?? undefined,
  submissionId: r.submission_id ?? undefined,
  matchedBy: r.matched_by ?? undefined,
  readAt: r.read_at ?? undefined,
});

/** Mail that only concerns the old city address aachen@one-aim.org (read by the same mailbox): not shown under Emails */
export function isCityMail(r: any): boolean {
  const recipients = `${r.to_text ?? ""} ${r.cc_text ?? ""}`;
  if (/applications@one-aim\.org/i.test(recipients)) return false;
  return /\baachen@one-aim\.org\b/i.test(`${r.from_email ?? ""} ${recipients}`);
}

export const mapMailbox = (r: any): MailboxStatus | null =>
  r ? { lastSyncAt: r.last_sync_at ?? undefined, lastError: r.last_error ?? undefined } : null;

// ── Lists (Settings) ─────────────────────────────────────────────────────

export const mapUniversity = (r: any): ListUniversity => ({
  id: r.id, name: r.name, city: r.city ?? undefined, country: r.country ?? undefined, aliases: r.aliases ?? [],
});

export const mapCompany = (r: any): ListCompany => ({
  id: r.id, name: r.name, category: r.category, aliases: r.aliases ?? [],
});
