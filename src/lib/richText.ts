// Simple text formatting for news and publications, written in the team area
// (Website). Also used there for the preview, so both always look the same.
//
//   blank line      new paragraph          ## Heading
//   - item          bullet list            > Quote
//   **bold**   *italic*   [text](https://link)
//
// Everything else is shown as typed; HTML in the text is never executed.

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(text: string): string {
  // Links first (kept aside, so * and _ inside addresses stay untouched)
  const links: string[] = [];
  const kept = escape(text).replace(
    /\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:|\/(?!\/))[^\s)]+)\)/g,
    (_, label: string, href: string) => {
      const external = /^https?:/.test(href) ? ' target="_blank" rel="noopener noreferrer"' : "";
      links.push(`<a href="${href}"${external}>${label}</a>`);
      return `\u0000${links.length - 1}\u0000`;
    });
  return kept
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<strong>$1</strong>")
    .replace(/(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])/g, "<em>$1</em>")
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => links[Number(i)]);
}

/** Text with the formatting above → safe HTML */
export function richText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").split(/\n\s*\n/).map(block => {
    const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
    const out: string[] = [];
    let list: string[] = [], quote: string[] = [], para: string[] = [];
    const flush = () => {
      if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
      if (list.length) out.push(`<ul>${list.map(l => `<li>${inline(l)}</li>`).join("")}</ul>`);
      if (quote.length) out.push(`<blockquote>${quote.map(inline).join("<br>")}</blockquote>`);
      para = []; list = []; quote = [];
    };
    for (const l of lines) {
      const head = /^#{1,3}\s+(.+)$/.exec(l), item = /^[-•*]\s+(.+)$/.exec(l), q = /^>\s*(.+)$/.exec(l);
      if (head) { flush(); out.push(`<h2>${inline(head[1])}</h2>`); }
      else if (item) { if (para.length || quote.length) flush(); list.push(item[1]); }
      else if (q) { if (para.length || list.length) flush(); quote.push(q[1]); }
      else { if (list.length || quote.length) flush(); para.push(l); }
    }
    flush();
    return out.join("");
  }).join("");
}
