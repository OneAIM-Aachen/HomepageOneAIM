// Blueprints: reusable application forms, feedback forms and scorecards.
import { useState } from "preact/hooks";
import { fmtDate, plural } from "../../lib/fields";
import { same } from "../../lib/same";
import {
  createBlueprint, deleteBlueprint, deleteScorecardTemplate, formOptionsFromState, getState, saveBlueprint,
  saveScorecardTemplate, useStore,
} from "../../lib/store";
import type { Blueprint, Scorecard } from "../../lib/types";
import { FormRenderer } from "../apply/FormRenderer";
import { IconCopy, IconPlus, IconTrash } from "../ui/Icons";
import { act, actOk, confirmDialog, Field, Modal, useLeaveGuard, useParam } from "../ui/Ui";
import { FormBuilder } from "./FormBuilder";
import { ScorecardEditor, scorecardValid } from "./Review";
import { PageHead, TeamShell } from "./TeamShell";

type Kind = Blueprint["kind"];

export default function BlueprintsPage() {
  const id = useParam("id");
  const startNew = useParam("new") === "1";
  return (
    <TeamShell active="blueprints">
      {() => (id ? <Editor id={id} /> : <List startNew={startNew} />)}
    </TeamShell>
  );
}

// ── Overview ─────────────────────────────────────────────────────────────

function List({ startNew }: { startNew: boolean }) {
  const [creating, setCreating] = useState<Kind | null>(startNew ? "application" : null);
  return (
    <div class="stack" style="gap:22px">
      <PageHead overline="Blueprints" title="Forms & scorecards"
        sub={"Reusable forms: application forms, feedback forms for participants and scorecards. Applications get a copy, "
          + "so editing a blueprint never changes existing applications."}
        actions={(
          <button class="btn btn--primary" onClick={() => setCreating("application")}>
            <IconPlus width={18} />New blueprint
          </button>
        )} />

      <BlueprintGrid kind="application" />

      <section class="stack">
        <div class="row row--between" style="align-items:flex-end">
          <div class="stack-s">
            <h2>Feedback forms</h2>
            <p class="muted small">
              Questions for the participants after a program. Pick one in an application under “Participant feedback”; it's
              copied there and the link is sent at the time you set.
            </p>
          </div>
          <button class="btn btn--secondary" onClick={() => setCreating("feedback")}>
            <IconPlus width={18} />New feedback form
          </button>
        </div>
        <BlueprintGrid kind="feedback" />
      </section>

      <ScorecardTemplates />

      {creating && <NewBlueprint kind={creating} onKind={setCreating} onClose={() => setCreating(null)} />}
    </div>
  );
}

function NewBlueprint({ kind, onKind, onClose }: { kind: Kind; onKind: (kind: Kind) => void; onClose: () => void }) {
  const blueprints = useStore(s => s.blueprints);
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const feedback = kind === "feedback";

  const switchKind = (next: Kind) => {
    onKind(next);
    setCopyFrom("");
  };
  const create = async () => {
    const id = await act(() => createBlueprint(name, blueprints.find(b => b.id === copyFrom), kind));
    if (id) window.location.href = `/blueprints?id=${id}`;
  };

  return (
    <Modal title={feedback ? "New feedback form" : "New blueprint"} onClose={onClose}>
      <Field label="Type" required
        help={"Application forms are filled in by applicants; feedback forms are sent to participants after a program. "
          + "They can't be swapped later."}>
        <div class="row" style="gap:8px">
          <button type="button" class={`btn btn--sm ${feedback ? "btn--secondary" : "btn--primary"}`}
            onClick={() => switchKind("application")}>Application form</button>
          <button type="button" class={`btn btn--sm ${feedback ? "btn--primary" : "btn--secondary"}`}
            onClick={() => switchKind("feedback")}>Feedback form</button>
        </div>
      </Field>
      <Field label="Name" required>
        <input class="input" value={name} onInput={e => setName(e.currentTarget.value)} autoFocus
          placeholder={feedback ? "e.g. AIM Connect – feedback" : "e.g. AIM Connect – short form"} />
      </Field>
      <Field label="Start from">
        <select class="input" value={copyFrom} onChange={e => setCopyFrom(e.currentTarget.value)}>
          <option value="">{feedback ? "Empty form" : "Empty form (name + email)"}</option>
          {blueprints.filter(b => b.kind === kind).map(b => <option value={b.id}>Copy of “{b.name}”</option>)}
        </select>
      </Field>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!name.trim()} onClick={create}>
          {feedback ? "Create feedback form" : "Create blueprint"}
        </button>
      </div>
    </Modal>
  );
}

