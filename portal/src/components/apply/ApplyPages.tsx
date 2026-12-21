// one-aim.org/apply: open applications, the form, interview booking.
// Uses only the public database functions (no table access).
import type { ComponentChildren } from "preact";
import type { FormOptions } from "../../lib/types";
import { useEffect, useState } from "preact/hooks";
import {
  bookSlot, cancelSignup, confirmProfileUpdate, openProfileUpdate, undoUnsubscribe, unsubscribeUpdates, fetchFormOptions, fetchPublishedApplications, getBooking, getFeedback, openSignup, submitApplication, submitFeedback,
  type Booking, type PublicApplication, type PublicFeedback, type Signup,
} from "../../lib/store";
import { ALL_CITIES, appTitle, fmtDate, fmtSlot, firstName, formatFee, isTba } from "../../lib/fields";
import { FormRenderer } from "./FormRenderer";
import { fetchApplyProfile, hasAccount, memberLogin, memberLogout, requestMemberLink, type ApplyProfile } from "../../lib/members";
import type { Answer, Field as FieldT } from "../../lib/types";
import { useParam } from "../ui/Ui";
import { IconCalendar } from "../ui/Icons";
import { areaHref, siteProgramHref } from "../../lib/areas";
import { supabase } from "../../lib/supabase";

function Frame({ children, preview, label = "Apply" }: { children: ComponentChildren; preview?: boolean; label?: string }) {
  // In the team's preview the links lead nowhere, so clicking around stays in the portal
  const href = (h: string) => (preview ? undefined : h);
  return (
    <>
      <header class="apply-top">
        <div class="apply-top__inner">
          <a href={href(areaHref("apply"))}><img src="/logo.png" alt="OneAIM" /></a>
          <span>{label}</span>
          <span class="spacer" style="background:none" />
          <a class="small" href={href(areaHref("site"))} style="font-weight:700">one-aim.org →</a>
        </div>
      </header>
      <main class="apply-wrap">{children}</main>
    </>
  );
}

/** Title area, dates and the white card; the form (or a note) goes in `children` */
function ApplyPage({ app, preview, children }: { app: PublicApplication; preview?: boolean; children: ComponentChildren }) {
  return (
    <div class="apply-narrow">
      <div class="apply-hero" style={app.image ? `background-image:url(${app.image})` : ""}>
        <p class="overline">{app.tags.location} · {app.tags.semester}</p>
        <h1>{appTitle(app)}</h1>
        {app.intro && <p>{app.intro}</p>}
        <Steps app={app} />
        <a class="apply-hero__more" href={siteProgramHref(app.locationId, app.programId)} target="_blank" rel="noopener"
          onClick={preview ? e => e.preventDefault() : undefined}>More about {app.tags.program} in {app.tags.location} ↗</a>
        <div style="height:30px" />
      </div>
      <div class="form-card">
        <ProgramLine app={app} />
        {children}
      </div>
    </div>
  );
}

function FormHead({ app }: { app: PublicApplication }) {
  return (
    <div class="stack-s">
      <h2>{app.pipeline === "instant" ? "Register" : "Your application"}</h2>
      <p class="muted small">
        Fields marked <span style="color:var(--color-accent-pink)">*</span> are required.
      </p>
    </div>
  );
}

/** The team's preview: the whole page an applicant sees, with the form open (nothing is sent) */
export function ApplyPreview({ app, options }: { app: PublicApplication; options: FormOptions }) {
  return (
    <div class="apply-preview">
      <Frame preview>
        <ApplyPage app={app} preview>
          <FormHead app={app} />
          <FormRenderer fields={app.fields} preview options={options} submitLabel={app.pipeline === "instant" ? "Register" : "Submit application"} />
        </ApplyPage>
      </Frame>
    </div>
  );
}

/** Link from an email that doesn't work (any more): a short note and the way back to the website */
function InvalidLink({ children, label }: { children: ComponentChildren; label?: string }) {
  return (
    <Frame label={label}>
      <div class="empty stack" style="align-items:center;gap:14px">
        <span>{children}</span>
        <a class="btn btn--secondary" href={areaHref("site")}>To the website</a>
      </div>
    </Frame>
  );
}

/** An email address that doesn't break across lines */
const Mail = ({ children }: { children: ComponentChildren }) => <span style="white-space:nowrap">{children}</span>;

const Loading = () => <div class="loading" style="min-height:40vh" role="status" aria-label="Loading"><span /></div>;

