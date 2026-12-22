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

const BLUE = "#0052E9";
const NAVY = "#0B1024";
const BG = "#F5F7FC";
const LINE = "#E3E8F2";
const MUTED = "#6B7590";
const LILAC = "#D9B8FF";
const TEXT = "#1A1F36";
const FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif";
const LINKEDIN = "https://www.linkedin.com/company/oneaimmunich";

/** Start of every layout table; more attributes can follow */
const TABLE = `<table role="presentation" cellpadding="0" cellspacing="0" border="0"`;
/** Inline font style, size in px */
const font = (size: number) => `font-family:${FONT};font-size:${size}px`;

/** Supabase address for the logos: the function's environment, or given by the portal (preview) */
let supabaseUrl = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get("SUPABASE_URL") ?? "";

/** Logos in the public image storage (stable address, independent of the website) */
const logo = (file: "logo" | "logo-white", width: number) =>
  `<img src="${supabaseUrl}/storage/v1/object/public/public-images/email/${file}.png"` +
  ` width="${width}" alt="OneAIM" style="display:block;border:0;height:auto">`;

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
  const style = `display:inline-block;padding:12px 24px;${font(15)};font-weight:bold;` +
    "color:#ffffff;text-decoration:none;border-radius:999px";
  return `${TABLE} style="margin:4px 0 18px"><tr><td style="border-radius:999px;background:${BLUE}">` +
    `<a href="${esc(url)}" style="${style}">${buttonLabel(url, before)} &rarr;</a></td></tr></table>`;
}

const paragraph = (lines: string[]) =>
  `<p style="margin:0 0 16px;${font(15)};line-height:1.6;color:${TEXT}">${lines.map(linkify).join("<br>")}</p>`;

/** The value of a "When: / Where: / Meeting link:" line; a link reads "Join online" */
function factValue(value: string) {
  if (!/^https?:\/\//.test(value)) return esc(value);
  return `<a href="${esc(value)}" style="color:${BLUE};font-weight:bold">Join online</a>`;
}

function factBox(facts: [label: string, value: string][]) {
  const labelStyle = `padding:6px 14px 6px 0;${font(13)};color:${MUTED};vertical-align:top;white-space:nowrap`;
  const valueStyle = `padding:6px 0;${font(15)};color:${TEXT};font-weight:bold`;
  const rows = facts.map(([label, value]) =>
    `<tr><td style="${labelStyle}">${esc(label)}</td><td style="${valueStyle}">${factValue(value)}</td></tr>`);
  return `${TABLE} width="100%" style="background:${BG};border-radius:12px;margin:0 0 18px">` +
    `<tr><td style="padding:10px 16px">${TABLE}>${rows.join("")}</table></td></tr></table>`;
}

function quoteBlock(lines: string[]) {
  const style = `margin:22px 0 0;padding:0 0 0 12px;border-left:3px solid #D5DAE6;${font(13)};line-height:1.5;color:#7A8299`;
  return `<div style="${style}">${lines.map(linkify).join("<br>")}</div>`;
}

/** The email text as HTML: paragraphs, buttons, fact box, quoted earlier messages */
function bodyHtml(text: string, buttons = true): string {
  const out: string[] = [];
  // Lines collected so far; each flush… writes them out as one block
  let para: string[] = [];
  let facts: [string, string][] = [];
  let quote: string[] = [];
  const flushPara = () => {
    if (para.length) out.push(paragraph(para));
    para = [];
  };
  const flushFacts = () => {
    if (facts.length) out.push(factBox(facts));
    facts = [];
  };
  const flushQuote = () => {
    if (quote.length) out.push(quoteBlock(quote));
    quote = [];
  };

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    // Earlier message quoted by a mail program ("> …", "On … wrote:")
    const startsQuote = /^(On|Am) .+(wrote|schrieb):$/.test(trimmed) && lines[i + 1]?.trim().startsWith(">");
    if (trimmed.startsWith(">") || startsQuote) {
      flushPara();
      flushFacts();
      quote.push(trimmed.replace(/^>\s?/, ""));
      continue;
    }
    flushQuote();

    if (buttons && /^https?:\/\/\S+$/.test(trimmed)) {
      const before = para[para.length - 1] ?? "";
      flushPara();
      flushFacts();
      out.push(button(trimmed, before));
      continue;
    }

    const fact = trimmed.match(/^(When|Where|Meeting link|Date|Time|Place):\s*(.+)$/);
    if (fact) {
      flushPara();
      facts.push([fact[1], fact[2]]);
      continue;
    }
    flushFacts();

    if (trimmed) para.push(line);
    else flushPara();
  }
  flushPara();
  flushFacts();
  flushQuote();
  return out.join("");
}

