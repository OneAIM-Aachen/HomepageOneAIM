// The pages behind the links in our emails: event sign-ups and "keep me posted"
// (/apply/signup), updating a profile (/apply/profile-update), unsubscribing
// (/apply/unsubscribe). Mail scanners open links, so changes wait for a click.
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import {
  cancelSignup, confirmProfileUpdate, openProfileUpdate, openSignup, undoUnsubscribe, unsubscribeUpdates, type Signup,
} from "../../lib/public";
import { supabase } from "../../lib/supabase";
import { useParam } from "../ui/Ui";
import { Frame, InvalidLink, Loading, MessageCard } from "./ApplyFrame";

/** What a link belongs to: undefined while it loads, null when the link is not valid */
function useLinkInfo<T>(token: string | null, open: (token: string) => Promise<T | null>) {
  const [info, setInfo] = useState<T | null | undefined>(undefined);
  useEffect(() => {
    if (!token) setInfo(null);
    else open(token).then(setInfo, () => setInfo(null));
  }, []);
  return info;
}

/** For the buttons: `busy` while the action runs, `error` when it failed (an action can also set its own) */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      setError("That didn't work. Please try again.");
    }
    setBusy(false);
  };
  return { busy, error, setError, run };
}

const toWebsite = () => <a class="btn btn--secondary" href={areaHref("site")}>To the website</a>;

// ── Event sign-ups (cancel), "tell me when it opens" and "keep me posted" (confirm, remove) ──

export function SignupPage() {
  const token = useParam("t");
  const signup = useLinkInfo(token, openSignup);
  if (signup === undefined) return <Frame><Loading /></Frame>;
  if (!signup || !token) {
    return <InvalidLink>This link is not valid (any more). Your sign-up may already have been removed.</InvalidLink>;
  }
  if (signup.kind === "event") return <Frame label="Events"><EventSignup token={token} event={signup} /></Frame>;
  return <Frame><NewsSignup token={token} title={signup.title} /></Frame>;
}

function EventSignup({ token, event }: { token: string; event: Extract<Signup, { kind: "event" }> }) {
  const [view, setView] = useState<"signedUp" | "confirm" | "cancelled">("signedUp");
  const { busy, error, run } = useAction();
  const cancel = () => run(async () => {
    await cancelSignup(token);
    setView("cancelled");
  });

  const allEvents = <a class="btn btn--secondary" href={areaHref("site", "/#events")}>See all events</a>;
  const place = [event.venue, event.city].filter(Boolean).join(", ");
  const details = <><strong>{event.title}</strong><br />{event.date}{place && <><br />{place}</>}</>;

  if (view === "cancelled") {
    return (
      <MessageCard title="Sign-up cancelled" actions={allEvents}
        text="Thanks for letting us know. We hope to see you at another event." />
    );
  }
  if (view === "confirm") {
    return (
      <MessageCard title="Cancel my spot?" error={error}
        text={<>{details}<br /><br />Your spot goes to someone else.</>}
        actions={(
          <div class="row" style="justify-content:center">
            <button class="btn btn--primary" disabled={busy} onClick={cancel}>
              {busy ? "Cancelling…" : "Yes, cancel my spot"}
            </button>
            <button class="btn btn--secondary" disabled={busy} onClick={() => setView("signedUp")}>Keep my spot</button>
          </div>
        )} />
    );
  }
  if (event.over) return <MessageCard done title="You're signed up" text={details} actions={allEvents} />;
  return (
    <MessageCard done title="You're signed up" text={details} error={error}
      actions={(
        <div class="row" style="justify-content:center">
          <a class="btn btn--primary" href={areaHref("site")}>To the website</a>
          <button class="btn btn--secondary" onClick={() => setView("confirm")}>Cancel my sign-up</button>
        </div>
      )} />
  );
}

/** `title`: " in Aachen", or "" for all cities */
function NewsSignup({ token, title }: { token: string; title: string }) {
  const [removed, setRemoved] = useState(false);
  const { busy, error, run } = useAction();
  const remove = () => run(async () => {
    await cancelSignup(token);
    setRemoved(true);
  });

  if (removed) {
    return (
      <MessageCard title="You're off the list" actions={toWebsite()}
        text="We won't send you any more emails about applications and events." />
    );
  }
  return (
    <MessageCard done title="You're on the list!" error={error}
      text={`We'll email you when applications open and about upcoming events${title}. `
        + "You can unsubscribe here or with one click in every email."}
      actions={(
        <div class="row" style="justify-content:center">
          <button class="btn btn--secondary" disabled={busy} onClick={remove}>Unsubscribe</button>
        </div>
      )} />
  );
}

