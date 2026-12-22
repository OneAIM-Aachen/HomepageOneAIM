// The one field for dates and times, used in every form (team, applicants, network).
// Type the digits one after the other: the cursor moves on by itself, as when
// writing "14/01/2027" or "18:00". Empty parts show dd/mm/yyyy or hh:mm in grey.
//
// A field is either complete or empty. Until then onChange gives "" and
// `unfinished` (see useUnfinished) tells the form not to save.
import { useEffect, useRef, useState } from "preact/hooks";

type Kind = "date" | "time" | "datetime";
interface Part {
  name: string;
  /** Number of digits */
  max: number;
  /** Smallest and largest value */
  min: number;
  top: number;
  /** Separator in front of it */
  before: string;
  /** Shown in grey while it's empty */
  hint: string;
}

const DATE: Part[] = [
  { name: "Day", max: 2, min: 1, top: 31, before: "", hint: "dd" },
  { name: "Month", max: 2, min: 1, top: 12, before: "/", hint: "mm" },
  { name: "Year", max: 4, min: 1900, top: 2100, before: "/", hint: "yyyy" },
];
const TIME: Part[] = [
  { name: "Hour", max: 2, min: 0, top: 23, before: "", hint: "hh" },
  { name: "Minute", max: 2, min: 0, top: 59, before: ":", hint: "mm" },
];
const PARTS: Record<Kind, Part[]> = { date: DATE, time: TIME, datetime: [...DATE, { ...TIME[0]!, before: "," }, TIME[1]!] };

/** "2027-01-14", "18:00" or "2027-01-14T18:00" → the parts in the order they are typed */
function split(kind: Kind, value: string): string[] {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const t = /(?:^|T)(\d{2}):(\d{2})/.exec(value);
  return partsOf(kind, d && [d[3]!, d[2]!, d[1]!], t && [t[1]!, t[2]!]);
}

/** The parts this kind of field has; empty where date or time are missing */
function partsOf(kind: Kind, date: string[] | null, time: string[] | null): string[] {
  const dateParts = kind === "time" ? [] : date ?? ["", "", ""];
  const timeParts = kind === "date" ? [] : time ?? ["", ""];
  return [...dateParts, ...timeParts];
}

const KIND_NAME: Record<Kind, string> = { date: "date", time: "time", datetime: "date and time" };

/** Whether the numbers are in range, and the month has that many days */
function exists(kind: Kind, p: string[]): boolean {
  const inRange = PARTS[kind].every((x, i) => Number(p[i]) >= x.min && Number(p[i]) <= x.top);
  if (!inRange || kind === "time") return inRange;
  const [day, month, year] = p.map(Number);
  return day! <= new Date(Date.UTC(year!, month!, 0)).getUTCDate();
}

/** Finished value, or what is still wrong */
function read(kind: Kind, p: string[]): { value: string; problem?: string } {
  if (p.every(x => !x)) return { value: "" };
  const unfinished = PARTS[kind].some((x, i) => p[i]!.length < x.max);
  if (unfinished) return { value: "", problem: `Please finish the ${KIND_NAME[kind]}, or clear it.` };
  if (!exists(kind, p)) return { value: "", problem: `This ${KIND_NAME[kind]} doesn't exist.` };
  if (kind === "time") return { value: `${p[0]}:${p[1]}` };
  const date = `${p[2]}-${p[1]}-${p[0]}`;
  return { value: kind === "date" ? date : `${date}T${p[3]}:${p[4]}` };
}

/** Pasted text: 14.01.2027, 14/1/2027, 2027-01-14, 18:00, or date and time together */
function parse(kind: Kind, text: string): string[] | null {
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  const dmy = /(\d{1,2})[./\- ]+(\d{1,2})[./\- ]+(\d{4})/.exec(text);
  const time = /(\d{1,2}):(\d{2})/.exec(text)?.slice(1) ?? null;
  const date = iso?.slice(1).reverse() ?? dmy?.slice(1) ?? null;
  if (kind === "time" ? !time : !date) return null;
  return partsOf(kind, date, time).map(x => x && x.padStart(2, "0"));
}

