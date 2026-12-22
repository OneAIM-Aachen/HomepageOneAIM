// Text of one email: what is shown for a sent email, its kind and its quoted history.
import { renderTemplate } from "../../../lib/store";
import { TEMPLATE_LABEL } from "../../../lib/fields";
import type { MailKind, SentEmail, State, TemplateKey } from "../../../lib/types";

const timeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "3 Mar, 14:05" */
export const fmtTime = (iso: string) => timeFormat.format(new Date(iso));

/** Emails that don't come from a template of the application */
const OTHER_KINDS: Record<Exclude<MailKind, TemplateKey>, string> = {
  reply: "Team email",
  event_signup: "Event sign-up",
  round_alert: "City updates",
  account: "Account email",
};

const isTemplate = (kind: MailKind): kind is TemplateKey => kind in TEMPLATE_LABEL;

export const kindLabel = ({ type }: SentEmail) => (isTemplate(type) ? TEMPLATE_LABEL[type] : OTHER_KINDS[type]);

/** Stored text once sent; before that a preview from the template */
export function sentContent(s: State, mail: SentEmail): { subject: string; body: string } {
  if (mail.subject || !isTemplate(mail.type)) return { subject: mail.subject, body: mail.body };
  const app = s.applications.find(a => a.id === mail.applicationId);
  if (!app) return { subject: "(application deleted)", body: "" };
  const sub = s.submissions.find(x => x.id === mail.submissionId);
  const template = app.templates[mail.type];
  const person = { name: mail.toName };
  return {
    subject: renderTemplate(template.subject, app, person, sub),
    body: renderTemplate(template.body, app, person, sub),
  };
}

/** Splits off quoted history ("> …" or "On … wrote:") so threads stay readable */
export function splitQuote(body: string): [text: string, quoted: string] {
  const lines = body.split("\n");
  const start = lines.findIndex((line, i) => {
    const introducesQuote = /^(On|Am) .+(wrote|schrieb):?\s*$/.test(line) && !!lines[i + 1]?.startsWith(">");
    return line.startsWith(">") || introducesQuote;
  });
  if (start <= 0) return [body, ""];
  return [lines.slice(0, start).join("\n").trimEnd(), lines.slice(start).join("\n")];
}