// ── Link in an application confirmation: copies the application's details to the existing profile ──

export function ProfileUpdatePage() {
  const token = useParam("t");
  const info = useLinkInfo(token, openProfileUpdate);
  const [updated, setUpdated] = useState(false);
  const { busy, error, setError, run } = useAction();
  if (info === undefined) return <Frame><Loading /></Frame>;
  if (!info || !token) {
    return <InvalidLink>This link is not valid (any more). Links to update your profile work for 60 days.</InvalidLink>;
  }

  const update = () => run(async () => {
    if (await confirmProfileUpdate(token)) setUpdated(true);
    else setError("This link was already used or has expired.");
  });
  if (updated || info.done) {
    return (
      <Frame>
        <MessageCard done title="Your profile is up to date" error={error} actions={toWebsite()}
          text={<>
            Your OneAIM profile now has the details from your application to <strong>{info.application}</strong>.
          </>} />
      </Frame>
    );
  }
  return (
    <Frame>
      <MessageCard title="Update your profile?" error={error}
        text={<>
          Your OneAIM profile gets the details you entered in your application to <strong>{info.application}</strong>:
          phone, LinkedIn, university, study program, experience and CV, where you filled them in.
        </>}
        actions={(
          <button class="btn btn--primary" disabled={busy} onClick={update}>
            {busy ? "Updating…" : "Update my profile"}
          </button>
        )} />
    </Frame>
  );
}

// ── Link in the footer of city updates and group emails ──
// The email's one-click header uses the "unsubscribe" edge function instead.

/** What the link is subscribed to: " in Aachen", or "" for all cities; null for an invalid link.
 *  Only reads (unlike openSignup, which also confirms the subscription). */
async function readSubscription(token: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("get_signup", { p_token: token });
  const signup = data as Signup | null;
  return error || signup?.kind !== "news" ? null : signup.title;
}

export function UnsubscribePage() {
  const token = useParam("t");
  const title = useLinkInfo(token, readSubscription);
  const [view, setView] = useState<"ask" | "unsubscribed" | "undone" | "invalid">("ask");
  /** The cities they were signed up for */
  const [cities, setCities] = useState<string[]>([]);
  const { busy, error, run } = useAction();

  if (title === undefined) return <Frame><Loading /></Frame>;
  if (title === null || !token || view === "invalid") {
    return (
      <InvalidLink>
        This link is not valid (any more). You can unsubscribe with one click in every email we send.
      </InvalidLink>
    );
  }

  const unsubscribe = () => run(async () => {
    const removed = await unsubscribeUpdates(token);
    if (!removed) {
      setView("invalid");
      return;
    }
    setCities(removed);
    setView("unsubscribed");
  });
  const undo = () => run(async () => {
    await undoUnsubscribe(token);
    setView("undone");
  });

  if (view === "ask") {
    return (
      <Frame>
        <MessageCard title="Unsubscribe from our updates?" error={error}
          text={<>
            You're signed up for updates about applications and events from OneAIM{title}. After unsubscribing you won't
            get these updates or group emails from OneAIM anymore. Emails about your own applications still reach you.
          </>}
          actions={(
            <div class="row" style="justify-content:center">
              <button class="btn btn--primary" disabled={busy} onClick={unsubscribe}>
                {busy ? "Unsubscribing…" : "Unsubscribe"}
              </button>
              {toWebsite()}
            </div>
          )} />
      </Frame>
    );
  }
  const oneCity = cities.length === 1 && cities[0] !== "All cities";
  const sender = oneCity ? `OneAIM ${cities[0]}` : "OneAIM";
  if (view === "undone") {
    return (
      <Frame>
        <MessageCard done title="You're back on the list" error={error} actions={toWebsite()}
          text={`We'll keep you posted about applications and events from ${sender}.`} />
      </Frame>
    );
  }
  return (
    <Frame>
      <MessageCard done title="You're unsubscribed" error={error}
        text={`You won't get updates from ${sender} anymore. Emails about your own applications still reach you.`}
        actions={<button class="btn btn--secondary" disabled={busy} onClick={undo}>Undo, keep me on the list</button>} />
    </Frame>
  );
}
