// The sign-in look of the team area and the network site: a picture with a few
// words on the left, the form on the right.
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { friendlyError } from "../../lib/supabase";
import { Field } from "./Ui";

export function LoginScreen({ area, title, text, children }: {
  area: "OneAIM Team" | "OneAIM Network"; title: string; text: string; children: ComponentChildren;
}) {
  return (
    <div class="login">
      <div class="login__art">
        <p class="overline">{area}</p>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      <div class="login__panel">{children}</div>
    </div>
  );
}

/** Invitation or "forgot password" link that doesn't work (any more). `login`: address of the login page. */
export function LinkNotValid({ error, login }: { error: string; login: string }) {
  return (
    <div class="login__form">
      <img src="/logo.png" alt="OneAIM" />
      <h1>Link not valid</h1>
      <p class="field__error" style="font-size:15px">{error}</p>
      <a class="btn btn--primary btn--block" href={login}>Go to the login</a>
    </div>
  );
}

/** Choosing a password, typed twice. `onSave` saves it and opens the next page; its error is shown. */
export function SetPasswordForm({ heading, intro, onSave }: {
  heading: string; intro: ComponentChildren; onSave: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const mismatch = repeated && password !== repeated ? "Passwords don't match." : undefined;

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave(password);   // stays busy while the next page loads
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };

  return (
    <form class="login__form" onSubmit={submit}>
      <img src="/logo.png" alt="OneAIM" />
      <div class="stack-s">
        <h1>{heading}</h1>
        <p class="muted">{intro}</p>
      </div>
      <Field label="Password" help="At least 10 characters.">
        <input class="input" type="password" autoComplete="new-password" required
          value={password} onInput={e => { setPassword(e.currentTarget.value); setError(""); }} />
      </Field>
      <Field label="Repeat password" error={error || mismatch}>
        <input class="input" type="password" autoComplete="new-password" required
          value={repeated} onInput={e => { setRepeated(e.currentTarget.value); setError(""); }} />
      </Field>
      <button class="btn btn--primary btn--lg btn--block" disabled={busy || password.length < 10 || password !== repeated}>
        {busy ? "Saving…" : "Save password and continue"}
      </button>
    </form>
  );
}

/** Page to open after signing in: the one asked for (?next=/…), only on this site ("//other.site" would leave it) */
export function pageAfterLogin(startPage: string): string {
  const next = new URLSearchParams(location.search).get("next") ?? "";
  return /^\/(?![/\\\s])/.test(next) ? next : startPage;
}
