// portal/src/lib/members.ts
//
// Data layer of the members site (/members, the OneAIM network site).
// Network logins have no table access: everything goes through the
// database functions network_directory / network_me / network_update_me,
// which only return what a network profile may show.

import type { NetworkProfile } from "../components/network/Profile";
import type { Post, PostDraft } from "../components/network/Board";
import type { Answer, Field, RoleEntry, TeamRole } from "./types";
import { IMAGES_BUCKET, friendlyError, supabase } from "./supabase";

export interface Member extends NetworkProfile {
  /** Also on the team: show the link to the team area */
  isTeam: boolean;
}

const ROLE: Record<TeamRole, string> = { president: "President", co_president: "Co-President", lead: "Team Lead", member: "Member" };

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapProfile(j: any): NetworkProfile {
  const t = j.team;
  return {
    key: j.key, name: j.name, photo: j.photo ?? undefined, email: j.email ?? undefined, phone: j.phone ?? undefined,
    showEmail: j.showEmail === true, showPhone: j.showPhone === true,
    linkedin: j.linkedin ?? undefined, universities: j.universities ?? [], studyPrograms: j.studyPrograms ?? [], companies: j.companies ?? [],
    researchGroups: j.researchGroups ?? [], publications: j.publications ?? [],
    semester: j.semester ?? undefined, degree: j.degree ?? undefined, participations: j.participations ?? [],
    team: t ? {
      status: t.status, city: t.city, alumniSince: t.alumniSince ?? undefined,
      label: t.position || (t.role === "lead" && t.department ? `Team Lead | ${t.department}` : ROLE[t.role as TeamRole]),
      history: (t.history ?? []).map((h: any) => ({
        id: h.id, city: h.city, role: h.role, department: h.department ?? undefined, position: h.position ?? undefined,
        from: h.from, to: h.to ?? undefined,
      }) as RoleEntry),
    } : undefined,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw new Error(friendlyError(res.error));
  return res.data;
}

/** Signs in; only people in the OneAIM network (and team members) are let in. */
export async function memberLogin(email: string, password: string): Promise<Member> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) throw new Error("Email or password is wrong.");
  const me = await currentMember();
  if (!me) {
    await supabase.auth.signOut();
    throw new Error("This account is not part of the OneAIM network.");
  }
  return me;
}

export async function memberLogout() {
  await supabase.auth.signOut();
}

export async function currentMember(): Promise<Member | null> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  const { data: ok } = await supabase.rpc("is_network_member");
  if (ok !== true) return null;
  const { data: me, error } = await supabase.rpc("network_me");
  if (error || !me) return null;
  return { ...mapProfile(me), isTeam: !!(me as { isTeam?: boolean }).isTeam };
}

export async function fetchDirectory(): Promise<NetworkProfile[]> {
  return (check(await supabase.rpc("network_directory")) as unknown[]).map(mapProfile);
}

export type MemberPatch = Partial<Pick<NetworkProfile, "phone" | "showEmail" | "showPhone" | "linkedin" | "universities" | "studyPrograms" | "companies" | "researchGroups" | "publications" | "semester" | "degree" | "photo">>;

export async function updateMe(p: MemberPatch) {
  check(await supabase.rpc("network_update_me", { p }));
}

/** Own photo → public bucket (folder network/<user id>/), returns its URL. */
export async function uploadMemberPhoto(file: File): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Please log in again.");
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `network/${data.user.id}/${crypto.randomUUID()}.${ext}`;
  check(await supabase.storage.from(IMAGES_BUCKET).upload(path, file, { contentType: file.type }));
  return supabase.storage.from(IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** "Forgot password?" / first login: emails a link if the address belongs to someone in the network. */
export async function requestMemberLink(email: string) {
  const { error } = await supabase.functions.invoke("team-accounts", { body: { action: "reset", site: "members", email: email.trim() } });
  if (error) throw new Error("Could not send the link. Please try again later.");
}

/** Redeems the link from the welcome / password email. */
export async function redeemMemberLink(tokenHash: string, type: "invite" | "recovery"): Promise<Member | null> {
  await supabase.auth.signOut();
  const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.user) throw new Error("This link has expired or was already used. Use “Forgot password?” on the login page to get a new one.");
  return currentMember();
}

export interface MyApplication {
  id: string; fields: Field[]; answers: Record<string, Answer>;
  title: string; program: string; city: string; semester: string; submittedAt: string;
  status: "in_review" | "interview" | "accepted" | "rejected" | "withdrawn";
}

/** Your own applications, newest first (decisions only once you were told). */
export async function fetchMyApplications(): Promise<MyApplication[]> {
  const { data, error } = await supabase.rpc("network_my_applications");
  if (error) throw new Error(error.message);
  return (data ?? []) as MyApplication[];
}

export type WelcomeState = { state: "set_password"; email: string; name: string } | { state: "login"; email?: string } | { state: "invalid" };

/** Welcome link (/network/welcome?invite=…): what it should show. Never uses the link up. */
export async function welcomeStatus(token: string): Promise<WelcomeState> {
  const { data, error } = await supabase.functions.invoke("team-accounts", { body: { action: "welcome_status", token } });
  if (error || !data?.state) throw new Error("The link couldn't be checked. Please try again.");
  return data as WelcomeState;
}

