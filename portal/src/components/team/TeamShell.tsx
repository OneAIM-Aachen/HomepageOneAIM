// Team area frame: redirects to the login when nobody is signed in, loads the
// data, renders the sidebar and passes the signed-in member to the page.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { DateInput } from "../ui/DateInput";
import type { Account, State, TeamMember } from "../../lib/types";
import {
  clearSnapshot, currentAccount, fixEmailLinkBase, loadAll, logout, restoreSnapshot, startLive, useStore,
} from "../../lib/store";
import { demoAvailable, isDemo, setDemo } from "../../lib/demoMode";
import { fmtDate, setSimDate, simDate } from "../../lib/fields";
import { Avatar, ConfirmHost, Modal, Toaster, toast } from "../ui/Ui";
import { BugReport } from "./BugReport";
import {
  IconApps, IconBlueprint, IconBoard, IconBook, IconChart, IconCrm, IconEuro, IconExternal, IconGlobe, IconHome, IconLogout,
  IconMail, IconMenu, IconSettings, IconTeam,
} from "../ui/Icons";
import { areaHref } from "../../lib/areas";
import { conversationKey, isNotificationSender } from "../../lib/mail";
import { friendlyError } from "../../lib/supabase";

export type NavKey =
  | "overview" | "applications" | "blueprints" | "crm" | "board" | "website" | "insights" | "outbox" | "finance" | "knowledge"
  | "team" | "settings";
interface NavItem { key: NavKey; label: string; href: string; Icon: typeof IconHome }

