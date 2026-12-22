// Network board pieces shared by the network site and the team portal:
// a post card and the form to write / edit a post.
import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { fmtDate, realToday } from "../../lib/fields";
import { DateInput, useUnfinished } from "../ui/DateInput";
import { IconExternal } from "../ui/Icons";
import { Field, Modal } from "../ui/Ui";

export type PostKind = "job" | "event" | "other";

export interface Post {
  id: string;
  kind: PostKind;
  title: string;
  organization?: string;
  location?: string;
  /** Event date / application deadline */
  date?: string;
  link?: string;
  body: string;
  status: "pending" | "published" | "rejected";
  authorName: string;
  authorIsTeam: boolean;
  reviewNote?: string;
  reviewedBy?: string;
  createdAt: string;
  /** Written by the signed-in member (network site) */
  mine?: boolean;
}

export type PostDraft = Pick<Post, "kind" | "title" | "organization" | "location" | "date" | "link" | "body">;

export const POST_KINDS: PostKind[] = ["job", "event", "other"];
export const KIND_LABEL: Record<PostKind, string> = { job: "Job", event: "Event", other: "News" };
const KIND_CHIP: Record<PostKind, string> = { job: "chip--blue", event: "chip--purple", other: "chip--gray" };
const dateLabel = (kind: PostKind) => (kind === "job" ? "Apply by" : "Date");

/** Event in the past / deadline passed */
export const isPast = (p: Pick<Post, "date">) => !!p.date && p.date < realToday();

// ── Card ─────────────────────────────────────────────────────────────────

/** Longer texts are cut after this many letters, until "Read more" */
const SHORT_TEXT = 320;

/** `status`: also show whether the post was approved. Buttons go in `children`. */
export function PostCard({ post, children, status }: { post: Post; children?: ComponentChildren; status?: boolean }) {
  const [more, setMore] = useState(false);
  const isJob = post.kind === "job";
  const rejected = status && post.status === "rejected";
  const long = post.body.length > SHORT_TEXT;
  const body = long && !more ? `${post.body.slice(0, SHORT_TEXT).trimEnd()}…` : post.body;
  const date = post.date && `${dateLabel(post.kind)} ${fmtDate(post.date)}`;
  const details = [post.organization, post.location, date].filter(Boolean).join(" · ");
  return (
    <article class={`card post ${isPast(post) ? "post--past" : ""}`}>
      <div class="row" style="gap:8px">
        <span class={`chip ${KIND_CHIP[post.kind]}`}>{KIND_LABEL[post.kind]}</span>
        {status && post.status === "pending" && <span class="chip chip--amber">Waiting for approval</span>}
        {rejected && <span class="chip chip--red">Not published</span>}
        {isPast(post) && <span class="chip chip--outline">{isJob ? "Deadline passed" : "Past"}</span>}
        <span class="spacer" />
        <span class="muted small">{fmtDate(post.createdAt)}</span>
      </div>
      <h3 class="post__title">{post.title}</h3>
      {details && <p class="small post__meta">{details}</p>}
      <p class="post__body">{body}</p>
      {long && (
        <button class="btn btn--ghost btn--sm" style="align-self:flex-start" onClick={() => setMore(!more)}>
          {more ? "Show less" : "Read more"}
        </button>
      )}
      {rejected && post.reviewNote && <p class="small field__error">Note from the team: {post.reviewNote}</p>}
      <div class="row" style="gap:8px">
        {post.link && (
          <a class="btn btn--secondary btn--sm" href={post.link} target="_blank" rel="noopener noreferrer">
            {isJob ? "To the job" : "More info"} <IconExternal width={14} />
          </a>
        )}
        <span class="spacer" />
        <span class="muted small">by {post.authorName}{post.authorIsTeam ? " (OneAIM team)" : ""}</span>
      </div>
      {children && (
        <div class="row" style="gap:8px;border-top:1px solid var(--p-line);padding-top:12px">{children}</div>
      )}
    </article>
  );
}

// ── Form ─────────────────────────────────────────────────────────────────

const TITLE_EXAMPLE: Record<PostKind, string> = {
  job: "e.g. Working student Medical AI (m/f/d)", event: "e.g. Health Hackathon Munich", other: "",
};

/** "github.com/x" is fine: https:// is added automatically */
function fullLink(typed: string | undefined): string | undefined {
  const link = typed?.trim();
  if (!link) return undefined;
  return /^https?:\/\//i.test(link) ? link : `https://${link}`;
}

export function PostForm({ initial, title, submitLabel, note, onSubmit, onClose }: {
  initial?: PostDraft; title: string; submitLabel: string; note?: string;
  onSubmit: (d: PostDraft) => Promise<unknown>; onClose: () => void;
}) {
  const [draft, setDraft] = useState<PostDraft>(initial ?? { kind: "job", title: "", body: "" });
  const update = (patch: Partial<PostDraft>) => setDraft(old => ({ ...old, ...patch }));
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const unfinished = useUnfinished();

  const isJob = draft.kind === "job";
  const link = fullLink(draft.link);
  const linkOk = !link || /^https?:\/\/[^\s.]+\.\S+$/.test(link);
  const valid = draft.title.trim().length >= 3 && draft.body.trim() && linkOk && !unfinished.any;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (sending.current) return;   // no second post from a double click or Enter
    sending.current = true;
    setBusy(true);
    try {
      await onSubmit({ ...draft, link });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} wide>
      <form class="stack" onSubmit={submit}>
        {note && <p class="muted small">{note}</p>}
        <div class="row" style="gap:6px" role="group" aria-label="Type">
          {POST_KINDS.map(kind => (
            <button type="button" class={`chip-btn ${draft.kind === kind ? "is-active" : ""}`} onClick={() => update({ kind })}>
              {KIND_LABEL[kind]}
            </button>
          ))}
        </div>
        <Field label="Title" required>
          <input class="input" maxLength={140} placeholder={TITLE_EXAMPLE[draft.kind]} value={draft.title}
            onInput={e => update({ title: e.currentTarget.value })} />
        </Field>
        <div class="grid-2">
          <Field label={isJob ? "Company" : "Organizer"}>
            <input class="input" maxLength={120} value={draft.organization ?? ""}
              onInput={e => update({ organization: e.currentTarget.value })} />
          </Field>
          <Field label="Location">
            <input class="input" maxLength={120} placeholder="City, or Online" value={draft.location ?? ""}
              onInput={e => update({ location: e.currentTarget.value })} />
          </Field>
          <Field label={dateLabel(draft.kind)}>
            <DateInput value={draft.date} onChange={date => update({ date: date || undefined })}
              onUnfinished={unfinished.report} />
          </Field>
          <Field label="Link" error={linkOk ? undefined : "Please enter a valid link, e.g. example.com/jobs."}>
            <input class="input" type="text" inputMode="url" placeholder="e.g. example.com/jobs" value={draft.link ?? ""}
              onInput={e => update({ link: e.currentTarget.value })} />
          </Field>
        </div>
        <Field label="Description" required>
          <textarea class="input" rows={7} maxLength={5000} value={draft.body}
            onInput={e => update({ body: e.currentTarget.value })} />
        </Field>
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button class="btn btn--primary" disabled={!valid || busy}>{busy ? "Saving…" : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
