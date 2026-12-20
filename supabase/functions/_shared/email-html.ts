// The OneAIM email design, used by every function that sends emails.
// Email texts stay plain text (editable in the portal); this adds the frame:
//   personal   – logo above a white card (automatic emails)
//   reply      – like a normal email: text, then logo and links as signature
//   newsletter – dark header with city and title, unsubscribe footer
// Inside the text: a link alone on its line becomes a button, and
// "When: / Where: / Meeting link:" lines become a small fact box.
// Tables and inline styles only, so Gmail, Outlook and Apple Mail show it alike.
// The team portal imports this file too, for the email previews.

export type Layout = "personal" | "reply" | "newsletter";
export type Header = { city?: string; kicker?: string; title?: string };

const BLUE = "#0052E9", NAVY = "#0B1024", BG = "#F5F7FC", LINE = "#E3E8F2", MUTED = "#6B7590", LILAC = "#D9B8FF", TEXT = "#1A1F36";
const FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const LINKEDIN = "https://www.linkedin.com/company/oneaimmunich";

/** Supabase address for the logos: the function's environment, or given by the portal (preview) */
let supabaseUrl = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get("SUPABASE_URL") ?? "";

/** Logos in the public image storage (stable address, independent of the website) */
const logo = (white = false) =>
  `${supabaseUrl}/storage/v1/object/public/public-images/email/${white ? "logo-white" : "logo"}.png`;

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const linkify = (s: string) => esc(s).replace(/(https?:\/\/[^\s<]+)/g, `<a href="$1" style="color:${BLUE}">$1</a>`);

/** Button text from the link (and the line above it) */
function buttonLabel(url: string, before: string): string {
  const b = before.toLowerCase();
  if (url.includes("/book")) return b.includes("change") ? "Change time slot" : "Pick a time slot";
  if (url.includes("/signup")) return b.includes("cancel") ? "Cancel my sign-up" : "Confirm my email address";
  if (url.includes("/form")) return "Apply now";
  if (url.includes("/feedback")) return "Give feedback";
  // A link to the login page is for signing in (even if the email mentions the password)
  if (/\/login(\?|$)/.test(url)) return "Sign in";
  if (url.includes("/welcome") || b.includes("password")) return b.includes("password") ? "Set my password" : "Open";
  if (url.includes("/profile-update")) return "Update my profile";
  if (/meet\.google|zoom\.us|teams\.microsoft|webex\.com/.test(url) || b.includes("join online")) return "Join the meeting";
  if (url.includes("#signup") || b.includes("sign up")) return "Sign up";
  if (url.includes("/events")) return "See the event";
  return "Open link";
}

function button(url: string, before: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px"><tr><td style="border-radius:999px;background:${BLUE}">` +
    `<a href="${esc(url)}" style="display:inline-block;padding:12px 24px;font-family:${FONT};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px">${buttonLabel(url, before)} &rarr;</a></td></tr></table>`;
}

const P = `margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:1.6;color:${TEXT}`;

