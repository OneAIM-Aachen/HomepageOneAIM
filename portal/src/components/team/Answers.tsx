// Everything an applicant submitted, rendered field by field. Used for
// applications (applicant drawer, CRM profile) and feedback forms.
import type {
  Answer, Application, CompanyEntry, Field, FileRef, Publication, ResearchGroupEntry, Submission,
} from "../../lib/types";
import { companyPeriod, researchGroupText } from "../../lib/affiliations";
import { fmtDate, NO_COMPANY, webUrl } from "../../lib/fields";
import { act } from "../ui/Ui";
import { formatPhone } from "../../lib/contact";
import { openFile as openStored } from "../../lib/files";
import { IconDownload, IconFile } from "../ui/Icons";

// ── Answers as text ──────────────────────────────────────────────────────

export function isFile(v: Answer): v is FileRef {
  return !!v && typeof v === "object" && !Array.isArray(v) && "fileName" in v;
}

/** "Title (2024) https://doi.org/…" */
export const publicationText = (p: Publication) => `${p.title} (${p.year})${p.url ? ` ${p.url}` : ""}`;

/** "Siemens Healthineers: Working student (Mar 2025 – today)" */
export const companyText = (c: CompanyEntry) => `${c.company}: ${c.position} (${companyPeriod(c)})`;

type ListEntry = CompanyEntry | ResearchGroupEntry | Publication;
function entryText(entry: ListEntry): string {
  if ("group" in entry) return researchGroupText(entry);
  if ("title" in entry) return publicationText(entry);
  return companyText(entry);
}

export function answerText(v: Answer): string {
  if (v === undefined || v === null || v === "") return "–";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (v === NO_COMPANY) return "No company yet";
  if (!Array.isArray(v)) return String(v);
  if (!v.length) return "–";
  if (typeof v[0] !== "object") return v.join(", ");
  return (v as ListEntry[]).map(entryText).join("\n");
}

// ── Files ────────────────────────────────────────────────────────────────

/** Opens the file with a short-lived link (the storage is private) */
export function openFile(f: FileRef) {
  act(() => openStored(f));
}

export function FileCard({ file, label, sub }: { file: FileRef; label?: string; sub?: string }) {
  return (
    <div class="file-card">
      <span class="file-card__icon"><IconFile width={22} /></span>
      <div style="flex:1;min-width:0">
        {label && <span class="overline" style="font-size:10.5px">{label}</span>}
        <strong>{file.fileName}</strong>
        <span class="muted small">{Math.round(file.size / 1024)} KB{sub ? ` · ${sub}` : ""}</span>
      </div>
      <button class="btn btn--secondary btn--sm" onClick={() => openFile(file)}>Open</button>
      <button class="icon-btn" aria-label={`Download ${file.fileName}`} onClick={() => openFile(file)}>
        <IconDownload />
      </button>
    </div>
  );
}

// ── Questions and answers ────────────────────────────────────────────────

export function Answers({ app, sub }: { app: Application; sub: Submission }) {
  return <FieldAnswers fields={app.fields} answers={sub.answers} at={sub.submittedAt} />;
}

/** Answers to a list of questions (application form, feedback form) */
export function FieldAnswers({ fields, answers, at }: { fields: Field[]; answers: Record<string, Answer>; at: string }) {
  return (
    <dl class="qa">
      {fields.map(f => (
        <div>
          <dt>{f.label}</dt>
          <dd><AnswerValue field={f} value={answers[f.id]} at={at} /></dd>
        </div>
      ))}
    </dl>
  );
}

function AnswerValue({ field, value, at }: { field: Field; value: Answer; at: string }) {
  if (isFile(value)) return <FileCard file={value} sub={`uploaded ${fmtDate(at)}`} />;
  const link = field.kind === "url" || field.kind === "linkedin" ? webUrl(String(value)) : undefined;
  if (link) return <a href={link} target="_blank" rel="noopener noreferrer">{String(value)}</a>;
  if (field.kind === "email" && value) return <a href={`mailto:${value}`}>{String(value)}</a>;
  if (field.kind === "phone" && typeof value === "string") return <>{formatPhone(value)}</>;
  return <>{answerText(value)}</>;
}
