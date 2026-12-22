// Who signed up for an event: copy the addresses, download the list, remove someone.
import { downloadFile, toCsv } from "../../../lib/download";
import { fmtDate } from "../../../lib/fields";
import { removeSignup, type EventSignup } from "../../../lib/website";
import { act, confirmDialog } from "../../ui/Ui";

/** `slug` of the event names the file */
export function Signups({ list, slug, reload }: { list: EventSignup[]; slug: string; reload: () => Promise<void> }) {
  const copyEmails = () =>
    act(() => navigator.clipboard.writeText(list.map(x => x.email).join("; ")), "Email addresses copied");
  const download = () => {
    const rows = list.map(x => [x.name, x.email, fmtDate(x.created_at.slice(0, 10))]);
    const csv = toCsv([["Name", "Email", "Signed up"], ...rows], { separator: ";", guardFormulas: true });
    downloadFile(`${slug}-sign-ups.csv`, csv, "text/csv;charset=utf-8");
  };
  const remove = async (person: EventSignup) => {
    const sure = await confirmDialog({
      title: `Remove ${person.name}?`,
      message: "They are taken off the list. No email is sent.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!sure) return;
    await act(async () => {
      await removeSignup(person.id);
      await reload();
    }, "Removed");
  };
  return (
    <section class="card stack-s">
      <div class="row">
        <h2 style="font-size:1.15rem">{list.length} signed up</h2>
        <span class="spacer" />
        <button type="button" class="btn btn--secondary btn--sm" disabled={!list.length} onClick={copyEmails}>Copy emails</button>
        <button type="button" class="btn btn--secondary btn--sm" disabled={!list.length} onClick={download}>
          Download (Excel)
        </button>
      </div>
      {!list.length && <p class="muted">Nobody is on the list at the moment.</p>}
      <ul class="web-signups">
        {list.map(x => (
          <li key={x.id}>
            <strong>{x.name}</strong>
            <span class="muted">{x.email}</span>
            <button type="button" class="btn btn--ghost btn--sm" aria-label={`Remove ${x.name}`} onClick={() => remove(x)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <p class="muted small">
        Kept in the CRM as part of their profile. When you email several people, put the addresses in BCC.
      </p>
    </section>
  );
}
