// portal/src/lib/types.ts
//
// Data model of the team portal as the UI sees it. store.ts maps it onto
// the Supabase tables (supabase/migrations). Tags are handled as display
// labels here ("AIM Connect", "WS 26/27"); the store converts them to the
// database ids ("aim-connect", "ws26").

export type Pipeline = "instant" | "screening" | "interview";

export type SubmissionStatus =
  | "new"        // submitted, waiting for screening
  | "invited"    // invited to interview (pipeline "interview" only)
  | "accepted"
  | "rejected"
  | "confirmed"  // pipeline "instant": confirmed right away
  | "withdrawn"; // accepted, but could not attend (spot freed, not counted as participant)

export type FieldKind =
  // Profile fields: map onto the person in the network database
  | "firstName" | "lastName" | "name" | "email" | "phone" | "linkedin" | "university"
  | "studyProgram" | "company" | "researchGroup" | "publications" | "semester" | "degree" | "cv"
  // Custom questions
  | "shortText" | "longText" | "single" | "multi" | "dropdown"
  | "file" | "url" | "number" | "date" | "yesno";

export interface Field {
  id: string;
  kind: FieldKind;
  label: string;
  help?: string;
  required: boolean;
  /** single / multi / dropdown */
  options?: string[];
  /** longText */
  maxWords?: number;
}

export interface Blueprint {
  id: string;
  /** Application form, or feedback form for participants */
  kind: "application" | "feedback";
  name: string;
  description: string;
  fields: Field[];
  updatedAt: string;
}

export interface Slot {
  id: string;
  /** ISO local date-time, e.g. "2026-11-12T17:00" */
  start: string;
  durationMin: number;
  location: string;
  capacity: number;
  /** online → needs meetingLink; in_person → needs location */
  mode: "online" | "in_person";
  /** Zoom/Teams/Meet link – only sent by email after booking, never shown on the booking page */
  meetingLink?: string;
  /** Team members who lead the interview */
  interviewerIds: string[];
}

export type TemplateKey = "confirmation" | "invite" | "interview_booked" | "rejection" | "acceptance" | "feedback";
/** Email kinds in the log: templates plus free-text team replies */
export type MailKind = TemplateKey | "reply" | "event_signup" | "round_alert" | "account";

export interface EmailTemplate {
  subject: string;
  body: string;
}

export interface Tags {
  semester: string;
  program: string;
  location: string;
}

/** A date of the program (kickoff, visits …). Without `from` and `when` it shows as TBA. */
export interface ProgramDate {
  title: string;
  /** YYYY-MM-DD; `to` only for several days */
  from?: string;
  to?: string;
  /** Time or rough date, e.g. "Tuesdays, 17:00" or "mid-April" */
  when?: string;
  text?: string;
}

export interface Application {
  id: string;
  /** Public key, e.g. "aachen-aim-connect-ws26" */
  slug: string;
  /** Optional custom title; otherwise "<Program> <Location> – <Semester>" */
  title?: string;
  blueprintName: string;
  fields: Field[];
  tags: Tags;
  pipeline: Pipeline;
  published: boolean;
  /** When the city's "Keep me posted" list got the "applications are open" email (read-only) */
  announcedAt?: string;
  dates: {
    opensAt: string;
    deadline: string;
    interviewsFrom?: string;
    interviewsTo?: string;
    decisionBy?: string;
    /** Earliest date in `schedule` (set when saving) */
    startsAt?: string;
  };
  schedule: ProgramDate[];
  spots?: number;
  fee?: string;
  /** What the fee includes, one item per line (fee card on the city page) */
  feeIncludes?: string;
  intro: string;
  image?: string;
  templates: Record<TemplateKey, EmailTemplate>;
  slots: Slot[];
  /** Rating forms per stage (copies of scorecard templates) */
  scorecards: Partial<Record<ReviewStage, Scorecard>>;
  createdAt: string;
  createdBy: string;
}

/** A feedback round of an application: its own form (copy of a feedback blueprint), email and send time */
export interface FeedbackForm {
  id: string;
  applicationId: string;
  name: string;
  blueprintName: string;
  intro: string;
  fields: Field[];
  subject: string;
  body: string;
  /** When the link goes out, local date-time "YYYY-MM-DDTHH:mm"; empty = not scheduled (send by hand) */
  sendAt?: string;
  /** First sending (ISO) */
  sentAt?: string;
  createdAt: string;
}

