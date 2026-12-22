// Type-ahead field for list values (university affiliations, study programs,
// companies): start typing, pick a suggestion. Several values show as chips
// below the field; with `single` the chosen name stays in the field and can
// be typed over. A name that isn't in the list can be used as it is
// ("Other"); the team can later merge it into the list.
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { IconX } from "../ui/Icons";

export interface PickerOption {
  name: string;
  group?: string;
  /** Shown muted next to the name, e.g. the country */
  hint?: string;
  /** Extra search terms: original local name, abbreviations */
  terms?: string[];
}

// Case- and accent-insensitive ("Universität" matches "universitat")
const norm = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

const SMALL = new Set([
  "of", "the", "and", "for", "in", "at", "de", "du", "des", "la", "le", "di", "del", "der", "und", "y", "e",
]);
const words = (t: string) => norm(t).split(/[\s\-–(),./&]+/).filter(Boolean);
/** "Massachusetts Institute of Technology" → "mit"; also for the part before a comma
 *  ("University College London, University of London" → "ucl"). */
const initials = (t: string) => words(t).filter(w => !SMALL.has(w)).map(w => w[0]).join("");
const allInitials = (t: string) => [...new Set([
  initials(t), initials(t.split(",")[0]!), initials(t.replace(/\(.*?\)/g, "")),
])];

/** An option prepared for searching */
interface Indexed {
  o: PickerOption;
  name: string;
  words: string[];
  acr: string;
  acrs: string[];
  terms: string[];
  termWords: string[][];
  termAcr: string[];
}
function index(o: PickerOption): Indexed {
  const terms = o.terms ?? [];
  return {
    o,
    name: norm(o.name),
    words: words(o.name),
    acr: initials(o.name),
    acrs: allInitials(o.name),
    terms: terms.map(norm),
    termWords: terms.map(words),
    termAcr: terms.map(initials),
  };
}

/** Every typed word must match the start of a word (or the abbreviation). */
const tokensMatch = (tokens: string[], ws: string[], acr: string) =>
  tokens.every(t => ws.some(w => w.startsWith(t)) || (t.length >= 2 && acr.startsWith(t)));

/** Lower = better (exact abbreviations are negative = top). null = no match. */
function score(x: Indexed, q: string): number | null {
  const tokens = q.split(/\s+/).filter(Boolean);
  if (x.terms.includes(q)) return -1;                       // a stored abbreviation/local name, typed exactly
  if (q.length <= 6 && x.acrs.includes(q)) return -0.5;     // exact initials: "mit", "ucla"
  if (x.name.startsWith(q)) return 0;
  if (x.termAcr.includes(q)) return 0.5;
  if (tokensMatch(tokens, x.words, x.acr)) return 1;
  if (x.termWords.some((tw, i) => tokensMatch(tokens, tw, x.termAcr[i]!))) return 1.5;
  if (x.name.includes(q)) return 2;
  if (x.terms.some(t => t.includes(q))) return 3;
  return null;
}

/** Most suggestions shown at once */
const MAX_RESULTS = 12;
/** Space the suggestions need below the field */
const MENU_ROOM = 220;

interface MenuPosition { left: number; width: number; top?: number; bottom?: number; maxH: number }

function menuStyle(p: MenuPosition): string {
  const box = `position:fixed;z-index:80;right:auto;left:${p.left}px;width:${p.width}px;max-height:${p.maxH}px;`;
  return box + (p.top !== undefined ? `top:${p.top}px;bottom:auto` : `bottom:${p.bottom}px;top:auto`);
}

/** Inside a transformed container (pop-up windows) "fixed" isn't relative to the window */
function inTransformed(el: HTMLElement): boolean {
  for (let box = el.parentElement; box; box = box.parentElement) {
    const style = getComputedStyle(box);
    if (style.transform !== "none" || style.filter !== "none") return true;
  }
  return false;
}

