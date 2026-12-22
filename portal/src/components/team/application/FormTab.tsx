// Tab "Application form": intro, header image and the questions.
import { useEffect, useState } from "preact/hooks";
import { KINDS } from "../../../lib/fields";
import { uploadImage } from "../../../lib/images";
import { same } from "../../../lib/same";
import { saveApplication } from "../../../lib/store";
import type { Application } from "../../../lib/types";
import { act, actOk, Field, SaveBar } from "../../ui/Ui";
import { FormBuilder } from "../FormBuilder";

const IMAGES = [
  "/images/aachen-connect.jpg", "/images/aachen-hero.jpg", "/images/munich-connect.jpg",
  "/images/munich-hero.jpg", "/images/frankfurt-connect.jpg", "/images/frankfurt-hero.jpg",
];

/** The part of the application that is edited here */
const formOf = (app: Application) => structuredClone({ fields: app.fields, intro: app.intro, image: app.image });

export function FormTab({ app, hasSubs, onDraft }: {
  app: Application; hasSubs: boolean;
  /** Unsaved changes, for the form preview (null = none) */
  onDraft: (draft: Partial<Application> | null) => void;
}) {
  const [draft, setDraft] = useState(formOf(app));
  const dirty = !same(draft, formOf(app));
  useEffect(() => { onDraft(dirty ? draft : null); }, [draft, dirty]);
  useEffect(() => () => onDraft(null), []);

  const profileFields = app.fields.filter(f => KINDS[f.kind].profile).map(f => KINDS[f.kind].label);
  const note = hasSubs
    ? "Applicants have already submitted. You can still fix typos or add optional questions, but avoid removing "
      + "questions: earlier answers to removed questions are hidden."
    : `Copied from blueprint “${app.blueprintName}”. Changes here only affect this application.`;

  return (
    <div class="stack">
      <section class="card stack">
        <h3>Intro & header image</h3>
        <Field label="Intro text" help="Shown at the top of the application form.">
          <textarea class="input" value={draft.intro} onInput={e => setDraft({ ...draft, intro: e.currentTarget.value })} />
        </Field>
        <HeaderImage image={draft.image} folder={app.slug} onChange={image => setDraft(d => ({ ...d, image }))} />
      </section>

      <FormBuilder fields={draft.fields} onChange={fields => setDraft(d => ({ ...d, fields }))} note={note} />
      <SaveBar dirty={dirty} label="Unsaved form changes" saveLabel="Save form"
        onSave={() => actOk(() => saveApplication({ ...app, ...draft }), "Form saved")}
        onDiscard={() => setDraft(formOf(app))} />
      <p class="muted small">Profile fields used: {profileFields.join(", ")}</p>
    </div>
  );
}

/** Pick one of our pictures or upload one */
function HeaderImage({ image, folder, onChange }: {
  image?: string; folder: string; onChange: (image: string | undefined) => void;
}) {
  const upload = (file: File | undefined) => {
    if (!file) return;
    act(async () => onChange(await uploadImage(file, "applications", folder)), "Image uploaded: save to keep it");
  };
  const tile = (src: string, border: string) =>
    `width:112px;height:64px;border-radius:12px;border:3px solid ${border};background:url(${src}) center/cover`;

  return (
    <div class="field">
      <span class="field__label">Header image</span>
      <div class="row">
        {IMAGES.map(src => {
          const chosen = image === src;
          return (
            <button type="button" aria-label={src} aria-pressed={chosen} onClick={() => onChange(chosen ? undefined : src)}
              style={`${tile(src, chosen ? "var(--color-brand-blue)" : "transparent")};cursor:pointer`} />
          );
        })}
        {image && !IMAGES.includes(image) && <span style={tile(image, "var(--color-brand-blue)")} />}
        <label class="btn btn--ghost btn--sm" style="cursor:pointer">
          + Upload
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden
            onChange={e => upload(e.currentTarget.files?.[0])} />
        </label>
        {image && (
          <button type="button" class="btn btn--ghost btn--sm" onClick={() => onChange(undefined)}>No image</button>
        )}
      </div>
    </div>
  );
}
