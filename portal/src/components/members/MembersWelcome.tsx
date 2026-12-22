// Landing page of the welcome / password emails.
// • Welcome email (?invite=…): already logged in → network; password already set →
//   login; otherwise set the first password (the link works until then).
// • "Forgot password?" email (?token_hash=…): one-time link, then a new password.
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { acceptWelcome, currentMember, redeemMemberLink, setMemberPassword, welcomeStatus } from "../../lib/members";
import { friendlyError } from "../../lib/supabase";
import { LinkNotValid, LoginScreen, SetPasswordForm } from "../ui/LoginScreen";

const NOT_VALID = "This link is not valid, or your account is not part of the OneAIM network.";

/** Someone who sets a password; `invite` is the token of a welcome link */
interface Person { name: string; email?: string; invite?: string }

/** Welcome link: the person who sets the first password, or nobody when another page opens instead */
async function openInvite(invite: string): Promise<Person | undefined> {
  if (await currentMember()) {
    window.location.replace(areaHref("network"));
    return undefined;
  }
  const status = await welcomeStatus(invite);
  if (status.state === "invalid") throw new Error(NOT_VALID);
  if (status.state === "login") {
    const email = status.email ? `&email=${encodeURIComponent(status.email)}` : "";
    window.location.replace(areaHref("network", `/login?known=1${email}`));
    return undefined;
  }
  return { name: status.name, email: status.email, invite };
}

/** Link of a password email; without one the person who is logged in */
async function openPasswordLink(token: string | null, type: "invite" | "recovery"): Promise<Person> {
  // The token works once: take it out of the address bar right away
  history.replaceState(null, "", areaHref("network", "/welcome"));
  const member = token ? await redeemMemberLink(token, type) : await currentMember();
  if (!member) throw new Error(NOT_VALID);
  return member;
}

export default function MembersWelcome() {
  /** undefined while the link is checked, null when it isn't valid */
  const [person, setPerson] = useState<Person | null | undefined>(undefined);
  const [kind, setKind] = useState<"invite" | "recovery">("invite");
  const [error, setError] = useState("");

  const openLink = async () => {
    const params = new URLSearchParams(location.search);
    const invite = params.get("invite");
    const type = !invite && params.get("type") === "recovery" ? "recovery" : "invite";
    setKind(type);
    try {
      setPerson(invite ? await openInvite(invite) : await openPasswordLink(params.get("token_hash"), type));
    } catch (e) {
      setError(friendlyError(e));
      setPerson(null);
    }
  };
  useEffect(() => { openLink(); }, []);

  const save = async (password: string) => {
    if (person?.invite) {
      const result = await acceptWelcome(person.invite, password);
      if (result === "login") {
        window.location.href = areaHref("network", "/login");
        return;
      }
    } else {
      await setMemberPassword(password);
    }
    window.location.href = kind === "invite" ? areaHref("network", "/me?welcome=1") : areaHref("network");
  };

  return (
    <LoginScreen area="OneAIM Network"
      title={kind === "invite" ? "Welcome to the OneAIM network." : "Set a new password."}
      text="A community of participants, team members, alumni and partners who want to shape the future of healthcare.">
      {person === undefined && <div class="loading" role="status" aria-label="Loading"><span /></div>}
      {person === null && <LinkNotValid error={error} login={areaHref("network", "/login")} />}
      {person && (
        <SetPasswordForm heading={kind === "invite" ? `Congratulations, ${person.name.split(" ")[0]}!` : "New password"}
          intro={<>Choose a password for the OneAIM network. You log in with <strong>{person.email}</strong>.</>}
          onSave={save} />
      )}
    </LoginScreen>
  );
}
