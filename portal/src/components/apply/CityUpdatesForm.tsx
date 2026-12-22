// Shown when nothing is open: sign up for the city updates
// (the same list as "Tell me when applications open" on the website).
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { supabase } from "../../lib/supabase";

interface City { id: string; name: string }

const ERRORS: Record<string, string> = {
  invalid_email: "Please check your email address.",
  invalid_name: "Please enter your name (no links or special characters).",
  too_many_submissions: "Too many sign-ups from this internet connection. Please try again in an hour.",
};

export function CityUpdatesForm() {
  const [cities, setCities] = useState<City[]>([]);
  const [city, setCity] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  useEffect(() => {
    supabase.rpc("public_locations").then(({ data }) => setCities((data ?? []) as City[]));
  }, []);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const result = await supabase.rpc("subscribe_city_updates", {
      p_location: city, p_name: name.trim(), p_email: email.trim(),
    });
    setBusy(false);
    if (result.error) setError(ERRORS[result.error.message] ?? "That didn't work. Please try again in a moment.");
    else setSentTo(email.trim());
  };

  if (sentTo) {
    return (
      <div class="card stack-s">
        <h2 style="font-size:1.2rem">Almost done</h2>
        <p class="muted">
          Please check <span style="white-space:nowrap">{sentTo}</span>: if you're not on the list yet, we've sent you a
          link to confirm. After the click you're on the list.
        </p>
      </div>
    );
  }

  return (
    <form class="card stack" onSubmit={submit}>
      <div class="stack-s">
        <h2 style="font-size:1.2rem">Get an email when applications open</h2>
        <p class="muted small">
          We'll write to you when applications open and about upcoming events in your city. You can unsubscribe at any time.
        </p>
      </div>
      <div class="grid-3">
        <label class="field"><span class="field__label">City</span>
          <select class="input" required value={city} onChange={e => setCity(e.currentTarget.value)}>
            <option value="">Please choose</option>
            {cities.map(c => <option value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label class="field"><span class="field__label">Name</span>
          <input class="input" required maxLength={120} autoComplete="name" value={name}
            onInput={e => setName(e.currentTarget.value)} />
        </label>
        <label class="field"><span class="field__label">Email</span>
          <input class="input" type="email" required autoComplete="email" value={email}
            onInput={e => setEmail(e.currentTarget.value)} />
        </label>
      </div>
      {error && <p class="field__error" role="alert">{error}</p>}
      <div class="row" style="justify-content:space-between">
        <a class="small" href={areaHref("site", "/datenschutz")} target="_blank" rel="noopener">Privacy policy</a>
        <button class="btn btn--primary" disabled={busy}>{busy ? "Sending…" : "Keep me posted"}</button>
      </div>
    </form>
  );
}
