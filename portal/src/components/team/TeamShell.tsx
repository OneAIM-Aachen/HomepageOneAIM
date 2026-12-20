// Team area frame: redirects to the login when nobody is signed in,
// renders the sidebar and passes the city account to the page.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { DateInput } from "../ui/DateInput";
import type { Account } from "../../lib/types";
import { clearSnapshot, currentAccount, fixEmailLinkBase, loadAll, logout, restoreSnapshot, startLive, useStore } from "../../lib/store";
import { demoAvailable, isDemo, setDemo } from "../../lib/demo";
import { fmtDate, setSimDate, simDate } from "../../lib/fields";
import { Avatar, ConfirmHost, Modal, Toaster, toast } from "../ui/Ui";
import { MemberDrawer } from "./MemberDrawer";
import { BugReport } from "./BugReport";
import {
  IconApps, IconBlueprint, IconChart, IconEuro, IconExternal, IconHome, IconLogout, IconMail, IconMenu, IconGlobe, IconBoard, IconBook, IconCrm, IconSettings, IconTeam,
} from "../ui/Icons";
import { areaHref } from "../../lib/areas";
import { conversationKey, isNotificationSender } from "../../lib/mail";

export type NavKey = "overview" | "applications" | "blueprints" | "crm" | "board" | "website" | "insights" | "outbox" | "finance" | "knowledge" | "team" | "settings";

const NAV: { key: NavKey; label: string; href: string; Icon: typeof IconHome }[] = [
  { key: "overview", label: "Overview", href: "/", Icon: IconHome },
  { key: "applications", label: "Applications", href: "/applications", Icon: IconApps },
  { key: "blueprints", label: "Blueprints", href: "/blueprints", Icon: IconBlueprint },
  { key: "crm", label: "CRM", href: "/crm", Icon: IconCrm },
  { key: "board", label: "Board", href: "/board", Icon: IconBoard },
  { key: "website", label: "Website", href: "/website", Icon: IconGlobe },
  { key: "insights", label: "Insights", href: "/insights", Icon: IconChart },
  { key: "outbox", label: "Emails", href: "/outbox", Icon: IconMail },
  { key: "finance", label: "Finance", href: "/finance", Icon: IconEuro },
  { key: "knowledge", label: "Knowledge share", href: "/knowledge", Icon: IconBook },
];
const NAV2: typeof NAV = [
  { key: "team", label: "Team overview", href: "/team", Icon: IconTeam },
  { key: "settings", label: "Settings", href: "/settings", Icon: IconSettings },
];