function usePublished() {
  const [apps, setApps] = useState<PublicApplication[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetchPublishedApplications().then(setApps).catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  return { apps, error };
}

const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
/** "22 Sep", "25–27 Sep", "28 Sep – 2 Oct"; the year only when it isn't the deadline's year. No times. */
function shortDate(from: string, to: string | undefined, year: string): string {
  // Non-breaking spaces: a long date may wrap at " – ", never between day, month and year
  const d = (iso: string) => dayMonth.format(new Date(`${iso}T12:00:00`)).replace("Sept", "Sep").replace(" ", "\u00a0");
  const y = (iso: string) => (iso.slice(0, 4) === year ? "" : `\u00a0${iso.slice(0, 4)}`);
  if (!to || to === from) return d(from) + y(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${from.slice(8).replace(/^0/, "")}–${d(to)}${y(to)}`;
  return `${d(from)}${from.slice(0, 4) === to.slice(0, 4) ? "" : y(from)} – ${d(to)}${y(to)}`;
}

/** The application steps in the header: apply by, interviews, decision (dates only, no times) */
function Steps({ app }: { app: PublicApplication }) {
  const year = app.dates.deadline.slice(0, 4);
  const { interviewsFrom: from, interviewsTo: to, decisionBy } = app.dates;
  const steps = [
    ...(app.phase === "upcoming" ? [{ label: "Opens", value: shortDate(app.dates.opensAt, undefined, year) }] : []),
    { label: app.pipeline === "instant" ? "Register by" : "Apply by", value: shortDate(app.dates.deadline, undefined, year) },
    ...(app.pipeline === "interview" && from ? [{ label: "Interviews", value: shortDate(from, to, year) }] : []),
    ...(app.pipeline !== "instant" && decisionBy ? [{ label: "Decision", value: `by\u00a0${shortDate(decisionBy, undefined, year)}` }] : []),
  ];
  return (
    <div class="stack-s">
      <ol class="apply-steps">
        {steps.map((x, i) => <li class={i === 0 ? "is-first" : ""}><span>{x.label}</span><strong>{x.value}</strong></li>)}
      </ol>
      {(app.spots || app.fee) && (
        <div class="facts">
          {app.spots && <div class="fact">Spots<strong>{app.spots}</strong></div>}
          {app.fee && <div class="fact">Participation fee<strong>{formatFee(app.fee)}</strong></div>}
        </div>
      )}
    </div>
  );
}

/** The program dates in one line: date and name, details on the city page */
function ProgramLine({ app }: { app: PublicApplication }) {
  if (!app.schedule.length) return null;
  const year = app.dates.deadline.slice(0, 4);
  return (
    <section class="program-line" aria-labelledby="program-line">
      <h2 id="program-line">Save the dates</h2>
      <ol>
        {app.schedule.map(d => (
          <li><strong>{d.from ? shortDate(d.from, d.to, year) : d.when?.trim() || "TBA"}</strong><span>{d.title}</span></li>
        ))}
      </ol>
      {app.schedule.some(isTba) && <p class="muted small">TBA: to be announced, we'll let you know as soon as it's fixed.</p>}
    </section>
  );
}

const applyHref = (a: PublicApplication) => areaHref("apply", `/form?a=${a.slug}`);

/** Filter value from the URL (?location=Aachen&program=AIM%20Connect), case-insensitive. */
function initialFilter(name: string): string {
  return typeof window === "undefined" ? "" : new URLSearchParams(location.search).get(name) ?? "";
}

export function ApplyHome() {
  const { apps, error } = usePublished();
  const [loc, setLoc] = useState(initialFilter("location"));
  const [prog, setProg] = useState(initialFilter("program"));

  // Keep the filters in the URL so the page can be linked/shared filtered
  useEffect(() => {
    const u = new URL(location.href);
    loc ? u.searchParams.set("location", loc) : u.searchParams.delete("location");
    prog ? u.searchParams.set("program", prog) : u.searchParams.delete("program");
    history.replaceState(null, "", u);
  }, [loc, prog]);

  if (error) return <Frame><div class="empty">Could not load applications. Please try again later.</div></Frame>;
  if (!apps) return <Frame><Loading /></Frame>;

  const live = apps.filter(a => a.phase === "open" || a.phase === "upcoming");
  const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  // Only what can be applied for now or soon
  // Joint rounds ("All cities") count for every city instead of being a city of their own
  const locations = [...new Set(live.map(a => a.tags.location).filter(l => l !== ALL_CITIES))].sort();
  const programs = [...new Set(live.map(a => a.tags.program))].sort();
  const match = (a: PublicApplication) => (!loc || eq(a.tags.location, loc) || a.tags.location === ALL_CITIES) && (!prog || eq(a.tags.program, prog));
  const open = apps.filter(a => a.phase === "open" && match(a)).sort((a, b) => a.dates.deadline.localeCompare(b.dates.deadline));
  const soon = apps.filter(a => a.phase === "upcoming" && match(a)).sort((a, b) => a.dates.opensAt.localeCompare(b.dates.opensAt));
  const filtered = !!(loc || prog);

  const chips = (label: string, options: string[], value: string, set: (v: string) => void) => (
    <div class="filter-row" role="group" aria-label={label}>
      <span class="filter-row__label">{label}</span>
      <div class="filter-row__chips">
        <button class={`chip-btn ${!value ? "is-active" : ""}`} onClick={() => set("")} aria-pressed={!value}>All</button>
        {options.map(o => (
          <button class={`chip-btn ${eq(value, o) ? "is-active" : ""}`} onClick={() => set(eq(value, o) ? "" : o)} aria-pressed={eq(value, o)}>{o}</button>
        ))}
      </div>
    </div>
  );
  return (
    <Frame>
      <div class="stack" style="gap:28px">
        <div class="stack-s">
          <p class="overline">Join OneAIM</p>
          <h1>Open applications</h1>
          <p class="muted" style="max-width:620px">Europe's biggest student-led initiative in MedTech. Pick a program in your city and apply in a few minutes.</p>
        </div>
        {(locations.length > 1 || programs.length > 1) && (
          <div class="card filters">
            {locations.length > 1 && chips("Location", locations, loc, setLoc)}
            {programs.length > 1 && chips("Program", programs, prog, setProg)}
          </div>
        )}
        {open.length === 0 && (filtered
          ? <div class="empty">No open applications for this selection. <button class="btn btn--ghost btn--sm" onClick={() => { setLoc(""); setProg(""); }}>Show all</button></div>
          : <div class="empty">No applications are open right now.</div>)}
        {open.length === 0 && !filtered && <CityUpdatesForm />}
        <div class="app-grid">
          {open.map(a => (
            <a class="app-card" href={applyHref(a)}>
              <div class="app-card__img" style={a.image ? `background-image:url(${a.image})` : ""}><span class="chip chip--green chip--dot">Open</span></div>
              <div class="app-card__body">
                <span class="app-card__title">{appTitle(a)}</span>
                {a.intro && <p class="small muted" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">{a.intro}</p>}
                <div class="app-card__foot"><span>{a.tags.location}</span><span>Apply by <strong>{fmtDate(a.dates.deadline)}</strong></span></div>
              </div>
            </a>
          ))}
        </div>
        {soon.length > 0 && (
          <section class="stack-s">
            <h2>Opening soon</h2>
            {soon.map(a => <div class="card row row--between"><strong style="color:var(--color-text-heading)">{appTitle(a)}</strong><span class="muted small">Opens {fmtDate(a.dates.opensAt)}</span></div>)}
          </section>
        )}
      </div>
    </Frame>
  );
}

export function ApplyForm() {
  const slug = useParam("a");
  const { apps, error } = usePublished();
  const [done, setDone] = useState<string | null>(null);
  const [options, setOptions] = useState<FormOptions>({ universities: [], studyPrograms: [], companies: [] });
  useEffect(() => { fetchFormOptions().then(setOptions); }, []);
  // Signed in with the OneAIM profile: answers prefilled, name and email fixed
  const [profile, setProfile] = useState<ApplyProfile | null>(null);
  useEffect(() => { fetchApplyProfile().then(setProfile).catch(() => undefined); }, []);
  // Email and name belong to an existing profile: the rest of the form waits for the sign-in
  const [needsSignIn, setNeedsSignIn] = useState(false);

  if (error) return <Frame><div class="empty">Could not load this application. Please try again later.</div></Frame>;
  if (!apps) return <Frame><Loading /></Frame>;
  const app = apps.find(a => a.slug === slug);
  if (!app) return <Frame><div class="empty">This application doesn't exist or isn't published. <a href={areaHref("apply")}>See open applications</a></div></Frame>;

  // First name(s) for "Thanks, …!" (older forms: first word of the full name)
  const firstField = app.fields.find(f => f.kind === "firstName");
  const nameField = app.fields.find(f => f.kind === "name");

  if (done) {
    return (
      <Frame>
        <div class="apply-narrow card stack" style="align-items:center;text-align:center;padding:48px 28px;gap:14px">
          <div class="success-icon">✓</div>
          <h1>{app.pipeline === "instant" ? `You're in, ${done}!` : `Thanks, ${done}!`}</h1>
          <p class="muted" style="max-width:480px">
            {app.pipeline === "instant"
              ? "Your registration is confirmed. We'll send you a confirmation email."
              : `We received your application for ${appTitle(app)} and are sending you a confirmation email (please check your spam folder if it doesn't arrive). We'll get back to you after the deadline (${fmtDate(app.dates.deadline)}).`}
          </p>
          <a class="btn btn--secondary" href={areaHref("apply")}>See other applications</a>
        </div>
      </Frame>
    );
  }

  return (
    <Frame>
      <ApplyPage app={app}>
        {app.phase === "open" ? (
          <>
            <FormHead app={app} />
            {profile && (
              <div class="team-note">
                <div style="flex:1;min-width:0">
                  <span class="overline">Signed in as {profile.name}</span>
                  <p class="small">Your saved details are filled in. Please check them and update anything that changed; this also updates your profile.</p>
                </div>
                <button type="button" class="btn btn--ghost btn--sm" onClick={async () => { await memberLogout(); setProfile(null); }}>Sign out</button>
              </div>
            )}
            <FormRenderer key={profile?.email ?? "guest"} fields={app.fields} options={options} submitLabel={app.pipeline === "instant" ? "Register" : "Submit application"}
              initial={profile ? profileAnswers(app.fields, profile) : undefined}
              locked={profile ? ["firstName", "lastName", "name", "email"] : []}
              afterEmail={profile ? undefined : answers => <AccountHint fields={app.fields} answers={answers} onSignedIn={setProfile} onMatch={setNeedsSignIn} />}
              blockAfterEmail={!profile && needsSignIn}
              onSubmit={async (answers, files) => {
                const err = await submitApplication(app, answers, files, true);
                if (err) return err;
                setDone(firstName(String((nameField && answers[nameField.id]) ?? ""), firstField ? String(answers[firstField.id] ?? "") : undefined));
                window.scrollTo({ top: 0, behavior: "smooth" });
              }} />
          </>
        ) : (
          <div class="empty">
            {app.phase === "upcoming" ? `Applications open on ${fmtDate(app.dates.opensAt)}.` : "Applications for this round are closed."}
          </div>
        )}
      </ApplyPage>
    </Frame>
  );
}

