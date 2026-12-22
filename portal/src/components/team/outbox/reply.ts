// Reply, Reply all and Forward: recipients, subject and quoted text, as in a mail program.
import type { SendResult } from "../../../lib/mail";
import type { Account, State } from "../../../lib/types";
import type { Item } from "./conversations";
import { fmtTime, sentContent, splitQuote } from "./mailContent";

export type Mode = "reply" | "replyAll" | "forward";

export const MODE_LABEL: Record<Mode, string> = { reply: "Reply", replyAll: "Reply all", forward: "Forward" };

const unique = (list: string[]) => [...new Set(list)];
const lower = (list: string[] = []) => list.map(x => x.toLowerCase());

/** All addresses in "Anna <a@x.de>, b@y.de" */
const addressesIn = (text = "") => unique(lower(text.match(/[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g) ?? []));

/** Addresses typed into To or Cc, separated by commas, semicolons or spaces */
export const typedAddresses = (text: string) => text.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);

/** Everyone in an email: who wrote it (empty for our own), To and Cc */
function involved(item: Item): { from: string[]; to: string[]; cc: string[] } {
  if (item.kind === "in") {
    const { fromEmail = "", to, cc } = item.msg;
    return { from: [fromEmail.toLowerCase()], to: addressesIn(to), cc: addressesIn(cc) };
  }
  const { to, moreTo = [], cc } = item.mail;
  return { from: [], to: lower([to, ...moreTo]), cc: lower(cc) };
}

/** Who a reply goes to; `ours`: our own addresses, left out of "Reply all" */
export function recipients(item: Item, mode: Mode, ours: string[]): { to: string[]; cc: string[] } {
  if (mode === "forward") return { to: [], cc: [] };
  const { from, to, cc } = involved(item);
  if (mode === "reply") return { to: [...from, ...to].slice(0, 1), cc: [] };
  const notOurs = (address: string) => !!address && !ours.includes(address);
  const replyTo = unique([...from, ...to]).filter(notOurs);
  return { to: replyTo, cc: cc.filter(x => notOurs(x) && !replyTo.includes(x)) };
}

/** The email that is answered or forwarded */
interface Original {
  from: string; to: string; subject: string; body: string; at: string;
  /** Message-ID and the ones before it, so mail programs keep the thread together */
  id?: string; references: string[];
}

export function originalOf(s: State, item: Item): Original {
  if (item.kind === "in") {
    const { msg } = item;
    return {
      from: msg.fromName ? `${msg.fromName} <${msg.fromEmail}>` : `<${msg.fromEmail}>`,
      to: msg.to ?? "", subject: msg.subject, body: splitQuote(msg.body)[0] || msg.body, at: msg.receivedAt,
      id: msg.messageId, references: msg.references,
    };
  }
  const { mail } = item;
  return {
    from: "OneAIM", to: [mail.to, ...(mail.moreTo ?? [])].join(", "), ...sentContent(s, mail), at: mail.at,
    id: mail.messageId, references: mail.references ?? [],
  };
}

function quoted(original: Original, mode: Mode): string {
  const { from, to, subject, body } = original;
  const date = fmtTime(original.at);
  if (mode === "forward") {
    const head = `From: ${from}\nDate: ${date}\nSubject: ${subject}\nTo: ${to}`;
    return `---------- Forwarded message ----------\n${head}\n\n${body}`;
  }
  const lines = body.split("\n").map(line => `> ${line}`);
  return `On ${date}, ${from} wrote:\n${lines.join("\n")}`;
}

/** What the composer starts with */
export function draftFor(original: Original, mode: Mode, acc: Account, name: string): { subject: string; body: string } {
  // Narrower than plainSubject in conversations.ts on purpose: this subject is really sent
  const subject = original.subject.replace(/^\s*((re|aw|fwd?|wg)\s*:\s*)+/i, "");
  const signature = `Best,\n${acc.name.split(" ")[0]}\nOneAIM${acc.city ? ` ${acc.city}` : ""}`;
  const text = `\n\n${signature}\n\n${quoted(original, mode)}`;
  if (mode === "forward") return { subject: `Fwd: ${subject}`, body: text };
  return { subject: `Re: ${subject}`, body: `Hi ${name.split(" ")[0]},\n\n${text}` };
}

export function resultText(result: SendResult, mode: Mode): string {
  if (result.skipped) return `Saved, not sent yet: ${result.skipped}`;
  if (result.failed) return "Sending failed, see the message below";
  return mode === "forward" ? "Forwarded" : "Reply sent";
}
