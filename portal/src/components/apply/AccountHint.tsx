// Below the email field of the application form: when email and name belong to a OneAIM
// profile with a login, the applicant signs in and goes on with the saved details.
import { useEffect, useState } from "preact/hooks";
import { EMAIL_RE } from "../../lib/fields";
import { fetchApplyProfile, hasAccount, memberLogin, requestMemberLink, type ApplyProfile } from "../../lib/members";
import { friendlyError } from "../../lib/supabase";
import type { Answer, Field, FieldKind } from "../../lib/types";

export function AccountHint({ fields, answers, onSignedIn, onMatch }: {
  fields: Field[];
  answers: Record<string, Answer>;
  onSignedIn: (p: ApplyProfile) => void;
  /** Whether there is such a profile (the form is blocked until the sign-in) */
  onMatch: (match: boolean) => void;
}) {
  const answerTo = (kind: FieldKind) => {
    const field = fields.find(f => f.kind === kind);
    return field ? String(answers[field.id] ?? "").trim() : "";
  };
  const email = answerTo("email");
  const name = answerTo("name") || [answerTo("firstName"), answerTo("lastName")].filter(Boolean).join(" ");
  const [match, setMatch] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => onMatch(match), [match]);
  useEffect(() => () => onMatch(false), []);
  // Asks a moment after the last letter
  useEffect(() => {
    setMatch(false);
    if (!EMAIL_RE.test(email) || name.length < 2) return;
    const timer = setTimeout(() => hasAccount(email, name).then(setMatch), 600);
    return () => clearTimeout(timer);
  }, [email, name]);
  if (!match) return null;

  const signIn = async () => {
    setBusy(true);
    setMessage("");
    try {
      await memberLogin(email, password);
      const profile = await fetchApplyProfile();
      if (profile) onSignedIn(profile);
    } catch (e) {
      setMessage(friendlyError(e));
    }
    setBusy(false);
  };
  // Inside the application form Enter would send the application
  const signInOnEnter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    signIn();
  };
  const sendPasswordLink = async () => {
    try {
      await requestMemberLink(email);
      setMessage("We've sent you a link to set a new password.");
    } catch (e) {
      setMessage(friendlyError(e));
    }
  };

  return (
    <div class="card card--tint stack-s">
      <strong>You already have a OneAIM profile</strong>
      <span class="small muted">Please sign in to continue. Your saved details are then filled in.</span>
      <div class="row" style="gap:8px">
        <input class="input" type="password" autocomplete="current-password" placeholder="Password"
          style="flex:1;min-width:180px" value={password}
          onInput={e => setPassword(e.currentTarget.value)} onKeyDown={signInOnEnter} />
        <button type="button" class="btn btn--primary btn--sm" disabled={busy || !password} onClick={signIn}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </div>
      <button type="button" class="link-btn small" style="align-self:flex-start" onClick={sendPasswordLink}>
        Forgot password?
      </button>
      {message && <span class="small" role="status">{message}</span>}
    </div>
  );
}
