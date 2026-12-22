// One row in the program table of an AIM Connect batch, saved when leaving a field.
import type { ComponentChildren, HTMLAttributes } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { imageUrl, removeOldImage } from "../../../lib/images";
import {
  deleteEntry, movePartner, saveEntry, type BatchPartnerRow, type Draft, type PartnerCategory, type WebsiteData,
} from "../../../lib/website";
import { act, confirmDialog } from "../../ui/Ui";
import type { Batch } from "./BatchBoxes";
import { LogoDialog } from "./LogoDialog";
import type { LiveRow } from "./timeline";

type TextColumn = "label" | "session" | "subtitle" | "name" | "text";
type Fields = Record<TextColumn, string> & { logo_url: string | null; wide: boolean };

const isEmpty = (f: Fields) => !f.logo_url && ![f.session, f.name, f.text, f.subtitle].some(text => text.trim());

/** Logo used by nobody else (partners page, other rows)? Then it can be deleted from storage. */
function logoUnused(data: WebsiteData, url: string, exceptRow: string): boolean {
  const others = data.website_batch_partners.filter(p => p.id !== exceptRow);
  return ![...data.website_partners, ...others].some(p => p.logo_url === url);
}

/** `row`: the saved partner; missing for a new row, which is created as soon as something is typed */
export function PartnerRowEdit({
  data, batch, category, reload, row, label, onLive, onCreated, onDiscard, handle, arrows, class: extraClass = "", dropZone,
}: {
  data: WebsiteData; batch: Batch; category: PartnerCategory; reload: () => Promise<void>; row?: BatchPartnerRow;
  /** Date or week suggested for a new row */
  label?: string;
  /** Tells the preview what is typed right now */
  onLive: (row: LiveRow) => void;
  onCreated?: () => void; onDiscard?: () => void;
  handle?: ComponentChildren; arrows?: ComponentChildren; class?: string; dropZone?: HTMLAttributes<HTMLTableRowElement>;
}) {
  const [fields, setFields] = useState<Fields>({
    label: row?.label ?? label ?? "", session: row?.session ?? "", subtitle: row?.subtitle ?? "", name: row?.name ?? "",
    text: row?.text ?? "", logo_url: row?.logo_url ?? null, wide: row?.wide ?? false,
  });
  const [saving, setSaving] = useState(false);
  const [choosingLogo, setChoosingLogo] = useState(false);
  const id = useRef(row?.id);
  useEffect(() => { onLive({ ...fields, category, program_date: row?.program_date ?? null }); }, [fields]);

  /** New rows go to the end of the batch */
  const create = async (next: Fields) => {
    const draft = {
      ...next, city: batch.city, semester_id: batch.semester, category, program_date: null, sort_order: 0, published: true,
    };
    const rows = data.website_batch_partners;
    id.current = await saveEntry("website_batch_partners", draft as Draft<"website_batch_partners">, rows.map(r => r.slug));
    const inBatch = rows.filter(r => r.city === batch.city && r.semester_id === batch.semester);
    await movePartner(id.current, inBatch.length + 1, "batch");
    await reload();
    onCreated?.();
  };
  const update = async (rowId: string, next: Fields) => {
    const draft = { ...next, id: rowId, city: batch.city, semester_id: batch.semester, category };
    await saveEntry("website_batch_partners", draft as unknown as Draft<"website_batch_partners">, []);
    await reload();
  };
  const save = async (next: Fields) => {
    setFields(next);
    const savedId = id.current;
    if (!savedId && isEmpty(next)) return;
    setSaving(true);
    await act(() => (savedId ? update(savedId, next) : create(next)));
    setSaving(false);
  };
  const remove = async () => {
    const savedId = id.current;
    if (!savedId) {
      onDiscard?.();
      return;
    }
    const sure = await confirmDialog({
      title: "Delete this row?",
      message: "It disappears from the website and can't be restored.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!sure) return;
    await act(async () => {
      await deleteEntry("website_batch_partners", savedId);
      removeLogo(savedId);
      await reload();
    });
  };
  const removeLogo = (rowId: string) => {
    if (fields.logo_url && logoUnused(data, fields.logo_url, rowId)) removeOldImage(fields.logo_url);
  };
  const changeLogo = (url: string | null, wide: boolean) => {
    setChoosingLogo(false);
    if (url !== fields.logo_url && id.current) removeLogo(id.current);
    save({ ...fields, logo_url: url, wide });
  };

  const input = (column: TextColumn, maxLength: number, placeholder = "") => (
    <input class="input input--cell" maxLength={maxLength} value={fields[column]} placeholder={placeholder}
      onInput={e => {
        const text = e.currentTarget.value;
        setFields(old => ({ ...old, [column]: text }));
      }}
      onChange={e => {
        const text = e.currentTarget.value;
        if (text !== (row?.[column] ?? "") || !id.current) save({ ...fields, [column]: text });
      }} />
  );
  return (
    <tr class={`${extraClass} ${saving ? "is-saving" : ""}`} {...dropZone}>
      <td class="ptable__handle">{handle}</td>
      <td style="width:110px">{input("label", 40, category === "visit" ? "e.g. Week 3" : "e.g. 24 Oct")}</td>
      <td>{input("session", 120, "e.g. Clinic visit")}</td>
      <td>{input("subtitle", 200)}</td>
      <td>{input("name", 120)}</td>
      <td class="ptable__logo">
        <button type="button" class="logo-cell" onClick={() => setChoosingLogo(true)}
          title={fields.logo_url ? "Change logo" : "Add logo"}>
          {fields.logo_url ? <img src={imageUrl(fields.logo_url)} alt="" /> : <span class="muted small">+ Logo</span>}
        </button>
        {choosingLogo && (
          <LogoDialog data={data} name={fields.name} url={fields.logo_url} wide={fields.wide}
            folder={`partners/aim-connect/${batch.semester}/${batch.city}`}
            onClose={() => setChoosingLogo(false)} onSave={changeLogo} />
        )}
      </td>
      <td>{input("text", 400, "Name (role), …")}</td>
      <td class="ptable__end">
        {arrows}
        <button type="button" class="icon-btn" aria-label="Delete row" title="Delete row" onClick={remove}>×</button>
      </td>
    </tr>
  );
}
