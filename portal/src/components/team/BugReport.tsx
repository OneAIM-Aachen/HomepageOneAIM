// Bug report button (team area): a round button in the lower right corner (can be
// dragged elsewhere; the spot is remembered in this browser) opens a
// window to describe a problem and optionally add a screenshot; the edge function
// `bug-report` turns it into a GitHub issue.
//
// ── On / off ──────────────────────────────────────────────────────────────
// Shown only when the environment variable PUBLIC_BUG_REPORTS = "true"
// (portal/netlify.toml or Netlify → Environment variables). Set it to anything
// else, or remove it, and the button disappears; nothing else changes.
//
// ── Removing the feature completely ───────────────────────────────────────
//   1. delete this file and the <BugReport /> line in TeamShell.tsx
//   2. delete supabase/functions/bug-report and the function in Supabase
//      (Edge Functions → bug-report → Delete), remove the secret BUG_REPORT_GITHUB_TOKEN
//   3. add a migration with `drop table public.bug_reports;`
//   4. remove PUBLIC_BUG_REPORTS from portal/netlify.toml
import { useEffect, useRef, useState } from "preact/hooks";
import { supabase } from "../../lib/supabase";
import { Field, Modal, toast } from "../ui/Ui";

const BUG_REPORTS_ON = import.meta.env.PUBLIC_BUG_REPORTS === "true";

// ── The button ───────────────────────────────────────────────────────────

