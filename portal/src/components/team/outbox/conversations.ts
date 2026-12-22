// Received and sent emails as conversations: one per email address, linked to
// the person's profile and applications where there is one.
import { applicantCity, isAllCities } from "../../../lib/fields";
import { conversationKey } from "../../../lib/mail";
import type { Application, InboxMessage, SentEmail, State, Submission } from "../../../lib/types";
import { sentContent } from "./mailContent";

export type Item = { kind: "in"; at: string; msg: InboxMessage } | { kind: "out"; at: string; mail: SentEmail };

/** Stays the same when the data is loaded again */
export const itemId = (item: Item) => (item.kind === "in" ? item.msg.id : item.mail.id);

export interface LinkedApp { sub: Submission; app: Application }

export interface Conversation {
  key: string;
  personId?: string;
  email: string;
  name: string;
  /** Oldest first (shown newest first) */
  items: Item[];
  /** Time and subject of the newest email */
  last: string;
  lastSubject: string;
  unread: number;
  /** Cities of the person's applications and of the emails' applications */
  cities: Set<string>;
  /** The person's applications, newest first */
  apps: LinkedApp[];
}

const subjectOf = (s: State, item: Item) =>
  (item.kind === "in" ? item.msg.subject : sentContent(s, item.mail).subject);

/** Applications of every person, newest first */
function appsByPerson(s: State): Map<string, LinkedApp[]> {
  const applications = new Map(s.applications.map(a => [a.id, a]));
  const byPerson = new Map<string, LinkedApp[]>();
  for (const sub of s.submissions) {
    const app = applications.get(sub.applicationId);
    if (!app) continue;
    const list = byPerson.get(sub.personId) ?? [];
    list.push({ sub, app });
    byPerson.set(sub.personId, list);
  }
  for (const list of byPerson.values()) list.sort((a, b) => b.sub.submittedAt.localeCompare(a.sub.submittedAt));
  return byPerson;
}

export function buildConversations(s: State): Conversation[] {
  // Looked up for every email, so by id instead of searching the lists each time
  const people = new Map(s.people.map(p => [p.id, p]));
  const applications = new Map(s.applications.map(a => [a.id, a]));
  const submissions = new Map(s.submissions.map(x => [x.id, x]));
  const appsOf = appsByPerson(s);
  const conversations = new Map<string, Conversation>();

  // One conversation per address; a linked profile gives it the person's name
  const conversationWith = (email: string, name: string, personId?: string): Conversation => {
    const key = conversationKey(email);
    const existing = conversations.get(key);
    if (existing) {
      if (personId && !existing.personId) Object.assign(existing, { personId, name });
      return existing;
    }
    const created: Conversation = {
      key, personId, email, name, items: [], last: "", lastSubject: "", unread: 0, cities: new Set(), apps: [],
    };
    conversations.set(key, created);
    return created;
  };
  const addCity = (c: Conversation, city: string | undefined) => {
    if (city) c.cities.add(city);
  };

  for (const msg of s.inbox) {
    const person = msg.personId ? people.get(msg.personId) : undefined;
    const name = person?.name ?? msg.fromName ?? msg.fromEmail ?? "Unknown sender";
    const c = conversationWith(msg.fromEmail ?? person?.email ?? "", name, msg.personId);
    c.items.push({ kind: "in", at: msg.receivedAt, msg });
    if (!msg.readAt) c.unread++;
    const sub = msg.submissionId ? submissions.get(msg.submissionId) : undefined;
    const app = sub && applications.get(sub.applicationId);
    if (app) addCity(c, applicantCity(app, sub.answers));
  }
  for (const mail of s.outbox) {
    const person = mail.personId ? people.get(mail.personId) : undefined;
    const c = conversationWith(mail.to || person?.email || "", person?.name ?? mail.toName, mail.personId);
    c.items.push({ kind: "out", at: mail.at, mail });
    const app = mail.applicationId ? applications.get(mail.applicationId) : undefined;
    // Joint rounds count for the applicant's city (added below), not for "All cities"
    if (app && !isAllCities(app)) addCity(c, app.tags.location);
  }
  for (const c of conversations.values()) {
    c.items.sort((a, b) => a.at.localeCompare(b.at));
    const newest = c.items[c.items.length - 1]!;
    c.last = newest.at;
    c.lastSubject = subjectOf(s, newest);
    c.apps = (c.personId && appsOf.get(c.personId)) || [];
    for (const { sub, app } of c.apps) addCity(c, applicantCity(app, sub.answers));
  }
  return [...conversations.values()].sort((a, b) => b.last.localeCompare(a.last));
}

/** "Re: AW: Fwd: Your interview" → "your interview" */
const plainSubject = (subject: string) =>
  subject.replace(/^\s*((re|aw|fwd?|wg|antw)\s*(\[\d+\])?\s*:\s*)+/i, "").trim().toLowerCase();

/** What an email shares with the others of its exchange: Message-IDs in the reply headers, and the subject */
function exchangeKeys(s: State, item: Item): string[] {
  const mail = item.kind === "in" ? item.msg : item.mail;
  const ids = [mail.messageId, ...(mail.references ?? [])].filter(Boolean).map(id => `id:${id}`);
  const subject = plainSubject(subjectOf(s, item));
  return subject ? [...ids, `subject:${subject}`] : ids;
}

/**
 * Splits one person's emails into exchanges: emails that answer each other or
 * have the same subject apart from "Re:". Returns a number per email that is
 * the same for all emails of an exchange.
 */
export function exchangesOf(s: State, items: Item[]): Map<Item, number> {
  // Every email starts as its own exchange and points to itself. Emails with a
  // common key are joined: one exchange then points to the other.
  const pointsTo = items.map((_, i) => i);
  const exchangeOf = (i: number): number => {
    let current = i;
    while (pointsTo[current] !== current) current = pointsTo[current]!;
    return current;
  };
  const firstWithKey = new Map<string, number>();
  items.forEach((item, i) => {
    for (const key of exchangeKeys(s, item)) {
      const first = firstWithKey.get(key);
      if (first === undefined) firstWithKey.set(key, i);
      else pointsTo[exchangeOf(i)] = exchangeOf(first);
    }
  });
  return new Map(items.map((item, i) => [item, exchangeOf(i)]));
}