const footerLink = (href: string, label: string) =>
  `<a href="${href}" style="color:${MUTED};text-decoration:underline">${label}</a>`;
const FOOTER_LINKS = footerLink("https://one-aim.org", "one-aim.org") +
  " &nbsp;&middot;&nbsp; " + footerLink(LINKEDIN, "LinkedIn");

/** Newsletters: why someone gets this email, with the unsubscribe link if there is one */
function whyThisEmail(unsubscribeUrl?: string, city?: string): string {
  if (!unsubscribeUrl) {
    return "You get this email as part of the OneAIM network. Don't want these emails? Just reply and let us know.<br><br>";
  }
  const from = city && city !== "All cities" ? `OneAIM ${esc(city)}` : "OneAIM";
  return `You get this email because you signed up for updates from ${from}.<br>` +
    `<a href="${esc(unsubscribeUrl)}" style="color:${BLUE};text-decoration:underline">Unsubscribe</a><br><br>`;
}

const footer = (why = "") =>
  `<tr><td align="center" style="padding:22px 24px 6px;${font(12)};line-height:1.7;color:${MUTED}">` +
  `${why}<strong style="color:#3B4463">OneAIM</strong><br>${FOOTER_LINKS}</td></tr>`;

/** Logo and links at the end of a reply, like an email signature */
const signature = (afterQuote: boolean) =>
  `${TABLE} style="margin:${afterQuote ? 22 : 4}px 0 0;border-top:1px solid ${LINE}">` +
  `<tr><td style="padding:14px 0 0">${logo("logo", 96)}</td></tr>` +
  `<tr><td style="padding:6px 0 0;${font(12)};color:${MUTED}">${FOOTER_LINKS}</td></tr></table>`;

const page = (inner: string, bg = BG) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<meta name="color-scheme" content="light"></head>` +
  `<body style="margin:0;padding:0;background:${bg}">${inner}</body></html>`;

const cardStyle = (borderTop: string, radius: string, padding: string) =>
  `background:#ffffff;border:1px solid ${LINE};border-top:${borderTop};border-radius:${radius};padding:${padding}`;

/** Centered column on the light background: the frame of all emails except replies */
const column = (rows: string) =>
  `<div style="background:${BG};padding:28px 12px 32px;margin:0">` +
  `${TABLE} width="100%" style="max-width:600px;margin:0 auto">${rows}</table></div>`;

/** Like a normal email; logo and links at the very end, below a quoted earlier message */
function replyHtml(text: string) {
  const body = bodyHtml(text, false);
  const endsWithQuote = body.endsWith("</div>");
  return page(`<div style="padding:22px 24px 30px;max-width:640px">${body}${signature(endsWithQuote)}</div>`, "#ffffff");
}

function newsletterHtml(text: string, header: Header, unsubscribeUrl?: string) {
  const kicker = [header.city, header.kicker].filter(Boolean).join(" · ");
  const kickerStyle = `${font(11)};letter-spacing:2px;font-weight:bold;color:${LILAC};margin-top:22px;text-transform:uppercase`;
  const titleStyle = `${font(24)};line-height:1.25;font-weight:bold;color:#ffffff;margin-top:6px`;
  const card = cardStyle("0", "0 0 16px 16px", "26px 30px 12px");
  return page(column(
    `<tr><td style="background:${NAVY};border-radius:16px 16px 0 0;padding:24px 30px 26px">` +
    logo("logo-white", 112) +
    (kicker ? `<div style="${kickerStyle}">${esc(kicker)}</div>` : "") +
    (header.title ? `<div style="${titleStyle}">${esc(header.title)}</div>` : "") +
    `</td></tr>` +
    `<tr><td style="${card}">${bodyHtml(text)}</td></tr>` +
    footer(whyThisEmail(unsubscribeUrl, header.city)),
  ));
}

function personalHtml(text: string) {
  const card = cardStyle(`4px solid ${BLUE}`, "16px", "28px 30px 12px");
  return page(column(
    `<tr><td align="center" style="padding:0 0 18px">${logo("logo", 132)}</td></tr>` +
    `<tr><td style="${card}">${bodyHtml(text)}</td></tr>` +
    footer(),
  ));
}

/** The complete HTML of an email */
export function emailHtml(
  text: string,
  opts: { layout?: Layout; header?: Header | null; unsubscribeUrl?: string; supabaseUrl?: string } = {},
): string {
  if (opts.supabaseUrl) supabaseUrl = opts.supabaseUrl;
  if (opts.layout === "reply") return replyHtml(text);
  if (opts.layout === "newsletter") return newsletterHtml(text, opts.header ?? {}, opts.unsubscribeUrl);
  return personalHtml(text);
}
