// Text field that shows the formatting while writing (bold looks bold, a list is a
// list). The buttons switch a format on and off for the selected text. Saved as
// the simple text format of the website (src/lib/richText.ts), so the website
// shows exactly what is written here.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { richText } from "../../../../src/lib/richText";

type Format = "bold" | "italic" | "heading" | "list" | "quote" | "link";

const command = (name: string, value?: string) => document.execCommand(name, false, value);

export function TextEditor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const editor = useRef<HTMLDivElement>(null);
  // Last text sent out: changes from outside replace the content, own typing doesn't
  const lastSent = useRef<string | null>(null);
  const [active, setActive] = useState<Set<Format>>(new Set());

  // Not useEffect: that runs a moment later, when fast typing has already added more letters
  useLayoutEffect(() => {
    if (!editor.current || value === lastSent.current) return;
    editor.current.innerHTML = richText(value) || "<p><br></p>";
    lastSent.current = value;
  }, [value]);

  useEffect(() => {
    command("defaultParagraphSeparator", "p");
    const update = () => {
      const at = document.getSelection()?.anchorNode;
      if (at && editor.current?.contains(at)) setActive(formatsAt(at, editor.current));
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, []);

  const send = () => {
    const text = toText(editor.current!);
    lastSent.current = text;
    onChange(text);
  };
  const toggle = (format: Format) => {
    editor.current!.focus();
    const changed = toggleFormat(format, active.has(format), editor.current!);
    if (!changed) return;
    send();
    document.dispatchEvent(new Event("selectionchange"));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!e.metaKey && !e.ctrlKey) return;
    const key = e.key.toLowerCase();
    if (!["b", "i", "u"].includes(key)) return;
    e.preventDefault();   // underline isn't part of the website's format
    if (key === "b") toggle("bold");
    if (key === "i") toggle("italic");
  };
  const onPaste = (e: ClipboardEvent) => {
    e.preventDefault();
    command("insertText", e.clipboardData?.getData("text/plain") ?? "");
  };

  const button = (format: Format, text: ComponentChildren, title: string) => (
    <button type="button" class={`btn btn--ghost btn--sm rich-btn ${active.has(format) ? "is-on" : ""}`}
      aria-pressed={active.has(format)} title={title} onClick={() => toggle(format)}
      onMouseDown={e => e.preventDefault() /* keep the selection */}>{text}</button>
  );
  return (
    <div class="field">
      <span class="field__label" id="text-label">{label}</span>
      <span class="field__help">
        Select text and press a button to format it; press it again to remove the format.
      </span>
      <div class="web-tools">
        {button("bold", <strong>Bold</strong>, "Bold (Ctrl/⌘ B)")}
        {button("italic", <em>Italic</em>, "Italic (Ctrl/⌘ I)")}
        {button("heading", "Heading", "Heading")}
        {button("list", "List", "Bullet list")}
        {button("quote", "Quote", "Quote")}
        {button("link", active.has("link") ? "Remove link" : "Link", "Link")}
      </div>
      <div ref={editor} class="input rich-editor" contentEditable role="textbox" aria-multiline="true"
        aria-labelledby="text-label" onInput={send} onBlur={send} onPaste={onPaste} onKeyDown={onKeyDown} />
    </div>
  );
}

// ── Formats ──────────────────────────────────────────────────────────────

/** The element with this tag around a place in the text */
function closest(at: Node, tag: string, editor: HTMLElement): HTMLElement | null {
  for (let node: Node | null = at; node && node !== editor; node = node.parentNode) {
    if (node instanceof HTMLElement && node.tagName === tag) return node;
  }
  return null;
}

function formatsAt(at: Node, editor: HTMLElement): Set<Format> {
  const block = String(document.queryCommandValue("formatBlock")).toLowerCase();
  const formats: [Format, boolean][] = [
    ["bold", document.queryCommandState("bold")],
    ["italic", document.queryCommandState("italic")],
    ["list", document.queryCommandState("insertUnorderedList")],
    ["heading", /^h[1-3]$/.test(block)],
    ["quote", block === "blockquote" || !!closest(at, "BLOCKQUOTE", editor)],
    ["link", !!closest(at, "A", editor)],
  ];
  return new Set(formats.filter(([, on]) => on).map(([format]) => format));
}

