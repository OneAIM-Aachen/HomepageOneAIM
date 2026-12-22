// "Change email" window.
// • self (network site, My profile): sends a confirmation link to the new address;
//   the change only happens when it's clicked.
// • team (team area): changes it right away; the person gets a notice at the old and the new address.
import { useState } from "preact/hooks";
import { emailProblem } from "../../lib/contact";
import { friendlyError } from "../../lib/supabase";
import { EmailInput } from "./ContactInputs";
import { Field, Modal, toast } from "./Ui";

export function ChangeEmailDialog({ current, name, mode, submit, onClose }: {
  current: string; name: string; mode: "self" | "team";
  submit: (email: string) => Promise<{ mailError?: string } | void>; onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const newEmail = email.trim().toLowerCase();

  const save = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const problem = await emailProblem(email);
      if (problem) throw new Error(problem);
      if (newEmail === current.toLowerCase()) throw new Error("This is already the current email address.");
      const result = await submit(newEmail);
      if (mode === "self") {
        setSent(true);
        return;
      }
      const noticeFailed = result?.mailError;
      toast(noticeFailed ? `Email changed, but the notice couldn't be sent: ${noticeFailed}` : `Email changed to ${newEmail}`);
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Modal title="Check your inbox" onClose={onClose}>
        <p>We sent a link to <strong>{newEmail}</strong>. Click it within 24 hours to confirm the new address.</p>
        <p class="muted small">
          Until then, nothing changes: you still log in with {current}. No email? Check the spam folder, or try again.
        </p>
        <div class="row" style="justify-content:flex-end"><button class="btn btn--primary" onClick={onClose}>Close</button></div>
      </Modal>
    );
  }

  const saveLabel = mode === "self" ? "Send confirmation link" : "Change email";
  return (
    <Modal title="Change email address" onClose={onClose}>
      <form class="stack" onSubmit={save}>
        <p class="muted small">
          {mode === "self"
            ? <>
              Currently <strong>{current}</strong>. The new address is used to log in and for all emails from OneAIM.
              We'll send a confirmation link to it first.
            </>
            : <>
              Currently <strong>{current}</strong>. Changes the login, the network profile and the team profile of {name}
              {" "}right away. Past applications stay linked. {name.split(" ")[0]} gets a notice at the old and the new address.
            </>}
        </p>
        <Field label="New email address" error={error || undefined}>
          <EmailInput value={email} onChange={v => { setEmail(v); setError(""); }} placeholder="name@example.com" />
        </Field>
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button class="btn btn--primary" disabled={busy || !email.trim()}>{busy ? "Saving…" : saveLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
