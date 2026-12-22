// Team portal: the network board. Approve or decline posts members
// submitted, write posts (published right away), edit and take posts down.
import { useState } from "preact/hooks";
import type { Account } from "../../lib/types";
import { createPost, deletePost, reviewPost, updatePost, useStore } from "../../lib/store";
import { isPast, PostCard, PostForm, type Post } from "../network/Board";
import { TeamShell, PageHead } from "./TeamShell";
import { act, actOk, confirmDialog, Field, Modal } from "../ui/Ui";
import { IconPlus } from "../ui/Icons";
import { areaHref } from "../../lib/areas";

export default function BoardPage() {
  return <TeamShell active="board">{acc => <Board acc={acc} />}</TeamShell>;
}

type Tab = "live" | "past" | "declined";
const TABS: [Tab, string][] = [["live", "On the board"], ["past", "Past"], ["declined", "Declined"]];

function Board({ acc }: { acc: Account }) {
  const posts = useStore(x => x.posts);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState<Post | null>(null);
  const [declining, setDeclining] = useState<Post | null>(null);
  const [tab, setTab] = useState<Tab>("live");

  const pending = posts.filter(p => p.status === "pending");
  const published = posts.filter(p => p.status === "published");
  const lists: Record<Tab, Post[]> = {
    live: published.filter(p => !isPast(p)),
    past: published.filter(isPast),
    declined: posts.filter(p => p.status === "rejected"),
  };

  const publish = (p: Post) => act(() => reviewPost(p.id, "published", acc), "Published");
  const takeDown = (p: Post) => act(() => reviewPost(p.id, "pending", acc), "Taken off the board");
  const remove = async (p: Post) => {
    const sure = await confirmDialog({
      title: "Delete this post?", message: p.title, danger: true, confirmLabel: "Delete",
    });
    if (sure) act(() => deletePost(p.id), "Post deleted");
  };

  return (
    <div class="stack">
      <PageHead overline="Board" title="Manage posts in the network"
        sub={"Jobs, events and news on the network site. Members' posts appear after a team member approves them; your own "
          + "posts go live right away."}
        actions={<>
          <a class="btn btn--secondary" href={areaHref("network", "/board")} target="_blank" rel="noopener">
            View on network site
          </a>
          <button class="btn btn--primary" onClick={() => setWriting(true)}><IconPlus width={18} />New post</button>
        </>} />

      <section class="stack-s">
        <h2 style="font-size:1.15rem">Waiting for approval{pending.length ? ` (${pending.length})` : ""}</h2>
        {pending.length === 0 && <p class="muted small">Nothing to review.</p>}
        <div class="board">
          {pending.map(p => (
            <PostCard post={p}>
              <button class="btn btn--primary btn--sm" onClick={() => publish(p)}>Approve</button>
              <button class="btn btn--secondary btn--sm" onClick={() => setEditing(p)}>Edit</button>
              <span class="spacer" />
              <button class="btn btn--ghost btn--sm" style="color:var(--p-red)" onClick={() => setDeclining(p)}>
                Decline
              </button>
            </PostCard>
          ))}
        </div>
      </section>

      <div class="tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button class={`tab ${tab === key ? "is-active" : ""}`} onClick={() => setTab(key)}>
            {label}<span class="count">{lists[key].length}</span>
          </button>
        ))}
      </div>
      {lists[tab].length === 0 && <div class="empty">No posts here.</div>}
      <div class="board">
        {lists[tab].map(p => (
          <PostCard post={p} status>
            <button class="btn btn--secondary btn--sm" onClick={() => setEditing(p)}>Edit</button>
            {p.status === "published"
              ? <button class="btn btn--ghost btn--sm" onClick={() => takeDown(p)}>Take down</button>
              : <button class="btn btn--ghost btn--sm" onClick={() => publish(p)}>Publish</button>}
            <span class="spacer" />
            <button class="btn btn--ghost btn--sm" style="color:var(--p-red)" onClick={() => remove(p)}>Delete</button>
          </PostCard>
        ))}
      </div>

      {writing && (
        <PostForm title="New post" submitLabel="Publish" note="Published right away on the network site."
          onClose={() => setWriting(false)}
          onSubmit={async draft => {
            if (await actOk(() => createPost(draft, acc), "Post published")) setWriting(false);
          }} />
      )}
      {editing && (
        <PostForm title="Edit post" submitLabel="Save" initial={editing}
          note={editing.status === "pending"
            ? `Submitted by ${editing.authorName}. Saving doesn't publish it yet; use “Approve”.`
            : undefined}
          onClose={() => setEditing(null)}
          onSubmit={async draft => {
            if (await actOk(() => updatePost(editing.id, draft), "Saved")) setEditing(null);
          }} />
      )}
      {declining && (
        <DeclineModal post={declining} onClose={() => setDeclining(null)}
          onDecline={async note => {
            if (await actOk(() => reviewPost(declining.id, "rejected", acc, note), "Declined")) setDeclining(null);
          }} />
      )}
    </div>
  );
}

function DeclineModal({ post, onClose, onDecline }: {
  post: Post; onClose: () => void; onDecline: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Modal title="Decline this post?" onClose={onClose}>
      <div class="stack">
        <p><strong>{post.title}</strong> by {post.authorName}</p>
        <Field label="Note for the author" help="Optional. They see it with their submission on the network site.">
          <textarea class="input" rows={3} value={note} onInput={e => setNote(e.currentTarget.value)} />
        </Field>
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button class="btn btn--primary" onClick={() => onDecline(note)}>Decline</button>
        </div>
      </div>
    </Modal>
  );
}