/** The saved profile as answers for this form's profile fields */
function profileAnswers(fields: FieldT[], p: ApplyProfile): Record<string, Answer> {
  const value: Partial<Record<FieldT["kind"], unknown>> = {
    firstName: p.firstName, lastName: p.lastName, name: p.name, email: p.email, phone: p.phone, linkedin: p.linkedin,
    university: p.universities, studyProgram: p.studyPrograms, company: p.companies, researchGroup: p.researchGroups,
    publications: p.publications, semester: p.semester, degree: p.degree, cv: p.cv,
  };
  const out: Record<string, Answer> = {};
  for (const f of fields) {
    const v = value[f.kind];
    if (v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length)) out[f.id] = v as Answer;
  }
  return out;
}

/** Below the email field: email + name belong to a OneAIM profile with a login → offer to sign in */
function AccountHint({ fields, answers, onSignedIn, onMatch }: { fields: FieldT[]; answers: Record<string, Answer>; onSignedIn: (p: ApplyProfile) => void; onMatch: (m: boolean) => void }) {
  const val = (k: FieldT["kind"]) => { const f = fields.find(x => x.kind === k); return f ? String(answers[f.id] ?? "").trim() : ""; };
  const email = val("email");
  const name = val("name") || [val("firstName"), val("lastName")].filter(Boolean).join(" ");
  const [match, setMatch] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => onMatch(match), [match]);
  useEffect(() => () => onMatch(false), []);
  useEffect(() => {
    setMatch(false);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || name.length < 2) return;
    const t = setTimeout(() => hasAccount(email, name).then(setMatch), 600);
    return () => clearTimeout(t);
  }, [email, name]);
  if (!match) return null;
  const signIn = async () => {
    setBusy(true); setMsg("");
    try { await memberLogin(email, password); const p = await fetchApplyProfile(); if (p) onSignedIn(p); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  return (
    <div class="card card--tint stack-s">
      <strong>You already have a OneAIM profile</strong>
      <span class="small muted">Please sign in to continue. Your saved details are then filled in.</span>
      <div class="row" style="gap:8px">
        <input class="input" type="password" autocomplete="current-password" placeholder="Password" style="flex:1;min-width:180px" value={password}
          onInput={e => setPassword(e.currentTarget.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); signIn(); } }} />
        <button type="button" class="btn btn--primary btn--sm" disabled={busy || !password} onClick={signIn}>{busy ? "Signing in…" : "Sign in"}</button>
      </div>
      <button type="button" class="link-btn small" style="align-self:flex-start" onClick={() => requestMemberLink(email).then(() => setMsg("We've sent you a link to set a new password."), e => setMsg((e as Error).message))}>Forgot password?</button>
      {msg && <span class="small" role="status">{msg}</span>}
    </div>
  );
}

