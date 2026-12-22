// Answer page of the yearly "still active?" email (no login needed; the
// token in the link identifies the member and works once).
import { useEffect, useState } from "preact/hooks";
import { answerCheckin, getCheckin } from "../../lib/public";
import { LoginScreen } from "../ui/LoginScreen";
import { useParam } from "../ui/Ui";

interface Member { name: string; city: string }

export default function CheckinPage() {
  const token = useParam("t") ?? "";
  /** undefined while the link is checked, null when it isn't valid */
  const [member, setMember] = useState<Member | null | undefined>(undefined);
  const [answered, setAnswered] = useState<"active" | "alumni" | null>(null);

  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) setMember(null);
    else getCheckin(token).then(setMember).catch(() => setMember(null));
  }, []);

  return (
    <LoginScreen area="OneAIM Team" title="Once a year we ask who is still on board."
      text="So the organigram stays up to date. Former members become OneAIM alumni and stay part of our network.">
      <div class="login__form">
        <img src="/logo.png" alt="OneAIM" />
        {member === undefined && <div class="loading" role="status" aria-label="Loading"><span /></div>}
        {member === null && <LinkUsed />}
        {member && !answered && <Question member={member} token={token} onAnswered={setAnswered} />}
        {answered === "active" && <StillActive />}
        {answered === "alumni" && <NowAlumni />}
      </div>
    </LoginScreen>
  );
}

function LinkUsed() {
  return (
    <>
      <h1>Link not valid</h1>
      <p class="muted">
        This link was already used or has expired. If something's wrong, just write to your city team.
      </p>
    </>
  );
}

function Question({ member, token, onAnswered }: {
  member: Member; token: string; onAnswered: (status: "active" | "alumni") => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const answer = async (stillActive: boolean) => {
    setBusy(true);
    try {
      onAnswered(await answerCheckin(token, stillActive));
    } catch {
      setError("This link was already used or is no longer valid.");
    }
    setBusy(false);
  };
  return (
    <>
      <div class="stack-s">
        <h1>Hi {member.name}!</h1>
        <p class="muted">Are you still an active part of OneAIM {member.city}?</p>
      </div>
      <button class="btn btn--primary btn--lg btn--block" disabled={busy} onClick={() => answer(true)}>
        Yes, I'm still active
      </button>
      <button class="btn btn--secondary btn--lg btn--block" disabled={busy} onClick={() => answer(false)}>
        No, I've left the team
      </button>
      {error && <p class="field__error">{error}</p>}
    </>
  );
}

function StillActive() {
  return (
    <>
      <h1>Thanks!</h1>
      <p class="muted">Great to have you on the team. We'll ask again in a year.</p>
      <a class="btn btn--secondary btn--block" href="/">Go to the team portal</a>
    </>
  );
}

function NowAlumni() {
  return (
    <>
      <h1>Thank you for everything!</h1>
      <p class="muted">
        You're now part of the OneAIM alumni. Your positions stay in our history, and you stay in our network. If this
        was a mistake, write to your city team.
      </p>
    </>
  );
}