function BlueprintGrid({ kind }: { kind: Kind }) {
  const s = useStore(x => x);
  const list = s.blueprints.filter(b => b.kind === kind);
  if (!list.length) return <div class="empty">No {kind === "feedback" ? "feedback forms" : "blueprints"} yet.</div>;
  const copies: { blueprintName: string }[] = kind === "feedback" ? s.feedbacks : s.applications;
  return (
    <div class="app-grid">
      {list.map(b => <BlueprintCard blueprint={b} used={copies.filter(x => x.blueprintName === b.name).length} />)}
    </div>
  );
}

const shorten = (text: string) => (text.length > 26 ? `${text.slice(0, 24)}…` : text);

function BlueprintCard({ blueprint, used }: { blueprint: Blueprint; used: number }) {
  const { id, name, description, fields } = blueprint;
  const feedback = blueprint.kind === "feedback";
  // Application forms start with first and last name, which would say nothing here
  const examples = feedback ? fields.slice(0, 5) : fields.slice(2, 7);

  const duplicate = () =>
    act(() => createBlueprint(`${name} (copy)`, blueprint), feedback ? "Feedback form duplicated" : "Blueprint duplicated");
  const remove = async () => {
    const ok = await confirmDialog({
      title: "Delete blueprint?", danger: true, confirmLabel: "Delete blueprint", message: deleteMessage(blueprint),
    });
    if (ok) act(() => deleteBlueprint(id), "Blueprint deleted");
  };

  return (
    <div class="card stack-s" style="gap:12px">
      <div class="row row--between" style="align-items:flex-start">
        <a href={`/blueprints?id=${id}`} style="font-weight:800;font-size:1.05rem;color:var(--color-text-heading)">{name}</a>
        <span class="chip">{fields.length} {feedback ? "questions" : "fields"}</span>
      </div>
      <p class="muted small" style="min-height:40px">{description || "No description."}</p>
      <div class="row" style="flex-wrap:wrap;gap:6px">
        {examples.map(f => <span class="chip chip--outline">{shorten(f.label)}</span>)}
        {fields.length > 7 && <span class="chip chip--outline">+{fields.length - 7}</span>}
      </div>
      <div class="app-card__foot" style="align-items:center">
        <span>Updated {fmtDate(blueprint.updatedAt)}{used ? ` · used ${used}×` : ""}</span>
        <span class="row" style="gap:2px">
          <button class="icon-btn" title="Duplicate" aria-label="Duplicate" onClick={duplicate}><IconCopy /></button>
          <button class="icon-btn" title="Delete" aria-label="Delete" onClick={remove}><IconTrash /></button>
          <a class="btn btn--secondary btn--sm" href={`/blueprints?id=${id}`}>Edit</a>
        </span>
      </div>
    </div>
  );
}

const deleteMessage = ({ kind, name }: Blueprint) =>
  `Do you really want to delete the ${kind === "feedback" ? "feedback form" : "blueprint"} "${name}"?\n\n`
  + "Applications that use it keep their copy.";

// ── Editor ───────────────────────────────────────────────────────────────

/** The parts that can be edited */
const content = ({ name, description, fields }: Blueprint) => ({ name, description, fields });

function Editor({ id }: { id: string }) {
  const original = useStore(s => s.blueprints.find(b => b.id === id));
  const [draft, setDraft] = useState(() => structuredClone(original));
  const [preview, setPreview] = useState(false);
  const dirty = !!original && !!draft && !same(content(draft), content(original));
  const save = async () => !!draft && actOk(() => saveBlueprint(draft), "Blueprint saved");
  useLeaveGuard(dirty, save, () => setDraft(structuredClone(original)));

  if (!original || !draft) {
    return <div class="empty">This blueprint does not exist. <a href="/blueprints">Back to blueprints</a></div>;
  }

  const feedback = original.kind === "feedback";
  const remove = async () => {
    const what = feedback ? "feedback form" : "blueprint";
    const ok = await confirmDialog({
      title: `Delete ${what}?`, danger: true, confirmLabel: `Delete ${what}`, message: deleteMessage(original),
    });
    if (!ok) return;
    const deleted = await actOk(() => deleteBlueprint(id), feedback ? "Feedback form deleted" : "Blueprint deleted");
    if (deleted) window.location.href = "/blueprints";
  };

  return (
    <div class="stack" style="gap:22px">
      <PageHead crumbs={[{ label: "Blueprints", href: "/blueprints" }, { label: original.name }]}
        overline={feedback ? "Feedback form" : undefined} title={draft.name || "Untitled blueprint"}
        actions={(
          <>
            <button class="btn btn--secondary" onClick={() => setPreview(true)}>Preview form</button>
            {!feedback && <a class="btn btn--secondary" href="/applications?new=1">Use for new application</a>}
            <button class="btn btn--danger" onClick={remove}>Delete</button>
            <button class="btn btn--primary" disabled={!dirty} onClick={save}>{dirty ? "Save changes" : "Saved"}</button>
          </>
        )} />

      <div class="card grid-2">
        <Field label="Blueprint name" required>
          <input class="input" value={draft.name} onInput={e => setDraft({ ...draft, name: e.currentTarget.value })} />
        </Field>
        <Field label={feedback ? "Intro text" : "Description"} helpBelow
          help={feedback
            ? "Shown above the questions, e.g. a thank-you and how long it takes."
            : "Shown when choosing a blueprint, and used as default intro text."}>
          <input class="input" value={draft.description}
            onInput={e => setDraft({ ...draft, description: e.currentTarget.value })} />
        </Field>
      </div>

      <FormBuilder fields={draft.fields} onChange={fields => setDraft({ ...draft, fields })} feedback={feedback} />

      {preview && (
        <Modal title="Form preview" onClose={() => setPreview(false)} wide>
          {feedback && draft.description && <p>{draft.description}</p>}
          <FormRenderer fields={draft.fields} preview consent={!feedback}
            submitLabel={feedback ? "Send feedback" : undefined} options={formOptionsFromState(getState())} />
        </Modal>
      )}
    </div>
  );
}

