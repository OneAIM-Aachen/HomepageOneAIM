// Page frame of the apply site and the simple screens every page needs. FirstScreen is
// also drawn while the site is built, so nothing here may import the database client.
import type { ComponentChildren } from "preact";
import { areaHref } from "../../lib/areas";

/** `preview`: in the team's preview the links lead nowhere, so clicking around stays in the portal */
export function Frame({ children, preview, label = "Apply" }: {
  children: ComponentChildren; preview?: boolean; label?: string;
}) {
  const link = (address: string) => (preview ? undefined : address);
  return (
    <>
      <header class="apply-top">
        <div class="apply-top__inner">
          <a href={link(areaHref("apply"))}><img src="/logo.png" alt="OneAIM" /></a>
          <span>{label}</span>
          <span class="spacer" style="background:none" />
          <a class="small" href={link(areaHref("site"))} style="font-weight:700">one-aim.org →</a>
        </div>
      </header>
      <main class="apply-wrap">{children}</main>
    </>
  );
}

export const Loading = () => (
  <div class="loading" style="min-height:40vh" role="status" aria-label="Loading"><span /></div>
);

/** What every page starts with. In the HTML of the page files, for the time before the scripts have loaded. */
export const FirstScreen = () => <Frame><Loading /></Frame>;

/** Link from an email that doesn't work (any more): a short note and the way back to the website */
export function InvalidLink({ children }: { children: ComponentChildren }) {
  return (
    <Frame>
      <div class="empty stack" style="align-items:center;gap:14px">
        <span>{children}</span>
        <a class="btn btn--secondary" href={areaHref("site")}>To the website</a>
      </div>
    </Frame>
  );
}

/** One message in the middle of the page. `done` shows the check mark. */
export function MessageCard({ done, title, text, error, actions }: {
  done?: boolean; title: string; text: ComponentChildren; error?: string; actions: ComponentChildren;
}) {
  return (
    <div class="apply-narrow card stack" style="align-items:center;text-align:center;padding:48px 28px;gap:14px">
      {done && <div class="success-icon">✓</div>}
      <h1>{title}</h1>
      <p class="muted" style="max-width:480px">{text}</p>
      {error && <p class="small" style="color:var(--p-red)" role="alert">{error}</p>}
      {actions}
    </div>
  );
}
