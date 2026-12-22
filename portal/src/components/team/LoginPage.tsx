// Sign-in of the team area.
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { currentAccount, login, requestPasswordLink } from "../../lib/store";
import { friendlyError } from "../../lib/supabase";
import { LoginScreen, pageAfterLogin } from "../ui/LoginScreen";
import { Field } from "../ui/Ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  // Already signed in
  useEffect(() => {
    currentAccount().then(account => { if (account) window.location.replace(pageAfterLogin("/")); });
  }, []);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      window.location.href = pageAfterLogin("/");
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };

  const sendPasswordLink = async (e: Event) => {
    e.preventDefault();
    if (!email.trim()) {
      setEmailError("Enter your email first.");
      return;
    }
    try {
      await requestPasswordLink(email);
      setInfo("If this email belongs to a team member, a link to set a new password is on its way.");
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  return (
    <LoginScreen area="OneAIM Team" title="Applications, interviews and our network, in one place."
      text="Internal tools for the OneAIM city teams. Sign in with your personal team account.">
      <form class="login__form" onSubmit={submit}>
        <img src="/logo.png" alt="OneAIM" />
        <div class="stack-s">
          <h1>Sign in</h1>
          <p class="muted">OneAIM team portal</p>
        </div>
        <Field label="Email" error={emailError}>
          <input class={`input ${emailError ? "input--invalid" : ""}`} type="email" autoComplete="username" required
            value={email} onInput={e => { setEmail(e.currentTarget.value); setError(""); setEmailError(""); }} />
        </Field>
        <Field label="Password" error={error}>
          <input class={`input ${error ? "input--invalid" : ""}`} type="password" autoComplete="current-password" required
            value={password} onInput={e => { setPassword(e.currentTarget.value); setError(""); }} />
        </Field>
        <button class="btn btn--primary btn--lg btn--block" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <a class="small" href="#" onClick={sendPasswordLink}>Forgot password?</a>
        <p class="muted small">
          Only for the OneAIM team: you need a personal team account, which your city's team sets up for you. Network
          members sign in on the <a href={areaHref("network")}>network site</a>.
        </p>
        {info && <div class="demo-hint">{info}</div>}
      </form>
    </LoginScreen>
  );
}