// ── Scorecards ───────────────────────────────────────────────────────────

/** Scorecard templates: rating forms with weighted categories, copied into applications */
function ScorecardTemplates() {
  const cards = useStore(s => s.scorecards);
  const apps = useStore(s => s.applications);
  const [edit, setEdit] = useState<Scorecard | null>(null);
  const usedBy = (name: string) => apps.filter(a => Object.values(a.scorecards).some(c => c?.name === name)).length;

  return (
    <section class="stack">
      <div class="row row--between" style="align-items:flex-end">
        <div class="stack-s">
          <h2>Scorecards</h2>
          <p class="muted small">
            Rating forms for screening and interviews: categories rated 1–5, with weights. Applications get a copy, so
            editing a template never changes running applications.
          </p>
        </div>
        <button class="btn btn--secondary" onClick={() => setEdit({ name: "", description: "", criteria: [] })}>
          <IconPlus width={18} />New scorecard
        </button>
      </div>
      <div class="app-grid">
        {cards.map(card => <ScorecardCard card={card} used={usedBy(card.name)} onEdit={setEdit} />)}
      </div>
      {edit && <ScorecardDialog card={edit} onChange={setEdit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function ScorecardCard({ card, used, onEdit }: { card: Scorecard; used: number; onEdit: (copy: Scorecard) => void }) {
  const { name, description, criteria } = card;
  const remove = async () => {
    const ok = await confirmDialog({
      title: "Delete scorecard?", danger: true, confirmLabel: "Delete",
      message: `Delete the template “${name}”? Applications keep their copy.`,
    });
    if (ok) act(() => deleteScorecardTemplate(card.id!), "Scorecard deleted");
  };
  return (
    <div class="card stack-s" style="gap:12px">
      <div class="row row--between" style="align-items:flex-start">
        <strong style="font-size:1.05rem;color:var(--color-text-heading)">{name}</strong>
        <span class="chip">{criteria.length} categories</span>
      </div>
      <p class="muted small">{description || "No description."}</p>
      <div class="row" style="gap:6px">
        {criteria.map(c => <span class="chip chip--outline">{c.label}{c.weight > 1 ? ` ×${c.weight}` : ""}</span>)}
      </div>
      <div class="app-card__foot" style="align-items:center">
        <span>{used ? `used in ${plural(used, "application")}` : "not used yet"}</span>
        <span class="row" style="gap:2px">
          <button class="icon-btn" title="Duplicate" aria-label="Duplicate"
            onClick={() => onEdit({ name: `${name} (copy)`, description, criteria: structuredClone(criteria) })}>
            <IconCopy />
          </button>
          <button class="icon-btn" title="Delete" aria-label="Delete" onClick={remove}><IconTrash /></button>
          <button class="btn btn--secondary btn--sm" onClick={() => onEdit(structuredClone(card))}>Edit</button>
        </span>
      </div>
    </div>
  );
}

function ScorecardDialog({ card, onChange, onClose }: {
  card: Scorecard; onChange: (card: Scorecard) => void; onClose: () => void;
}) {
  const save = async () => {
    if (await actOk(() => saveScorecardTemplate(card), "Scorecard saved")) onClose();
  };
  return (
    <Modal title={card.id ? "Edit scorecard" : "New scorecard"} onClose={onClose} wide>
      <ScorecardEditor value={card} onChange={onChange} />
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!scorecardValid(card)} onClick={save}>Save scorecard</button>
      </div>
    </Modal>
  );
}
