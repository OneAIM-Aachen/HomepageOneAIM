// Landing page of the welcome / password emails.
// • Welcome email (?invite=…): already logged in → network; password already set →
//   login; otherwise set the first password (the link works until then).
// • "Forgot password?" email (?token_hash=…): one-time link, then a new password.
import { useEffect, useState } from "preact/hooks";
import { acceptWelcome, currentMember, redeemMemberLink, setMemberPassword, welcomeStatus, type Member } from "../../lib/members";
import { Field } from "../ui/Ui";
import { areaHref } from "../../lib/areas";

export default function MembersWelcome() {
  const [me, setMe] = useState<Member | null | undefined>(undefined);
  const [kind, setKind] = useState<"invite" | "recovery">("invite");
  const [error, setError] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviteToken, setInviteToken] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const q = new URLSearchParams(location.search);
      const invite = q.get("invite");
      if (invite) {
        try {
          if (await currentMember()) { window.location.replace(areaHref("network")); return; }
          const st = await welcomeStatus(invite);
          if (st.state === "login") { window.location.replace(areaHref("network", `/login?known=1${st.email ? `&email=${encodeURIComponent(st.email)}` : ""}`)); return; }
          if (st.state === "invalid") throw new Error("This link is not valid, or your account is not part of the OneAIM network.");
          setInviteToken(invite);
          setKind("invite");
          setMe({ name: st.name, email: st.email } as Member);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
          setMe(null);
        }
        return;
      }
      const token = q.get("token_hash");
      const type = q.get("type") === "recovery" ? "recovery" : "invite";
      setKind(type);
      history.replaceState(null, "", areaHref("network", "/welcome"));
      try {
        const m = token ? await redeemMemberLink(token, type) : await currentMember();
        if (!m) throw new Error("This link is not valid, or your account is not part of the OneAIM network.");
        setMe(m);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setMe(null);
      }
    })();
  }, []);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (inviteToken) {
        if ((await acceptWelcome(inviteToken, pw)) === "login") { window.location.href = areaHref("network", "/login"); return; }
      } else {
        await setMemberPassword(pw);
      }
      window.location.href = kind === "invite" ? areaHref("network", "/me?welcome=1") : areaHref("network");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div class="login">
      <div class="login__art">
        <p class="overline" style="color:#D9B8FF">OneAIM Network</p>
        <h2>{kind === "invite" ? "Welcome to the OneAIM network." : "Set a new password."}</h2>
        <p>A community of participants, team members, alumni and partners who want to shape the future of healthcare.</p>
      </div>
      <div class="login__panel">
        {me === undefined && <div class="loading" role="status" aria-label="Loading"><span /></div>}
        {me === null && (
          <div class="login__form">
            <img src="/logo.png" alt="OneAIM" />
            <h1>Link not valid</h1>
            <p class="field__error" style="font-size:15px">{error}</p>
            <a class="btn btn--primary btn--block" href={areaHref("network", "/login")}>Go to the login</a>
          </div>
        )}
        {me && (
          <form class="login__form" onSubmit={submit}>
            <img src="/logo.png" alt="OneAIM" />
            <div class="stack-s">
              <h1>{kind === "invite" ? `Congratulations, ${me.name.split(" ")[0]}!` : "New password"}</h1>
              <p class="muted">Choose a password for the OneAIM network. You log in with <strong>{me.email}</strong>.</p>
            </div>
            <Field label="Password" help="At least 10 characters.">
              <input class="input" type="password" autoComplete="new-password" required value={pw} onInput={e => { setPw(e.currentTarget.value); setError(""); }} />
            </Field>
            <Field label="Repeat password" error={error || (pw2 && pw !== pw2 ? "Passwords don't match." : undefined)}>
              <input class="input" type="password" autoComplete="new-password" required value={pw2} onInput={e => { setPw2(e.currentTarget.value); setError(""); }} />
            </Field>
            <button class="btn btn--primary btn--lg btn--block" disabled={busy || pw.length < 10 || pw !== pw2}>{busy ? "Saving…" : "Save password and continue"}</button>
          </form>
        )}
      </div>
    </div>
  );
}