export function BookSlot() {
  const token = useParam("t");
  const [booking, setBooking] = useState<Booking | null | undefined>(undefined);
  const [pick, setPick] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => (token ? getBooking(token) : Promise.resolve(null)).then(setBooking);
  useEffect(() => { load(); }, []);

  if (booking === undefined) return <Frame><Loading /></Frame>;
  if (!booking || !token) return <InvalidLink>This booking link is not valid.</InvalidLink>;
  const booked = booking.slots.find(x => x.id === booking.slot_id);

  // Parallel interviews (several slots at the same time and place) show as one option
  const groups = [...booking.slots.reduce((m, sl) => {
    const key = `${sl.starts_at}|${sl.location}`;
    const g = m.get(key) ?? { key, starts_at: sl.starts_at, location: sl.location, ids: [] as string[], free: [] as string[] };
    g.ids.push(sl.id);
    if (sl.available) g.free.push(sl.id);
    return m.set(key, g);
  }, new Map<string, { key: string; starts_at: string; location: string; ids: string[]; free: string[] }>()).values()]
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const bookedKey = groups.find(g => g.ids.includes(booking.slot_id ?? ""))?.key ?? null;
  // Not booked and every time is taken: nothing to pick here
  const allTaken = !bookedKey && groups.length > 0 && groups.every(g => !g.free.length);

  const book = async () => {
    const g = groups.find(x => x.key === pick);
    if (!g) return;
    setBusy(true);
    // Take a free slot of this time; if someone was faster, try the next one
    let err: string | null = "This slot was just taken. Please pick another one.";
    for (const id of g.free) {
      err = await bookSlot(token, id);
      if (!err || !/just taken/.test(err)) break;
    }
    setBusy(false);
    if (err) { setError(err); await load(); return; }
    setPick(null);
    await load();
  };

  return (
    <Frame>
      <div class="apply-narrow stack" style="gap:20px">
        <div class="stack-s">
          <p class="overline">Interview · {booking.application}</p>
          <h1>{booking.status !== "invited" ? `Hi ${booking.first_name}` : booked ? `Hi ${booking.first_name}, your interview` : `Hi ${booking.first_name}, pick your interview slot`}</h1>
          {booking.status === "invited" && <p class="muted">{booked
            ? "About 15 minutes. All details and the calendar entry (for online interviews incl. the meeting link) are in your confirmation email. You can change your slot here until the interview."
            : "About 15 minutes. After booking you get a confirmation email with all details and a calendar entry (for online interviews incl. the meeting link). You can change your slot here until the interview."}</p>}
        </div>
        {booking.status !== "invited" ? (
          <div class="empty">{booking.status === "accepted" || booking.status === "rejected" ? "The interviews for this application are finished. You'll find our decision in your emails." : "You haven't been invited to an interview for this application."}</div>
        ) : (
          <div class="card stack">
            {booked && (
              <div class="card card--tint row">
                <IconCalendar width={22} />
                <span style="flex:1"><strong>Booked: {fmtSlot(booked.starts_at)}</strong><br /><span class="small">{booked.location} · Details are in your confirmation email.</span></span>
              </div>
            )}
            <div class="slot-grid">
              {groups.map(g => {
                const mine = g.key === bookedKey;
                const active = (pick ?? bookedKey) === g.key;
                const taken = !g.free.length && !mine;
                return (
                  <button type="button" class={`slot ${active ? "is-active" : ""}`} disabled={taken}
                    onClick={() => { setPick(g.key); setError(""); }}>
                    <strong>{fmtSlot(g.starts_at)}</strong>
                    <span class="muted small">{g.location}{taken ? " · taken" : ""}</span>
                  </button>
                );
              })}
            </div>
            {booking.slots.length === 0
              ? <p class="muted">No slots available yet. We'll email you when there are.</p>
              : allTaken
                ? <p><strong>All slots are booked right now.</strong> Please reply to your invitation email and we'll find a time with you.</p>
                : <p class="muted small">None of these times work for you? Just reply to your invitation email.</p>}
            {error && !allTaken && <p class="field__error">{error}</p>}
            {!allTaken && (
              <button class="btn btn--gradient btn--lg" style="align-self:flex-start" disabled={busy || !pick || pick === bookedKey} onClick={book}>
                {busy ? "Booking…" : booked ? "Change slot" : "Book this slot"}
              </button>
            )}
          </div>
        )}
      </div>
    </Frame>
  );
}

