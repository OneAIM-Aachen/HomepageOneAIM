// What the forms of the Website page share: saving, publishing and deleting an
// entry, and the frame with its buttons.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { areaHref } from "../../../lib/areas";
import { removeOldImage, uploadImage } from "../../../lib/images";
import { same } from "../../../lib/same";
import { deleteEntry, saveEntry, type Draft, type Table, type WebsiteData } from "../../../lib/website";
import { actOk, confirmDialog, leaveGuarded, useLeaveGuard } from "../../ui/Ui";
import { IconExternal } from "../../ui/Icons";
import { newLabel, tabOf } from "./tabs";

/** `row`: the saved entry; missing for a new one */
export interface FormProps<Row> { data: WebsiteData; row?: Row; reload: () => Promise<void>; close: () => void }

interface EntryOptions<T extends Table> {
  /** Column of the image */
  image: "image_url" | "logo_url";
  /** Where an uploaded image goes, and what it's called */
  folder: (draft: Draft<T>) => string;
  name: (draft: Draft<T>) => string;
  /** Something outside the draft was changed (the position in a list) */
  changed?: boolean;
  /** Asked before publishing; false = don't publish */
  beforePublish?: (draft: Draft<T>, hasImage: boolean) => Promise<boolean>;
  /** Runs after saving, before the list is loaded again */
  afterSave?: (id: string) => Promise<void>;
}

function savedText(published: boolean, wasPublished: boolean): string {
  if (!published) return wasPublished ? "Taken off the website" : "Draft saved";
  return wasPublished
    ? "Saved: the website updates within about 5 minutes"
    : "Published: on the website within about 5 minutes";
}

/** The entry being edited: image upload on saving, publish / save / delete, leaving with unsaved changes */
export function useEntry<T extends Table>(
  table: T, form: FormProps<{ id: string; slug: string; published: boolean }>, empty: Draft<T>, options: EntryOptions<T>,
) {
  const { data, row, reload, close } = form;
  const wasPublished = !!row?.published;
  const [initial] = useState<Draft<T>>(() => (row ? { ...row } as unknown as Draft<T> : empty));
  const [draft, setDraft] = useState<Draft<T>>(initial);
  /** A newly chosen image, uploaded on saving */
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = !!file || !!options.changed || !same(draft, initial);
  const imageOf = (d: Draft<T>) => (d as Record<string, unknown>)[options.image] as string | null;

  const store = async (published: boolean) => {
    const next = { ...draft, published };
    if (file) {
      const url = await uploadImage(file, options.folder(draft), options.name(draft));
      Object.assign(next, { [options.image]: url });
    }
    const id = await saveEntry(table, next, data[table].map(r => r.slug));
    const oldImage = imageOf(initial);
    if (oldImage && oldImage !== imageOf(next)) removeOldImage(oldImage);
    await options.afterSave?.(id);
    await reload();
  };
  const save = async (published: boolean): Promise<boolean> => {
    const hasImage = !!file || !!imageOf(draft);
    if (published && options.beforePublish && !(await options.beforePublish(draft, hasImage))) return false;
    setBusy(true);
    const saved = await actOk(() => store(published), savedText(published, wasPublished));
    setBusy(false);
    if (saved) close();
    return saved;
  };
  const discard = () => {
    setDraft(initial);
    setFile(null);
  };
  // Leaving with unsaved changes: save (published stays as it is) or discard
  useLeaveGuard(dirty, () => save(wasPublished), discard);

  const remove = async () => {
    if (!row) return;
    const sure = await confirmDialog({
      title: "Delete this entry?",
      message: "It disappears from the website and can't be restored. To hide it for now, use “Take off the website”.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!sure) return;
    const deleted = await actOk(async () => {
      await deleteEntry(table, row.id);
      removeOldImage(imageOf(initial));
      await reload();
    }, "Deleted");
    if (deleted) close();
  };
  return {
    draft,
    set: (change: Partial<Draft<T>>) => setDraft(old => ({ ...old, ...change })),
    file, setFile, busy, dirty, save, remove,
    leave: () => leaveGuarded(close),
  };
}
type Entry = Pick<ReturnType<typeof useEntry>, "busy" | "dirty" | "save" | "leave" | "remove">;

/** Names of what still has to be filled in, for the line next to the buttons */
export const listMissing = (...names: (string | false | undefined)[]) => names.filter((x): x is string => !!x);

/** Back to the list, title, fields, and the buttons to save, publish and delete */
export function EntryFrame({ entry, row, table, missing, children, extra }: {
  entry: Entry; row?: { slug: string; published: boolean }; table: Table; missing: string[]; children: ComponentChildren;
  /** More buttons in the top row, e.g. "Preview page" */
  extra?: ComponentChildren;
}) {
  const tab = tabOf(table);
  const published = !!row?.published;
  const blocked = entry.busy || missing.length > 0;
  const saveLabel = published ? "Save changes" : "Publish";
  const submit = (e: Event) => {
    e.preventDefault();
    if (!blocked) entry.save(published);
  };
  return (
    <form class="stack" onSubmit={submit}>
      <div class="row">
        <button type="button" class="btn btn--ghost btn--sm" onClick={entry.leave}>← {tab.label}</button>
        <span class="spacer" />
        {extra}
        {row && (
          <span class={`chip chip--dot ${published ? "chip--green" : "chip--gray"}`}>{published ? "Published" : "Draft"}</span>
        )}
        {row && published && (
          <a class="btn btn--ghost btn--sm" href={areaHref("site", tab.page(row.slug))} target="_blank" rel="noopener">
            <IconExternal width={16} />View
          </a>
        )}
      </div>
      <h1 style="font-size:1.6rem">{row ? `Edit ${tab.one}` : newLabel(table)}</h1>
      {children}
      <div class="web-actions">
        {row && (
          <button type="button" class="btn btn--ghost btn--sm" style="color:var(--p-red)" disabled={entry.busy}
            onClick={entry.remove}>Delete</button>
        )}
        <span class="spacer" />
        {missing.length > 0 && <span class="muted small">Still needed: {missing.join(", ")}</span>}
        <button type="button" class="btn btn--secondary" disabled={blocked} onClick={() => entry.save(false)}>
          {published ? "Take off the website" : "Save draft"}
        </button>
        <button type="button" class="btn btn--primary" disabled={blocked || (published && !entry.dirty)}
          onClick={() => entry.save(true)}>
          {entry.busy ? "Saving…" : saveLabel}
        </button>
      </div>
    </form>
  );
}