export function DateInput({ kind = "date", value, onChange, onUnfinished, invalid, disabled, small, min, label }: {
  kind?: Kind;
  /** "2027-01-14", "18:00" or "2027-01-14T18:00"; empty = nothing chosen */
  value?: string | null;
  onChange: (v: string) => void;
  /** From useUnfinished(): started, but not a full date or time yet */
  onUnfinished?: (b: boolean) => void;
  invalid?: boolean; disabled?: boolean; small?: boolean;
  /** Earliest day offered in the calendar */
  min?: string;
  /** Read aloud, where no <Field> is around it */
  label?: string;
}) {
  const parts = PARTS[kind];
  const [p, setP] = useState(() => split(kind, value ?? ""));
  const now = useRef(p);
  const told = useRef(value ?? "");
  const [left, setLeft] = useState(false);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const calendar = useRef<HTMLInputElement>(null);
  // Part whose whole text was selected (on focus, or after moving on by itself): the next
  // typed character replaces it. Fast typing can arrive before the browser applied the
  // selection, which used to mix old and new digits (e.g. year "1202").
  const fresh = useRef<number | null>(null);
  const { problem } = read(kind, p);

  // Changed from outside, e.g. "Discard"
  useEffect(() => {
    if ((value ?? "") === told.current) return;
    told.current = value ?? "";
    setP(now.current = split(kind, told.current));
  }, [value]);

  const unfinished = !!problem;
  useEffect(() => {
    if (!unfinished || !onUnfinished) return;
    onUnfinished(true);
    return () => onUnfinished(false);
  }, [unfinished]);

  const change = (next: string[]) => {
    setP(now.current = next);
    const v = read(kind, next).value;
    if (v === told.current) return;
    told.current = v;
    onChange(v);
  };
  const go = (i: number) => {
    const el = inputs.current[i];
    if (!el) return;
    el.focus();
    el.select();
    fresh.current = i;
  };
  const put = (i: number, v: string) => change(now.current.map((x, j) => (j === i ? v : x)));

  /** Digit by digit, also when several arrive at once (dictation, autofill): a full part leads to the next one */
  const type = (from: number, el: HTMLInputElement) => {
    const next = [...now.current];
    let i = from, moved = false;
    next[i] = "";
    const on = () => {
      if (i === parts.length - 1) return false;
      i++;
      moved = true;
      return true;
    };
    for (const c of el.value) {
      const part = parts[i]!, v = next[i]!;
      if (/\d/.test(c)) {
        if (v.length === part.max) continue;
        // "4" can only be the 4th of a month: no second digit to wait for
        next[i] = part.max === 2 && !v && Number(c) * 10 > part.top ? `0${c}` : v + c;
        if (next[i]!.length === part.max && on()) next[i] = "";
      } else if (v && part.name !== "Minute" && part.max === 2) {
        next[i] = v.padStart(2, "0");
        if (on()) next[i] = "";
      }
    }
    // Moving on by itself keeps what is already in the next part, until something is typed there
    if (moved && !next[i]) next[i] = now.current[i]!;
    el.value = next[from]!;
    change(next);
    if (moved) go(i);
  };
  const key = (i: number, e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    const el = e.currentTarget, start = el.selectionStart === 0, end = el.selectionEnd === el.value.length;
    if (e.key.length > 1 && e.key !== "Tab" && e.key !== "Shift") fresh.current = null;
    if (e.key === "Backspace" && !el.value && i > 0) {
      e.preventDefault();
      const before = inputs.current[i - 1];
      before?.focus();
      before?.setSelectionRange(9, 9);   // cursor at the end
    } else if (e.key === "ArrowLeft" && start && i > 0) {
      e.preventDefault();
      go(i - 1);
    } else if (e.key === "ArrowRight" && end && i < parts.length - 1) {
      e.preventDefault();
      go(i + 1);
    }
  };
  /** Clicking or tabbing into a part selects it, so typing replaces it */
  const select = (i: number, el: HTMLInputElement) => {
    el.select();
    fresh.current = i;
  };
  /** "4" becomes "04" when the field is left */
  const fillUp = (i: number) => {
    const v = now.current[i]!, part = parts[i]!;
    if (v.length === 1 && part.max === 2 && part.name !== "Minute") put(i, `0${v}`);
  };
  const paste = (e: ClipboardEvent) => {
    const all = parse(kind, e.clipboardData?.getData("text") ?? "");
    if (!all) return;
    e.preventDefault();
    change(all);
    go(parts.length - 1);
  };
  const clear = () => {
    change(parts.map(() => ""));
    go(0);
  };
  const openCalendar = () => {
    try { calendar.current?.showPicker(); } catch { calendar.current?.focus(); }
  };

  const cls = [
    "input date-input", small && "input--sm", (invalid || (left && problem)) && "input--invalid", disabled && "is-disabled",
  ].filter(Boolean).join(" ");
  return (
    <>
      <span class={cls} role="group" aria-label={label}
        onFocusOut={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setLeft(true); }}>
        {parts.map((x, i) => (
          <>
            {x.before && <span class="date-input__sep" aria-hidden="true">{x.before}</span>}
            <input ref={el => { inputs.current[i] = el; }}
              class={`date-input__part ${x.max === 4 ? "date-input__part--year" : ""}`}
              type="text" inputMode="numeric" autoComplete="off" aria-label={x.name} placeholder={x.hint}
              disabled={disabled} value={p[i]}
              onFocus={e => select(i, e.currentTarget)} onClick={e => select(i, e.currentTarget)}
              onInput={e => {
                const ie = e as unknown as InputEvent;
                if (fresh.current === i && ie.inputType === "insertText" && ie.data) e.currentTarget.value = ie.data;
                fresh.current = null;
                type(i, e.currentTarget);
              }}
              onKeyDown={e => key(i, e)} onBlur={() => fillUp(i)} onPaste={paste} />
          </>
        ))}
        <span class="date-input__end">
          {!disabled && p.some(Boolean) && (
            <button type="button" class="date-input__btn" aria-label="Clear" title="Clear" onClick={clear}>×</button>
          )}
          {kind !== "time" && !disabled && (
            <button type="button" class="date-input__btn" aria-label="Open calendar" title="Calendar" onClick={openCalendar}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="16" rx="3" />
                <path d="M3 10h18M8 3v4M16 3v4" />
              </svg>
              <input ref={calendar} type="date" class="date-input__calendar" tabIndex={-1} aria-hidden="true"
                min={min} value={read("date", p.slice(0, 3)).value}
                onClick={e => e.stopPropagation()}
                onChange={e => {
                  if (!e.currentTarget.value) return;
                  change([...split("date", e.currentTarget.value), ...now.current.slice(3)]);
                  if (kind === "datetime" && !now.current[3]) go(3);
                }} />
            </button>
          )}
        </span>
      </span>
      {left && problem && <span class="field__error" role="alert">{problem}</span>}
    </>
  );
}

/** For forms: `any` = a date or time is started but not finished, so don't save yet */
export function useUnfinished() {
  const [n, setN] = useState(0);
  const report = useRef((b: boolean) => setN(x => x + (b ? 1 : -1))).current;
  return { any: n > 0, report };
}
