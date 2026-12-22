// "Claims to approve": check the claims of a city, then pay the approved ones.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { formatIban, ibanValid, normalizeIban } from "../../../lib/bank";
import { downloadFile } from "../../../lib/download";
import { fmtDate, plural } from "../../../lib/fields";
import { useStore } from "../../../lib/store";
import { confirmDialog, Stat, toast, useSelection } from "../../ui/Ui";
import { IconCheck, IconDownload } from "../../ui/Icons";
import { approversOf, areaOf, maskIban, money, sumAmounts, utcToday, type Claim, type ClaimOps, type Decision } from "./model";
import { ClaimChip, ReceiptView } from "./parts";
import { sepaXml } from "./sepa";

export function Inbox({ memberId, city, claims, ops, cityIban }: {
  memberId?: string; city: string; claims: Claim[]; ops: ClaimOps;
  /** IBAN of the city's account (from the bank connection) for the SEPA file */
  cityIban?: string;
}) {
  const team = useStore(s => s.team);
  const departments = useStore(s => s.departments);
  const approvers = approversOf(team, departments, city);
  // With real data only the approvers get here (see FinancePage); the mockup can be looked at by everyone
  const canApprove = ops.real || approvers.some(m => m.id === memberId);
  const [selectedId, setSelectedId] = useState<string | null>(claims.find(c => c.status === "submitted")?.id ?? null);

  const submitted = claims.filter(c => c.status === "submitted");
  const asked = claims.filter(c => c.status === "question");
  const approved = claims.filter(c => c.status === "approved");
  const toCheck = claims.filter(c => c.status === "submitted" || c.status === "question");
  const openNext = (after: Claim) => setSelectedId(submitted.find(c => c.id !== after.id)?.id ?? null);

  return (
    <div class="stack">
      <div class="card card--tint small">
        <strong>Who approves claims in {city}:</strong> the head of Finance & Legal and the presidents
        {approvers.length ? ` (${approvers.map(m => m.name).join(", ")})` : " (nobody set yet in the Team overview)"}.
        {canApprove ? " That includes you." : " You can look, but not approve here."} Nobody approves their own claim.
      </div>
      <div class="stats">
        <Stat value={submitted.length} label="To check" />
        <Stat value={asked.length} label="Waiting for an answer" />
        <Stat value={approved.length} label="Approved, to pay" note={money(sumAmounts(approved))} />
      </div>

      <div class="finance-split">
        <section class="card card--flush">
          <div class="card__head" style="padding:18px 20px 0"><h2>Claims to check</h2></div>
          <div class="table-wrap">
            <table class="table">
              <tbody>
                {toCheck.map(c => (
                  <tr class={`is-clickable ${selectedId === c.id ? "is-selected" : ""}`} onClick={() => setSelectedId(c.id)}>
                    <td>
                      <strong style="color:var(--color-text-heading)">{c.who}</strong>{" "}
                      <span class="muted small">· {c.city}</span><br />
                      <span class="small">{c.what}</span>
                    </td>
                    <td style="text-align:right;white-space:nowrap">
                      <strong>{money(c.amount)}</strong><br />
                      <ClaimChip status={c.status} />
                    </td>
                  </tr>
                ))}
                {!toCheck.length && <tr><td class="muted">Nothing to check.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <ClaimToCheck claim={claims.find(c => c.id === selectedId)} city={city} canApprove={canApprove} ops={ops}
          onDecided={openNext} />
      </div>

      <ApprovedClaims city={city} approved={approved} canApprove={canApprove} ops={ops} cityIban={cityIban} />
    </div>
  );
}

/** The claim picked on the left, with approving, asking and rejecting */
function ClaimToCheck({ claim, city, canApprove, ops, onDecided }: {
  claim?: Claim; city: string; canApprove: boolean; ops: ClaimOps; onDecided: (claim: Claim) => void;
}) {
  const [question, setQuestion] = useState("");
  if (!claim) return <section class="card stack"><p class="muted">Pick a claim on the left.</p></section>;

  const decide = async (decision: Decision) => {
    const note = decision === "approve" ? undefined : question.trim();
    if (!(await ops.decide(claim, decision, note))) return;
    setQuestion("");
    onDecided(claim);
  };
  const actions = () => {
    if (ops.isMine(claim)) {
      return (
        <p class="small field__error">Your own claim: another approver has to approve it (four-eyes rule).</p>
      );
    }
    if (!canApprove) {
      return (
        <p class="small muted">
          Only the head of Finance & Legal or the presidents of {city} can approve this claim.
        </p>
      );
    }
    return (
      <>
        <textarea class="input" style="min-height:54px" placeholder="Question or reason (for “Ask” and “Reject”)"
          value={question} onInput={e => setQuestion(e.currentTarget.value)} />
        <div class="row">
          <button class="btn btn--ghost btn--sm" disabled={!question.trim()} onClick={() => decide("reject")}>Reject</button>
          <span class="spacer" />
          <button class="btn btn--secondary btn--sm" disabled={!question.trim()} onClick={() => decide("question")}>Ask</button>
          <button class="btn btn--primary btn--sm" onClick={() => decide("approve")}><IconCheck width={16} />Approve</button>
        </div>
      </>
    );
  };
  return (
    <section class="card stack">
      <div class="row"><h2 style="flex:1;margin:0">{claim.what}</h2><ClaimChip status={claim.status} /></div>
      <div class="grid-2" style="align-items:start">
        <ReceiptView receipt={claim.receipt} />
        <dl class="qa">
          <div><dt>From</dt><dd>{claim.who} ({claim.city})</dd></div>
          <div><dt>Amount</dt><dd><strong>{money(claim.amount)}</strong></dd></div>
          <div><dt>Paid on</dt><dd>{fmtDate(claim.date)}</dd></div>
          <div><dt>For</dt><dd>{claim.project}</dd></div>
          <div><dt>Category</dt><dd>{claim.category} <span class="muted small">→ {areaOf(claim.category)}</span></dd></div>
          <div>
            <dt>IBAN</dt>
            <dd class="mono">{maskIban(claim.iban)}{claim.holder && <span class="muted small"> · {claim.holder}</span>}</dd>
          </div>
        </dl>
      </div>
      {claim.note && (
        <NoteCard title={`Question${claim.decidedBy ? ` (${claim.decidedBy})` : ""}:`}>{claim.note}</NoteCard>
      )}
      {claim.answer && <NoteCard title={`Answer from ${claim.who}:`}>{claim.answer}</NoteCard>}
      {claim.status === "submitted" && actions()}
    </section>
  );
}

function NoteCard({ title, children }: { title: string; children: ComponentChildren }) {
  return <div class="card card--tint small"><strong>{title}</strong> {children}</div>;
}

/** Approved claims: pick them, download the SEPA file for the bank, mark them as paid */
function ApprovedClaims({ city, approved, canApprove, ops, cityIban }: {
  city: string; approved: Claim[]; canApprove: boolean; ops: ClaimOps; cityIban?: string;
}) {
  const { selected, toggle, toggleAll, allSelected, clear } = useSelection(approved.map(c => c.id));
  const [debtorIban, setDebtorIban] = useState(cityIban ? formatIban(cityIban) : "");
  const toPay = approved.filter(c => selected.has(c.id));
  const total = money(sumAmounts(toPay));
  const sepaReady = !ops.real || ibanValid(debtorIban);
  const ibanLabel = `IBAN of the OneAIM ${city} account`;

  const downloadSepa = () => {
    const iban = ops.real ? normalizeIban(debtorIban) : "DE00000000000000000000";
    downloadFile(`sepa-oneaim-${utcToday()}.xml`, sepaXml(toPay, { name: `OneAIM ${city}`, iban }), "application/xml");
    toast(`SEPA file with ${toPay.length} transfers downloaded. Upload it in the bank's online banking.`);
  };
  const markPaid = async () => {
    const sure = await confirmDialog({
      title: "Mark as paid?",
      message: `Did the bank carry out the ${plural(toPay.length, "transfer")} (${total})? `
        + "The members see “Paid” in their claims.",
      confirmLabel: "Mark as paid",
    });
    if (sure && await ops.markPaid(toPay)) clear();
  };
  return (
    <section class="card card--flush">
      <div class="card__head" style="padding:18px 20px 0">
        <h2>Approved: pay</h2>
        <span class="muted small">
          Paid from the {city} account: select, download the SEPA file, upload it in online banking, then mark as paid.
        </span>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th style="width:36px">
                <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={toggleAll} />
              </th>
              <th>To</th><th>For</th><th>Account</th><th style="text-align:right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {approved.map(c => (
              <tr>
                <td><input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} /></td>
                <td><strong>{c.who}</strong></td>
                <td class="small">{c.what}</td>
                <td class="mono small">{maskIban(c.iban)}</td>
                <td style="text-align:right"><strong>{money(c.amount)}</strong></td>
              </tr>
            ))}
            {!approved.length && <tr><td colSpan={5} class="muted">Nothing to pay.</td></tr>}
          </tbody>
        </table>
      </div>
      {toPay.length > 0 && (
        <div class="row" style="padding:12px 20px 18px">
          <span class="small" style="flex:1">{toPay.length} selected · <strong>{total}</strong></span>
          {ops.real && (
            <input class="input input--sm mono" style="max-width:260px" placeholder={ibanLabel} aria-label={ibanLabel}
              value={debtorIban} onInput={e => setDebtorIban(e.currentTarget.value)}
              title="The account the money is paid from (filled in when the bank account is connected)" />
          )}
          <button class="btn btn--secondary btn--sm" disabled={!sepaReady} onClick={downloadSepa}
            title={sepaReady ? "" : "Enter the IBAN of the city's account first"}>
            <IconDownload width={16} />SEPA file
          </button>
          <button class="btn btn--primary btn--sm" disabled={!canApprove} onClick={markPaid}>Mark as paid</button>
        </div>
      )}
    </section>
  );
}