/** Feedback form for participants, opened with the personal link from the email */
export function FeedbackPage() {
  const token = useParam("t");
  const feedbackId = useParam("f");
  const [fb, setFb] = useState<PublicFeedback | null | undefined>(undefined);
  const [done, setDone] = useState(false);
  useEffect(() => { (token && feedbackId ? getFeedback(token, feedbackId) : Promise.resolve(null)).then(setFb); }, []);

  if (fb === undefined) return <Frame><Loading /></Frame>;
  if (!fb || !token || !feedbackId) return <InvalidLink>This feedback link is not valid.</InvalidLink>;
  return (
    <Frame>
      <div class="apply-narrow stack" style="gap:20px">
        <div class="stack-s">
          <p class="overline">{fb.name || "Feedback"} · {fb.application}</p>
          <h1>Hi {fb.first_name}, how was it?</h1>
          {fb.intro && fb.state === "open" && !done && <p class="muted" style="white-space:pre-line">{fb.intro}</p>}
        </div>
        {done || fb.state === "done" ? (
          <div class="card card--tint stack-s">
            <strong>Thank you for your feedback!</strong>
            <span class="small">It helps us make the next round even better.</span>
          </div>
        ) : fb.state === "closed" ? (
          <div class="empty">This feedback form is not open.</div>
        ) : (
          <div class="card">
            <FormRenderer fields={fb.fields} consent={false} submitLabel="Send feedback"
              onSubmit={async answers => {
                const err = await submitFeedback(token, feedbackId, answers);
                if (err) return err;
                setDone(true);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }} />
          </div>
        )}
      </div>
    </Frame>
  );
}

