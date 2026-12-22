// Write or edit a news post, with a preview of its page.
import { useState } from "preact/hooks";
import { realToday } from "../../../lib/fields";
import { imageUrl } from "../../../lib/images";
import type { Draft, NewsRow, WebsiteData } from "../../../lib/website";
import { richText } from "../../../../../src/lib/richText";
import { confirmDialog, Field, Modal } from "../../ui/Ui";
import { DateInput } from "../../ui/DateInput";
import { TextEditor } from "../TextEditor";
import { EntryFrame, listMissing, useEntry, type FormProps } from "./entry";
import { ChipButton, ChipField, Choices, ImageField, ListInput, useFileUrl } from "./inputs";

const NO_PHOTO = "No photo yet. If you have one, please add it; otherwise the OneAIM logo is shown.";
/** This label is a button of its own, next to the programs */
const EVENT = "Event";

export function NewsForm(form: FormProps<NewsRow>) {
  const { data, row } = form;
  const entry = useEntry("website_news", form, {
    title: "", date: realToday(), excerpt: "", body: "", image_url: null, image_alt: null, cities: [], programs: [], tags: [],
  }, {
    image: "image_url",
    folder: d => `news/${d.date.slice(0, 4)}`,
    name: d => d.title,
    // A photo is optional, but a post without one shows the OneAIM logo instead
    beforePublish: async (_, hasImage) => hasImage || !!row?.published || confirmDialog({
      title: "Publish without a photo?",
      message: `${NO_PHOTO}\n\nIt can be added later.`,
      confirmLabel: "Publish without photo",
    }),
  });
  const { draft, set } = entry;
  const [preview, setPreview] = useState(false);

  const missing = listMissing(
    draft.title.trim().length < 3 && "title",
    !draft.date && "date",
    !draft.excerpt.trim() && "short summary",
  );
  const hasPhoto = !!draft.image_url || !!entry.file;
  // AIM Educate and AIM Science aren't used for news (still shown if an older post has them)
  const programs = data.programs.filter(p => !/educate|science/i.test(p.name) || draft.programs.includes(p.id));
  const isEvent = draft.tags.includes(EVENT);
  const otherTags = draft.tags.filter(t => t !== EVENT);
  const setTags = (event: boolean, tags: string[]) => set({ tags: event ? [EVENT, ...tags] : tags });

  return (
    <EntryFrame entry={entry} row={row} table="website_news" missing={missing}
      extra={<button type="button" class="btn btn--secondary btn--sm" onClick={() => setPreview(true)}>Preview page</button>}>
      {preview && <NewsPreview draft={draft} file={entry.file} data={data} onClose={() => setPreview(false)} />}
      <section class="card stack">
        <Field label="Title" required>
          <input class="input" maxLength={160} value={draft.title} onInput={e => set({ title: e.currentTarget.value })} />
        </Field>
        <Field label="Short summary" required help="One or two sentences, shown on the cards and above the text.">
          <textarea class="input" rows={2} style="min-height:70px" maxLength={400} value={draft.excerpt}
            onInput={e => set({ excerpt: e.currentTarget.value })} />
        </Field>
        <TextEditor label="Text" value={draft.body} onChange={body => set({ body })} />
      </section>
      <section class="card stack">
        <ImageField label="Photo" help={`${hasPhoto ? "" : `${NO_PHOTO} `}Landscape format works best.`}
          url={draft.image_url} file={entry.file} onFile={entry.setFile} onRemove={() => set({ image_url: null })} />
        <Field label="What is on the photo?" help="Read aloud to people who can't see it.">
          <input class="input" maxLength={300} value={draft.image_alt ?? ""} placeholder="e.g. The Aachen batch at the summit"
            onInput={e => set({ image_alt: e.currentTarget.value })} />
        </Field>
      </section>
      <section class="card stack">
        <div class="grid-2">
          <Field label="Date" required><DateInput value={draft.date} onChange={date => set({ date })} /></Field>
          <Field label="Extra labels" help="Optional, separated by commas">
            <ListInput value={otherTags} placeholder="e.g. Makeathon, Partnership"
              onChange={tags => setTags(isEvent, isEvent ? tags.filter(t => t !== EVENT) : tags)} />
          </Field>
        </div>
        <ChipField label="Cities" help="The post also appears on these city pages.">
          <Choices options={data.locations} chosen={draft.cities} onChange={cities => set({ cities })} />
        </ChipField>
        <ChipField label="Programs and topics">
          <Choices options={programs} chosen={draft.programs} onChange={chosen => set({ programs: chosen })} />
          <ChipButton active={isEvent} onClick={() => setTags(!isEvent, otherTags)}>{EVENT}</ChipButton>
        </ChipField>
      </section>
    </EntryFrame>
  );
}

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** The news page as it will look on the website (unsaved changes included) */
function NewsPreview({ draft, file, data, onClose }: {
  draft: Draft<"website_news">; file: File | null; data: WebsiteData; onClose: () => void;
}) {
  const image = useFileUrl(file) ?? imageUrl(draft.image_url);
  return (
    <Modal title="Preview: news page" onClose={onClose} wide>
      <p class="muted small" style="margin-bottom:12px">
        Shows your current changes. They are only on the website after saving.
      </p>
      <article class="news-pv">
        <span class="news-pv__back">← All news</span>
        <p class="news-pv__date">{draft.date && longDate.format(new Date(draft.date))}</p>
        <h1 class="news-pv__title">{draft.title || "Title"}</h1>
        <div class="news-pv__chips">
          {draft.cities.map(id => (
            <span class="news-pv__tag news-pv__tag--city">{data.locations.find(l => l.id === id)?.name ?? id}</span>
          ))}
          {draft.programs.map(id => (
            <span class="news-pv__tag news-pv__tag--program">{data.programs.find(p => p.id === id)?.name ?? id}</span>
          ))}
          {draft.tags.map(tag => <span class="news-pv__tag news-pv__tag--other">{tag}</span>)}
        </div>
        {image && <figure class="news-pv__media"><img src={image} alt={draft.image_alt ?? ""} /></figure>}
        <div class="news-pv__body">
          {draft.excerpt && <p class="news-pv__lead">{draft.excerpt}</p>}
          <div class="news-pv__text" dangerouslySetInnerHTML={{ __html: richText(draft.body) }} />
        </div>
      </article>
    </Modal>
  );
}