/** One participant's answers to a feedback form */
export interface FeedbackResponse {
  id: string;
  feedbackId: string;
  submissionId: string;
  answers: Record<string, Answer>;
  submittedAt: string;
}

export interface FileRef {
  fileName: string;
  size: number;
  /** Storage path in bucket "application-files" */
  path?: string;
}
/** What someone filled in for a field; which type it is depends on the field's kind */
export type Answer =
  string | string[] | boolean | FileRef | CompanyEntry[] | ResearchGroupEntry[] | Publication[] | undefined;

export interface Comment {
  author: string; text: string; at: string;
  /** Applicant's status when the note was written */
  stage?: SubmissionStatus;
  memberId?: string;
}

export interface Submission {
  id: string;
  applicationId: string;
  personId: string;
  answers: Record<string, Answer>;
  status: SubmissionStatus;
  score?: number;
  bookingToken: string;
  /** Secret for the personal feedback link */
  feedbackToken: string;
  /** Applied with the email of an existing profile: the details are not on the
   *  profile yet (until confirmed or taken over) */
  profilePendingAt?: string;
  slotId?: string;
  comments: Comment[];
  history: { status: SubmissionStatus; at: string; by: string }[];
  submittedAt: string;
  /** Team members assigned to review (team_members.id) */
  reviewerIds: string[];
  /** Decision planned in the batch overview, not applied/sent yet */
  plannedDecision?: PlannedDecision;
  plannedBy?: string;
  /** Filled-in scorecards (one per member and stage) */
  scoreSheets: ScoreSheet[];
}

export type ReviewStage = "screening" | "interview";
export type PlannedDecision = "invite" | "accept" | "reject";

export interface ScoreSheet {
  id: string;
  memberId: string;
  stage: ReviewStage;
  /** criterion id → 1..5 */
  scores: Record<string, number>;
  note?: string;
  updatedAt: string;
}

export interface Criterion { id: string; label: string; help?: string; weight: number }

/** Rating form: template (Blueprints → Scorecards) or an application's copy */
export interface Scorecard { id?: string; name: string; description?: string; criteria: Criterion[] }

export interface Person {
  id: string;
  /** "" for team members whose email isn't known yet */
  email: string;
  /** Full name, always "first last" */
  name: string;
  firstName: string;
  lastName: string;
  phone?: string;
  linkedin?: string;
  /** University affiliations (degree, exchange, research stays, theses …) */
  universities: string[];
  studyPrograms: string[];
  /** Internships, working student jobs, work experience */
  companies: CompanyEntry[];
  /** Research groups (HiWi, thesis, PhD …) */
  researchGroups: ResearchGroupEntry[];
  publications: Publication[];
  semester?: string;
  degree?: string;
  /** Latest CV upload (older CVs stay with their submission) */
  cv?: FileRef & { submissionId: string; uploadedAt: string };
  firstSeen: string;
  /** Unsubscribed: group emails leave them out */
  noGroupEmails?: boolean;
}

/** Event sign-up with "Keep me posted" ticked and confirmed (one per email, all cities together) */
export interface EventContact {
  email: string;
  name: string;
  /** Cities they want to hear from; empty = signed up for an event for all cities */
  cities: string[];
  anyCity: boolean;
  events: string[];
  since: string;
  unsubscribeUrl: string;
}

/** The signed-in team member (or, until personal accounts are set up, an old city login) */
export interface Account {
  id: string;
  /** team_members.id; missing for an old city login */
  memberId?: string;
  name: string;
  city: string;
  email: string;
  /** Old shared city login, only used to invite the first members */
  legacy?: boolean;
}

export type TeamRole = "president" | "co_president" | "lead" | "member";

export interface Department {
  id: string;
  city: string;
  name: string;
  order: number;
}

export interface TeamMember {
  id: string;
  /** Network profile (universities, study programs, phone, LinkedIn, applications); set once there's an email */
  personId?: string;
  /** Missing for profiles without a login yet (e.g. imported from the website) */
  email?: string;
  /** Only used while there's no network profile (then LinkedIn lives there) */
  linkedin?: string;
  name: string;
  firstName: string;
  lastName: string;
  city: string;
  role: TeamRole;
  departmentId?: string;
  position?: string;
  photo?: string;
  memberSince?: string;
  about?: string;
  invitedAt?: string;
  /** Has set a password (invitation accepted) */
  active: boolean;
  lastSignInAt?: string;
  /** Alumni have left the team: not in the organigram, no portal access */
  status: "active" | "alumni";
  alumniSince?: string;
  /** Shown on one-aim.org (team page and city page) */
  onWebsite: boolean;
  /** Yearly "still active?" check */
  nextCheckAt?: string;
  checkSentAt?: string;
  checkRemindedAt?: string;
  lastConfirmedAt?: string;
  /** Positions over time, oldest first */
  history: RoleEntry[];
}