/** Link in the emails for event sign-ups (cancel), "tell me when it opens" and "keep me posted" (confirm, remove) */
export function SignupPage() {
  const token = useParam("t");
  const [s, setS] = useState<Signup | null | undefined>(undefined);
  const [gone, setGone] = useState(false);
  // Cancelling an event sign-up asks once more first
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { (token ? openSignup(token) : Promise.resolve(null)).then(setS).catch(() => setS(null)); }, []);

  if (s === undefined) return <Frame><Loading /></Frame>;
  if (!s || !token) return <InvalidLink>This link is not valid (any more). Your sign-up may already have been removed.</InvalidLink>;

  const event = s.kind === "event";
  // Venue and city of the event
  const place = s.kind === "event" ? [s.venue, s.city].filter(Boolean).join(", ") : "";
  const remove = async () => {
    setBusy(true); setError("");
    try { await cancelSignup(token); setGone(true); setConfirming(false); }
    catch { setError("That didn't work. Please try again."); }
    setBusy(false);
  };
  const website = <a class="btn btn--secondary" href={areaHref("site", event ? "/#events" : "/")}>{event ? "See all events" : "To the website"}</a>;
  return (
    <Frame label={event ? "Events" : undefined}>
      <div class="apply-narrow card stack" style="align-items:center;text-align:center;padding:48px 28px;gap:14px">
        {!gone && !confirming && <div class="success-icon">✓</div>}
        <h1>{gone ? (event ? "Sign-up cancelled" : "You're off the list") : confirming ? "Cancel my spot?" : event ? "You're signed up" : "You're on the list!"}</h1>
        <p class="muted" style="max-width:480px">
          {gone
            ? event ? <>Thanks for letting us know. We hope to see you at another event.</> : <>We won't send you any more emails about applications and events.</>
            : event ? <><strong>{s.title}</strong><br />{s.date}{place && <><br />{place}</>}{confirming && <><br /><br />Your spot goes to someone else.</>}</>
            : <>We'll email you when applications open and about upcoming events{s.title}. You can unsubscribe here or with one click in every email.</>}
        </p>
        {error && <p class="small" style="color:var(--p-red)" role="alert">{error}</p>}
        {gone || (event && s.over)
          ? website
          : event && confirming
            ? <div class="row" style="justify-content:center">
                <button class="btn btn--primary" disabled={busy} onClick={remove}>{busy ? "Cancelling…" : "Yes, cancel my spot"}</button>
                <button class="btn btn--secondary" disabled={busy} onClick={() => setConfirming(false)}>Keep my spot</button>
              </div>
            : <div class="row" style="justify-content:center">
                {event && <a class="btn btn--primary" href={areaHref("site")}>To the website</a>}
                <button class="btn btn--secondary" disabled={busy} onClick={event ? () => setConfirming(true) : remove}>{event ? "Cancel my sign-up" : "Unsubscribe"}</button>
              </div>}
      </div>
    </Frame>
  );
}

