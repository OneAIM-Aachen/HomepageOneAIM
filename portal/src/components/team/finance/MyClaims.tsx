// "My claims" (every team member): paid something for OneAIM, get the money back.
import { useState } from "preact/hooks";
import { fmtDate } from "../../../lib/fields";
import { confirmDialog, Modal } from "../../ui/Ui";
import { IconPlus } from "../../ui/Icons";
import { isOpenClaim, maskIban, money, sumAmounts, type Claim, type ClaimOps, type ClaimStatus } from "./model";
import { NewClaim } from "./NewClaim";
import { ClaimChip, ReceiptView, TitleCell } from "./parts";

export function MyClaims({ me, memberId, city, claims, ops }: {
  me: string; memberId?: string; city: string; claims: Claim[]; ops: ClaimOps;
}) {
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const opened = claims.find(c => c.id === openId);
  const outstanding = sumAmounts(claims.filter(isOpenClaim));
  const needsAccount = ops.real && !memberId;

  const submit = async (claim: Claim) => {
    if (await ops.submit(claim)) setCreating(false);
  };
  return (
    <div class="stack">
      <div class="row">
        <p class="muted small" style="flex:1;margin:0">
          Paid something for OneAIM {city} yourself? Upload the receipt and get the money back from the {city} account,
          usually within a week. <strong>{money(outstanding)}</strong> waiting for you right now.
        </p>
        <button class="btn btn--primary" disabled={needsAccount} onClick={() => setCreating(true)}
          title={needsAccount ? "Claims need a personal team account" : ""}>
          <IconPlus width={18} />Get money back
        </button>
      </div>
      <div class="card card--flush">
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>What</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
            <tbody>
              {claims.map(c => (
                <tr class="is-clickable" onClick={() => setOpenId(c.id)}>
                  <TitleCell title={c.what} sub={`${c.project} · ${c.category}`} />
                  <td class="muted">{fmtDate(c.date)}</td>
                  <td><strong>{money(c.amount)}</strong></td>
                  <td>
                    <ClaimChip status={c.status} />
                    {c.paidAt && <span class="muted small"> {fmtDate(c.paidAt)}</span>}
                  </td>
                </tr>
              ))}
              {!claims.length && <tr><td colSpan={4} class="muted">No claims yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p class="muted small">
        The status of your claims shows here: approved, a question from the approvers, or paid. No emails are sent.
      </p>
      {creating && (
        <NewClaim me={me} memberId={memberId} city={city} onClose={() => setCreating(false)} onSubmit={submit} />
      )}
      {opened && (
        <ClaimDialog claim={opened} ops={ops} answer={answer} onAnswer={setAnswer} onClose={() => setOpenId(null)} />
      )}
    </div>
  );
}

/** One of my claims: its status, answering a question, deleting it while it isn't approved */
function ClaimDialog({ claim, ops, answer, onAnswer, onClose }: {
  claim: Claim; ops: ClaimOps; answer: string; onAnswer: (text: string) => void; onClose: () => void;
}) {
  const asked = claim.status === "question";
  const deletable = claim.status === "submitted" || asked;

  const remove = async () => {
    const sure = await confirmDialog({
      title: "Delete claim?",
      message: `Delete “${claim.what}” (${money(claim.amount)})? It hasn't been approved yet, so nothing else changes.`,
      confirmLabel: "Delete claim",
      danger: true,
    });
    if (sure && await ops.remove(claim)) onClose();
  };
  const resubmit = async () => {
    if (!(await ops.answer(claim, answer.trim()))) return;
    onAnswer("");
    onClose();
  };
  return (
    <Modal title={claim.what} onClose={onClose} wide>
      <div class="grid-2" style="align-items:start">
        <ReceiptView receipt={claim.receipt} />
        <dl class="qa">
          <div><dt>Status</dt><dd><ClaimChip status={claim.status} /></dd></div>
          {claim.note && (
            <div>
              <dt>{claim.status === "rejected" ? "Reason" : "Question"}{claim.decidedBy ? ` from ${claim.decidedBy}` : ""}</dt>
              <dd>{claim.note}</dd>
            </div>
          )}
          {claim.answer && <div><dt>Your answer</dt><dd>{claim.answer}</dd></div>}
          <div><dt>Amount</dt><dd>{money(claim.amount)}</dd></div>
          <div><dt>Paid on</dt><dd>{fmtDate(claim.date)}</dd></div>
          <div><dt>For</dt><dd>{claim.project} · {claim.category}</dd></div>
          <div><dt>To account</dt><dd>{maskIban(claim.iban)}</dd></div>
        </dl>
      </div>
      {asked && (
        <textarea class="input" style="min-height:60px" placeholder="Your answer to the question" value={answer}
          onInput={e => onAnswer(e.currentTarget.value)} />
      )}
      <div class="row">
        {deletable
          ? <button class="btn btn--ghost btn--sm" onClick={remove}>Delete claim</button>
          : <span class="muted small" style="flex:1">{whyNotDeletable(claim.status)}</span>}
        <span class="spacer" />
        {asked && (
          <button class="btn btn--primary" disabled={!answer.trim()} onClick={resubmit}>Answer & resubmit</button>
        )}
      </div>
    </Modal>
  );
}

function whyNotDeletable(status: ClaimStatus): string {
  if (status === "approved") return "Approved claims can't be deleted any more. Ask the approver to reject it if it's wrong.";
  if (status === "paid") return "Paid claims stay in the books (needed for the tax return).";
  return "Rejected claims are kept for the records.";
}