export function TeamShell({ active, children }: { active: NavKey; children: (acc: Account) => ComponentChildren }) {
  const [acc, setAcc] = useState<Account | null | undefined>(undefined);
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== "undefined" && !navigator.onLine);
  useEffect(() => {
    const down = () => setOffline(true);
    // Back online: reload, so nothing missed in between is lost
    const up = () => { setOffline(false); loadAll().catch(() => undefined); };
    window.addEventListener("offline", down);
    window.addEventListener("online", up);
    return () => { window.removeEventListener("offline", down); window.removeEventListener("online", up); };
  }, []);
  const newCount = useStore(s => s.submissions.filter(x => x.status === "new").length);
  // Unread conversations (one per address, notifications left out), the same count as the "Unread" filter under Emails
  const unreadMail = useStore(s => new Set(s.inbox.filter(m => !m.readAt && (m.personId || !isNotificationSender(m.fromEmail)))
    .map(m => conversationKey(m.fromEmail ?? s.people.find(p => p.id === m.personId)?.email ?? ""))).size);
  const pendingPosts = useStore(s => s.posts.filter(p => p.status === "pending").length);
  const me = useStore(s => s.team.find(m => m.id === acc?.memberId));

  useEffect(() => {
    (async () => {
      const a = await currentAccount();
      if (!a) {
        clearSnapshot();
        window.location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
        return;
      }
      // The data the previous page loaded shows at once; the fresh data follows in the background
      if (restoreSnapshot(a.id)) {
        setAcc(a);
        startLive();
        loadAll().catch(() => toast("Could not refresh the data. Please reload the page."));
        return;
      }
      try {
        await loadAll();
        setAcc(a);
        startLive();   // see changes by others without reloading the page
        // Email links still on localhost while running on the real site? Fix once.
        fixEmailLinkBase().then(url => { if (url) toast(`Email links now point to ${url}`); }).catch(() => undefined);
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  if (loadError) {
    return (
      <div class="empty" style="margin:48px auto;max-width:520px">
        <strong>Could not load data from Supabase.</strong><br />{loadError}<br /><br />
        <button class="btn btn--secondary" onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
  if (!acc) return <div class="loading" role="status" aria-label="Loading"><span /></div>;

  const item = (n: (typeof NAV)[number]) => (
    <a href={n.href} class={`nav__item ${active === n.key ? "is-active" : ""}`} aria-current={active === n.key ? "page" : undefined}>
      <n.Icon />{n.label}
      {n.key === "applications" && newCount > 0 && <span class="nav__badge" title="Applicants waiting for screening">{newCount}</span>}
      {n.key === "board" && pendingPosts > 0 && <span class="nav__badge" title="Posts waiting for approval">{pendingPosts}</span>}
      {n.key === "outbox" && unreadMail > 0 && <span class="nav__badge" title="Unread conversations">{unreadMail}</span>}
      {n.key === "finance" && <span class="nav__beta" title="Not fully tested yet">Beta</span>}
      {n.key === "knowledge" && <span class="nav__beta" title="Coming soon">Soon</span>}
    </a>
  );

  return (
    <div class="shell">
      <div class="mobile-bar">
        <button class="icon-btn" onClick={() => setOpen(true)} aria-label="Open menu"><IconMenu /></button>
        <img src="/logo.png" alt="OneAIM" />
      </div>
      {open && <div class="overlay" style="z-index:45" onClick={() => setOpen(false)} />}
      <aside class={`sidebar ${open ? "is-open" : ""}`}>
        <a class="sidebar__brand" href="/"><img src="/logo.png" alt="OneAIM" /><span>Team</span></a>
        <nav class="nav" aria-label="Team navigation">
          {NAV.map(item)}
          <div class="nav__section">Team</div>
          {NAV2.map(item)}
          <a class="nav__item" href={areaHref("apply")} target="_blank" rel="noopener"><IconExternal />Applicant site</a>
          <a class="nav__item" href={areaHref("network")} target="_blank" rel="noopener"><IconExternal />Network site</a>
        </nav>
        {demoAvailable() && (
          <SimDateControl />
        )}
        {demoAvailable() && (
          <label class="demo-switch" title="Adds made-up applications from all cities, programs and rounds, only in this browser">
            <input type="checkbox" role="switch" checked={isDemo()} onChange={e => setDemo(e.currentTarget.checked)} />
            <span class="demo-switch__track" aria-hidden="true"><span /></span>
            <span>Demo data</span>
          </label>
        )}
        <div class="sidebar__foot">
          <button class="sidebar__me" title="Edit my profile" onClick={() => { setOpen(false); setProfileOpen(true); }}>
            <Avatar name={acc.name} src={me?.photo} />
            <div style="flex:1;min-width:0">
              <strong>{acc.legacy ? acc.city : acc.name}</strong>
              <span class="muted small">{acc.legacy ? "Shared city login" : "My profile"}</span>
            </div>
          </button>
          <button class="icon-btn" title="Log out" aria-label="Log out"
            onClick={async () => { await logout(); window.location.href = "/login"; }}><IconLogout /></button>
        </div>
      </aside>
      <main class="main">
        {offline && (
          <div class="demo-banner" role="alert" style="background:var(--p-red-tint);border-color:#F2B8C0;color:var(--p-red)">
            <strong>You're offline.</strong> Changes can't be saved right now. The page updates by itself when the connection is back.
          </div>
        )}
        {simDate() && (
          <div class="demo-banner" role="status" style="background:#EDF2FF;border-color:#C9D8FF;color:var(--color-brand-blue-dark)">
            <strong>Simulated date: {fmtDate(simDate()!)}.</strong> The portal behaves as if it were this day (process status, interviews, to-dos), only in this browser. Your data doesn't change.
            <button class="btn btn--secondary btn--sm" onClick={() => setSimDate(null)}>Back to today</button>
          </div>
        )}
        {isDemo() && (
          <div class="demo-banner" role="status">
            <strong>Demo data is on:</strong> made-up applications from all cities, programs and rounds are shown in addition to the real ones, only in this browser. Nothing is saved.
            <button class="btn btn--secondary btn--sm" onClick={() => setDemo(false)}>Show real data only</button>
          </div>
        )}
        {children(acc)}
      </main>
      {profileOpen && me && <MemberDrawer member={me} acc={acc} onClose={() => setProfileOpen(false)} />}
      {profileOpen && !me && (
        <Modal title="No personal profile" onClose={() => setProfileOpen(false)}>
          <p>{acc.legacy
            ? `You're signed in with the shared ${acc.city} login, which has no personal profile. Invite yourself with your own email, then sign in with that account to edit your profile.`
            : "Your team profile couldn't be found. Please reload the page."}</p>
          <div class="row" style="justify-content:flex-end">
            <button class="btn btn--ghost" onClick={() => setProfileOpen(false)}>Close</button>
            {acc.legacy && <a class="btn btn--primary" href="/team?invite=1">Invite myself</a>}
          </div>
        </Modal>
      )}
      <BugReport />
      <Toaster />
      <ConfirmHost />
    </div>
  );
}

export function PageHead({ overline, title, sub, crumbs, actions }: {
  overline?: string; title: string; sub?: string; crumbs?: { label: string; href?: string }[]; actions?: ComponentChildren;
}) {
  return (
    <header class="page-head">
      <div class="page-head__title">
        {crumbs && (
          <nav class="crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <>
                {i > 0 && <span aria-hidden="true">/</span>}
                {c.href ? <a href={c.href}>{c.label}</a> : <span>{c.label}</span>}
              </>
            ))}
          </nav>
        )}
        {overline && <p class="overline">{overline}</p>}
        <h1>{title}</h1>
        {sub && <p class="page-head__sub">{sub}</p>}
      </div>
      {actions && <div class="row">{actions}</div>}
    </header>
  );
}

/** Test only: pick a day, then "Set" (or Enter) – nothing reloads while typing */
function SimDateControl() {
  const [value, setValue] = useState(simDate() ?? "");
  const valid = /^(20[2-9]\d|2100)-\d{2}-\d{2}$/.test(value);
  const apply = () => { if (valid && value !== simDate()) setSimDate(value); };
  return (
    <form class="sim-date" title="Test only: the portal behaves as if it were this day (in this browser)"
      onSubmit={e => { e.preventDefault(); apply(); }}>
      <span class="sim-date__head">
        <span>Simulated date</span>
        {value && value === simDate()
          ? <button type="button" class="link-btn" onClick={() => setSimDate(null)}>Back to today</button>
          : <button class="link-btn" disabled={!valid}>Set</button>}
      </span>
      <DateInput small label="Simulated date" value={value} onChange={setValue} />
    </form>
  );
}
