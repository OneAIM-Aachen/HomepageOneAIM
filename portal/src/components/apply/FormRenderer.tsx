// An application or feedback form, drawn from its list of questions. Used on the apply
// site and as a preview in the team area. The inputs are in FieldInput.tsx, the checks
// of the answers in formChecks.ts.
import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import type { Answer, Field as FieldT, FieldKind, FormOptions } from "../../lib/types";
import { Field } from "../ui/Ui";
import { FieldInput } from "./FieldInput";
import { emailDomainProblems, fieldProblem, withFullLinks } from "./formChecks";

type Answers = Record<string, Answer>;
/** Error texts by field id */
type Errors = Record<string, string>;

const CHECK_FIELDS = "Please check the highlighted fields.";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
/** Key of the consent among the errors */
const CONSENT = "__consent";

/** Copy of an object without one entry */
function without<T>(entries: Record<string, T>, key: string): Record<string, T> {
  const copy = { ...entries };
  delete copy[key];
  return copy;
}

interface FormRendererProps {
  fields: FieldT[];
  preview?: boolean;
  /** Data storage consent at the end (application forms); off for feedback forms */
  consent?: boolean;
  /** Lists for university affiliations / study programs */
  options?: FormOptions;
  /** Returns an error text to show, or nothing on success. Gets the chosen files for upload. */
  onSubmit?: (answers: Answers, files: Record<string, File>) => Promise<string | null | void> | string | null | void;
  submitLabel?: string;
  /** Prefilled answers (signed in with the OneAIM profile) */
  initial?: Answers;
  /** Field kinds shown but not editable (name and email when signed in) */
  locked?: FieldKind[];
  /** Shown right below the email field, e.g. "Sign in with your OneAIM profile" */
  afterEmail?: (answers: Answers) => ComponentChildren;
  /** Everything below the email field is blurred and can't be used (has to sign in first) */
  blockAfterEmail?: boolean;
}

