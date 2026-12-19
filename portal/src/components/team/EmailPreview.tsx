import { useState } from "preact/hooks";
import { emailHtml, type Header } from "../../../../supabase/functions/_shared/email-html";
import { sendTestEmail } from "../../lib/store";
import { act } from "../ui/Ui";

const SUPABASE_URL = import.meta.env.PUBLIC_SUPABASE_URL as string;

/**
 * An email as the recipient sees it: the same design the sender function uses
 * (supabase/functions/_shared/email-html.ts). Optional arrows to step through
 * recipients, and "Send a test to me" (goes only to your own address).
 */
export function EmailPreview({ subject, body, layout = "personal", header, location, from, to, who, nav }: {
  subject: string; body: string;
  /** Shown above the subject */
  from?: string; to?: string;
  layout?: "personal" | "newsletter"; header?: Header;
  /** Fills {location} in the sender name of the test email */
  location?: string;
  /** "Preview for Anna Müller" */
  who?: string;
  nav?: { index: number; count: number; go: (i: number) => void };
}) {
  const [height, setHeight] = useState(420);
  const [busy, setBusy] = useState(false);
  // Links open in a new tab instead of inside the preview
  const html = emailHtml(body, { layout, header, unsubscribeUrl: layout === "newsletter" ? "#" : undefined, supabaseUrl: SUPABASE_URL })
    .replace("<head>", `<head><base target="_blank">`);

  return (
    <div class="stack-s">
      <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
        <span class="overline">{who ? `Preview for ${who}` : "Preview"}</span>
        <span class="row" style="gap:6px">
          {nav && nav.count > 1 && <>
            <button class="btn btn--ghost btn--sm" aria-label="Previous recipient" disabled={nav.index === 0} onClick={() => nav.go(nav.index - 1)}>←</button>
            <span class="muted small">{nav.index + 1} of {nav.count}</span>
            <button class="btn btn--ghost btn--sm" aria-label="Next recipient" disabled={nav.index >= nav.count - 1} onClick={() => nav.go(nav.index + 1)}>→</button>
          </>}
          <button class="btn btn--secondary btn--sm" disabled={busy || !body.trim()} onClick={async () => {
            setBusy(true);
            await act(() => sendTestEmail({ subject, body, layout, header, location }), r => `Test email sent to ${r.to}`);
            setBusy(false);
          }}>{busy ? "Sending…" : "Send a test to me"}</button>
        </span>
      </div>
      <div class="mail">
        <div class="mail__head">
          {from && <span><span class="muted">From:</span> {from}</span>}
          {to && <span><span class="muted">To:</span> {to}</span>}
          <span><span class="muted">Subject:</span> <strong>{subject}</strong></span>
        </div>
        <iframe title="Email preview" srcDoc={html} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          style={`display:block;width:100%;border:0;height:${height}px`}
          onLoad={e => { const d = e.currentTarget.contentDocument; if (d?.body) setHeight(Math.ceil(d.body.getBoundingClientRect().height) + 2); }} />
      </div>
    </div>
  );
}
