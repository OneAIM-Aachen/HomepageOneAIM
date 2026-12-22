// The application form (/apply/form?a=<slug>): filled in with the OneAIM profile when
// signed in, sending, and "Thanks" afterwards.
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { appTitle, firstName, fmtDate } from "../../lib/fields";
import { fetchApplyProfile, memberLogout, type ApplyProfile } from "../../lib/members";
import { fetchFormOptions, submitApplication, type PublicApplication } from "../../lib/public";
import type { Answer, Field, FieldKind, FormOptions } from "../../lib/types";
import { useParam } from "../ui/Ui";
import { AccountHint } from "./AccountHint";
import { Frame, Loading, MessageCard } from "./ApplyFrame";
import { ApplyPage, FormHead, submitLabel } from "./ApplyPage";
import { FormRenderer } from "./FormRenderer";
import { usePublished } from "./usePublished";

type Answers = Record<string, Answer>;

export function ApplyForm() {
  const slug = useParam("a");
  const { apps, failed } = usePublished();
  const [options, setOptions] = useState<FormOptions>({ universities: [], studyPrograms: [], companies: [] });
  // Signed in with the OneAIM profile: answers prefilled, name and email fixed
  const [profile, setProfile] = useState<ApplyProfile | null>(null);
  const [sentBy, setSentBy] = useState("");
  useEffect(() => {
    fetchFormOptions().then(setOptions);
    fetchApplyProfile().then(setProfile).catch(() => undefined);
  }, []);

  if (failed) return <Frame><div class="empty">Could not load this application. Please try again later.</div></Frame>;
  if (!apps) return <Frame><Loading /></Frame>;
  const app = apps.find(a => a.slug === slug);
  if (!app) {
    return (
      <Frame>
        <div class="empty">
          This application doesn't exist or isn't published. <a href={areaHref("apply")}>See open applications</a>
        </div>
      </Frame>
    );
  }
  if (sentBy) return <Frame><ThankYou app={app} name={sentBy} /></Frame>;

  const showThanks = (name: string) => {
    setSentBy(name);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <Frame>
      <ApplyPage app={app}>
        {app.phase === "open"
          ? <OpenForm app={app} options={options} profile={profile} setProfile={setProfile} onSent={showThanks} />
          : <div class="empty">{notOpenText(app)}</div>}
      </ApplyPage>
    </Frame>
  );
}

function notOpenText(app: PublicApplication): string {
  if (app.phase === "upcoming") return `Applications open on ${fmtDate(app.dates.opensAt)}.`;
  return "Applications for this round are closed.";
}

function OpenForm({ app, options, profile, setProfile, onSent }: {
  app: PublicApplication;
  options: FormOptions;
  profile: ApplyProfile | null;
  setProfile: (p: ApplyProfile | null) => void;
  /** Gets the applicant's first name */
  onSent: (name: string) => void;
}) {
  // Email and name belong to an existing profile: the rest of the form waits for the sign-in
  const [needsSignIn, setNeedsSignIn] = useState(false);

  const signOut = async () => {
    await memberLogout();
    setProfile(null);
  };
  const submit = async (answers: Answers, files: Record<string, File>) => {
    const problem = await submitApplication(app, answers, files, true);
    if (problem) return problem;
    onSent(applicantName(app.fields, answers));
  };

  // The key starts the form anew with the saved answers after signing in (and empty after signing out)
  return (
    <>
      <FormHead app={app} />
      {profile && <SignedInNote name={profile.name} onSignOut={signOut} />}
      <FormRenderer key={profile?.email ?? "guest"} fields={app.fields} options={options} submitLabel={submitLabel(app)}
        initial={profile ? profileAnswers(app.fields, profile) : undefined}
        locked={profile ? ["firstName", "lastName", "name", "email"] : []}
        afterEmail={profile ? undefined : answers => (
          <AccountHint fields={app.fields} answers={answers} onSignedIn={setProfile} onMatch={setNeedsSignIn} />
        )}
        blockAfterEmail={!profile && needsSignIn}
        onSubmit={submit} />
    </>
  );
}

function SignedInNote({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  return (
    <div class="team-note">
      <div style="flex:1;min-width:0">
        <span class="overline">Signed in as {name}</span>
        <p class="small">
          Your saved details are filled in. Please check them and update anything that changed; this also updates your profile.
        </p>
      </div>
      <button type="button" class="btn btn--ghost btn--sm" onClick={onSignOut}>Sign out</button>
    </div>
  );
}

function ThankYou({ app, name }: { app: PublicApplication; name: string }) {
  const otherApplications = <a class="btn btn--secondary" href={areaHref("apply")}>See other applications</a>;
  if (app.pipeline === "instant") {
    return (
      <MessageCard done title={`You're in, ${name}!`} actions={otherApplications}
        text="Your registration is confirmed. We'll send you a confirmation email." />
    );
  }
  return (
    <MessageCard done title={`Thanks, ${name}!`} actions={otherApplications}
      text={`We received your application for ${appTitle(app)} and are sending you a confirmation email `
        + "(please check your spam folder if it doesn't arrive). "
        + `We'll get back to you after the deadline (${fmtDate(app.dates.deadline)}).`} />
  );
}

/** First name(s) for "Thanks, …!" (older forms: first word of the full name) */
function applicantName(fields: Field[], answers: Answers): string {
  const answerTo = (kind: FieldKind) => {
    const field = fields.find(f => f.kind === kind);
    return field ? String(answers[field.id] ?? "") : "";
  };
  return firstName(answerTo("name"), answerTo("firstName"));
}

/** The saved profile as answers for this form's profile fields */
function profileAnswers(fields: Field[], p: ApplyProfile): Answers {
  const saved: Partial<Record<FieldKind, unknown>> = {
    firstName: p.firstName,
    lastName: p.lastName,
    name: p.name,
    email: p.email,
    phone: p.phone,
    linkedin: p.linkedin,
    university: p.universities,
    studyProgram: p.studyPrograms,
    company: p.companies,
    researchGroup: p.researchGroups,
    publications: p.publications,
    semester: p.semester,
    degree: p.degree,
    cv: p.cv,
  };
  const answers: Answers = {};
  for (const field of fields) {
    const value = saved[field.kind];
    const empty = value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length);
    if (!empty) answers[field.id] = value as Answer;
  }
  return answers;
}
