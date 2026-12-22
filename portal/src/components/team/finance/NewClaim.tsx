// "Get money back": a new claim with its receipt, and the bank account the money goes to.
import { useEffect, useState } from "preact/hooks";
import { deleteIban, formatIban, ibanValid, loadMyIbans, normalizeIban, saveIban, type SavedIban } from "../../../lib/bank";
import { isDemo } from "../../../lib/demoMode";
import { appInCity, appTitle } from "../../../lib/fields";
import { useStore } from "../../../lib/store";
import { act, confirmDialog, Field, Modal, toast } from "../../ui/Ui";
import { DateInput } from "../../ui/DateInput";
import { IconFile, IconPlus } from "../../ui/Icons";
import { demoIban } from "./demo";
import { EXPENSE_CATEGORIES, nextId, utcToday, type Claim, type Receipt } from "./model";

const MAX_FILE_SIZE = 10 * 1024 * 1024;   // 10 MB

/** What is typed as amount: "23,90", "23.90" or "1200"; "1.200" could mean two things, so it is asked again */
function readAmount(text: string): { value: number; problem?: string } {
  const typed = text.replace(/[€\s]/g, "");
  if (!typed) return { value: NaN };
  if (!/^-?\d+([.,]\d{1,2})?$/.test(typed)) {
    return { value: NaN, problem: "Please enter the amount like 23,90 or 1200,00." };
  }
  const value = Number(typed.replace(",", "."));
  if (value > 0) return { value };
  return { value, problem: "You can't submit a claim for €0 or less. Please enter the amount on the receipt." };
}

export function NewClaim({ me, memberId, city, onClose, onSubmit }: {
  me: string; memberId?: string; city: string; onClose: () => void; onSubmit: (claim: Claim) => Promise<void>;
}) {
  const apps = useStore(s => s.applications.filter(a => appInCity(a, city)).slice(0, 6));
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [amountText, setAmountText] = useState("");
  const [amountLeft, setAmountLeft] = useState(false);   // no error while "0,50" is being typed
  const [date, setDate] = useState("");
  const [what, setWhat] = useState("");
  const [project, setProject] = useState("General");
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]!);
  const [busy, setBusy] = useState(false);
  const account = usePayoutAccount(me, memberId);

  const amount = readAmount(amountText);
  const amountError = amountLeft ? amount.problem : undefined;
  const missing = [
    !receipt && "receipt",
    !(amount.value > 0) && (amount.problem ? "a valid amount" : "amount"),
    !date && "date",
    !what.trim() && "what it was for",
    !account.ready && "bank account",
  ].filter((x): x is string => !!x);
  const valid = missing.length === 0;

  const submit = async () => {
    setBusy(true);
    const target = await account.confirm();
    if (target) {
      await onSubmit({
        id: nextId("c"), who: me, memberId, city, amount: amount.value, date, what, project, category, receipt: receipt!,
        status: "submitted", iban: target.iban, holder: target.holder, submittedAt: utcToday(),
      });
    }
    setBusy(false);
  };
  return (
    <Modal title="Get money back" onClose={onClose} wide>
      <div class="grid-2" style="align-items:start">
        <ReceiptUpload receipt={receipt} onChoose={setReceipt} />
        <div class="stack-s">
          <Field label="Amount (€)" required error={amountError}>
            <input class={`input ${amountError ? "input--invalid" : ""}`} inputMode="decimal" placeholder="23.90"
              value={amountText} onInput={e => setAmountText(e.currentTarget.value)}
              onFocus={() => setAmountLeft(false)} onBlur={() => setAmountLeft(true)} />
          </Field>
          <Field label="Paid on" required><DateInput value={date} onChange={setDate} /></Field>
          <Field label="What was it for?" required>
            <input class="input" placeholder="e.g. Pizza for the interview day" value={what}
              onInput={e => setWhat(e.currentTarget.value)} />
          </Field>
          <div class="grid-2">
            <Field label="Belongs to">
              <select class="input" value={project} onChange={e => setProject(e.currentTarget.value)}>
                <option>General</option>
                {apps.map(a => <option>{appTitle(a)}</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select class="input" value={category} onChange={e => setCategory(e.currentTarget.value)}>
                {EXPENSE_CATEGORIES.map(c => <option>{c}</option>)}
              </select>
            </Field>
          </div>
          <PayoutAccountField account={account} />
        </div>
      </div>
      <p class="muted small">
        Paid with the city's bank card instead? Then don't submit a claim: the payment shows up under “Bank account”, where
        the receipt is added.
      </p>
      <div class="row" style="justify-content:flex-end">
        {!valid && <span class="muted small" role="status">Still needed: {missing.join(", ")}</span>}
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={!valid || busy} onClick={submit}>
          {busy ? "Uploading…" : "Submit claim"}
        </button>
      </div>
    </Modal>
  );
}

function ReceiptUpload({ receipt, onChoose }: { receipt: Receipt | null; onChoose: (receipt: Receipt) => void }) {
  const choose = (file?: File) => {
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      toast("This file is larger than 10 MB. Please take a smaller photo or PDF.");
      return;
    }
    onChoose({ name: file.name, file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined });
  };
  return (
    <label class="receipt receipt--drop">
      <input type="file" accept="image/*,application/pdf" capture="environment" style="display:none"
        onChange={e => choose(e.currentTarget.files?.[0])} />
      {!receipt && (
        <>
          <IconPlus width={28} />
          <strong>Photo or PDF of the receipt</strong>
          <span class="muted small">On the phone this opens the camera</span>
        </>
      )}
      {receipt?.url && <img src={receipt.url} alt={receipt.name} style="max-width:100%;border-radius:10px" />}
      {receipt && !receipt.url && <><IconFile width={28} /><strong>{receipt.name}</strong></>}
    </label>
  );
}

