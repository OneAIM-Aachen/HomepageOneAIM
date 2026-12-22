// The input for one question of a form, by kind of question.
import type { ComponentChildren } from "preact";
import { DEGREE_OPTIONS, SEMESTER_OPTIONS } from "../../lib/fields";
import type {
  Answer, CompanyEntry, Field, FieldKind, FileRef, FormOptions, Publication, ResearchGroupEntry,
} from "../../lib/types";
import { EmailInput, PhoneInput } from "../ui/ContactInputs";
import { DateInput } from "../ui/DateInput";
import { IconFile } from "../ui/Icons";
import { CompanyInput, PublicationsInput, ResearchGroupInput } from "./CompanyInput";
import { isLink, withScheme, wordCount } from "./formChecks";
import { ListPicker } from "./ListPicker";

interface FieldInputProps {
  field: Field;
  value: Answer;
  invalid: boolean;
  /** Lists to pick from: universities, study programs, companies */
  options?: FormOptions;
  /** Shown but not editable (name and email when signed in) */
  locked: boolean;
  /** For files: chosen just now (not the one saved in the profile) */
  fileIsNew: boolean;
  onChange: (value: Answer) => void;
  /** Takes the answer back */
  onClear: () => void;
  onFile: (file: File) => void;
  /** For dates: whether one is typed in, but not to the end */
  onDateStarted: (started: boolean) => void;
}

export function FieldInput({
  field, value, invalid, options, locked, fileIsNew, onChange, onClear, onFile, onDateStarted,
}: FieldInputProps) {
  const text = (value as string | undefined) ?? "";
  if (locked) return <input class="input" value={String(value ?? "")} disabled />;

  switch (field.kind) {
    case "email":
      return <EmailInput invalid={invalid} value={text} onChange={onChange} />;
    case "phone":
      return <PhoneInput invalid={invalid} value={text} onChange={onChange} />;
    case "date":
      return <DateInput invalid={invalid} value={text} onChange={onChange} onUnfinished={onDateStarted} />;
    case "longText":
      return <LongText maxWords={field.maxWords} value={text} invalid={invalid} onChange={onChange} />;
    case "cv":
    case "file":
      return (
        <FileInput isCv={field.kind === "cv"} file={value as FileRef | undefined} isNew={fileIsNew}
          invalid={invalid} onFile={onFile} onRemove={onClear} />
      );

    case "university":
      return (
        <ListPicker label={field.label} placeholder="Start typing your university…" invalid={invalid} minChars={2}
          options={(options?.universities ?? []).map(u => ({ name: u.name, hint: u.country, terms: u.aliases }))}
          value={(value as string[] | undefined) ?? []} onChange={onChange} />
      );
    case "studyProgram":
      return (
        <ListPicker label={field.label} placeholder="Search your study program…" invalid={invalid}
          options={(options?.studyPrograms ?? []).map(p => ({ name: p.name, group: p.category }))}
          value={(value as string[] | undefined) ?? []} onChange={onChange} />
      );
    case "company":
      return (
        <CompanyInput allowNone options={options?.companies ?? []} invalid={invalid}
          value={value as CompanyEntry[] | string | undefined} onChange={onChange} />
      );
    case "researchGroup":
      return (
        <ResearchGroupInput universities={options?.universities ?? []} invalid={invalid}
          value={value as ResearchGroupEntry[] | undefined} onChange={onChange} />
      );
    case "publications":
      return <PublicationsInput invalid={invalid} value={value as Publication[] | undefined} onChange={onChange} />;

    case "semester":
      return (
        <Select value={text} invalid={invalid} onChange={onChange}>
          {SEMESTER_OPTIONS.map(s => <option value={s}>{/^\d/.test(s) ? `${s}. semester` : s}</option>)}
        </Select>
      );
    case "degree":
      return (
        <Select value={text} invalid={invalid} onChange={onChange}>
          {DEGREE_OPTIONS.map(degree => <option value={degree}>{degree}</option>)}
        </Select>
      );
    case "dropdown":
      return (
        <Select value={text} invalid={invalid} onChange={onChange}>
          {field.options?.map(option => <option>{option}</option>)}
        </Select>
      );

    case "single":
      return (
        <div class="stack-s" role="radiogroup">
          {field.options?.map(option => (
            <label class="check">
              <input type="radio" name={field.id} checked={value === option} onChange={() => onChange(option)} />
              <span>{option}</span>
            </label>
          ))}
          <ClearAnswer field={field} value={value} onClear={onClear} />
        </div>
      );
    case "multi":
      return <MultiChoice options={field.options ?? []} chosen={(value as string[] | undefined) ?? []} onChange={onChange} />;
    case "yesno":
      return (
        <div class="row">
          {[true, false].map(answer => (
            <button type="button" class={`chip-btn ${value === answer ? "is-active" : ""}`} onClick={() => onChange(answer)}>
              {answer ? "Yes" : "No"}
            </button>
          ))}
          <ClearAnswer field={field} value={value} onClear={onClear} />
        </div>
      );

    default:
      return <TextInput field={field} value={text} invalid={invalid} onChange={onChange} />;
  }
}

