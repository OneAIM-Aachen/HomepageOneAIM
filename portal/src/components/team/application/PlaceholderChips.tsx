import { placeholdersFor } from "../../../lib/fields";
import type { TemplateKey } from "../../../lib/types";

/** The placeholders of an email ("{first_name}" …) as buttons that insert them */
export function PlaceholderChips({ template, onInsert, disabled }: {
  template: TemplateKey; onInsert: (placeholder: string) => void; disabled?: boolean;
}) {
  return (
    <div class="row" style="gap:6px">
      {placeholdersFor(template).map(p => (
        <button type="button" class="chip chip--outline mono" style="cursor:pointer" disabled={disabled}
          onClick={() => onInsert(p)}>{p}</button>
      ))}
    </div>
  );
}
