// Small shared UI pieces for team and apply.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { SubmissionStatus } from "../../lib/types";
import { PHASE_LABEL, STATUS_LABEL, initials, type AppPhase } from "../../lib/fields";
import { friendlyError } from "../../lib/supabase";
import { IconSearch, IconX } from "./Icons";

// ── Chips, people, numbers ───────────────────────────────────────────────

const STATUS_CLASS: Record<SubmissionStatus, string> = {
  new: "chip--blue", invited: "chip--purple", accepted: "chip--green",
  rejected: "chip--red", confirmed: "chip--green", withdrawn: "chip--amber",
};

export function StatusChip({ status }: { status: SubmissionStatus }) {
  return <span class={`chip chip--dot ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>;
}

const PHASE_CLASS: Record<AppPhase, string> = {
  draft: "chip--gray", upcoming: "chip--amber", open: "chip--green", closed: "chip--gray",
};

export function PhaseChip({ phase }: { phase: AppPhase }) {
  return <span class={`chip chip--dot ${PHASE_CLASS[phase]}`}>{PHASE_LABEL[phase]}</span>;
}

export function Avatar({ name, large, src }: { name: string; large?: boolean; src?: string }) {
  // A photo that doesn't load falls back to the initials
  const [broken, setBroken] = useState(false);
  const cls = `avatar ${large ? "avatar--lg" : ""}`;
  if (!src || broken) return <span class={cls} aria-hidden="true">{initials(name)}</span>;
  // Long lists only load the photos in view; that works only with "loading" set before "src"
  return <img loading="lazy" class={cls} src={src} alt="" onError={() => setBroken(true)} />;
}

/** A person in a table: photo, name and one line below. `badge` (or null for none) stands next to the name. */
export function PersonCell({ name, photo, sub, badge }: {
  name: string; photo?: string; sub: ComponentChildren; badge?: ComponentChildren;
}) {
  return (
    <div class="cell-person">
      <Avatar name={name} src={photo} />
      <div>
        {badge === undefined ? <strong>{name}</strong> : <div class="cell-person__name"><strong>{name}</strong>{badge}</div>}
        <span class="muted small">{sub}</span>
      </div>
    </div>
  );
}

/** Tile with a big number (inside `<div class="stats">`) */
export function Stat({ value, label, note, tone }: {
  value: ComponentChildren; label: ComponentChildren; note?: ComponentChildren; tone?: "good";
}) {
  return (
    <div class="card stat">
      <span class="stat__num" style={tone === "good" ? "color:#1A7F4B" : undefined}>{value}</span>
      <span class="stat__label">{label}</span>
      {note !== undefined && <span class="muted small">{note}</span>}
    </div>
  );
}

// ── Windows ──────────────────────────────────────────────────────────────

// Open windows, the newest last: Escape only closes that one
const openWindows: { current: () => void }[] = [];

export function useEscape(onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openWindows.at(-1) === close) close.current();
    };
    openWindows.push(close);
    window.addEventListener("keydown", onKey);
    return () => {
      openWindows.splice(openWindows.indexOf(close), 1);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}

/** `page`: large and without inner padding, e.g. for previewing a whole page */
export function Modal({ title, onClose, children, wide, page }: {
  title: string; onClose: () => void; children: ComponentChildren; wide?: boolean; page?: boolean;
}) {
  useEscape(onClose);
  return (
    <>
      <div class="overlay" onClick={onClose} />
      <div class={`modal ${wide ? "modal--wide" : ""} ${page ? "modal--page" : ""}`}
        role="dialog" aria-modal="true" aria-label={title}>
        <div class="row row--between modal__head">
          <h2>{title}</h2>
          <button class="icon-btn" onClick={onClose} aria-label="Close"><IconX /></button>
        </div>
        {children}
      </div>
    </>
  );
}

export function Drawer({ onClose, head, children, foot }: {
  onClose: () => void; head: ComponentChildren; children: ComponentChildren; foot?: ComponentChildren;
}) {
  useEscape(onClose);
  return (
    <>
      <div class="overlay" onClick={onClose} />
      <div class="drawer" role="dialog" aria-modal="true">
        <div class="drawer__head">
          <div style="flex:1;min-width:0">{head}</div>
          <button class="icon-btn" onClick={onClose} aria-label="Close"><IconX /></button>
        </div>
        <div class="drawer__body">{children}</div>
        {foot && <div class="drawer__foot">{foot}</div>}
      </div>
    </>
  );
}

// ── Messages and actions ─────────────────────────────────────────────────

// Toast: call toast("…") from anywhere, <Toaster/> renders it.
let pushToast: ((text: string) => void) | null = null;
export function toast(text: string) { pushToast?.(text); }

export function Toaster() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    pushToast = t => {
      setText(t);
      clearTimeout(timer);
      timer = window.setTimeout(() => setText(null), Math.max(3200, t.length * 60));   // longer texts stay longer
    };
    return () => {
      pushToast = null;
      clearTimeout(timer);
    };
  }, []);
  return text ? <div class="toast" role="status">{text}</div> : null;
}

/** Runs an async action; shows the success text or the error as a toast. Returns undefined after an error. */
export async function act<T>(fn: () => Promise<T>, success?: string | ((r: T) => string)): Promise<T | undefined> {
  try {
    const result = await fn();
    if (success) toast(typeof success === "function" ? success(result) : success);
    return result;
  } catch (e) {
    toast(friendlyError(e));
    return undefined;
  }
}

/** Like act(), for actions without a result: true if it worked */
export async function actOk(fn: () => Promise<unknown>, success?: string): Promise<boolean> {
  const worked = await act(async () => { await fn(); return true; }, success);
  return worked === true;
}

// ── Forms and lists ──────────────────────────────────────────────────────

export function Field({ label, required, help, helpBelow, error, children }: {
  label: string; required?: boolean; help?: string; error?: string; children: ComponentChildren;
  /** Show the help text under the input instead of above it */
  helpBelow?: boolean;
}) {
  return (
    <label class="field">
      <span class="field__label">{label}{required && <span class="req">*</span>}</span>
      {help && !helpBelow && <span class="field__help">{help}</span>}
      {children}
      {help && helpBelow && <span class="field__help">{help}</span>}
      {error && <span class="field__error">{error}</span>}
    </label>
  );
}

/** Query-string parameter, read once on mount (pages are static). */
export function useParam(name: string): string | null {
  const [value] = useState(() => (
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(name)
  ));
  return value;
}

/** Search field with the magnifying glass; the element around it decides the width and needs position:relative */
export function SearchInput({ value, onInput, placeholder, label }: {
  value: string; onInput: (value: string) => void; placeholder: string; label: string;
}) {
  return (
    <>
      <IconSearch width={17}
        style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--color-text-muted)" />
      <input class="input input--sm" style="padding-left:36px" placeholder={placeholder} value={value}
        onInput={e => onInput(e.currentTarget.value)} aria-label={label} />
    </>
  );
}

/** Checkboxes of a list. `ids`: what "select all" covers (the rows shown right now). */
export function useSelection(ids: string[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const allSelected = ids.length > 0 && ids.every(id => selected.has(id));
  const clear = () => setSelected(new Set());
  const toggle = (id: string) => setSelected(old => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const toggleAll = () => setSelected(new Set(allSelected ? [] : ids));
  return { selected, toggle, toggleAll, allSelected, clear };
}

/**
 * Bar at the bottom of an editor with unsaved changes; also asks before leaving
 * the page. Always render it (it hides itself), at the same place in the editor.
 * `onSave` resolves true when it worked. `disabled` only blocks the button.
 */
export function SaveBar({ dirty, label, saveLabel = "Save", disabled, busy, onSave, onDiscard, children }: {
  dirty: boolean; label: string; saveLabel?: string; disabled?: boolean; busy?: boolean;
  onSave: () => Promise<boolean>; onDiscard: () => void; children?: ComponentChildren;
}) {
  useLeaveGuard(dirty, onSave, onDiscard);
  return (
    <div class="bulkbar" style={dirty ? "" : "display:none"}>
      <strong>{label}</strong>
      {children}
      <button class="btn btn--ghost btn--sm" onClick={onDiscard}>Discard</button>
      <button class="btn btn--primary btn--sm" disabled={disabled || busy} onClick={onSave}>
        {busy ? "Saving…" : saveLabel}
      </button>
    </div>
  );
}

// ── Confirming ───────────────────────────────────────────────────────────

// Confirmation popup (replaces window.confirm, which embedded browsers
// silently block). Usage: if (await confirmDialog({ … })) { … }
interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}
let pushConfirm: ((o: ConfirmOptions, resolve: (ok: boolean) => void) => void) | null = null;

export function confirmDialog(o: ConfirmOptions): Promise<boolean> {
  return new Promise(resolve => {
    if (pushConfirm) pushConfirm(o, resolve);
    else resolve(window.confirm(`${o.title}\n\n${o.message}`));
  });
}

// ── Unsaved changes: ask before leaving ──────────────────────────────────
// Every editor with a Save button registers itself with useLeaveGuard. Leaving
// with unsaved changes (a link, the menu, a tab, closing a drawer) asks:
// save, discard or keep editing. Closing or reloading the browser tab shows the
// browser's own warning.

interface Guard { dirty: boolean; save: () => Promise<boolean>; discard: () => void }
const guards = new Set<{ current: Guard }>();
const openGuards = () => [...guards].filter(g => g.current.dirty);
let leaving = false;
type LeaveChoice = "save" | "discard" | "stay";
let pushLeave: ((resolve: (c: LeaveChoice) => void) => void) | null = null;

/** `save` resolves true when it worked (false: stay on the page, e.g. a field needs attention) */
export function useLeaveGuard(dirty: boolean, save: () => Promise<boolean>, discard: () => void) {
  const ref = useRef<Guard>({ dirty, save, discard });
  ref.current = { dirty, save, discard };
  useEffect(() => {
    guards.add(ref);
    return () => { guards.delete(ref); };
  }, []);
}

/** Asks what to do with unsaved changes; without <ConfirmHost/> with the browser's own question */
async function askLeave(): Promise<LeaveChoice> {
  if (pushLeave) return new Promise(resolve => pushLeave!(resolve));
  return window.confirm("You have unsaved changes. Leave without saving?") ? "discard" : "stay";
}

/** Runs `next` (switch tab, close, go to a page) after asking about unsaved changes. false = stayed. */
export async function leaveGuarded(next: () => void): Promise<boolean> {
  const open = openGuards();
  const choice = open.length ? await askLeave() : "discard";
  if (choice === "stay") return false;
  for (const guard of open) {
    if (choice === "discard") guard.current.discard();
    else if (!(await guard.current.save())) return false;
  }
  next();
  return true;
}

/** Leaves the page through the guard (links in the page use it automatically) */
export const goTo = (href: string) => leaveGuarded(() => {
  leaving = true;
  window.location.href = href;
});

/** Links inside the portal (menu, breadcrumbs, buttons that are links) ask about unsaved changes first */
function guardLinkClick(e: MouseEvent) {
  const newTab = e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
  if (e.defaultPrevented || newTab || !openGuards().length) return;
  const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || link.target === "_blank" || link.hasAttribute("download") || link.origin !== location.origin) return;
  const samePage = link.pathname === location.pathname && link.search === location.search && link.hash;
  if (samePage) return;
  e.preventDefault();
  goTo(link.href);
}

/** Closing or reloading the tab: the browser asks */
function guardUnload(e: BeforeUnloadEvent) {
  if (leaving || !openGuards().length) return;
  e.preventDefault();
  e.returnValue = "";
}

/** Shows confirmDialog() and the question about unsaved changes; once per page */
export function ConfirmHost() {
  const [req, setReq] = useState<{ o: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const [leave, setLeave] = useState<((c: LeaveChoice) => void) | null>(null);
  useEffect(() => {
    pushConfirm = (o, resolve) => setReq({ o, resolve });
    pushLeave = resolve => setLeave(() => resolve);
    document.addEventListener("click", guardLinkClick, true);
    window.addEventListener("beforeunload", guardUnload);
    return () => {
      pushConfirm = null;
      pushLeave = null;
      document.removeEventListener("click", guardLinkClick, true);
      window.removeEventListener("beforeunload", guardUnload);
    };
  }, []);
  if (leave) {
    const close = (choice: LeaveChoice) => {
      leave(choice);
      setLeave(null);
    };
    return (
      <Modal title="Save your changes?" onClose={() => close("stay")}>
        <p>You have changes that aren't saved yet.</p>
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--ghost" onClick={() => close("stay")}>Keep editing</button>
          <button class="btn btn--danger" onClick={() => close("discard")}>Discard changes</button>
          <button class="btn btn--primary" autoFocus onClick={() => close("save")}>Save</button>
        </div>
      </Modal>
    );
  }
  if (!req) return null;
  const close = (ok: boolean) => {
    req.resolve(ok);
    setReq(null);
  };
  return (
    <Modal title={req.o.title} onClose={() => close(false)}>
      <p style="white-space:pre-wrap">{req.o.message}</p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={() => close(false)}>Cancel</button>
        <button class={`btn ${req.o.danger ? "btn--danger-solid" : "btn--primary"}`} autoFocus onClick={() => close(true)}>
          {req.o.confirmLabel ?? "Confirm"}
        </button>
      </div>
    </Modal>
  );
}