const NAV: NavItem[] = [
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
const NAV_TEAM: NavItem[] = [
  { key: "team", label: "Team overview", href: "/team", Icon: IconTeam },
  { key: "settings", label: "Settings", href: "/settings", Icon: IconSettings },
];

// ── Data ─────────────────────────────────────────────────────────────────

/** The signed-in member once the data is there; without a login the page changes to the login. */
function useTeamData(): { acc: Account | null; error: string } {
  const [acc, setAcc] = useState<Account | null>(null);
  const [error, setError] = useState("");

  const start = async () => {
    const account = await currentAccount();
    if (!account) {
      clearSnapshot();
      window.location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    // The data the previous page loaded shows at once; the fresh data follows in the background
    if (restoreSnapshot(account.id)) {
      setAcc(account);
      startLive();
      loadAll().catch(() => toast("Could not refresh the data. Please reload the page."));
      return;
    }
    try {
      await loadAll();
    } catch (e) {
      setError(friendlyError(e));
      return;
    }
    setAcc(account);
    startLive();   // see changes by others without reloading the page
    // Email links still on localhost while running on the real site? Fix once.
    fixEmailLinkBase().then(url => { if (url) toast(`Email links now point to ${url}`); }).catch(() => undefined);
  };
  useEffect(() => { start(); }, []);

  return { acc, error };
}

function useOffline(): boolean {
  const [offline, setOffline] = useState(typeof navigator !== "undefined" && !navigator.onLine);
  useEffect(() => {
    const down = () => setOffline(true);
    const up = () => {
      setOffline(false);
      loadAll().catch(() => undefined);   // so nothing missed in between is lost
    };
    window.addEventListener("offline", down);
    window.addEventListener("online", up);
    return () => {
      window.removeEventListener("offline", down);
      window.removeEventListener("online", up);
    };
  }, []);
  return offline;
}

/** Unread conversations (one per address, notifications left out), the same count as the "Unread" filter under Emails */
function countUnread(s: State): number {
  const unread = s.inbox.filter(m => !m.readAt && (m.personId || !isNotificationSender(m.fromEmail)));
  const emailOf = (personId?: string) => s.people.find(p => p.id === personId)?.email ?? "";
  return new Set(unread.map(m => conversationKey(m.fromEmail ?? emailOf(m.personId)))).size;
}

// ── Frame ────────────────────────────────────────────────────────────────

export function TeamShell({ active, children }: { active: NavKey; children: (acc: Account) => ComponentChildren }) {
  const { acc, error } = useTeamData();
  const offline = useOffline();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  if (error) {
    return (
      <div class="empty" style="margin:48px auto;max-width:520px">
        <strong>Could not load data from Supabase.</strong><br />{error}<br /><br />
        <button class="btn btn--secondary" onClick={() => location.reload()}>Try again</button>
      </div>
    );
  }
  if (!acc) return <div class="loading" role="status" aria-label="Loading"><span /></div>;

  const openMenu = () => {
    setMenuOpen(true);
    preloadProfile();
  };
  const openProfile = () => {
    setMenuOpen(false);
    setProfileOpen(true);
  };
  return (
    <div class="shell">
      <div class="mobile-bar">
        <button class="icon-btn" onClick={openMenu} aria-label="Open menu"><IconMenu /></button>
        <img src="/logo.png" alt="OneAIM" />
      </div>
      {menuOpen && <div class="overlay" style="z-index:45" onClick={() => setMenuOpen(false)} />}
      <Sidebar active={active} acc={acc} open={menuOpen} onProfile={openProfile} />
      <main class="main">
        <Banners offline={offline} />
        {children(acc)}
      </main>
      {profileOpen && <MyProfile acc={acc} onClose={() => setProfileOpen(false)} />}
      <BugReport />
      <Toaster />
      <ConfirmHost />
    </div>
  );
}

function Sidebar({ active, acc, open, onProfile }: {
  active: NavKey; acc: Account; open: boolean; onProfile: () => void;
}) {
  const toScreen = useStore(s => s.submissions.filter(x => x.status === "new").length);
  const pendingPosts = useStore(s => s.posts.filter(p => p.status === "pending").length);
  const unread = useStore(countUnread);
  const me = useMe(acc);
  const badges: Partial<Record<NavKey, { count: number; title: string }>> = {
    applications: { count: toScreen, title: "Applicants waiting for screening" },
    board: { count: pendingPosts, title: "Posts waiting for approval" },
    outbox: { count: unread, title: "Unread conversations" },
  };

  const item = ({ key, label, href, Icon }: NavItem) => {
    const badge = badges[key];
    const isActive = active === key;
    return (
      <a href={href} class={`nav__item ${isActive ? "is-active" : ""}`} aria-current={isActive ? "page" : undefined}>
        <Icon />{label}
        {!!badge?.count && <span class="nav__badge" title={badge.title}>{badge.count}</span>}
        {key === "finance" && <span class="nav__beta" title="Not fully tested yet">Beta</span>}
        {key === "knowledge" && <span class="nav__beta" title="Coming soon">Soon</span>}
      </a>
    );
  };

  const signOut = async () => {
    await logout();
    window.location.href = "/login";
  };
  return (
    <aside class={`sidebar ${open ? "is-open" : ""}`}>
      <a class="sidebar__brand" href="/"><img src="/logo.png" alt="OneAIM" /><span>Team</span></a>
      <nav class="nav" aria-label="Team navigation">
        {NAV.map(item)}
        <div class="nav__section">Team</div>
        {NAV_TEAM.map(item)}
        <a class="nav__item" href={areaHref("apply")} target="_blank" rel="noopener"><IconExternal />Applicant site</a>
        <a class="nav__item" href={areaHref("network")} target="_blank" rel="noopener"><IconExternal />Network site</a>
      </nav>
      {demoAvailable() && <SimDateControl />}
      {demoAvailable() && (
        <label class="demo-switch" title="Adds made-up applications from all cities, programs and rounds, only in this browser">
          <input type="checkbox" role="switch" checked={isDemo()} onChange={e => setDemo(e.currentTarget.checked)} />
          <span class="demo-switch__track" aria-hidden="true"><span /></span>
          <span>Demo data</span>
        </label>
      )}
      <div class="sidebar__foot">
        <button class="sidebar__me" title="Edit my profile" onClick={onProfile}
          onPointerEnter={preloadProfile} onFocus={preloadProfile} onTouchStart={preloadProfile}>
          <Avatar name={acc.name} src={me?.photo} />
          <div style="flex:1;min-width:0">
            <strong>{acc.legacy ? acc.city : acc.name}</strong>
            <span class="muted small">{acc.legacy ? "Shared city login" : "My profile"}</span>
          </div>
        </button>
        <button class="icon-btn" title="Log out" aria-label="Log out" onClick={signOut}><IconLogout /></button>
      </div>
    </aside>
  );
}

/** What is unusual right now: no connection, a simulated date, made-up data */
function Banners({ offline }: { offline: boolean }) {
  const simulated = simDate();
  return (
    <>
      {offline && (
        <div class="demo-banner" role="alert" style="background:var(--p-red-tint);border-color:#F2B8C0;color:var(--p-red)">
          <strong>You're offline.</strong> Changes can't be saved right now. The page updates by itself when the connection is
          back.
        </div>
      )}
      {simulated && (
        <div class="demo-banner" role="status" style="background:var(--color-bg-tint);border-color:#C9D8FF;color:var(--color-brand-blue-dark)">
          <strong>Simulated date: {fmtDate(simulated)}.</strong> The portal behaves as if it were this day (process status,
          interviews, to-dos), only in this browser. Your data doesn't change.
          <button class="btn btn--secondary btn--sm" onClick={() => setSimDate(null)}>Back to today</button>
        </div>
      )}
      {isDemo() && (
        <div class="demo-banner" role="status">
          <strong>Demo data is on:</strong> made-up applications from all cities, programs and rounds are shown in addition to
          the real ones, only in this browser. Nothing is saved.
          <button class="btn btn--secondary btn--sm" onClick={() => setDemo(false)}>Show real data only</button>
        </div>
      )}
    </>
  );
}

// ── My profile ───────────────────────────────────────────────────────────

const useMe = (acc: Account): TeamMember | undefined => useStore(s => s.team.find(m => m.id === acc.memberId));

// The profile window brings a lot of code (phone numbers, lists) that no other
// page needs, so it's loaded when someone is about to open it.
const loadProfileDrawer = () => import("./MemberDrawer").then(m => m.MemberDrawer);
const preloadProfile = () => { loadProfileDrawer().catch(() => undefined); };
type ProfileDrawer = Awaited<ReturnType<typeof loadProfileDrawer>>;

function MyProfile({ acc, onClose }: { acc: Account; onClose: () => void }) {
  const me = useMe(acc);
  const hasProfile = !!me;
  const [Drawer, setDrawer] = useState<ProfileDrawer | null>(null);
  useEffect(() => {
    if (!hasProfile) return;
    loadProfileDrawer().then(drawer => setDrawer(() => drawer)).catch(() => {
      toast("Your profile could not be opened. Please reload the page and try again.");
      onClose();
    });
  }, [hasProfile]);
  if (me) return Drawer && <Drawer member={me} acc={acc} onClose={onClose} />;
  return (
    <Modal title="No personal profile" onClose={onClose}>
      <p>{acc.legacy
        ? `You're signed in with the shared ${acc.city} login, which has no personal profile. `
          + "Invite yourself with your own email, then sign in with that account to edit your profile."
        : "Your team profile couldn't be found. Please reload the page."}</p>
      <div class="row" style="justify-content:flex-end">
        <button class="btn btn--ghost" onClick={onClose}>Close</button>
        {acc.legacy && <a class="btn btn--primary" href="/team?invite=1">Invite myself</a>}
      </div>
    </Modal>
  );
}

// ── Page parts ───────────────────────────────────────────────────────────

/** Top of a page. `crumbs`: the way here, e.g. Applications / AIM Connect Munich */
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
  const apply = (e: Event) => {
    e.preventDefault();
    if (valid && value !== simDate()) setSimDate(value);
  };
  return (
    <form class="sim-date" title="Test only: the portal behaves as if it were this day (in this browser)"
      onSubmit={apply}>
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
