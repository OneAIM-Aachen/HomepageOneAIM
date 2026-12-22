// Small pieces the Finance pages share: receipt, claim status, table cells.
import { useEffect, useState } from "preact/hooks";
import { receiptUrl } from "../../../lib/claims";
import { IconFile } from "../../ui/Icons";
import { GREEN, money, type ClaimStatus, type Receipt } from "./model";

export function ReceiptView({ receipt }: { receipt?: Receipt }) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  useEffect(() => {
    setSignedUrl(null);
    if (receipt?.path) receiptUrl(receipt.path).then(setSignedUrl).catch(() => undefined);
  }, [receipt?.path]);

  if (!receipt) return <div class="receipt receipt--missing">No receipt yet</div>;
  const url = receipt.url ?? signedUrl;
  const isImage = /\.(png|jpe?g|webp|heic|heif)$/i.test(receipt.name);
  if (url && isImage) {
    return (
      <a href={url} target="_blank" rel="noopener" title="Open full size">
        <img class="receipt" src={url} alt={receipt.name} />
      </a>
    );
  }
  return (
    <div class="receipt">
      <IconFile width={28} />
      <strong>{receipt.name}</strong>
      <ReceiptLink stored={!!receipt.path} url={url} />
    </div>
  );
}

function ReceiptLink({ stored, url }: { stored: boolean; url: string | null }) {
  if (!stored) return <span class="muted small">Preview of the receipt</span>;
  if (!url) return <span class="muted small">Loading…</span>;
  return <a class="btn btn--secondary btn--sm" href={url} target="_blank" rel="noopener">Open receipt</a>;
}

const CLAIM_CHIP: Record<ClaimStatus, { label: string; color: string }> = {
  submitted: { label: "Submitted", color: "chip--blue" },
  question: { label: "Question", color: "chip--amber" },
  approved: { label: "Approved", color: "chip--purple" },
  paid: { label: "Paid", color: "chip--green" },
  rejected: { label: "Rejected", color: "chip--red" },
};

export function ClaimChip({ status }: { status: ClaimStatus }) {
  const { label, color } = CLAIM_CHIP[status];
  return <span class={`chip ${color}`}>{label}</span>;
}

/** Table cell with a title and a line below */
export function TitleCell({ title, sub }: { title: string; sub: string }) {
  return (
    <td>
      <strong style="color:var(--color-text-heading)">{title}</strong><br />
      <span class="muted small">{sub}</span>
    </td>
  );
}

/** Table cell with an amount: money in is green with a + */
export function AmountCell({ amount }: { amount: number }) {
  const color = amount < 0 ? "var(--color-text-heading)" : GREEN;
  return (
    <td style={`text-align:right;white-space:nowrap;font-weight:700;color:${color}`}>
      {amount > 0 ? "+" : ""}{money(amount)}
    </td>
  );
}
