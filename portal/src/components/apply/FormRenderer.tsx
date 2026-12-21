// Renders an application form from its field list. Used on one-aim.org/apply
// and as a preview in the team area.
import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { DateInput } from "../ui/DateInput";
import { EmailInput, PhoneInput } from "../ui/ContactInputs";
import { emailProblem, storedPhoneProblem } from "../../lib/contact";
import type { Answer, CompanyEntry, Field as FieldT, FileRef } from "../../lib/types";
import { Field } from "../ui/Ui";
import { ListPicker } from "./ListPicker";
import { CompanyInput, companyProblem, PublicationsInput, publicationProblem, ResearchGroupInput, researchGroupProblem } from "./CompanyInput";
import { DEGREE_OPTIONS, SEMESTER_OPTIONS } from "../../lib/fields";
import type { FormOptions } from "../../lib/types";
import { IconFile } from "../ui/Icons";
import { areaHref } from "../../lib/areas";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function words(s: string) { return s.trim() ? s.trim().split(/\s+/).length : 0; }

/** "github.com/x" → "https://github.com/x" (links typed without https://) */
function withScheme(v: string): string {
  const t = v.trim();
  return t && !/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? `https://${t}` : t;
}

const CHECK_FIELDS = "Please check the highlighted fields.";

export function FormRenderer({ fields, preview, onSubmit, submitLabel = "Submit application", options, consent: askConsent = true, initial, locked = [], afterEmail, blockAfterEmail }: {
  fields: FieldT[];
  preview?: boolean;
  /** Data storage consent at the end (application forms); off for feedback forms */
  consent?: boolean;
  /** Lists for university affiliations / study programs */
  options?: FormOptions;
  /** Returns an error text to show, or nothing on success. Gets the chosen files for upload. */
  onSubmit?: (answers: Record<string, Answer>, files: Record<string, File>) => Promise<string | null | void> | string | null | void;
  submitLabel?: string;
  /** Prefilled answers (signed in with the OneAIM profile) */
  initial?: Record<string, Answer>;
  /** Field kinds shown but not editable (name and email when signed in) */
  locked?: FieldT["kind"][];
  /** Shown right below the email field, e.g. "Sign in with your OneAIM profile" */
  afterEmail?: (answers: Record<string, Answer>) => ComponentChildren;
  /** Everything below the email field is blurred and can't be used (has to sign in first) */
  blockAfterEmail?: boolean;
}) {
  const [answers, setAnswers] = useState<Record<string, Answer>>(initial ?? {});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  /** Dates that are started but not finished */
  const unfinished = useRef(new Set<string>());

  const set = (id: string, v: Answer) => {
    setAnswers(a => ({ ...a, [id]: v }));
    setErrors(e => { const n = { ...e }; delete n[id]; return n; });
  };

  /** Takes an answer back (optional questions, files) */
  const clear = (id: string) => {
    setAnswers(a => { const n = { ...a }; delete n[id]; return n; });
    setFiles(x => { const n = { ...x }; delete n[id]; return n; });
    setErrors(e => { const n = { ...e }; delete n[id]; return n; });
  };
  const clearButton = (f: FieldT) => !f.required && answers[f.id] !== undefined && (
    <button type="button" class="link-btn small clear-answer" onClick={() => clear(f.id)}>Clear answer</button>
  );

  /** Links get https:// in front when it's missing */
  const normalized = (a: Record<string, Answer>): Record<string, Answer> => {
    const n = { ...a };
    for (const f of fields) {
      if ((f.kind === "url" || f.kind === "linkedin") && typeof n[f.id] === "string" && n[f.id]) n[f.id] = withScheme(n[f.id] as string);
    }
    return n;
  };

  const validate = (answers: Record<string, Answer>): boolean => {
    const e: Record<string, string> = {};
    for (const f of fields) {
      const v = answers[f.id];
      const empty = v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
      if (f.kind === "researchGroup" || f.kind === "publications") {
        const problem = f.kind === "publications" ? publicationProblem(v as never, !!f.required) : researchGroupProblem(v as never, !!f.required);
        if (problem) e[f.id] = problem;
        continue;
      }
      if (f.kind === "company") {
        const problem = companyProblem(v as CompanyEntry[] | string | undefined, !!f.required);
        if (problem) e[f.id] = problem;
        continue;
      }
      if (f.kind === "date" && unfinished.current.has(f.id)) { e[f.id] = f.required ? "Please enter a full date." : "Please finish the date, or clear it."; continue; }
      if (f.required && empty && f.kind !== "yesno") e[f.id] = "This field is required.";
      if (f.required && f.kind === "yesno" && v === undefined) e[f.id] = "Please answer yes or no.";
      if (!empty && f.kind === "email" && !EMAIL_RE.test(String(v))) e[f.id] = "Please enter a valid email address.";
      if (!empty && f.kind === "phone") { const p = storedPhoneProblem(String(v)); if (p) e[f.id] = p; }
      if (!empty && (f.kind === "url" || f.kind === "linkedin") && !/^https?:\/\/\S+\.\S+/.test(String(v))) e[f.id] = "Please enter a full link starting with https://";
      if (!empty && f.kind === "longText" && f.maxWords && words(String(v)) > f.maxWords) e[f.id] = `Please stay within ${f.maxWords} words.`;
    }
    if (askConsent && !consent) e.__consent = "Please agree to the data storage to submit.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: Event) => {
    ev.preventDefault();
    if (preview) return;
    setFormError("");
    const showFirstError = () => {
      setFormError(CHECK_FIELDS);
      // After the error messages are shown: scroll to the uppermost one and put the cursor there
      requestAnimationFrame(() => {
        const err = formRef.current?.querySelector<HTMLElement>(".field__error");
        if (!err) return;
        const box = err.closest<HTMLElement>(".field, .consent, label, div") ?? err;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        box.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        box.querySelector<HTMLElement>("input:not([type=hidden]):not([type=file]), textarea, select, button")?.focus({ preventScroll: true });
      });
    };
    const final = normalized(answers);
    setAnswers(final);
    if (!validate(final)) { showFirstError(); return; }
    // Email domains: does the part after the @ exist and receive email?
    setBusy(true);
    const mailIssues: Record<string, string> = {};
    for (const f of fields.filter(x => x.kind === "email" && final[x.id])) {
      const p = await emailProblem(String(final[f.id]));
      if (p) mailIssues[f.id] = p;
    }
    if (Object.keys(mailIssues).length) { setBusy(false); setErrors(mailIssues); showFirstError(); return; }
    const err = await onSubmit?.(final, files);
    if (err) { setFormError(err); setBusy(false); }
  };

  const input = (f: FieldT) => {
    const v = answers[f.id];
    const invalid = errors[f.id] ? "input--invalid" : "";
    if (locked.includes(f.kind)) return <input class="input" value={String(v ?? "")} disabled />;
    switch (f.kind) {
      case "longText":
        return (
          <>
            <textarea class={`input ${invalid}`} value={(v as string) ?? ""} onInput={e => set(f.id, e.currentTarget.value)} />
            {f.maxWords && <span class="field__help" style="text-align:right">{words(String(v ?? ""))} / {f.maxWords} words</span>}
          </>
        );
      case "university":
        return (
          <ListPicker label={f.label} placeholder="Start typing your university…" invalid={!!errors[f.id]} minChars={2}
            options={(options?.universities ?? []).map(u => ({ name: u.name, hint: u.country, terms: u.aliases }))}
            value={(v as string[]) ?? []} onChange={x => set(f.id, x)} />
        );
      case "studyProgram":
        return (
          <ListPicker label={f.label} placeholder="Search your study program…" invalid={!!errors[f.id]}
            options={(options?.studyPrograms ?? []).map(o => ({ name: o.name, group: o.category }))}
            value={(v as string[]) ?? []} onChange={x => set(f.id, x)} />
        );
      case "company":
        return (
          <CompanyInput allowNone options={options?.companies ?? []} invalid={!!errors[f.id]}
            value={v as CompanyEntry[] | string | undefined} onChange={x => set(f.id, x)} />
        );
      case "researchGroup":
        return (
          <ResearchGroupInput universities={options?.universities ?? []} invalid={!!errors[f.id]}
            value={v as never} onChange={x => set(f.id, x)} />
        );
      case "publications":
        return <PublicationsInput invalid={!!errors[f.id]} value={v as never} onChange={x => set(f.id, x)} />;
      case "semester":
      case "degree": {
        const opts = f.kind === "semester" ? SEMESTER_OPTIONS : DEGREE_OPTIONS;
        return (
          <select class={`input ${invalid}`} value={(v as string) ?? ""} onChange={e => set(f.id, e.currentTarget.value)}>
            <option value="">Please choose…</option>
            {opts.map(o => <option value={o}>{f.kind === "semester" && /^\d/.test(o) ? `${o}. semester` : o}</option>)}
          </select>
        );
      }
      case "single":
        return (
          <div class="stack-s" role="radiogroup">
            {f.options?.map(o => (
              <label class="check"><input type="radio" name={f.id} checked={v === o} onChange={() => set(f.id, o)} /><span>{o}</span></label>
            ))}
            {clearButton(f)}
          </div>
        );
      case "multi":
        return (
          <div class="stack-s">
            {f.options?.map(o => {
              const arr = (v as string[]) ?? [];
              return (
                <label class="check">
                  <input type="checkbox" checked={arr.includes(o)}
                    onChange={e => set(f.id, e.currentTarget.checked ? [...arr, o] : arr.filter(x => x !== o))} />
                  <span>{o}</span>
                </label>
              );
            })}
          </div>
        );
      case "dropdown":
        return (
          <select class={`input ${invalid}`} value={(v as string) ?? ""} onChange={e => set(f.id, e.currentTarget.value)}>
            <option value="">Please choose…</option>
            {f.options?.map(o => <option>{o}</option>)}
          </select>
        );
      case "yesno":
        return (
          <div class="row">
            {[true, false].map(b => (
              <button type="button" class={`chip-btn ${v === b ? "is-active" : ""}`} onClick={() => set(f.id, b)}>{b ? "Yes" : "No"}</button>
            ))}
            {clearButton(f)}
          </div>
        );
      case "cv":
      case "file": {
        const file = v as FileRef | undefined;
        return (
          <>
          <label class="upload" style={errors[f.id] ? "border-color:var(--p-red)" : ""}>
            <input type="file" accept={f.kind === "cv" ? ".pdf,application/pdf" : ".pdf,.png,.jpg,.jpeg,.docx,.pptx"}
              onChange={e => {
                const x = e.currentTarget.files?.[0];
                e.currentTarget.value = "";   // the same file can be chosen again after removing it
                if (!x) return;
                if (x.size > 10 * 1024 * 1024) { setErrors(er => ({ ...er, [f.id]: "This file is larger than 10 MB." })); return; }
                setFiles(fs => ({ ...fs, [f.id]: x }));
                set(f.id, { fileName: x.name, size: x.size });
              }} />
            {file
              ? <span class="file-pill"><IconFile width={18} />{file.fileName} · {Math.round(file.size / 1024)} KB{file.path && !files[f.id] ? " · saved in your profile (choose a file to replace it)" : ""}</span>
              : <span><strong style="color:var(--color-brand-blue)">Choose a file</strong> <span class="muted">{f.kind === "cv" ? "PDF, max. 10 MB" : "max. 10 MB"}</span></span>}
          </label>
          {file && <button type="button" class="link-btn small clear-answer" onClick={() => clear(f.id)}>Remove file</button>}
          </>
        );
      }
      case "email":
        return <EmailInput invalid={!!errors[f.id]} value={(v as string) ?? ""} onChange={x => set(f.id, x)} />;
      case "phone":
        return <PhoneInput invalid={!!errors[f.id]} value={(v as string) ?? ""} onChange={x => set(f.id, x)} />;
      case "date":
        return <DateInput invalid={!!errors[f.id]} value={v as string} onChange={x => set(f.id, x)}
          onUnfinished={b => { if (b) unfinished.current.add(f.id); else unfinished.current.delete(f.id); }} />;
      default: {
        const type = f.kind === "number" ? "number"
          : f.kind === "url" || f.kind === "linkedin" ? "url" : "text";
        const ph = f.kind === "linkedin" ? "https://linkedin.com/in/…" : f.kind === "url" ? "https://…" : "";
        const link = f.kind === "url" || f.kind === "linkedin";
        const auto = f.kind === "firstName" ? "given-name" : f.kind === "lastName" ? "family-name" : f.kind === "name" ? "name" : link ? "url" : undefined;
        return <input class={`input ${invalid}`} type={type as "text"} placeholder={ph} min={type === "number" ? 0 : undefined} autoComplete={auto}
          value={(v as string) ?? ""} onInput={e => set(f.id, e.currentTarget.value)}
          onBlur={link ? e => { const x = withScheme(e.currentTarget.value); if (x !== e.currentTarget.value) set(f.id, x); } : undefined} />;
      }
    }
  };

  // Fieldsets (radio/checkbox groups) must not be wrapped in <label>.
  const grouped = (f: FieldT) => ["single", "multi", "yesno", "cv", "file", "university", "studyProgram", "researchGroup", "publications"].includes(f.kind);

  const show = (f: FieldT) => (
    grouped(f) ? (
      <div class="field">
        <span class="field__label">{f.label}{f.required && <span class="req">*</span>}</span>
        {f.help && <span class="field__help">{f.help}</span>}
        {input(f)}
        {errors[f.id] && <span class="field__error">{errors[f.id]}</span>}
      </div>
    ) : (
      <Field label={f.label} required={f.required} help={f.help} error={errors[f.id]}>{input(f)}</Field>
    )
  );

  const row = (f: FieldT, i: number, list: FieldT[]) => {
    // First and last name next to each other
    if (f.kind === "lastName" && list[i - 1]?.kind === "firstName") return null;
    const last = f.kind === "firstName" && list[i + 1]?.kind === "lastName" ? list[i + 1] : undefined;
    const r = last ? <div class="grid-2 name-row">{show(f)}{show(last)}</div> : show(f);
    return f.kind === "email" && afterEmail ? <>{r}{afterEmail(answers)}</> : r;
  };
  const emailAt = fields.findIndex(f => f.kind === "email");
  const before = emailAt >= 0 ? fields.slice(0, emailAt + 1) : [];
  const after = emailAt >= 0 ? fields.slice(emailAt + 1) : fields;
  const blocked = !!blockAfterEmail && emailAt >= 0;

  return (
    <form ref={formRef} class="stack" style="gap:22px" onSubmit={submit} noValidate>
      {before.map(row)}
      {/* Until the person signs in: visible but blurred and not usable */}
      <div class={`form-rest ${blocked ? "is-blocked" : ""}`} inert={blocked}>
        {blocked && <div class="form-rest__lock" role="status">Sign in above to continue with your application</div>}
        {after.map(row)}
        {askConsent && <div class="consent">
          <label class="check">
            <input type="checkbox" checked={consent} onChange={e => { setConsent(e.currentTarget.checked); setErrors(x => { const n = { ...x }; delete n.__consent; return n; }); }} />
            <span>
              <strong>I agree that OneAIM stores my data</strong> from this application to process my application and keeps it
              in OneAIM's <strong>internal talent network</strong>, which the OneAIM teams in all cities can access, to contact me
              about future programs, events and opportunities. <strong>If I'm accepted</strong>, I get a profile in the OneAIM
              network: other members can then see my name, contact details (email, phone, LinkedIn), studies and work experience,
              but not my application answers or CV. I can ask for my data to be deleted at any time by email to{" "}
              <span style="white-space:nowrap">contact@one-aim.org</span>. See our <a href={areaHref("site", "/datenschutz")} target="_blank" rel="noopener">privacy policy</a>.<span class="req" style="color:var(--color-accent-pink)">*</span>
            </span>
          </label>
          {errors.__consent && <p class="field__error" style="margin-top:8px">{errors.__consent}</p>}
        </div>}
        {/* "Check the highlighted fields" goes away once every highlighted field is fixed */}
        {formError && (formError !== CHECK_FIELDS || Object.keys(errors).length > 0) && <p class="field__error" role="alert">{formError}</p>}
        {preview
          ? <p class="muted small">Preview: submitting is disabled.</p>
          : <button class="btn btn--gradient btn--lg" type="submit" disabled={busy} style="align-self:flex-start">{busy ? "Submitting…" : `${submitLabel} →`}</button>}
      </div>
    </form>
  );
}
