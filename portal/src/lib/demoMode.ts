// Demo mode: made-up people and applications are added to what's shown
// (lib/demo.ts, only loaded when it's on). Nothing is written to Supabase;
// it only changes what this browser displays.
// Available locally and where PUBLIC_DEMO_MODE=true (the Netlify test site),
// switched with the toggle in the sidebar (or ?demo=1 / ?demo=0).

const KEY = "oneaim-demo";

export const demoAvailable = (): boolean =>
  import.meta.env.DEV || import.meta.env.PUBLIC_DEMO_MODE === "true";

/** Shown by default (where available) until someone switches it off. */
const DEFAULT_ON = true;

/** Network site: only team members get demo data (participants never see it). */
let allowedForUser = true;
export function allowDemoFor(isTeam: boolean) { allowedForUser = isTeam; }

export function isDemo(): boolean {
  if (!demoAvailable() || !allowedForUser || typeof window === "undefined") return false;
  const p = new URLSearchParams(location.search).get("demo");
  try {
    if (p === "1" || p === "0") localStorage.setItem(KEY, p);
    const stored = localStorage.getItem(KEY);
    return stored === null ? DEFAULT_ON : stored === "1";
  } catch {
    return p ? p === "1" : DEFAULT_ON;
  }
}

export function setDemo(on: boolean) {
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* ignore */ }
  const u = new URL(location.href);
  u.searchParams.delete("demo");
  location.href = u.toString();
}

/** Demo entries can't be changed (they don't exist in the database). */
export const isDemoId = (id: string) => id.startsWith("demo-");