/** One position a member held, from – to (to empty = current) */
export interface RoleEntry {
  id: string;
  city: string;
  role: TeamRole;
  departmentId?: string;
  department?: string;
  position?: string;
  from: string;
  to?: string;
}

export interface SentEmail {
  id: string;
  to: string;
  toName: string;
  /** Filled by the sending function; empty while queued */
  subject: string;
  body: string;
  type: MailKind;
  status: "queued" | "sent" | "failed";
  personId?: string;
  /** Provider Message-ID once sent (for threading) */
  messageId?: string;
  /** Replies: the Message-IDs of the exchange they answer (In-Reply-To + References) */
  references?: string[];
  /** Further recipients and Cc (Reply all / Forward) */
  moreTo?: string[];
  cc?: string[];
  /** Last error, or "test mode: sent to …" */
  error?: string;
  queuedBy: string;
  applicationId?: string;
  submissionId?: string;
  /** Feedback emails: which feedback */
  feedbackId?: string;
  at: string;
}

/** Incoming email from the sender account's mailbox */
export interface InboxMessage {
  id: string;
  messageId?: string;
  references: string[];
  fromEmail?: string;
  fromName?: string;
  to?: string;
  cc?: string;
  subject: string;
  body: string;
  attachments: { fileName: string; size: number; mimeType?: string }[];
  receivedAt: string;
  personId?: string;
  submissionId?: string;
  matchedBy?: "thread" | "sender" | "manual";
  readAt?: string;
}

export interface MailboxStatus {
  lastSyncAt?: string;
  lastError?: string;
}

export interface ListUniversity { id: string; name: string; city?: string; country?: string; aliases: string[] }
export interface ListStudyProgram { id: string; name: string; category: string }
export interface ListCompany { id: string; name: string; category: string; aliases: string[] }

/** One company affiliation: company (from the list), position, start / end month ("YYYY-MM"; no end = until today) */
export interface CompanyEntry { company: string; position: string; from: string; to?: string }

/** One research group affiliation: university (from the list), group and professor (free text), role,
 *  start / end month ("YYYY-MM"; no end = until today). Older entries may have no university. */
export interface ResearchGroupEntry {
  university?: string; group: string; professor?: string; role: string; from: string; to?: string;
}

/** One publication: title, year, link (DOI or URL, optional) */
export interface Publication { title: string; year: number | string; url?: string }

/** Options for the profile fields of every form */
export interface FormOptions {
  universities: { name: string; country?: string; aliases?: string[] }[];
  studyPrograms: { name: string; category: string }[];
  companies: { name: string; category: string; aliases?: string[] }[];
}

export interface TagLists {
  semesters: string[];
  programs: string[];
  locations: string[];
}

export interface State {
  team: TeamMember[];
  scorecards: Scorecard[];
  /** Network board (all statuses) */
  posts: import("../components/network/Board").Post[];
  /** Logins for the network site, by person id */
  networkAccounts: Record<string, { invitedAt?: string; active?: boolean }>;
  departments: Department[];
  tagLists: TagLists;
  blueprints: Blueprint[];
  applications: Application[];
  submissions: Submission[];
  feedbacks: FeedbackForm[];
  feedbackResponses: FeedbackResponse[];
  people: Person[];
  eventContacts: EventContact[];
  /** Event sign-ups on our website, kept as history */
  eventSignups: { personId: string; title: string; date: string }[];
  outbox: SentEmail[];
  inbox: InboxMessage[];
  universities: ListUniversity[];
  studyPrograms: ListStudyProgram[];
  companies: ListCompany[];
  mailbox: MailboxStatus | null;
}

export const EMPTY_STATE: State = {
  team: [], scorecards: [], posts: [], networkAccounts: {}, departments: [],
  tagLists: { semesters: [], programs: [], locations: [] },
  blueprints: [], applications: [], submissions: [], feedbacks: [], feedbackResponses: [],
  people: [], eventContacts: [], eventSignups: [], outbox: [], inbox: [], mailbox: null,
  universities: [], studyPrograms: [], companies: [],
};
