// What the public pages can do without a login (apply site, sign-up and
// feedback links, yearly check of the team). Each function calls one database
// function that returns only what the page may show; personal pages are opened
// with the secret token from the email.
import type { Answer, Application, FormOptions, SubmissionStatus } from "./types";
import { defaultTemplates } from "./fields";
import { uploadFile } from "./files";
import { sendQueuedEmails } from "./mail";
import { check, FILES_BUCKET, friendlyError, supabase } from "./supabase";

// ── Applying ─────────────────────────────────────────────────────────────

export interface PublicApplication extends Application {
  programId: string;
  locationId: string;
  phase: "upcoming" | "open" | "closed";
}

export async function fetchPublishedApplications(): Promise<PublicApplication[]> {
  const rows = check(await supabase.rpc("published_applications")) as any[];
  return rows.map(r => ({
    id: r.id,
    slug: r.slug,
    title: r.display_title,
    blueprintName: "",
    fields: r.fields ?? [],
    tags: { semester: r.semester_label, program: r.program_name, location: r.location_name },
    pipeline: r.pipeline,
    published: true,
    phase: r.phase,
    programId: r.program_id,
    locationId: r.location_id,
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
    intro: r.intro ?? "",
    image: r.image_path ?? undefined,
    templates: defaultTemplates(r.pipeline),
    slots: [],
    createdAt: "",
    createdBy: "",
    scorecards: {},
  }));
}

/** All locations and programs (names), for the filters on the apply site. */
export async function fetchPublicTagLists(): Promise<{ locations: string[]; programs: string[] }> {
  const { data, error } = await supabase.rpc("public_tag_lists");
  if (error || !data) return { locations: [], programs: [] };
  return data as { locations: string[]; programs: string[] };
}

/** Universities, study programs and companies to pick from in the application form */
export async function fetchFormOptions(): Promise<FormOptions> {
  const { data, error } = await supabase.rpc("public_form_options");
  if (error || !data) return { universities: [], studyPrograms: [], companies: [] };
  const lists = data as Partial<FormOptions>;
  return { universities: lists.universities ?? [], studyPrograms: lists.studyPrograms ?? [], companies: lists.companies ?? [] };
}

/** File name without characters that storage paths don't allow */
const safeName = (n: string) => n.replace(/[^\w.\-]+/g, "_").slice(-120);

/** Uploads files, then submits. Returns null on success, else an error text. */
export async function submitApplication(
  app: Application, answers: Record<string, Answer>, files: Record<string, File>, consent: boolean,
): Promise<string | null> {
  const final = { ...answers };
  for (const [fieldId, file] of Object.entries(files)) {
    try {
      const path = await uploadFile(file, "application", { applicationId: app.id },
        { bucket: FILES_BUCKET, path: `uploads/${app.id}/${crypto.randomUUID()}/${safeName(file.name)}` });
      final[fieldId] = { path, fileName: file.name, size: file.size };
    } catch {
      return `Uploading "${file.name}" failed. Please check it is a PDF/Word/image under 10 MB.`;
    }
  }
  const { error } = await supabase.rpc("submit_application", {
    p_application_id: app.id, p_answers: final, p_consent: consent,
  });
  return error ? friendlyError(error) : null;
}

/** "Update my profile" link from an application confirmation: what it's about (null = invalid or expired) */
export async function openProfileUpdate(token: string): Promise<{ application: string; done: boolean } | null> {
  const { data, error } = await supabase.rpc("profile_update_info", { p_token: token });
  if (error) throw error;
  return (data as { application: string; done: boolean } | null) ?? null;
}

export async function confirmProfileUpdate(token: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("confirm_profile_update", { p_token: token });
  if (error) throw error;
  return data === true;
}

// ── Booking an interview ─────────────────────────────────────────────────

export interface Booking {
  first_name: string;
  application: string;
  status: SubmissionStatus;
  slot_id: string | null;
  slots: { id: string; starts_at: string; duration_min: number; location: string; available: boolean }[];
}

export async function getBooking(token: string): Promise<Booking | null> {
  const { data, error } = await supabase.rpc("get_booking", { p_token: token });
  if (error) return null;
  return data as Booking | null;
}

/** Returns null on success, else an error text. */
export async function bookSlot(token: string, slotId: string): Promise<string | null> {
  const { error } = await supabase.rpc("book_slot", { p_token: token, p_slot_id: slotId });
  if (error) return friendlyError(error);
  void sendQueuedEmails();   // the confirmation goes out right away; no need to wait for it
  return null;
}

// ── Event sign-ups and city updates ──────────────────────────────────────

/** Event sign-up or "keep me posted about OneAIM in <city>" (title: " in Aachen"), from the link in the email */
export type Signup =
  | { kind: "event"; title: string; date: string; over: boolean; city?: string | null; venue?: string | null }
  | { kind: "news"; title: string };

/** Opens the link from the email; except for event sign-ups this also confirms the address. */
export async function openSignup(token: string): Promise<Signup | null> {
  const { data, error } = await supabase.rpc("get_signup", { p_token: token });
  if (error || !data) return null;
  const signup = data as Signup;
  if (signup.kind === "news") check(await supabase.rpc("confirm_city_subscription", { p_token: token }));
  return signup;
}

export async function cancelSignup(token: string): Promise<void> {
  check(await supabase.rpc("cancel_signup", { p_token: token }));
}

/** Unsubscribe link in city updates and group emails. Returns the cities they
 *  were signed up for, null if the link is invalid. */
export async function unsubscribeUpdates(token: string): Promise<string[] | null> {
  const data = check(await supabase.rpc("unsubscribe_updates", { p_token: token })) as { cities: string[] } | null;
  return data ? data.cities : null;
}

export async function undoUnsubscribe(token: string): Promise<void> {
  check(await supabase.rpc("undo_unsubscribe", { p_token: token }));
}

// ── Participant feedback ─────────────────────────────────────────────────

export interface PublicFeedback {
  first_name: string;
  application: string;
  name: string;
  intro: string;
  fields: Application["fields"];
  state: "open" | "done" | "closed";
}

export async function getFeedback(token: string, feedbackId: string): Promise<PublicFeedback | null> {
  const { data, error } = await supabase.rpc("get_feedback", { p_token: token, p_feedback: feedbackId });
  if (error) return null;
  return data as PublicFeedback | null;
}

/** Returns null on success, else an error text. */
export async function submitFeedback(
  token: string, feedbackId: string, answers: Record<string, Answer>,
): Promise<string | null> {
  const { error } = await supabase.rpc("submit_feedback", { p_token: token, p_feedback: feedbackId, p_answers: answers });
  return error ? friendlyError(error) : null;
}

// ── Yearly "still active?" check of the team ─────────────────────────────

export async function getCheckin(token: string): Promise<{ name: string; city: string } | null> {
  return check(await supabase.rpc("team_checkin_info", { p_token: token })) ?? null;
}

export async function answerCheckin(token: string, stillActive: boolean): Promise<"active" | "alumni"> {
  return check(await supabase.rpc("team_checkin", { p_token: token, p_still_active: stillActive })) as "active" | "alumni";
}
