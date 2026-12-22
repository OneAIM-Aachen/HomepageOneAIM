// Add or edit a partner or sponsor, with its place in the list.
import { useState } from "preact/hooks";
import { movePartner, type PartnerRow } from "../../../lib/website";
import { Field } from "../../ui/Ui";
import { EntryFrame, listMissing, useEntry, type FormProps } from "./entry";
import { ImageField, linkProblem } from "./inputs";

export function PartnerForm(form: FormProps<PartnerRow>) {
  const { data, row } = form;
  const partners = data.website_partners;
  // A new partner is added at the end
  const total = row ? partners.length : partners.length + 1;
  const savedPosition = row ? partners.findIndex(p => p.id === row.id) + 1 : total;
  const [position, setPosition] = useState(savedPosition);
  const moved = position !== savedPosition;
  const entry = useEntry("website_partners", form, {
    name: "", type: "partner", on_landing: false, logo_url: null, website: null, sort_order: total,
  }, {
    image: "logo_url",
    folder: () => "partners",
    name: d => d.name,
    changed: moved,
    afterSave: async id => {
      if (moved || !row) await movePartner(id, position);
    },
  });
  const { draft, set } = entry;

  const websiteError = linkProblem(draft.website);
  const missing = listMissing(
    !draft.name.trim() && "name",
    !draft.logo_url && !entry.file && "logo",
    websiteError && "a valid website",
    !(position >= 1 && position <= total) && "a valid position",
  );
  return (
    <EntryFrame entry={entry} row={row} table="website_partners" missing={missing}>
      <section class="card stack">
        <div class="grid-2">
          <Field label="Name" required>
            <input class="input" maxLength={120} value={draft.name} onInput={e => set({ name: e.currentTarget.value })} />
          </Field>
          <Field label="Website" error={websiteError}>
            <input class="input" type="url" placeholder="https://…" value={draft.website ?? ""}
              onInput={e => set({ website: e.currentTarget.value })} />
          </Field>
          <Field label="Type" help="Sponsors support OneAIM financially.">
            <select class="input" value={draft.type}
              onChange={e => set({ type: e.currentTarget.value as PartnerRow["type"] })}>
              <option value="partner">Partner</option>
              <option value="sponsor">Sponsor</option>
            </select>
          </Field>
          <Field label="Position in the list" help={`1 = first, ${total} = last`}>
            <input class="input" type="number" min={1} max={total} value={position || ""}
              onInput={e => setPosition(Number(e.currentTarget.value))} />
          </Field>
        </div>
        <ImageField logo label="Logo *" help="SVG or PNG with a transparent or white background." url={draft.logo_url}
          file={entry.file} onFile={entry.setFile} onRemove={() => set({ logo_url: null })} />
        <label class="check">
          <input type="checkbox" checked={draft.on_landing} onChange={e => set({ on_landing: e.currentTarget.checked })} />
          <span>Show the logo on the landing page</span>
        </label>
      </section>
    </EntryFrame>
  );
}
