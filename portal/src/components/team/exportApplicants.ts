// Export of ticked applicants (Applicants tab, bulk bar):
//   • contacts file (.vcf) for the phone: "Name – program tag", phone, email
//   • CSV with everything from the application, one column per question.
//     Profile questions (studies, companies …) fall back to the network profile
//     when the answer isn't stored with the submission (e.g. example data).
import type { Answer, Application, FieldKind, Person, Submission } from "../../lib/types";
import { answerText, isFile } from "./Answers";
import { applicantCity, fmtDate, STATUS_LABEL } from "../../lib/fields";

type Row = { sub: Submission; person: Person };

/** "AIM Connect Munich WS 26/27" (in joint rounds the applicant's own city) */
const programTag = (app: Application, sub: Submission) =>
  [app.tags.program, applicantCity(app, sub.answers), app.tags.semester].filter(Boolean).join(" ");

/** Phone number from the profile, else from the form */
function phoneOf(app: Application, { sub, person }: Row): string {
  if (person.phone) return person.phone;
  const f = app.fields.find(x => x.kind === "phone");
  const v = f && sub.answers[f.id];
  return typeof v === "string" ? v : "";
}

function download(content: string, fileName: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const fileBase = (app: Application) =>
  `oneaim-${[app.tags.program, app.tags.location, app.tags.semester].join("-")}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");

// vCard text values: escape backslash, comma, semicolon and line breaks
const vc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, m => `\\${m}`).replace(/\r?\n/g, "\\n");

export function exportContacts(app: Application, rows: Row[]) {
  const cards = rows.map(r => {
    const name = `${r.person.name} – ${programTag(app, r.sub)}`;
    const phone = phoneOf(app, r);
    return [
      "BEGIN:VCARD", "VERSION:3.0",
      `N:;${vc(name)};;;`, `FN:${vc(name)}`,
      ...(phone ? [`TEL;TYPE=CELL:${vc(phone)}`] : []),
      ...(r.person.email ? [`EMAIL;TYPE=INTERNET:${vc(r.person.email)}`] : []),
      "END:VCARD",
    ].join("\r\n");
  });
  download(cards.join("\r\n") + "\r\n", `${fileBase(app)}-contacts.vcf`, "text/vcard");
}

/** The person's profile value for a profile question */
function profileValue(kind: FieldKind, p: Person): Answer | undefined {
  switch (kind) {
    case "firstName": return p.firstName;
    case "lastName": return p.lastName;
    case "name": return p.name;
    case "email": return p.email;
    case "phone": return p.phone;
    case "linkedin": return p.linkedin;
    case "university": return p.universities;
    case "studyProgram": return p.studyPrograms;
    case "company": return p.companies;
    case "researchGroup": return p.researchGroups;
    case "publications": return p.publications;
    case "semester": return p.semester;
    case "degree": return p.degree;
    case "cv": return p.cv;
    default: return undefined;
  }
}

const cell = (v: Answer | undefined) => {
  if (isFile(v)) return v.fileName;
  const t = answerText(v as Answer);
  return t === "–" ? "" : t;
};

// Name and contact come first in every export; the form's own name/contact questions aren't repeated
const CONTACT_KINDS: FieldKind[] = ["firstName", "lastName", "name", "email", "phone"];
// Always included (from the form, else the profile), even if the form doesn't ask for them
const PROFILE_COLUMNS: [FieldKind, string][] = [
  ["university", "University affiliations"], ["studyProgram", "Study programs"], ["company", "Company affiliations"],
  ["semester", "Semester"], ["degree", "Degree"], ["linkedin", "LinkedIn"],
];

export function exportCsv(app: Application, rows: Row[]) {
  const fixed = PROFILE_COLUMNS.map(([kind, label]) => ({ kind, label, field: app.fields.find(f => f.kind === kind) }));
  const others = app.fields.filter(f => !CONTACT_KINDS.includes(f.kind) && !PROFILE_COLUMNS.some(([k]) => k === f.kind));
  const value = (r: Row, kind: FieldKind, id?: string) => {
    const a = id ? r.sub.answers[id] : undefined;
    return cell(cell(a) ? a : profileValue(kind, r.person));
  };
  const head = ["First name", "Last name", "Email", "Phone", "Status", "Submitted", ...fixed.map(c => c.field?.label ?? c.label), ...others.map(f => f.label)];
  const lines = rows.map(r => [
    r.person.firstName || r.person.name, r.person.lastName, r.person.email, phoneOf(app, r),
    STATUS_LABEL[r.sub.status], fmtDate(r.sub.submittedAt),
    ...fixed.map(c => value(r, c.kind, c.field?.id)),
    ...others.map(f => value(r, f.kind, f.id)),
  ]);
  const csv = [head, ...lines].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  // BOM, so Excel shows umlauts correctly
  download("\uFEFF" + csv, `${fileBase(app)}.csv`, "text/csv;charset=utf-8");
}
