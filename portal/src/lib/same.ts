/**
 * Same content? For "unsaved changes" checks: ignores the order of keys and
 * keys that are undefined (a field filled in for the first time comes last in
 * the edited copy but in its usual place once reloaded).
 */
export function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a, sorted) === JSON.stringify(b, sorted);
}

function sorted(_key: string, v: unknown) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  return Object.fromEntries(Object.keys(v).sort().map(k => [k, (v as Record<string, unknown>)[k]]));
}
