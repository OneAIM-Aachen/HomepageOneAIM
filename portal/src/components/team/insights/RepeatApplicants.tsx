// People who applied more than once: how many, and to what.
import { isAccepted, isRejected, type Entry } from "./entries";

/** `histories`: all applications (of every round) of each person in the current selection */
export function RepeatApplicants({ histories }: { histories: Entry[][] }) {
  const several = (valueOf: (e: Entry) => string) =>
    histories.filter(list => new Set(list.map(valueOf)).size > 1).length;
  const appliedAgainAfter = (test: (e: Entry) => boolean) => histories.filter(list => {
    const byDate = [...list].sort((a, b) => a.sub.submittedAt.localeCompare(b.sub.submittedAt));
    const first = byDate.findIndex(test);
    return first >= 0 && first < byDate.length - 1;
  }).length;
  return (
    <div class="stats" style="grid-template-columns:repeat(auto-fill,minmax(170px,1fr))">
      <Tile value={histories.filter(list => list.length > 1).length} label="Applied more than once"
        note={`of ${histories.length} people`} />
      <Tile value={several(e => e.app.tags.program)} label="Several programs" note="applied to 2+ programs" />
      <Tile value={several(e => e.city)} label="Several cities" note="applied in 2+ cities" />
      <Tile value={appliedAgainAfter(isAccepted)} label="Returning participants" note="accepted, then applied again" />
      <Tile value={appliedAgainAfter(isRejected)} label="Tried again" note="rejected, then applied again" />
    </div>
  );
}

function Tile({ value, label, note }: { value: number; label: string; note: string }) {
  return (
    <div class="stat" style="padding:4px 0">
      <span class="stat__num" style="font-size:1.6rem">{value}</span>
      <span class="stat__label">{label}</span>
      <span class="muted small">{note}</span>
    </div>
  );
}
