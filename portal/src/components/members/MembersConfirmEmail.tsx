// Page of the "confirm your new email address" link (/network/confirm-email?t=…).
// The change happens on the button click (not on opening), so email scanners that
// open links don't trigger it.
import { useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { confirmEmailChange, type EmailChangeState } from "../../lib/members";
import { friendlyError, supabase } from "../../lib/supabase";
import { LoginScreen } from "../ui/LoginScreen";
import { useParam } from "../ui/Ui";

const NOT_CHANGED = {
  expired: "This link has expired, or you asked for another address since. Please change your email again in “My profile”.",
  invalid: "This link is not valid.",
  taken: "This address now belongs to another OneAIM profile, so it couldn't be used. Please contact the OneAIM team.",
};

export default function MembersConfirmEmail() {
  const token = useParam("t") ?? "";
  const [result, setResult] = useState<EmailChangeState | null>(null);
  return (
    <LoginScreen area="OneAIM Network" title="Confirm your new email address."
      text="A community of participants, team members, alumni and partners who want to shape the future of healthcare.">
      <div class="login__form">
        <img src="/logo.png" alt="OneAIM" />
        {result ? <Result result={result} /> : <Question token={token} onAnswer={setResult} />}
      </div>
    </LoginScreen>
  );
}

function Question({ token, onAnswer }: { token: string; onAnswer: (result: EmailChangeState) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await confirmEmailChange(token);
      // A logged-in session still carries the old address; refresh it (no-op when logged out)
      if (result.state === "changed") await supabase.auth.refreshSession().catch(() => undefined);
      onAnswer(result);
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <>
      <div class="stack-s">
        <h1>New email address</h1>
        <p class="muted">
          Confirm that you want to use this address for your OneAIM account from now on: to log in and for all emails from
          OneAIM.
        </p>
      </div>
      {error && <p class="field__error" role="alert">{error}</p>}
      <button class="btn btn--primary btn--lg btn--block" disabled={busy || !token} onClick={confirm}>
        {busy ? "Confirming…" : "Confirm new email address"}
      </button>
    </>
  );
}

function Result({ result }: { result: EmailChangeState }) {
  if (result.state !== "changed" && result.state !== "done") {
    return (
      <>
        <h1>Email not changed</h1>
        <p class="field__error" style="font-size:15px">{NOT_CHANGED[result.state]}</p>
        <a class="btn btn--primary btn--block" href={areaHref("network", "/me")}>Go to My profile</a>
      </>
    );
  }
  const login = areaHref("network", `/login?email=${encodeURIComponent(result.email)}`);
  return (
    <>
      <div class="stack-s">
        <h1>Email changed</h1>
        <p class="muted">
          From now on, you log in with <strong>{result.email}</strong>. Your password stays the same.
        </p>
      </div>
      <a class="btn btn--primary btn--block" href={login}>Go to the network</a>
    </>
  );
}
