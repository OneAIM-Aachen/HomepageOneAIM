// Page of the "confirm your new email address" link (/network/confirm-email?t=…).
// The change happens on the button click (not on opening), so email scanners that
// open links don't trigger it.
import { useState } from "preact/hooks";
import { confirmEmailChange, type EmailChangeState } from "../../lib/members";
import { supabase } from "../../lib/supabase";
import { areaHref } from "../../lib/areas";

const TEXT: Record<Exclude<EmailChangeState["state"], "changed" | "done">, string> = {
  expired: "This link has expired, or you asked for another address since. Please change your email again in “My profile”.",
  invalid: "This link is not valid.",
  taken: "This address now belongs to another OneAIM profile, so it couldn't be used. Please contact the OneAIM team.",
};

export default function MembersConfirmEmail() {
  const token = new URLSearchParams(location.search).get("t") ?? "";
  const [result, setResult] = useState<EmailChangeState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true); setError("");
    try {
      const r = await confirmEmailChange(token);
      // A logged-in session still carries the old address; refresh it (no-op when logged out)
      if (r.state === "changed") await supabase.auth.refreshSession().catch(() => undefined);
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const ok = result && (result.state === "changed" || result.state === "done");
  return (
    <div class="login">
      <div class="login__art">
        <p class="overline" style="color:#D9B8FF">OneAIM Network</p>
        <h2>Confirm your new email address.</h2>
        <p>A community of participants, team members, alumni and partners who want to shape the future of healthcare.</p>
      </div>
      <div class="login__panel">
        <div class="login__form">
          <img src="/logo.png" alt="OneAIM" />
          {!result && (
            <>
              <div class="stack-s">
                <h1>New email address</h1>
                <p class="muted">Confirm that you want to use this address for your OneAIM account from now on: to log in and for all emails from OneAIM.</p>
              </div>
              {error && <p class="field__error" role="alert">{error}</p>}
              <button class="btn btn--primary btn--lg btn--block" disabled={busy || !token} onClick={confirm}>{busy ? "Confirming…" : "Confirm new email address"}</button>
            </>
          )}
          {ok && (
            <>
              <div class="stack-s">
                <h1>Email changed</h1>
                <p class="muted">From now on, you log in with <strong>{(result as { email: string }).email}</strong>. Your password stays the same.</p>
              </div>
              <a class="btn btn--primary btn--block" href={areaHref("network", `/login?email=${encodeURIComponent((result as { email: string }).email)}`)}>Go to the network</a>
            </>
          )}
          {result && !ok && (
            <>
              <h1>Email not changed</h1>
              <p class="field__error" style="font-size:15px">{TEXT[result.state as keyof typeof TEXT]}</p>
              <a class="btn btn--primary btn--block" href={areaHref("network", "/me")}>Go to My profile</a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