// ── The bank account the money goes to ───────────────────────────────────

/** Saved accounts in the mockup (demo data on): kept for this visit only */
let demoIbans: SavedIban[] | null = null;

/** One of the saved accounts, or a new one (saved for next time if wanted) */
function usePayoutAccount(me: string, memberId?: string) {
  const demo = isDemo();
  /** null while loading */
  const [saved, setSaved] = useState<SavedIban[] | null>(null);
  /** Id of a saved account, or "new" */
  const [choice, setChoice] = useState("new");
  const [iban, setIban] = useState("");
  const [holder, setHolder] = useState(me);
  const [label, setLabel] = useState("");
  const [keep, setKeep] = useState(true);

  useEffect(() => {
    const show = (list: SavedIban[]) => {
      setSaved(list);
      if (list.length) setChoice(list[list.length - 1]!.id);
    };
    if (demo) show(demoIbans ??= [demoIban(me)]);
    else if (memberId) loadMyIbans(memberId).then(show).catch(() => show([]));
    else show([]);
  }, []);

  const picked = saved?.find(x => x.id === choice);
  const ready = !!picked || (ibanValid(iban) && holder.trim().length > 0);

  const remove = async (x: SavedIban) => {
    const sure = await confirmDialog({
      title: "Remove saved account?",
      message: `Remove ${formatIban(x.iban)} from your saved accounts? Claims already submitted keep it.`,
      confirmLabel: "Remove",
    });
    if (!sure) return;
    if (!demo && !(await act(() => deleteIban(x.id)))) return;
    const rest = (saved ?? []).filter(y => y.id !== x.id);
    if (demo) demoIbans = rest;
    setSaved(rest);
    if (choice === x.id) setChoice(rest[0]?.id ?? "new");
  };

  /** The account for the claim, a new one saved for next time if wanted; null when saving it failed */
  const confirm = async (): Promise<{ iban: string; holder: string } | null> => {
    if (picked) return { iban: picked.iban, holder: picked.holder };
    const typed = { iban: normalizeIban(iban), holder };
    if (!keep) return typed;
    if (demo) {
      demoIbans = [...(demoIbans ?? []), { id: nextId("iban"), ...typed, label: label || null }];
      return typed;
    }
    if (!memberId) return typed;
    const row = await act(() => saveIban(memberId, typed.iban, holder, label));
    return row ? { iban: row.iban, holder } : null;
  };

  return {
    saved, choice, setChoice, iban, setIban, holder, setHolder, label, setLabel, keep, setKeep, ready, remove, confirm,
    /** Without a team account there is no place to save it */
    canKeep: !!memberId || demo,
  };
}

function PayoutAccountField({ account }: { account: ReturnType<typeof usePayoutAccount> }) {
  const { saved, choice, setChoice } = account;
  return (
    <div class="stack-s">
      <span class="field__label">Pay it to<span class="req">*</span></span>
      {saved === null && <span class="muted small">Loading your saved accounts…</span>}
      {saved?.map(x => (
        <label class={`iban-option ${choice === x.id ? "is-active" : ""}`}>
          <input type="radio" name="payto" checked={choice === x.id} onChange={() => setChoice(x.id)} />
          <span style="flex:1;min-width:0">
            <strong>{x.label || x.holder}</strong><br />
            <span class="mono small">{formatIban(x.iban)}</span>
            {x.label && <span class="muted small"> · {x.holder}</span>}
          </span>
          <button type="button" class="icon-btn" aria-label="Remove saved account" title="Remove saved account"
            onClick={e => {
              e.preventDefault();
              account.remove(x);
            }}>×</button>
        </label>
      ))}
      {saved !== null && (
        <label class={`iban-option ${choice === "new" ? "is-active" : ""}`}>
          <input type="radio" name="payto" checked={choice === "new"} onChange={() => setChoice("new")} />
          <span><strong>{saved.length ? "Another account" : "Your bank account"}</strong></span>
        </label>
      )}
      {saved !== null && choice === "new" && <NewAccountInputs account={account} />}
      <span class="field__help">
        Saved accounts are only visible to you and to the people who approve claims in your city.
      </span>
    </div>
  );
}

function NewAccountInputs({ account }: { account: ReturnType<typeof usePayoutAccount> }) {
  const { iban, setIban } = account;
  const looksWrong = iban.trim().length >= 15 && !ibanValid(iban);
  const tidyUp = () => {
    if (ibanValid(iban)) setIban(formatIban(iban));
  };
  return (
    <div class="stack-s" style="padding-left:6px">
      <input class="input mono" placeholder="IBAN, e.g. DE89 3704 0044 0532 0130 00" value={iban}
        onInput={e => setIban(e.currentTarget.value)} onBlur={tidyUp} />
      {looksWrong && <span class="field__error">This IBAN isn't valid. Please check it for typos.</span>}
      <div class="grid-2">
        <input class="input" placeholder="Account holder" value={account.holder} aria-label="Account holder"
          onInput={e => account.setHolder(e.currentTarget.value)} />
        <input class="input" placeholder="Name, e.g. Sparkasse (optional)" value={account.label}
          aria-label="Name for this account" onInput={e => account.setLabel(e.currentTarget.value)} />
      </div>
      {account.canKeep && (
        <label class="check small">
          <input type="checkbox" checked={account.keep} onChange={e => account.setKeep(e.currentTarget.checked)} />
          <span>Save for my next claims</span>
        </label>
      )}
    </div>
  );
}