export function ListPicker({
  options, value, onChange, invalid, placeholder, label, minChars = 1, single, small, allowOther = true, dropUp,
}: {
  options: PickerOption[];
  value: string[];
  onChange: (v: string[]) => void;
  invalid?: boolean;
  placeholder: string;
  label: string;
  /** Suggestions appear after this many typed letters; 0 = also show the whole (short) list on focus */
  minChars?: number;
  /** Exactly one value, shown in the field itself */
  single?: boolean;
  /** Compact field (filter bars) */
  small?: boolean;
  /** Offer "Use “typed text”" for names not in the list */
  allowOther?: boolean;
  /** Suggestions open above the field (fields at the bottom of the screen) */
  dropUp?: boolean;
}) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Menu position relative to the window, so tables / scroll areas don't cut it off
  const [pos, setPos] = useState<MenuPosition | null>(null);

  const query = q.trim();
  // Preparing thousands of universities for the search takes a moment: only while the field is in use
  const inUse = editing || !!query;
  const indexed = useMemo(() => (inUse ? options.map(index) : []), [options, inUse]);
  const matches = useMemo(() => {
    const ql = norm(query);
    const taken = (n: string) => !single && value.includes(n);
    if (!ql) return minChars === 0 ? options.filter(o => !taken(o.name)) : [];
    return indexed
      .filter(x => !taken(x.o.name))
      .map(x => ({ o: x.o, sc: score(x, ql) }))
      .filter((x): x is { o: PickerOption; sc: number } => x.sc !== null)
      .sort((a, b) => a.sc - b.sc || a.o.name.length - b.o.name.length)
      .slice(0, MAX_RESULTS)
      .map(x => x.o);
  }, [query, indexed, options, value, minChars, single]);

  // Typed text that isn't exactly a list entry can be used as it is
  const exact = (t: string) => {
    const n = norm(t.trim());
    return options.find(o => norm(o.name) === n || (o.terms ?? []).some(x => norm(x) === n))?.name;
  };
  const canUseTyped = allowOther && query.length > 0 && !matches.some(o => norm(o.name) === norm(query));
  const showMenu = open && (query.length >= Math.max(minChars, 1) || minChars === 0);
  useLayoutEffect(() => {
    if (!showMenu || !field.current || inTransformed(field.current)) {
      setPos(null);
      return;
    }
    // Little room below the field: scroll the page up a bit (if it can) so the list opens downwards
    // instead of covering the fields above
    if (!dropUp) {
      const below = window.innerHeight - field.current.getBoundingClientRect().bottom - 12;
      const rest = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
      const by = Math.min(MENU_ROOM - below, rest);
      if (below < MENU_ROOM && by > 0) window.scrollBy({ top: by, behavior: "instant" });
    }
    const place = () => {
      const r = field.current!.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
      const up = dropUp || (below < 160 && above > below);
      const maxH = Math.max(120, Math.min(280, up ? above : below));
      const edge = up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 };
      setPos({ left: r.left, width: r.width, maxH, ...edge });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [showMenu, dropUp]);

  const choose = (v: string) => {
    const t = v.trim();
    if (!t) return;
    if (single) onChange([t]);
    else if (!value.some(x => x.toLowerCase() === t.toLowerCase())) onChange([...value, t]);
    setQ("");
    setEditing(false);
    setOpen(false);
    setActive(0);
  };
  const remove = (v: string) => onChange(value.filter(x => x !== v));

  // Leaving the field: in single mode the typed text is the value (list name if it matches)
  const commit = () => {
    if (single && editing) {
      if (!query) onChange([]);
      else if (query !== value[0]) onChange([exact(query) ?? query]);
    }
    setEditing(false);
    setOpen(false);
    setQ("");
  };

  const onKey = (e: KeyboardEvent) => {
    const count = matches.length + (canUseTyped ? 1 : 0);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(a + 1, count - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(a => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const picked = matches[active];
      if (picked) choose(picked.name);
      else if (query && (allowOther || exact(query))) choose(exact(query) ?? query);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const inList = (v: string) => options.some(o => o.name === v);
  const shown = single && !editing ? (value[0] ?? "") : q;
  let lastGroup: string | undefined;
  return (
    <div class="picker" ref={box}
      onFocusOut={e => { if (!box.current?.contains(e.relatedTarget as Node)) commit(); }}>
      <input ref={field} class={`input ${small ? "input--sm" : ""} ${invalid ? "input--invalid" : ""}`}
        value={shown} placeholder={placeholder}
        role="combobox" aria-expanded={showMenu} aria-label={label} aria-autocomplete="list" autoComplete="off"
        onFocus={e => {
          setEditing(true);
          if (minChars === 0) setOpen(true);
          if (!single) return;
          setQ(value[0] ?? "");
          e.currentTarget.select();
        }}
        onInput={e => {
          setEditing(true);
          setQ(e.currentTarget.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKey} />

      {showMenu && (matches.length > 0 || canUseTyped) && (
        <div class={`picker__menu ${dropUp && !pos ? "picker__menu--up" : ""}`} role="listbox"
          style={pos ? menuStyle(pos) : undefined}>
          {matches.map((o, i) => {
            const head = !query && o.group && o.group !== lastGroup ? o.group : null;
            lastGroup = o.group;
            return (
              <>
                {head && <div class="picker__group">{head}</div>}
                <button type="button" role="option" aria-selected={i === active}
                  class={`picker__opt ${i === active ? "is-active" : ""}`}
                  onMouseDown={e => e.preventDefault()} onClick={() => choose(o.name)}>
                  {o.name}{o.hint && <span class="picker__hint"> · {o.hint}</span>}
                </button>
              </>
            );
          })}
          {canUseTyped && (
            <button type="button" class={`picker__opt picker__opt--other ${active === matches.length ? "is-active" : ""}`}
              onMouseDown={e => e.preventDefault()} onClick={() => choose(query)}>
              {matches.length ? "Not in the list? " : "Not in the list: "}Use “{query}”
            </button>
          )}
        </div>
      )}

      {single && !small && !editing && value[0] && !inList(value[0]) && (
        <span class="field__help">Not in our list yet; we'll add it.</span>
      )}
      {!single && value.length > 0 && (
        <div class="picker__chips">
          {value.map(v => (
            <span class={`chip ${inList(v) ? "chip--blue" : "chip--purple"}`}>
              {v}
              <button type="button" class="picker__remove" aria-label={`Remove ${v}`} onClick={() => remove(v)}><IconX /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Filter field: type to search a list (e.g. universities), pick a suggestion.
 * A picked list entry matches exactly; typed text that isn't picked filters by
 * "contains" (so "Siemens" also finds "Siemens Healthineers"). Empty = no filter.
 */
export function FilterSearch({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: PickerOption[];
}) {
  return (
    <div class="filter-search">
      <ListPicker single small label={label} placeholder={label} options={options}
        value={value ? [value] : []} onChange={v => onChange(v[0] ?? "")} />
      {value && (
        <button type="button" class="filter-search__clear" aria-label={`Clear ${label}`} onClick={() => onChange("")}>
          <IconX />
        </button>
      )}
    </div>
  );
}

/** Match for FilterSearch values: exact for list entries (`known`), otherwise "contains" */
export function matchesFilter(values: string[], filter: string, known: { name: string }[]): boolean {
  if (!filter) return true;
  if (known.some(k => k.name === filter)) return values.includes(filter);
  const f = norm(filter.trim());
  return values.some(v => norm(v).includes(f));
}
