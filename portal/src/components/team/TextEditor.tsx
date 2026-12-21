// Text field that shows the formatting while writing (bold looks bold, a list is a
// list). The buttons switch a format on and off for the selected text. Saved as
// the simple text format of the website (src/lib/richText.ts), so the website
// shows exactly what is written here.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { richText } from "../../../../src/lib/richText";

type Format = "bold" | "italic" | "heading" | "list" | "quote" | "link";

export function TextEditor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Last text sent out: changes from outside replace the content, own typing doesn't
  const last = useRef<string | null>(null);
  const [active, setActive] = useState<Set<Format>>(new Set());

  useEffect(() => {
    const el = ref.current;
    if (!el || value === last.current) return;
    el.innerHTML = richText(value) || "<p><br></p>";
    last.current = value;
  }, [value]);

  useEffect(() => {
    document.execCommand("defaultParagraphSeparator", false, "p");
    const update = () => {
      const el = ref.current, sel = document.getSelection();
      if (!el || !sel?.anchorNode || !el.contains(sel.anchorNode)) return;
      const block = String(document.queryCommandValue("formatBlock")).toLowerCase();
      const on = new Set<Format>();
      if (document.queryCommandState("bold")) on.add("bold");
      if (document.queryCommandState("italic")) on.add("italic");
      if (document.queryCommandState("insertUnorderedList")) on.add("list");
      if (/^h[1-3]$/.test(block)) on.add("heading");
      if (block === "blockquote" || closest("BLOCKQUOTE")) on.add("quote");
      if (closest("A")) on.add("link");
      setActive(on);
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, []);

  const closest = (tag: string) => {
    let n: Node | null | undefined = document.getSelection()?.anchorNode;
    while (n && n !== ref.current) { if (n instanceof HTMLElement && n.tagName === tag) return n; n = n.parentNode; }
    return null;
  };

  const emit = () => {
    const md = toText(ref.current!);
    last.current = md;
    onChange(md);
  };

  const apply = (f: Format) => {
    ref.current?.focus();
    const on = active.has(f);
    if (f === "bold") document.execCommand("bold");
    else if (f === "italic") document.execCommand("italic");
    else if (f === "list") document.execCommand("insertUnorderedList");
    else if (f === "heading") document.execCommand("formatBlock", false, on ? "p" : "h2");
    else if (f === "quote") document.execCommand("formatBlock", false, on ? "p" : "blockquote");
    else if (f === "link") {
      if (on) {
        const a = closest("A");
        if (a) { const r = document.createRange(); r.selectNodeContents(a); document.getSelection()?.removeAllRanges(); document.getSelection()?.addRange(r); }
        document.execCommand("unlink");
      } else {
        const url = window.prompt("Link address (https://…)", "https://")?.trim();
        if (!url || url === "https://") return;
        const href = /^(https?:\/\/|mailto:|\/)/.test(url) ? url : `https://${url}`;
        if (document.getSelection()?.isCollapsed) document.execCommand("insertText", false, href);
        else document.execCommand("createLink", false, href);
      }
    }
    emit();
    document.dispatchEvent(new Event("selectionchange"));
  };

  const btn = (f: Format, text: ComponentChildren, title: string) => (
    <button type="button" class={`btn btn--ghost btn--sm rich-btn ${active.has(f) ? "is-on" : ""}`} aria-pressed={active.has(f)} title={title}
      onMouseDown={e => e.preventDefault() /* keep the selection */} onClick={() => apply(f)}>{text}</button>
  );

  return (
    <div class="field">
      <span class="field__label" id="text-label">{label}</span>
      <span class="field__help">Select text and press a button to format it; press it again to remove the format.</span>
      <div class="web-tools">
        {btn("bold", <strong>Bold</strong>, "Bold (Ctrl/⌘ B)")}
        {btn("italic", <em>Italic</em>, "Italic (Ctrl/⌘ I)")}
        {btn("heading", "Heading", "Heading")}
        {btn("list", "List", "Bullet list")}
        {btn("quote", "Quote", "Quote")}
        {btn("link", active.has("link") ? "Remove link" : "Link", "Link")}
      </div>
      <div ref={ref} class="input rich-editor" contentEditable role="textbox" aria-multiline="true" aria-labelledby="text-label"
        onInput={emit} onBlur={emit}
        onPaste={e => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? ""); }}
        onKeyDown={e => {
          // Ctrl/⌘ B and I as usual; underline isn't part of the website's format
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "u") e.preventDefault();
          if ((e.metaKey || e.ctrlKey) && /^[bi]$/i.test(e.key)) { e.preventDefault(); apply(e.key.toLowerCase() === "b" ? "bold" : "italic"); }
        }} />
    </div>
  );
}

// ── Editor content → the website's text format ───────────────────────────

/** Puts marks around text, keeping spaces at the ends outside: " bold " → " **bold** " */
function mark(s: string, m: string) {
  const [, a, core, b] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  return core ? `${a}${m}${core}${m}${b}` : s;
}

function inline(n: Node): string {
  if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replace(/\u00a0/g, " ");
  if (!(n instanceof HTMLElement)) return "";
  if (n.tagName === "BR") return "\n";
  let s = [...n.childNodes].map(inline).join("");
  const fw = n.style.fontWeight;
  if (n.tagName === "A") {
    const href = n.getAttribute("href");
    if (href && s.trim()) s = `[${s.trim().replace(/[[\]]/g, "")}](${href})`;
  }
  if (n.tagName === "I" || n.tagName === "EM" || n.style.fontStyle === "italic") s = s.split("\n").map(x => mark(x, "*")).join("\n");
  if (n.tagName === "B" || n.tagName === "STRONG" || fw === "bold" || Number(fw) >= 600) s = s.split("\n").map(x => mark(x, "**")).join("\n");
  return s;
}

const lines = (s: string) => s.split("\n").map(l => l.trim()).filter(Boolean);

function toText(root: HTMLElement): string {
  const blocks: string[] = [];
  let loose = "";
  const flush = () => { if (lines(loose).length) blocks.push(lines(loose).join("\n")); loose = ""; };
  for (const n of [...root.childNodes]) {
    const tag = n instanceof HTMLElement ? n.tagName : "";
    if (/^H[1-6]$/.test(tag)) { flush(); const t = lines(inline(n)).join(" "); if (t) blocks.push(`## ${t}`); }
    else if (tag === "UL" || tag === "OL") {
      flush();
      const items = [...(n as HTMLElement).querySelectorAll("li")].map(li => lines(inline(li)).join(" ")).filter(Boolean);
      if (items.length) blocks.push(items.map(i => `- ${i}`).join("\n"));
    }
    else if (tag === "BLOCKQUOTE") {
      flush();
      const kids = [...n.childNodes].some(c => c instanceof HTMLElement && /^(P|DIV)$/.test(c.tagName))
        ? [...n.childNodes].map(c => inline(c)).join("\n") : inline(n);
      const q = lines(kids);
      if (q.length) blocks.push(q.map(l => `> ${l}`).join("\n"));
    }
    else if (tag === "P" || tag === "DIV") {
      flush();
      // The browser sometimes puts a list or heading inside a paragraph: read those as blocks of their own
      if ([...n.childNodes].some(c => c instanceof HTMLElement && /^(H[1-6]|UL|OL|BLOCKQUOTE|P|DIV)$/.test(c.tagName))) { const t = toText(n as HTMLElement); if (t) blocks.push(t); }
      else { const p = lines(inline(n)); if (p.length) blocks.push(p.join("\n")); }
    }
    else loose += inline(n);
  }
  flush();
  return blocks.join("\n\n");
}
