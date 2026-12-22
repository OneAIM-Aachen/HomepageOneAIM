// Landing page of the invitation / "forgot password" emails: redeems the
// one-time link, then lets the member set their password.
import { useEffect, useState } from "preact/hooks";
import { changePassword, currentAccount, redeemLink } from "../../lib/store";
import { friendlyError } from "../../lib/supabase";
import type { Account } from "../../lib/types";
import { LinkNotValid, LoginScreen, SetPasswordForm } from "../ui/LoginScreen";

export default function WelcomePage() {
  /** undefined while the link is checked, null when it isn't valid */
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [kind, setKind] = useState<"invite" | "recovery">("invite");
  const [error, setError] = useState("");

  const openLink = async () => {
    const params = new URLSearchParams(location.search);
    const token = params.get("token_hash");
    const type = params.get("type") === "recovery" ? "recovery" : "invite";
    setKind(type);
    // The token works once: take it out of the address bar right away
    history.replaceState(null, "", "/welcome");
    try {
      const found = token ? await redeemLink(token, type) : await currentAccount();
      if (!found) throw new Error("This link is not valid. Use “Forgot password?” on the login page to get a new one.");
      setAccount(found);
    } catch (e) {
      setError(friendlyError(e));
      setAccount(null);
    }
  };
  useEffect(() => { openLink(); }, []);

  const invited = kind === "invite";
  const save = async (password: string) => {
    await changePassword(password);
    // New members land on their profile to fill it in
    window.location.href = invited && account?.memberId ? `/team?member=${account.memberId}` : "/";
  };

  return (
    <LoginScreen area="OneAIM Team" title={invited ? "Welcome to the team." : "Set a new password."}
      text="Your own account for applications, interviews, our network and the team overview.">
      {account === undefined && <div class="loading" role="status" aria-label="Loading"><span /></div>}
      {account === null && <LinkNotValid error={error} login="/login" />}
      {account && (
        <SetPasswordForm heading={invited ? `Hi ${account.name.split(" ")[0]}!` : "New password"}
          intro={<>
            {invited ? "Choose a password for your team account." : "Choose a new password for your team account."}
            {" "}You sign in with <strong>{account.email}</strong>.
          </>}
          onSave={save} />
      )}
    </LoginScreen>
  );
}