export function FormRenderer({
  fields, preview, onSubmit, submitLabel = "Submit application", options, consent: askConsent = true, initial,
  locked = [], afterEmail, blockAfterEmail,
}: FormRendererProps) {
  const [answers, setAnswers] = useState<Answers>(initial ?? {});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  /** Dates that are typed in, but not to the end */
  const startedDates = useRef(new Set<string>());

  const setAnswer = (id: string, value: Answer) => {
    setAnswers(old => ({ ...old, [id]: value }));
    setErrors(old => without(old, id));
  };
  /** Takes an answer back (optional questions, files) */
  const clearAnswer = (id: string) => {
    setAnswers(old => without(old, id));
    setFiles(old => without(old, id));
    setErrors(old => without(old, id));
  };
  const chooseFile = (id: string, file: File) => {
    if (file.size > MAX_FILE_SIZE) {
      setErrors(old => ({ ...old, [id]: "This file is larger than 10 MB." }));
      return;
    }
    setFiles(old => ({ ...old, [id]: file }));
    setAnswer(id, { fileName: file.name, size: file.size });
  };
  const setDateStarted = (id: string, started: boolean) => {
    if (started) startedDates.current.add(id);
    else startedDates.current.delete(id);
  };

  const changeConsent = (agreed: boolean) => {
    setConsent(agreed);
    setErrors(old => without(old, CONSENT));
  };

  const findProblems = (final: Answers): Errors => {
    const problems: Errors = {};
    for (const field of fields) {
      const problem = fieldProblem(field, final[field.id], startedDates.current.has(field.id));
      if (problem) problems[field.id] = problem;
    }
    if (askConsent && !consent) problems[CONSENT] = "Please agree to the data storage to submit.";
    return problems;
  };

  /** Shows the problems and goes to the uppermost one; true if there are any */
  const showProblems = (problems: Errors): boolean => {
    setErrors(problems);
    if (!Object.keys(problems).length) return false;
    setFormError(CHECK_FIELDS);
    requestAnimationFrame(() => goToFirstError(formRef.current));   // after the error texts are shown
    return true;
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (preview) return;
    setFormError("");
    const final = withFullLinks(fields, answers);
    setAnswers(final);
    if (showProblems(findProblems(final))) return;

    setBusy(true);
    const emailProblems = await emailDomainProblems(fields, final);
    if (Object.keys(emailProblems).length) {
      setBusy(false);
      showProblems(emailProblems);
      return;
    }
    const problem = await onSubmit?.(final, files);
    if (problem) {
      setFormError(problem);
      setBusy(false);
    }
  };

  const question = (field: FieldT) => (
    <Question field={field} error={errors[field.id]}>
      <FieldInput field={field} value={answers[field.id]} invalid={!!errors[field.id]} options={options}
        locked={locked.includes(field.kind)} fileIsNew={!!files[field.id]}
        onChange={value => setAnswer(field.id, value)} onClear={() => clearAnswer(field.id)}
        onFile={file => chooseFile(field.id, file)} onDateStarted={started => setDateStarted(field.id, started)} />
    </Question>
  );
  const row = (field: FieldT, i: number, list: FieldT[]) => {
    // First and last name next to each other
    if (field.kind === "lastName" && list[i - 1]?.kind === "firstName") return null;
    const next = list[i + 1];
    if (field.kind === "firstName" && next?.kind === "lastName") {
      return <div class="grid-2 name-row">{question(field)}{question(next)}</div>;
    }
    if (field.kind === "email" && afterEmail) return <>{question(field)}{afterEmail(answers)}</>;
    return question(field);
  };

  const emailAt = fields.findIndex(f => f.kind === "email");
  const upToEmail = fields.slice(0, emailAt + 1);
  const afterwards = fields.slice(emailAt + 1);
  const blocked = !!blockAfterEmail && emailAt >= 0;
  // "Check the highlighted fields" goes away once every highlighted field is fixed
  const showFormError = formError && (formError !== CHECK_FIELDS || Object.keys(errors).length > 0);

  return (
    <form ref={formRef} class="stack" style="gap:22px" onSubmit={submit} noValidate>
      {upToEmail.map(row)}
      {/* Until the person signs in: visible but blurred and not usable */}
      <div class={`form-rest ${blocked ? "is-blocked" : ""}`} inert={blocked}>
        {blocked && <div class="form-rest__lock" role="status">Sign in above to continue with your application</div>}
        {afterwards.map(row)}
        {askConsent && (
          <div class="consent">
            <label class="check">
              <input type="checkbox" checked={consent} onChange={e => changeConsent(e.currentTarget.checked)} />
              <span>
                <strong>I agree that OneAIM stores my data</strong> from this application to process my application and
                keeps it in OneAIM's <strong>internal talent network</strong>, which the OneAIM teams in all cities can
                access, to contact me about future programs, events and opportunities. <strong>If I'm accepted</strong>, I
                get a profile in the OneAIM network: other members can then see my name, contact details (email, phone,
                LinkedIn), studies and work experience, but not my application answers or CV. I can ask for my data to be
                deleted at any time by email to <span style="white-space:nowrap">contact@one-aim.org</span>. See
                our <a href={areaHref("site", "/datenschutz")} target="_blank" rel="noopener">privacy policy</a>.
                <span class="req" style="color:var(--color-accent-pink)">*</span>
              </span>
            </label>
            {errors[CONSENT] && <p class="field__error" style="margin-top:8px">{errors[CONSENT]}</p>}
          </div>
        )}
        {showFormError && <p class="field__error" role="alert">{formError}</p>}
        {preview
          ? <p class="muted small">Preview: submitting is disabled.</p>
          : (
            <button class="btn btn--gradient btn--lg" type="submit" disabled={busy} style="align-self:flex-start">
              {busy ? "Submitting…" : `${submitLabel} →`}
            </button>
          )}
      </div>
    </form>
  );
}

/** Scrolls to the uppermost error text and puts the cursor into its field */
function goToFirstError(form: HTMLFormElement | null) {
  const error = form?.querySelector<HTMLElement>(".field__error");
  if (!error) return;
  const box = error.closest<HTMLElement>(".field, .consent, label, div") ?? error;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  box.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  const input = box.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]), textarea, select, button");
  input?.focus({ preventScroll: true });
}

/** Questions without a <label> around them: they have several controls, and a click anywhere would press the first one */
const SEVERAL_CONTROLS: FieldKind[] = [
  "single", "multi", "yesno", "cv", "file", "university", "studyProgram", "researchGroup", "publications",
];

/** Label, help text and error text around an input */
function Question({ field, error, children }: { field: FieldT; error?: string; children: ComponentChildren }) {
  if (!SEVERAL_CONTROLS.includes(field.kind)) {
    return <Field label={field.label} required={field.required} help={field.help} error={error}>{children}</Field>;
  }
  return (
    <div class="field">
      <span class="field__label">{field.label}{field.required && <span class="req">*</span>}</span>
      {field.help && <span class="field__help">{field.help}</span>}
      {children}
      {error && <span class="field__error">{error}</span>}
    </div>
  );
}