/** Sets the first password via the welcome link, then logs in. */
export async function acceptWelcome(token: string, password: string): Promise<"ok" | "login"> {
  const { data, error } = await supabase.functions.invoke("team-accounts", { body: { action: "welcome_set_password", token, password } });
  if (data?.state === "login") return "login";
  if (error || !data?.ok) throw new Error(data?.error === "password_too_short" ? "Please use at least 10 characters." : "The password couldn't be saved. Please try again.");
  const { error: e2 } = await supabase.auth.signInWithPassword({ email: data.email, password });
  if (e2) throw new Error(e2.message);
  return "ok";
}

const EMAIL_CHANGE_ERRORS: Record<string, string> = {
  invalid_email: "Please enter a valid email address.",
  same_email: "This is already your email address.",
  email_taken: "This address already belongs to another OneAIM profile. Please contact the OneAIM team to merge them.",
  too_many: "You've asked for several changes in the last hour. Please try again later.",
};

/** Own name (e.g. a typo or a new name); the team profile follows */
export async function updateMyName(first: string, last: string) {
  const { error } = await supabase.rpc("network_update_my_name", { p_first: first, p_last: last });
  if (error) throw new Error(/invalid_name/.test(error.message) ? "Please enter a valid name (no links or special characters)." : "Your name couldn't be saved. Please try again.");
}

/** Sends a confirmation link to the new address; the change happens when it's clicked. */
export async function requestEmailChange(email: string) {
  const { data, error } = await supabase.functions.invoke("team-accounts", { body: { action: "email_change_request", email: email.trim() } });
  if (data?.ok) return;
  let code = data?.error as string | undefined;
  if (!code && error && "context" in error) code = (await (error as { context: Response }).context.json().catch(() => ({})))?.error;
  throw new Error(EMAIL_CHANGE_ERRORS[code ?? ""] ?? "The confirmation email couldn't be sent. Please try again later.");
}

export type EmailChangeState = { state: "changed" | "done"; email: string } | { state: "expired" | "invalid" | "taken" };

/** The confirmation link's page: changes the address. */
export async function confirmEmailChange(token: string): Promise<EmailChangeState> {
  const { data, error } = await supabase.functions.invoke("team-accounts", { body: { action: "email_change_confirm", token } });
  if (error || !data?.state) throw new Error("The change couldn't be saved. Please try again.");
  return data as EmailChangeState;
}

export async function setMemberPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

// ── Board (jobs, events, news) ───────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
export function mapPost(j: any): Post {
  return {
    id: j.id, kind: j.kind, title: j.title, organization: j.organization ?? undefined, location: j.location ?? undefined,
    date: j.date ?? j.date_on ?? undefined, link: j.link ?? undefined, body: j.body, status: j.status,
    authorName: j.authorName ?? j.author_name, authorIsTeam: j.authorIsTeam ?? j.author_is_team ?? false,
    reviewNote: j.reviewNote ?? j.review_note ?? undefined, reviewedBy: j.reviewed_by ?? undefined,
    createdAt: j.createdAt ?? j.created_at, mine: j.mine ?? false,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function fetchBoard(): Promise<Post[]> {
  return (check(await supabase.rpc("network_board")) as unknown[]).map(mapPost);
}

/** Team members publish right away; other members' posts wait for approval. */
export async function submitPost(d: PostDraft): Promise<"published" | "pending"> {
  return check(await supabase.rpc("network_submit_post", { p: d })) as "published" | "pending";
}

export async function withdrawPost(id: string) {
  check(await supabase.rpc("network_withdraw_post", { p_id: id }));
}

/** "Keep me posted about OneAIM in <city>": one switch per city (signed in, so no confirmation email) */
export type CityUpdate = { locationId: string; name: string; subscribed: boolean };
export async function fetchMyCityUpdates(): Promise<CityUpdate[]> {
  return (check(await supabase.rpc("my_city_updates")) as { location_id: string; name: string; subscribed: boolean }[])
    .map(r => ({ locationId: r.location_id, name: r.name, subscribed: r.subscribed }));
}
export async function setMyCityUpdate(locationId: string, on: boolean) {
  check(await supabase.rpc("set_my_city_update", { p_location: locationId, p_on: on }));
}

/** Application form: do this email and name belong to a profile with a login? (Nothing is revealed without the matching name.) */
export async function hasAccount(email: string, name: string): Promise<boolean> {
  const { data } = await supabase.rpc("apply_account_hint", { p_email: email, p_name: name });
  return data === true;
}

/** The signed-in person's saved details, to prefill an application (null when not signed in) */
export type ApplyProfile = {
  name: string; firstName?: string; lastName?: string; email: string; phone?: string; linkedin?: string;
  universities: string[]; studyPrograms: string[]; companies: unknown[]; researchGroups: unknown[]; publications: unknown[];
  semester?: string; degree?: string;
  /** The saved CV (one per person, the newest counts) */
  cv?: { path: string; fileName: string; size: number };
};
export async function fetchApplyProfile(): Promise<ApplyProfile | null> {
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return null;
  const { data } = await supabase.rpc("my_apply_profile");
  return (data as ApplyProfile | null) ?? null;
}