const inputClass = (invalid: boolean) => `input ${invalid ? "input--invalid" : ""}`;

const AUTOCOMPLETE: Partial<Record<FieldKind, string>> = {
  firstName: "given-name", lastName: "family-name", name: "name", url: "url", linkedin: "url",
};
const PLACEHOLDER: Partial<Record<FieldKind, string>> = { url: "https://…", linkedin: "https://linkedin.com/in/…" };

/** One line: names, short texts, numbers and links */
function TextInput({ field, value, invalid, onChange }: {
  field: Field; value: string; invalid: boolean; onChange: (v: string) => void;
}) {
  const link = isLink(field);
  const number = field.kind === "number";
  const addScheme = (typed: string) => {
    const full = withScheme(typed);
    if (full !== typed) onChange(full);
  };
  // TypeScript wants to know the type of an input in advance
  const type = (number ? "number" : link ? "url" : "text") as "text";
  return (
    <input class={inputClass(invalid)} type={type} min={number ? 0 : undefined} placeholder={PLACEHOLDER[field.kind] ?? ""}
      autoComplete={AUTOCOMPLETE[field.kind]} value={value} onInput={e => onChange(e.currentTarget.value)}
      onBlur={link ? e => addScheme(e.currentTarget.value) : undefined} />
  );
}

function LongText({ maxWords, value, invalid, onChange }: {
  maxWords?: number; value: string; invalid: boolean; onChange: (v: string) => void;
}) {
  return (
    <>
      <textarea class={inputClass(invalid)} value={value} onInput={e => onChange(e.currentTarget.value)} />
      {maxWords && <span class="field__help" style="text-align:right">{wordCount(value)} / {maxWords} words</span>}
    </>
  );
}

function Select({ value, invalid, onChange, children }: {
  value: string; invalid: boolean; onChange: (v: string) => void; children: ComponentChildren;
}) {
  return (
    <select class={inputClass(invalid)} value={value} onChange={e => onChange(e.currentTarget.value)}>
      <option value="">Please choose…</option>
      {children}
    </select>
  );
}

function MultiChoice({ options, chosen, onChange }: {
  options: string[]; chosen: string[]; onChange: (chosen: string[]) => void;
}) {
  const toggle = (option: string, on: boolean) => {
    onChange(on ? [...chosen, option] : chosen.filter(o => o !== option));
  };
  return (
    <div class="stack-s">
      {options.map(option => (
        <label class="check">
          <input type="checkbox" checked={chosen.includes(option)} onChange={e => toggle(option, e.currentTarget.checked)} />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
}

/** Radio buttons and yes / no can't be switched off by themselves; optional questions get a button for it */
function ClearAnswer({ field, value, onClear }: { field: Field; value: Answer; onClear: () => void }) {
  if (field.required || value === undefined) return null;
  return <button type="button" class="link-btn small clear-answer" onClick={onClear}>Clear answer</button>;
}

function FileInput({ isCv, file, isNew, invalid, onFile, onRemove }: {
  isCv: boolean; file?: FileRef; isNew: boolean; invalid: boolean; onFile: (file: File) => void; onRemove: () => void;
}) {
  const choose = (input: HTMLInputElement) => {
    const chosen = input.files?.[0];
    input.value = "";   // the same file can be chosen again after removing it
    if (chosen) onFile(chosen);
  };
  const saved = file?.path && !isNew;
  return (
    <>
      <label class="upload" style={invalid ? "border-color:var(--p-red)" : ""}>
        <input type="file" accept={isCv ? ".pdf,application/pdf" : ".pdf,.png,.jpg,.jpeg,.docx,.pptx"}
          onChange={e => choose(e.currentTarget)} />
        {file ? (
          <span class="file-pill">
            <IconFile width={18} />
            {file.fileName} · {Math.round(file.size / 1024)} KB
            {saved ? " · saved in your profile (choose a file to replace it)" : ""}
          </span>
        ) : (
          <span>
            <strong style="color:var(--color-brand-blue)">Choose a file</strong>{" "}
            <span class="muted">{isCv ? "PDF, max. 10 MB" : "max. 10 MB"}</span>
          </span>
        )}
      </label>
      {file && <button type="button" class="link-btn small clear-answer" onClick={onRemove}>Remove file</button>}
    </>
  );
}