/** Link in an application confirmation: copies the application's details to the existing profile,
 *  only on the click (mail scanners open links) */
export function ProfileUpdatePage() {
  const token = useParam("t");
  const [info, setInfo] = useState<{ application: string; done: boolean } | null | undefined>(undefined);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { (token ? openProfileUpdate(token) : Promise.resolve(null)).then(setInfo).catch(() => setInfo(null)); }, []);
  if (info === undefined) return <Frame><Loading /></Frame>;
  if (!info || !token) return <InvalidLink>This link is not valid (any more). Links to update your profile work for 60 days.</InvalidLink>;
  const finished = done || info.done;
  const update = async () => {
    setBusy(true); setError("");
    try { if (await confirmProfileUpdate(token)) setDone(true); else setError("This link was already used or has expired."); }
    catch { setError("That didn't work. Please try again."); }
    setBusy(false);
  };
  return (
    <Frame>
      <div class="apply-narrow card stack" style="align-items:center;text-align:center;padding:48px 28px;gap:14px">
        {finished && <div class="success-icon">✓</div>}
        <h1>{finished ? "Your profile is up to date" : "Update your profile?"}</h1>
        <p class="muted" style="max-width:480px">
          {finished
            ? <>Your OneAIM profile now has the details from your application to <strong>{info.application}</strong>.</>
            : <>Your OneAIM profile gets the details you entered in your application to <strong>{info.application}</strong>: phone, LinkedIn, university, study program, experience and CV, where you filled them in.</>}
        </p>
        {error && <p class="small" style="color:var(--p-red)" role="alert">{error}</p>}
        {finished
          ? <a class="btn btn--secondary" href={areaHref("site")}>To the website</a>
          : <button class="btn btn--primary" disabled={busy} onClick={update}>{busy ? "Updating…" : "Update my profile"}</button>}
      </div>
    </Frame>
  );
}

/** Link in the footer of city updates and group emails: shows the subscription, unsubscribes only on the
 *  click (mail scanners open links), then offers "Undo". The email's one-click header uses the
 *  "unsubscribe" edge function instead. */
