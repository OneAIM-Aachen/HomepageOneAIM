// Write or edit a publication: books, papers, course material.
import { realToday } from "../../../lib/fields";
import type { PublicationRow } from "../../../lib/website";
import { Field } from "../../ui/Ui";
import { TextEditor } from "../TextEditor";
import { EntryFrame, listMissing, useEntry, type FormProps } from "./entry";
import { ImageField, linkProblem, ListInput } from "./inputs";

export function PublicationForm(form: FormProps<PublicationRow>) {
  const { row } = form;
  const entry = useEntry("website_publications", form, {
    title: "", authors: [], year: Number(realToday().slice(0, 4)), kind: null, badge: null, description: "", body: "",
    image_url: null, image_alt: null, link_label: null, link_url: null,
  }, { image: "image_url", folder: () => "publications", name: d => d.title });
  const { draft, set } = entry;

  const linkError = linkProblem(draft.link_url);
  const missing = listMissing(
    draft.title.trim().length < 3 && "title",
    !draft.authors.length && "authors",
    !(draft.year >= 1990 && draft.year <= 2100) && "year",
    !draft.description.trim() && "short description",
    linkError && "a valid link",
  );
  return (
    <EntryFrame entry={entry} row={row} table="website_publications" missing={missing}>
      <section class="card stack">
        <Field label="Title" required>
          <input class="input" maxLength={200} value={draft.title} onInput={e => set({ title: e.currentTarget.value })} />
        </Field>
        <Field label="Authors" required help="Separated by commas, e.g. T. Wiegand, L. Velezmoro">
          <ListInput value={draft.authors} onChange={authors => set({ authors })} placeholder="F. Lastname, F. Lastname" />
        </Field>
        <div class="grid-3">
          <Field label="Year" required>
            <input class="input" type="number" min={1990} max={2100} value={draft.year || ""}
              onInput={e => set({ year: Number(e.currentTarget.value) })} />
          </Field>
          <Field label="Kind">
            <input class="input" maxLength={60} placeholder="Book, Paper…" value={draft.kind ?? ""}
              onInput={e => set({ kind: e.currentTarget.value })} />
          </Field>
          <Field label="Badge">
            <input class="input" maxLength={40} placeholder="e.g. New release" value={draft.badge ?? ""}
              onInput={e => set({ badge: e.currentTarget.value })} />
          </Field>
        </div>
        <Field label="Short description" required
          help="One or two sentences, shown in the overview and at the top of the page.">
          <textarea class="input" rows={2} style="min-height:70px" maxLength={600} value={draft.description}
            onInput={e => set({ description: e.currentTarget.value })} />
        </Field>
        <TextEditor label="Text" value={draft.body} onChange={body => set({ body })} />
      </section>
      <section class="card stack">
        <ImageField label="Cover or photo" url={draft.image_url} file={entry.file} onFile={entry.setFile}
          onRemove={() => set({ image_url: null })} />
        <Field label="What is on the image?" help="Read aloud to people who can't see it.">
          <input class="input" maxLength={300} value={draft.image_alt ?? ""}
            onInput={e => set({ image_alt: e.currentTarget.value })} />
        </Field>
        <div class="grid-2">
          <Field label="Link" error={linkError}>
            <input class="input" type="url" placeholder="https://… (publisher, DOI, download)" value={draft.link_url ?? ""}
              onInput={e => set({ link_url: e.currentTarget.value })} />
          </Field>
          <Field label="Text on the link button">
            <input class="input" maxLength={60} placeholder="e.g. Buy the book" value={draft.link_label ?? ""}
              onInput={e => set({ link_label: e.currentTarget.value })} />
          </Field>
        </div>
      </section>
    </EntryFrame>
  );
}