/** The email text as HTML: paragraphs, buttons, fact box, quoted earlier messages */
export function bodyHtml(text: string, buttons = true): string {
  const out: string[] = [];
  let para: string[] = [];
  let facts: [string, string][] = [];
  let quote: string[] = [];
  const flushPara = () => {
    if (para.length) out.push(`<p style="${P}">${para.map(linkify).join("<br>")}</p>`);
    para = [];
  };
  const flushFacts = () => {
    if (!facts.length) return;
    const rows = facts.map(([k, v]) =>
      `<tr><td style="padding:6px 14px 6px 0;font-family:${FONT};font-size:13px;color:${MUTED};vertical-align:top;white-space:nowrap">${esc(k)}</td>` +
      `<td style="padding:6px 0;font-family:${FONT};font-size:15px;color:${TEXT};font-weight:bold">${v}</td></tr>`).join("");
    out.push(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${BG};border-radius:12px;margin:0 0 18px"><tr><td style="padding:10px 16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr></table>`);
    facts = [];
  };
  const flushQuote = () => {
    if (quote.length) {
      out.push(`<div style="margin:22px 0 0;padding:0 0 0 12px;border-left:3px solid #D5DAE6;font-family:${FONT};font-size:13px;line-height:1.5;color:#7A8299">${quote.map(linkify).join("<br>")}</div>`);
    }
    quote = [];
  };
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], s = line.trim();
    // Earlier message quoted by a mail program ("> …", "On … wrote:")
    if (s.startsWith(">") || (/^(On|Am) .+(wrote|schrieb):$/.test(s) && lines[i + 1]?.trim().startsWith(">"))) {
      flushPara(); flushFacts();
      quote.push(s.replace(/^>\s?/, ""));
      continue;
    }
    flushQuote();
    if (buttons && /^https?:\/\/\S+$/.test(s)) {
      const before = para[para.length - 1] ?? "";
      flushPara(); flushFacts();
      out.push(button(s, before));
      continue;
    }
    const m = s.match(/^(When|Where|Meeting link|Date|Time|Place):\s*(.+)$/);
    if (m) {
      flushPara();
      const v = m[2];
      facts.push([m[1], /^https?:\/\//.test(v) ? `<a href="${esc(v)}" style="color:${BLUE};font-weight:bold">Join online</a>` : esc(v)]);
      continue;
    }
    flushFacts();
    if (!s) { flushPara(); continue; }
    para.push(line);
  }
  flushPara(); flushFacts(); flushQuote();
  return out.join("");
}

const links = `<a href="https://one-aim.org" style="color:${MUTED};text-decoration:underline">one-aim.org</a> &nbsp;&middot;&nbsp; <a href="${LINKEDIN}" style="color:${MUTED};text-decoration:underline">LinkedIn</a>`;

function footer(unsubscribe?: { url?: string; city?: string }) {
  const why = unsubscribe
    ? unsubscribe.url
      ? `You get this email because you signed up for updates from OneAIM${unsubscribe.city && unsubscribe.city !== "All cities" ? ` ${esc(unsubscribe.city)}` : ""}.<br><a href="${esc(unsubscribe.url)}" style="color:${BLUE};text-decoration:underline">Unsubscribe</a><br><br>`
      : `You get this email as part of the OneAIM network. Don't want these emails? Just reply and let us know.<br><br>`
    : "";
  return `<tr><td align="center" style="padding:22px 24px 6px;font-family:${FONT};font-size:12px;line-height:1.7;color:${MUTED}">${why}<strong style="color:#3B4463">OneAIM</strong><br>${links}</td></tr>`;
}

const page = (inner: string, bg = BG) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>` +
  `<body style="margin:0;padding:0;background:${bg}">${inner}</body></html>`;

/** The complete HTML of an email */
export function emailHtml(
  text: string,
  opts: { layout?: Layout; header?: Header | null; unsubscribeUrl?: string; supabaseUrl?: string } = {},
): string {
  if (opts.supabaseUrl) supabaseUrl = opts.supabaseUrl;
  const layout = opts.layout ?? "personal";

  if (layout === "reply") {
    // Logo and links at the very end, below a quoted earlier message
    const body = bodyHtml(text, false);
    return page(`<div style="padding:22px 24px 30px;max-width:640px">${body}${signature(body.endsWith("</div>"))}</div>`, "#ffffff");
  }

  const outer = (rows: string) =>
    `<div style="background:${BG};padding:28px 12px 32px;margin:0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;margin:0 auto">${rows}</table></div>`;

  if (layout === "newsletter") {
    const h = opts.header ?? {};
    const kicker = [h.city, h.kicker].filter(Boolean).join(" · ");
    return page(outer(
      `<tr><td style="background:${NAVY};border-radius:16px 16px 0 0;padding:24px 30px 26px">` +
      `<img src="${logo(true)}" width="112" alt="OneAIM" style="display:block;border:0;height:auto">` +
      (kicker ? `<div style="font-family:${FONT};font-size:11px;letter-spacing:2px;font-weight:bold;color:${LILAC};margin-top:22px;text-transform:uppercase">${esc(kicker)}</div>` : "") +
      (h.title ? `<div style="font-family:${FONT};font-size:24px;line-height:1.25;font-weight:bold;color:#ffffff;margin-top:6px">${esc(h.title)}</div>` : "") +
      `</td></tr>` +
      `<tr><td style="background:#ffffff;border:1px solid ${LINE};border-top:0;border-radius:0 0 16px 16px;padding:26px 30px 12px">${bodyHtml(text)}</td></tr>` +
      footer({ url: opts.unsubscribeUrl, city: h.city }),
    ));
  }

  return page(outer(
    `<tr><td align="center" style="padding:0 0 18px"><img src="${logo()}" width="132" alt="OneAIM" style="display:block;border:0;height:auto"></td></tr>` +
    `<tr><td style="background:#ffffff;border:1px solid ${LINE};border-top:4px solid ${BLUE};border-radius:16px;padding:28px 30px 12px">${bodyHtml(text)}</td></tr>` +
    footer(),
  ));
}

/** Logo and links at the end of a reply, like an email signature */
function signature(afterQuote = false) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:${afterQuote ? 22 : 4}px 0 0;border-top:1px solid ${LINE}"><tr><td style="padding:14px 0 0">` +
    `<img src="${logo()}" width="96" alt="OneAIM" style="display:block;border:0;height:auto"></td></tr>` +
    `<tr><td style="padding:6px 0 0;font-family:${FONT};font-size:12px;color:${MUTED}">${links}</td></tr></table>`;
}
