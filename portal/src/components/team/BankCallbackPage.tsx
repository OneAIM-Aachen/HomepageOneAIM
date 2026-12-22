// Return page after the bank login (Enable Banking redirects here with
// ?code&state, or ?error). Finishes the connection and goes back to Finance.
import { useEffect, useState } from "preact/hooks";
import { finishBankLogin } from "../../lib/bank";
import { plural } from "../../lib/fields";
import { friendlyError } from "../../lib/supabase";
import { TeamShell } from "./TeamShell";
import { useParam } from "../ui/Ui";

export default function BankCallbackPage() {
  return <TeamShell active="finance">{() => <Finish />}</TeamShell>;
}

function Finish() {
  const callback = {
    code: useParam("code"),
    state: useParam("state"),
    error: useParam("error"),
    error_description: useParam("error_description"),
  };
  const [result, setResult] = useState<{ ok: boolean; text: string; city?: string } | null>(null);

  const finish = async () => {
    try {
      const { accounts, location_id } = await finishBankLogin(callback);
      const text = `Connected: ${plural(accounts, "account")}. The first transactions were fetched.`;
      setResult({ ok: true, city: location_id, text });
    } catch (e) {
      setResult({ ok: false, text: friendlyError(e) });
    }
  };
  useEffect(() => { finish(); }, []);

  if (!result) {
    return <div class="empty" style="margin:48px auto;max-width:520px">Finishing the connection with the bank…</div>;
  }
  return (
    <div class="empty stack-s" style="margin:48px auto;max-width:520px">
      <strong>{result.ok ? "Bank account connected" : "Connecting didn't work"}</strong>
      <span>{result.text}</span>
      <a class="btn btn--primary" style="align-self:center"
        href={`/finance?tab=bank${result.city ? `&city=${result.city}` : ""}`}>Back to Finance</a>
    </div>
  );
}
