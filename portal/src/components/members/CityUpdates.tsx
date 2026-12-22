// "Keep me posted" in My profile: emails when applications open and about new events, per city.
import { useEffect, useState } from "preact/hooks";
import { fetchMyCityUpdates, setMyCityUpdate, type CityUpdate } from "../../lib/members";
import { act } from "../ui/Ui";

export function CityUpdates() {
  const [cities, setCities] = useState<CityUpdate[]>([]);
  useEffect(() => {
    // Without the list this part of the page just isn't shown
    fetchMyCityUpdates().then(setCities).catch(() => undefined);
  }, []);
  if (!cities.length) return null;

  /** Saved at once */
  const subscribe = (city: CityUpdate, on: boolean) => act(async () => {
    await setMyCityUpdate(city.locationId, on);
    setCities(old => old.map(c => (c.locationId === city.locationId ? { ...c, subscribed: on } : c)));
  }, on ? `You'll hear from OneAIM ${city.name}` : `No more emails from OneAIM ${city.name}`);

  return (
    <section class="card stack-s">
      <div class="row row--between">
        <h2 style="font-size:1.15rem">Keep me posted</h2>
        <span class="muted small">Only you see this</span>
      </div>
      <p class="muted small">
        Emails when applications open and about upcoming events in these cities. Untick a city to unsubscribe.
      </p>
      <div class="row" style="gap:8px 20px">
        {cities.map(city => (
          <label class="check">
            <input type="checkbox" checked={city.subscribed} onChange={e => subscribe(city, e.currentTarget.checked)} />
            <span>{city.name}</span>
          </label>
        ))}
      </div>
    </section>
  );
}
