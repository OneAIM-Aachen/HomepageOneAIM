// Supabase client for team and apply. Uses the public (anon) key only:
// everything sensitive is protected by the database's access rules
// (supabase/migrations/…_security.sql), not by hiding the key.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.PUBLIC_SUPABASE_URL as string | undefined;
const key = import.meta.env.PUBLIC_SUPABASE_ANON_KEY as string | undefined;

if (!url || !key) {
  throw new Error("Missing PUBLIC_SUPABASE_URL / PUBLIC_SUPABASE_ANON_KEY – copy portal/.env.example to portal/.env");
}

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
});

export const FILES_BUCKET = "application-files";
export const IMAGES_BUCKET = "public-images";

/** Codes the database raises (raise exception '…') and what they mean */
const MESSAGES: Record<string, string> = {
  consent_required: "Please agree to the data storage to submit.",
  application_not_open: "This application is not open for submissions.",
  already_applied: "You have already applied with this email address. Each person can apply once per application.",
  invalid_email: "Please enter a valid email address.",
  invalid_token: "This link is not valid.",
  feedback_link_invalid: "This feedback link is not valid.",
  feedback_closed: "This feedback form is not open.",
  feedback_already_sent: "You have already sent your feedback. Thank you!",
  missing_required_answer: "Please answer all required questions.",
  not_invited: "Booking is only possible after an interview invitation.",
  invalid_slot: "This slot does not exist.",
  slot_in_past: "This slot is already in the past.",
  slot_full: "This slot was just taken. Please pick another one.",
  not_allowed: "Your account is not allowed to do this.",
  no_slot_booked: "This applicant hasn't booked an interview slot yet.",
  merge_two_logins:
    "Both profiles have a login that is in use (or a team profile). Only one login per person is possible, so they "
    + "can't be merged.",
  merge_keep_login: "The other profile has a login: keep that one (choose it as the profile to keep).",
  merge_same_application: "Both profiles applied to the same application, so they can't be merged.",
  delete_team_member:
    "This person is (or was) on the team, so their profile stays. To take them out of the team, move them to the "
    + "alumni in the Team overview.",
  invalid_name: "Please enter a valid name (no links or special characters).",
  email_unavailable:
    "We can't take an application with this email address here. If you have a OneAIM login, please sign in above "
    + "(below the email field). Otherwise write to contact@one-aim.org.",
  sign_in_required: "You already have a OneAIM profile with this email. Please sign in above (below the email field) to apply.",
  email_name_mismatch:
    "This email address is already registered under a different name. Please apply with your own email address. If "
    + "your name has changed, write to contact@one-aim.org.",
  slots_in_past:
    "All interview slots of this application are in the past. Add new slots with a future date (tab “Interview "
    + "slots”).",
  no_free_slots: "Add interview slots with free places first (tab “Interview slots”). Invitations need bookable slots.",
  slots_incomplete:
    "Some interview slots are incomplete: online slots need a meeting link, in-person slots a place (tab “Interview "
    + "slots”).",
  slot_incomplete: "This slot can't be booked right now. Please pick another one.",
  member_exists: "This email address already belongs to a team member.",
  remove_self: "You can't remove your own account. Ask another team member.",
  department_other_city: "This department belongs to another city.",
  not_found: "This team member doesn't exist anymore.",
  not_in_network: "This person isn't part of the network (accepted after a selection, or team).",
  personal_account_needed: "Scorecards need your personal team account (not the shared city login).",
  scorecard_incomplete: "Please rate every category before saving the scorecard.",
  too_many_submissions:
    "Too many applications were sent from your internet connection in the last hour. Please try again later, or "
    + "write to contact@one-aim.org.",
  too_many_pending: "You already have 5 posts waiting for approval. Please wait until the team has reviewed them.",
  email_taken: "This email address already belongs to another OneAIM profile.",
  same_email: "This is already the current email address.",
  city_login: "This is a shared city login; its email can't be changed here.",
  team_has_login: "Team members log in to the network site with their team login.",
};

/** Readable text for any error: known codes of the database and the edge functions, lost connections, else its message */
export function friendlyError(e: unknown): string {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
  // The request never reached the server (offline, Wi-Fi gone, …)
  if (/Failed to fetch|NetworkError|\bLoad failed|ERR_INTERNET_DISCONNECTED/i.test(msg)) {
    return "No connection to the server. Check your internet connection and try again.";
  }
  const key = msg.split(":")[0]!.trim();
  if (MESSAGES[key]) return MESSAGES[key]!;
  if (key === "member_name_mismatch") {
    const name = msg.slice(msg.indexOf(":") + 1).trim();
    return `This email is already in the network under the name “${name}”. `
      + "Invite them with that name (it can be changed in their profile afterwards), or use another email.";
  }
  if (/applications_one_per_batch/.test(msg)) {
    return "This program already exists for this city and semester. Open the existing application instead.";
  }
  if (key === "missing_field") return "Please fill in all required fields.";
  if (key === "invalid_file") return "A file upload failed. Please upload it again.";
  return msg || "Something went wrong. Please try again.";
}

interface Result<T> { data: T; error: unknown }

/** The data of a Supabase answer; throws a readable Error when the call failed. */
export function check<T>(result: Result<T>): T {
  if (result.error) throw new Error(friendlyError(result.error));
  return result.data;
}

/** Runs several queries side by side and returns their rows under the same names. */
export async function loadRows<Name extends string>(
  // Rows come untyped from the database; lib/rows.ts turns them into typed ones
  queries: Record<Name, PromiseLike<Result<any>>>,
): Promise<Record<Name, any>> {
  const names = Object.keys(queries) as Name[];
  const results = await Promise.all(names.map(name => queries[name]));
  return Object.fromEntries(names.map((name, i) => [name, check(results[i]!)])) as Record<Name, any>;
}

/** The code a failed edge function answered with ({ error: "code" }), if it answered at all */
async function errorCode(error: unknown): Promise<string | undefined> {
  const response = (error as { context?: unknown }).context;
  if (!(response instanceof Response)) return undefined;
  const answer = await response.json().catch(() => null);
  return answer?.error;
}

interface ErrorTexts {
  /** Texts for the codes this function answers with */
  messages?: Record<string, string>;
  /** Text for every other code; without it friendlyError() decides */
  fallback?: (code?: string) => string;
}

/** Calls an edge function and returns its answer; throws a readable Error when it failed. */
export async function callFunction<T>(name: string, body: object, { messages, fallback }: ErrorTexts = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  const code: string | undefined = data?.error ?? (error ? await errorCode(error) : undefined);
  if (!code && !error) return data as T;
  if (code && messages?.[code]) throw new Error(messages[code]);
  throw new Error(fallback ? fallback(code) : friendlyError(code ?? error));
}
