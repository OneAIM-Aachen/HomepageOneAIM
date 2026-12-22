// Checks of the answers in an application or feedback form.
import { companyProblem, publicationProblem, researchGroupProblem } from "../../lib/affiliations";
import { emailProblem, storedPhoneProblem } from "../../lib/contact";
import { EMAIL_RE } from "../../lib/fields";
import type { Answer, CompanyEntry, Field, Publication, ResearchGroupEntry } from "../../lib/types";

export const isLink = (field: Field) => field.kind === "url" || field.kind === "linkedin";

export const wordCount = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

/** "github.com/x" → "https://github.com/x" (links typed without https://) */
export function withScheme(link: string): string {
  const trimmed = link.trim();
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  return trimmed && !hasScheme ? `https://${trimmed}` : trimmed;
}

/** The answers with https:// in front of links where it's missing */
export function withFullLinks(fields: Field[], answers: Record<string, Answer>): Record<string, Answer> {
  const result = { ...answers };
  for (const field of fields.filter(isLink)) {
    const link = result[field.id];
    if (typeof link === "string") result[field.id] = withScheme(link);
  }
  return result;
}

/** What is wrong with an answer, or null. `dateStarted`: a date is typed in, but not to the end. */
export function fieldProblem(field: Field, value: Answer, dateStarted: boolean): string | null {
  const required = !!field.required;
  switch (field.kind) {
    case "company":
      return companyProblem(value as CompanyEntry[] | string | undefined, required);
    case "researchGroup":
      return researchGroupProblem(value as ResearchGroupEntry[] | undefined, required);
    case "publications":
      return publicationProblem(value as Publication[] | undefined, required);
    case "yesno":
      return required && value === undefined ? "Please answer yes or no." : null;
    case "date":
      if (dateStarted) return required ? "Please enter a full date." : "Please finish the date, or clear it.";
  }
  const empty = value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
  if (empty) return required ? "This field is required." : null;
  return textProblem(field, String(value));
}

/** What is wrong with a filled-in answer, or null */
function textProblem(field: Field, text: string): string | null {
  switch (field.kind) {
    case "email":
      return EMAIL_RE.test(text) ? null : "Please enter a valid email address.";
    case "phone":
      return storedPhoneProblem(text);
    case "url":
    case "linkedin":
      return /^https?:\/\/\S+\.\S+/.test(text) ? null : "Please enter a full link starting with https://";
    case "longText": {
      const tooLong = field.maxWords && wordCount(text) > field.maxWords;
      return tooLong ? `Please stay within ${field.maxWords} words.` : null;
    }
    default:
      return null;
  }
}

/** Email addresses whose domain doesn't exist or can't receive email: field id → error text (takes a moment) */
export async function emailDomainProblems(fields: Field[], answers: Record<string, Answer>): Promise<Record<string, string>> {
  const problems: Record<string, string> = {};
  for (const field of fields) {
    if (field.kind !== "email" || !answers[field.id]) continue;
    const problem = await emailProblem(String(answers[field.id]));
    if (problem) problems[field.id] = problem;
  }
  return problems;
}