export function BugReport() {
  const [open, setOpen] = useState(false);
  const fab = useDraggable(() => setOpen(true));
  if (!BUG_REPORTS_ON) return null;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    setOpen(true);
  };
  return (
    <>
      <button class="bug-fab" title="Report a problem (drag to move)" aria-label="Report a problem"
        {...fab} onKeyDown={onKeyDown}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 9V7a4 4 0 0 1 8 0v2" />
          <rect x="6" y="9" width="12" height="11" rx="6" />
          <path d="M12 13v7M3 13h3M18 13h3M4 7l2.5 2.5M20 7l-2.5 2.5M4 20l2.5-2.5M20 20l-2.5-2.5" />
        </svg>
      </button>
      {open && <BugDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** Distance to the right and lower edge of the window, in px */
interface Position { right: number; bottom: number }

const POSITION_KEY = "oneaim-bug-fab";   // where the button was dragged to
const BUTTON_SIZE = 48;                  // as .bug-fab in portal.css
const MARGIN = 8;                        // smallest distance to the edge of the window
/** Moving less than this is still a tap */
const DRAG_FROM = 6;

/** The position, kept inside the window */
function insideWindow({ right, bottom }: Position): Position {
  const clamp = (value: number, windowSize: number) =>
    Math.min(Math.max(MARGIN, value), Math.max(MARGIN, windowSize - BUTTON_SIZE - MARGIN));
  return { right: clamp(right, window.innerWidth), bottom: clamp(bottom, window.innerHeight) };
}

function savedPosition(): Position | null {
  try {
    const saved = JSON.parse(localStorage.getItem(POSITION_KEY) ?? "null");
    return saved ? insideWindow(saved) : null;
  } catch {
    return null;
  }
}

function savePosition(position: Position) {
  try { localStorage.setItem(POSITION_KEY, JSON.stringify(position)); } catch { /* private mode: just not remembered */ }
}

/** Props for a button that can be dragged anywhere (mouse or finger); a short tap calls `onTap` */
function useDraggable(onTap: () => void) {
  const [position, setPosition] = useState(savedPosition);
  const drag = useRef<{ x: number; y: number; from: Position; moved: boolean } | null>(null);
  useEffect(() => {
    const fit = () => setPosition(p => p && insideWindow(p));
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const onPointerDown = (e: PointerEvent) => {
    const button = e.currentTarget as HTMLElement;
    const box = button.getBoundingClientRect();
    const from = { right: window.innerWidth - box.right, bottom: window.innerHeight - box.bottom };
    drag.current = { x: e.clientX, y: e.clientY, from, moved: false };
    button.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_FROM) return;
    d.moved = true;
    const next = insideWindow({ right: d.from.right - dx, bottom: d.from.bottom - dy });
    savePosition(next);   // right away, so the spot is kept even if the drag doesn't end cleanly
    setPosition(next);
  };
  const onPointerUp = () => {
    const wasTap = drag.current && !drag.current.moved;
    drag.current = null;
    if (wasTap) onTap();
  };
  const onPointerCancel = () => { drag.current = null; };

  const style = position ? `right:${position.right}px;bottom:${position.bottom}px` : undefined;
  return { style, onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}

// ── Screenshot ───────────────────────────────────────────────────────────

const MAX_SIDE = 1600;          // screenshot is scaled down to this width/height
const MAX_BYTES = 2.5 * 1024 * 1024;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This file isn't an image we can read."));
    img.src = url;
  });
}

/** Image file → JPEG as a data URL, scaled down and compressed until it's small enough */
async function compress(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.55]) {
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.length * 0.75 <= MAX_BYTES) return data;   // 4 characters of the data URL are 3 bytes
    }
    throw new Error("The screenshot is too large. Please crop it.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ── The window ───────────────────────────────────────────────────────────

const ERRORS: Record<string, string> = {
  too_many: "You've sent many reports in the last hour. Please try again later.",
  not_configured: "Bug reports aren't set up yet (the GitHub key is missing in Supabase).",
};
const OTHER_ERROR = "The report couldn't be sent. Please try again, or tell the IT team directly.";

function BugDialog({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Address of the issue on GitHub once the report is sent */
  const [sent, setSent] = useState<string | null>(null);

  const addFile = async (file?: File | null) => {
    if (!file) return;
    setError("");
    try {
      setImage(await compress(file));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Paste a screenshot straight from the clipboard (Cmd/Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      addFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const send = async () => {
    setBusy(true);
    setError("");
    const { data, error: failed } = await supabase.functions.invoke("bug-report", {
      body: {
        title, description: text, image,
        page: location.pathname + location.search,
        browser: `${navigator.userAgent.slice(0, 160)} · ${window.innerWidth}×${window.innerHeight}`,
      },
    });
    setBusy(false);
    if (failed || !data?.ok) {
      setError(ERRORS[data?.error] ?? OTHER_ERROR);
      return;
    }
    setSent(data.url);
    toast("Thanks, your report was sent.");
  };

  if (sent) {
    return (
      <Modal title="Report sent" onClose={onClose}>
        <p>Thanks! Your report is now an issue on GitHub, where the IT team will look at it.</p>
        <p class="small"><a href={sent} target="_blank" rel="noopener">Open the issue on GitHub →</a></p>
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn--primary" onClick={onClose}>Close</button>
        </div>
      </Modal>
    );
  }

  const complete = title.trim().length >= 3 && text.trim().length >= 5;
  return (
    <Modal title="Report a problem" onClose={onClose}>
      <Field label="Title" required help="A short summary, e.g. “SEPA export button does nothing”.">
        <input class="input" maxLength={100} value={title} autoFocus onInput={e => setTitle(e.currentTarget.value)} />
      </Field>
      <Field label="What went wrong?" required help="What did you do, what happened, and what did you expect instead?">
        <textarea class="input" rows={6} maxLength={5000} value={text}
          placeholder="e.g. On the Finance page, “Export SEPA file” does nothing when I click it."
          onInput={e => setText(e.currentTarget.value)} />
      </Field>
      <div class="stack-s">
        <span class="field__label">Screenshot (optional)</span>
        {image ? (
          <div class="bug-shot">
            <img src={image} alt="Screenshot to send" />
            <button class="btn btn--ghost btn--sm" onClick={() => setImage(null)}>Remove screenshot</button>
          </div>
        ) : (
          <label class="bug-drop">
            <input type="file" accept="image/png,image/jpeg,image/webp"
              onChange={e => addFile(e.currentTarget.files?.[0])} />
            <span>
              Choose an image, or paste a screenshot with {/Mac/.test(navigator.platform) ? "⌘V" : "Ctrl+V"}
            </span>
          </label>
        )}
      </div>
      {error && <p class="small" role="alert" style="color:var(--p-red)">{error}</p>}
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Cancel</button>
        <button class="btn btn--primary" disabled={busy || !complete} onClick={send}>
          {busy ? "Sending…" : "Send report"}
        </button>
      </div>
    </Modal>
  );
}
