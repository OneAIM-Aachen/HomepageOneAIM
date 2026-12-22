// Sign-in of the network site. Coming from a welcome link (MembersWelcome.tsx) of someone who
// already has a login, the email is filled in (?email=…) and a note says so (?known=1).
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { currentMember, memberLogin, requestMemberLink } from "../../lib/members";
import { friendlyError } from "../../lib/supabase";
import { LoginScreen, pageAfterLogin } from "../ui/LoginScreen";
import { Field, useParam } from "../ui/Ui";

export default function MembersLogin() {
  const hasLogin = useParam("known") === "1";
  const knownEmail = useParam("email") ?? "";
  const [email, setEmail] = useState(knownEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const nextPage = () => pageAfterLogin(areaHref("network"));
  // Already signed in
  useEffect(() => {
    currentMember().then(member => { if (member) window.location.replace(nextPage()); });
  }, []);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await memberLogin(email, password);
      window.location.href = nextPage();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };

  const sendLoginLink = async (e: Event) => {
    e.preventDefault();
    if (!email.trim()) {
      setEmailError("Enter your email first.");
      return;
    }
    try {
      await requestMemberLink(email);
      setInfo("If this email belongs to a member of the OneAIM network, a login link is on its way.");
    } catch (err) {
      setError(friendlyError(err));
    }
  };

  return (
    <LoginScreen area="OneAIM Network" title="Our community of participants, team and alumni."
      text="Find other members, see who studies what and where, and get in touch.">
      <form class="login__form" onSubmit={submit}>
        <img src="/logo.png" alt="OneAIM" />
        <div class="stack-s">
          <h1>Log in</h1>
          <p class="muted">OneAIM network</p>
        </div>
        {hasLogin && (
          <div class="demo-hint">
            You already have a OneAIM login with this email address, so there is no new password to set. Use your existing
            password, or request a login link below if you don't remember it.
          </div>
        )}
        <Field label="Email" error={emailError}>
          <input class={`input ${emailError ? "input--invalid" : ""}`} type="email" autoComplete="username" required
            value={email} onInput={e => { setEmail(e.currentTarget.value); setError(""); setEmailError(""); }} />
        </Field>
        <Field label="Password" error={error}>
          <input class={`input ${error ? "input--invalid" : ""}`} type="password" autoComplete="current-password" required
            value={password} onInput={e => { setPassword(e.currentTarget.value); setError(""); }} />
        </Field>
        <button class="btn btn--primary btn--lg btn--block" type="submit" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
        <a class="small" href="#" onClick={sendLoginLink}>First time here or forgot your password?</a>
        {info && <div class="demo-hint">{info}</div>}
      </form>
    </LoginScreen>
  );
}
