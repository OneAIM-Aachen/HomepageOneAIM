// Text field with simple formatting (bold, headings, lists, links) and a
// preview. The same function turns the text into the website's HTML.
import { useRef, useState } from "preact/hooks";
import { richText } from "../../../../src/lib/richText";

export function TextEditor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);

  const replace = (from: number, to: number, text: string, selectFrom: number, selectTo: number) => {
    onChange(value.slice(0, from) + text + value.slice(to));
    requestAnimationFrame(() => { ref.current?.focus(); ref.current?.setSelectionRange(selectFrom, selectTo); });
  };
  /** Puts marks around the selection, e.g. **bold** */
  const wrap = (before: string, after: string, example: string) => {
    const { selectionStart: a, selectionEnd: b } = ref.current!;
    const text = value.slice(a, b).trim() || example;
    replace(a, b, before + text + after, a + before.length, a + before.length + text.length);
  };
  /** Puts a mark in front of every selected line, e.g. "- " */
  const lines = (mark: string) => {
    const { selectionStart: a, selectionEnd: b } = ref.current!;
    const start = value.lastIndexOf("\n", a - 1) + 1;
    const next = value.indexOf("\n", b);
    const end = next < 0 ? value.length : next;
    const text = value.slice(start, end).split("\n").map(l => (l.startsWith(mark) ? l : mark + l)).join("\n");
    replace(start, end, text, start + text.length, start + text.length);
  };
  const link = () => {
    const { selectionStart: a, selectionEnd: b } = ref.current!;
    const text = value.slice(a, b).trim() || "link text";
    const from = a + text.length + 3;
    replace(a, b, `[${text}](https://)`, from, from + 8);
  };

  return (
    <div class="field">
      <span class="field__label" id="text-label">{label}</span>
      <span class="field__help">Leave an empty line between paragraphs. Select text and use the buttons to format it.</span>
      <div class="web-tools">
        <button type="button" class="btn btn--ghost btn--sm" disabled={preview} onClick={() => wrap("**", "**", "bold text")}><strong>Bold</strong></button>
        <button type="button" class="btn btn--ghost btn--sm" disabled={preview} onClick={() => wrap("*", "*", "italic text")}><em>Italic</em></button>
        <button type="button" class="btn btn--ghost btn--sm" disabled={preview} onClick={() => lines("## ")}>Heading</button>
        <button type="button" class="btn btn--ghost btn--sm" disabled={preview} onClick={() => lines("- ")}>List</button>
        <button type="button" class="btn btn--ghost btn--sm" disabled={preview} onClick={() => lines("> ")}>Quote</button>
        <button type="button" class="btn btn--ghost btn--sm" disabled={preview} onClick={link}>Link</button>
        <span class="spacer" />
        <button type="button" class={`chip-btn ${preview ? "is-active" : ""}`} aria-pressed={preview} onClick={() => setPreview(!preview)}>Preview</button>
      </div>
      {preview
        ? <div class="web-preview" dangerouslySetInnerHTML={{ __html: richText(value) || "<p>Nothing written yet.</p>" }} />
        : <textarea ref={ref} class="input" aria-labelledby="text-label" rows={14} maxLength={30000} value={value} onInput={e => onChange(e.currentTarget.value)} />}
    </div>
  );
}