export function UnsubscribePage() {
  const token = useParam("t");
  // What the link belongs to: " in Aachen" ("" = all cities); null = invalid link
  const [title, setTitle] = useState<string | null | undefined>(undefined);
  const [cities, setCities] = useState<string[] | null>(null);
  const [undone, setUndone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!token) { setTitle(null); return; }
    // Only reads (unlike openSignup, which also confirms the subscription)
    supabase.rpc("get_signup", { p_token: token }).then(
      ({ data, error: err }) => setTitle(err || !data || (data as { kind: string }).kind !== "news" ? null : (data as { title: string }).title),
      () => setTitle(null));
  }, []);

  if (title === undefined) return <Frame><Loading /></Frame>;
  if (title === null || !token) {
    return <InvalidLink>This link is not valid (any more). You can unsubscribe with one click in every email we send.</InvalidLink>;
  }
  const from = cities
    ? (cities.length === 1 && cities[0] !== "All cities" ? `OneAIM ${cities[0]}` : "OneAIM")
    : `OneAIM${title}`;
  const unsubscribe = async () => {
    setBusy(true); setError("");
    try {
      const c = await unsubscribeUpdates(token);
      if (!c) setTitle(null); else { setCities(c); setUndone(false); }
    } catch { setError("That didn't work. Please try again."); }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true); setError("");
    try { await undoUnsubscribe(token); setUndone(true); }
    catch { setError("That didn't work. Please try again."); }
    setBusy(false);
  };
  const unsubscribed = !!cities && !undone;
  return (
    <Frame>
      <div class="apply-narrow card stack" style="align-items:center;text-align:center;padding:48px 28px;gap:14px">
        {cities && <div class="success-icon">✓</div>}
        <h1>{!cities ? "Unsubscribe from our updates?" : undone ? "You're back on the list" : "You're unsubscribed"}</h1>
        <p class="muted" style="max-width:480px">
          {!cities
            ? <>You're signed up for updates about applications and events from OneAIM{title}. After unsubscribing you won't get these updates
                or group emails from OneAIM anymore. Emails about your own applications still reach you.</>
            : undone
              ? <>We'll keep you posted about applications and events from {from}.</>
              : <>You won't get updates from {from} anymore. Emails about your own applications still reach you.</>}
        </p>
        {error && <p class="small" style="color:var(--p-red)" role="alert">{error}</p>}
        {!cities
          ? <div class="row" style="justify-content:center">
              <button class="btn btn--primary" disabled={busy} onClick={unsubscribe}>{busy ? "Unsubscribing…" : "Unsubscribe"}</button>
              <a class="btn btn--secondary" href={areaHref("site")}>To the website</a>
            </div>
          : unsubscribed
            ? <button class="btn btn--secondary" disabled={busy} onClick={undo}>Undo, keep me on the list</button>
            : <a class="btn btn--secondary" href={areaHref("site")}>To the website</a>}
      </div>
    </Frame>
  );
}

const SUBSCRIBE_ERRORS: Record<string, string> = {
  invalid_email: "Please check your email address.",
  invalid_name: "Please enter your name (no links or special characters).",
  too_many_submissions: "Too many sign-ups from this internet connection. Please try again in an hour.",
};

/** Nothing open: sign up for the city updates (same list as "Tell me when applications open" on the website) */
function CityUpdatesForm() {
  const [cities, setCities] = useState<{ id: string; name: string }[]>([]);
  const [city, setCity] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  useEffect(() => {
    supabase.rpc("public_locations").then(({ data }) => setCities((data ?? []) as { id: string; name: string }[]));
  }, []);
  if (done) {
    return <div class="card stack-s"><h2 style="font-size:1.2rem">Almost done</h2><p class="muted">Please check <Mail>{done}</Mail>: if you're not on the list yet, we've sent you a link to confirm. After the click you're on the list.</p></div>;
  }
  return (
    <form class="card stack" onSubmit={async e => {
      e.preventDefault();
      setBusy(true); setError("");
      const { error: err } = await supabase.rpc("subscribe_city_updates", { p_location: city, p_name: name.trim(), p_email: email.trim() });
      setBusy(false);
      if (err) setError(SUBSCRIBE_ERRORS[err.message] ?? "That didn't work. Please try again in a moment.");
      else setDone(email.trim());
    }}>
      <div class="stack-s">
        <h2 style="font-size:1.2rem">Get an email when applications open</h2>
        <p class="muted small">We'll write to you when applications open and about upcoming events in your city. You can unsubscribe at any time.</p>
      </div>
      <div class="grid-3">
        <label class="field"><span class="field__label">City</span>
          <select class="input" required value={city} onChange={e => setCity(e.currentTarget.value)}>
            <option value="">Please choose</option>
            {cities.map(c => <option value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label class="field"><span class="field__label">Name</span>
          <input class="input" required maxLength={120} autoComplete="name" value={name} onInput={e => setName(e.currentTarget.value)} />
        </label>
        <label class="field"><span class="field__label">Email</span>
          <input class="input" type="email" required autoComplete="email" value={email} onInput={e => setEmail(e.currentTarget.value)} />
        </label>
      </div>
      {error && <p class="field__error" role="alert">{error}</p>}
      <div class="row" style="justify-content:space-between">
        <a class="small" href={areaHref("site", "/datenschutz")} target="_blank" rel="noopener">Privacy policy</a>
        <button class="btn btn--primary" disabled={busy}>{busy ? "Sending…" : "Keep me posted"}</button>
      </div>
    </form>
  );
}