/** Switches a format of the selected text; false = nothing was changed (no address given) */
function toggleFormat(format: Format, isOn: boolean, editor: HTMLElement): boolean {
  switch (format) {
    case "bold": command("bold"); break;
    case "italic": command("italic"); break;
    case "list": command("insertUnorderedList"); break;
    case "heading": command("formatBlock", isOn ? "p" : "h2"); break;
    case "quote": command("formatBlock", isOn ? "p" : "blockquote"); break;
    case "link":
      if (!isOn) return addLink();
      removeLink(editor);
  }
  return true;
}

function addLink(): boolean {
  const address = window.prompt("Link address (https://…)", "https://")?.trim();
  if (!address || address === "https://") return false;
  const href = /^(https?:\/\/|mailto:|\/)/.test(address) ? address : `https://${address}`;
  const nothingSelected = document.getSelection()?.isCollapsed;
  command(nothingSelected ? "insertText" : "createLink", href);
  return true;
}

/** Removes the whole link, also when only a part of it is selected */
function removeLink(editor: HTMLElement) {
  const selection = document.getSelection();
  const link = selection?.anchorNode && closest(selection.anchorNode, "A", editor);
  if (link) selection.selectAllChildren(link);
  command("unlink");
}

// ── Editor content → the website's text format ───────────────────────────

const BLOCK = /^(H[1-6]|UL|OL|BLOCKQUOTE|P|DIV)$/;
const isElement = (node: Node, tag: RegExp): node is HTMLElement => node instanceof HTMLElement && tag.test(node.tagName);
const contains = (el: HTMLElement, tag: RegExp) => [...el.childNodes].some(child => isElement(child, tag));

function toText(root: HTMLElement): string {
  const blocks: string[] = [];
  let loose = "";   // text that isn't in a paragraph
  const endLoose = () => {
    blocks.push(linesOf(loose).join("\n"));
    loose = "";
  };
  for (const node of root.childNodes) {
    if (isElement(node, BLOCK)) {
      endLoose();
      blocks.push(blockText(node));
    } else {
      loose += inlineText(node);
    }
  }
  endLoose();
  return blocks.filter(Boolean).join("\n\n");
}

function blockText(el: HTMLElement): string {
  if (/^H/.test(el.tagName)) {
    const title = linesOf(inlineText(el)).join(" ");
    return title && `## ${title}`;
  }
  if (/^[UO]L$/.test(el.tagName)) {
    const items = [...el.querySelectorAll("li")].map(li => linesOf(inlineText(li)).join(" "));
    return items.filter(Boolean).map(item => `- ${item}`).join("\n");
  }
  if (el.tagName === "BLOCKQUOTE") {
    const text = contains(el, /^(P|DIV)$/) ? [...el.childNodes].map(inlineText).join("\n") : inlineText(el);
    return linesOf(text).map(line => `> ${line}`).join("\n");
  }
  // The browser sometimes puts a list or heading inside a paragraph: read those as blocks of their own
  return contains(el, BLOCK) ? toText(el) : linesOf(inlineText(el)).join("\n");
}

function inlineText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\u00a0/g, " ");
  if (!(node instanceof HTMLElement)) return "";
  if (node.tagName === "BR") return "\n";
  let text = [...node.childNodes].map(inlineText).join("");
  const href = node.tagName === "A" && node.getAttribute("href");
  if (href && text.trim()) text = `[${text.trim().replace(/[[\]]/g, "")}](${href})`;
  if (isItalic(node)) text = markLines(text, "*");
  if (isBold(node)) text = markLines(text, "**");
  return text;
}

const isItalic = (el: HTMLElement) => /^(I|EM)$/.test(el.tagName) || el.style.fontStyle === "italic";
const isBold = (el: HTMLElement) =>
  /^(B|STRONG)$/.test(el.tagName) || el.style.fontWeight === "bold" || Number(el.style.fontWeight) >= 600;

const linesOf = (text: string) => text.split("\n").map(line => line.trim()).filter(Boolean);

/** Puts marks around each line, keeping spaces at the ends outside: " bold " → " **bold** " */
function markLines(text: string, mark: string): string {
  return text.split("\n").map(line => {
    const words = line.trim();
    return words ? line.replace(words, () => `${mark}${words}${mark}`) : line;
  }).join("\n");
}
