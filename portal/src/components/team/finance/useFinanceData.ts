// Loads what the Finance pages show and saves what is done with claims.
// Real data: claims and bank data from Supabase. Demo data on: a clickable
// mockup that lives only in this page.
import { useEffect, useState } from "preact/hooks";
import { bankStatus, isFinance, loadBankData, type BankTransaction } from "../../../lib/bank";
import {
  answerClaim, decideClaims, deleteClaim, loadClaims, markClaimsPaid, submitClaim, type ClaimRow,
} from "../../../lib/claims";
import { isDemo } from "../../../lib/demoMode";
import { plural } from "../../../lib/fields";
import { useStore } from "../../../lib/store";
import { friendlyError } from "../../../lib/supabase";
import type { Account } from "../../../lib/types";
import { act, actOk, toast } from "../../ui/Ui";
import { demoData } from "./demo";
import {
  cityId, nextId, utcToday, type BankView, type Claim, type ClaimOps, type ClaimStatus, type Decision, type Tx,
} from "./model";

const STATUS_AFTER: Record<Decision, ClaimStatus> = { approve: "approved", question: "question", reject: "rejected" };

export function useFinanceData(acc: Account) {
  const me = acc.name;
  const real = !isDemo();
  const cities = useStore(s => s.tagLists.locations);
  const team = useStore(s => s.team);
  const [{ claims, txs }, setData] = useState<{ claims: Claim[]; txs: Tx[] }>(
    () => (real ? { claims: [], txs: [] } : demoData(me)),
  );
  const [bank, setBank] = useState<Omit<BankView, "reload">>({ status: null, connections: [], finance: {} });

  const setClaims = (change: (old: Claim[]) => Claim[]) => setData(d => ({ ...d, claims: change(d.claims) }));
  const setTxs = (change: (old: Tx[]) => Tx[]) => setData(d => ({ ...d, txs: change(d.txs) }));
  const cityName = (id: string) => cities.find(c => cityId(c) === id) ?? id;

  // ── Bank accounts ──

  const toTx = (row: BankTransaction): Tx => ({
    id: row.id,
    city: cityName(row.location_id),
    date: row.booking_date,
    counterparty: row.counterparty || "–",
    purpose: row.purpose,
    amount: row.amount,
    kind: row.amount > 0 ? "income" : "booking",
  });
  const loadBank = async () => {
    if (!real) return;
    try {
      const [status, data, access] = await Promise.all([
        bankStatus(), loadBankData(), Promise.all(cities.map(c => isFinance(cityId(c)))),
      ]);
      const finance = Object.fromEntries(cities.map((c, i) => [c, access[i]!]));
      setBank({ status, connections: data.connections, finance });
      setTxs(() => data.transactions.map(toTx));
    } catch (e) {
      toast(friendlyError(e));
    }
  };
  useEffect(() => { loadBank(); }, []);

  // ── Claims ──

  const toClaim = (row: ClaimRow): Claim => ({
    id: row.id,
    who: team.find(m => m.id === row.member_id)?.name ?? "Former member",
    memberId: row.member_id,
    city: cityName(row.location_id),
    amount: row.amount,
    date: row.paid_on,
    what: row.what,
    project: row.project,
    category: row.category,
    receipt: { name: row.receipt_name, path: row.receipt_path },
    status: row.status,
    note: row.note ?? undefined,
    answer: row.answer ?? undefined,
    decidedBy: row.decided_by ?? undefined,
    iban: row.iban,
    holder: row.holder,
    submittedAt: row.created_at.slice(0, 10),
    paidAt: row.paid_at?.slice(0, 10),
  });
  const reloadClaims = async () => {
    if (!real) return;
    try {
      const rows = await loadClaims();
      setClaims(() => rows.map(toClaim));
    } catch (e) {
      toast(friendlyError(e));
    }
  };
  // Again once the team list is there: claims show the names of the members
  useEffect(() => { reloadClaims(); }, [team.length]);

  /** Saves in Supabase, then shows the claims as they are there now */
  const save = async (action: () => Promise<unknown>, success: string) => {
    const worked = await actOk(action, success);
    await reloadClaims();
    return worked;
  };
  const realOps: ClaimOps = {
    real: true,
    isMine: claim => !!acc.memberId && claim.memberId === acc.memberId,
    submit: async claim => {
      const { memberId } = acc;
      const { file } = claim.receipt;
      if (!memberId || !file) {
        toast("Claims need a personal team account and a receipt.");
        return false;
      }
      return save(() => submitClaim({
        memberId,
        locationId: cityId(claim.city),
        amount: claim.amount,
        paidOn: claim.date,
        what: claim.what,
        project: claim.project,
        category: claim.category,
        iban: claim.iban,
        holder: claim.holder ?? me,
        file,
      }), "Claim submitted. The approvers of the city see it now.");
    },
    remove: claim => save(() => deleteClaim(claim.id), "Claim deleted"),
    answer: (claim, text) =>
      save(() => answerClaim(claim.id, text), "Answer saved, the claim is back with the approvers"),
    decide: (claim, decision, note) => {
      const done: Record<Decision, string> = {
        approve: "Approved",
        question: "Question saved: the member sees it in their claims",
        reject: "Rejected",
      };
      return save(() => decideClaims([claim.id], decision, note), done[decision]);
    },
    markPaid: async list => {
      const paid = await act(() => markClaimsPaid(list.map(c => c.id)), n => `${plural(n, "claim")} marked as paid`);
      await reloadClaims();
      return paid !== undefined;
    },
  };

  /** Changes one claim of the mockup */
  const change = (id: string, patch: Partial<Claim>) =>
    setClaims(old => old.map(c => (c.id === id ? { ...c, ...patch } : c)));
  const demoOps: ClaimOps = {
    real: false,
    isMine: claim => claim.who === me,
    submit: async claim => {
      setClaims(old => [claim, ...old]);
      toast("Claim submitted (mockup, not saved).");
      return true;
    },
    remove: async claim => {
      setClaims(old => old.filter(c => c.id !== claim.id));
      toast("Claim deleted");
      return true;
    },
    answer: async (claim, text) => {
      change(claim.id, { status: "submitted", answer: text });
      toast("Answer saved");
      return true;
    },
    decide: async (claim, decision, note) => {
      change(claim.id, {
        status: STATUS_AFTER[decision],
        note: decision === "approve" ? undefined : note,
        decidedBy: me,
      });
      const done: Record<Decision, string> = { approve: "Approved", question: "Question saved", reject: "Rejected" };
      toast(done[decision]);
      return true;
    },
    markPaid: async list => {
      const ids = new Set(list.map(c => c.id));
      setClaims(old => old.map(c => (ids.has(c.id) ? { ...c, status: "paid", paidAt: utcToday() } : c)));
      setTxs(old => [...list.map(repayment), ...old]);
      toast("Marked as paid. The cash book entries were created with the receipts attached.");
      return true;
    },
  };

  const bankView: BankView = { ...bank, reload: loadBank };
  return { cities, claims, txs, setTxs, bank: bankView, ops: real ? realOps : demoOps };
}

/** The transfer that pays back a claim (mockup) */
const repayment = (claim: Claim): Tx => ({
  id: nextId("t"),
  city: claim.city,
  date: utcToday(),
  counterparty: claim.who,
  purpose: `Auslagenerstattung ${claim.what}`,
  amount: -claim.amount,
  kind: "transfer",
  claimId: claim.id,
  receipt: claim.receipt,
  category: claim.category,
  project: claim.project,
});
