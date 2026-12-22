// Frame of the network site: top bar, login guard. Network logins and team
// members get in; everyone else is sent to /network/login. Nothing here
// points to the team area: that part stays out of sight for members.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { areaHref } from "../../lib/areas";
import { allowDemoFor, demoAvailable, isDemo, setDemo } from "../../lib/demoMode";
import { currentMember, memberLogout, type Member } from "../../lib/members";
import { IconLogout } from "../ui/Icons";
import { Avatar, ConfirmHost, Toaster } from "../ui/Ui";

type Page = "directory" | "board" | "me";

export function MembersShell({ active, children }: {
  active: Page; children: (me: Member, reload: () => void) => ComponentChildren;
}) {
  const [me, setMe] = useState<Member | null>(null);
  const load = async () => {
    const member = await currentMember();
    if (!member) {
      const here = encodeURIComponent(location.pathname + location.search);
      window.location.replace(`${areaHref("network", "/login")}?next=${here}`);
      return;
    }
    allowDemoFor(member.isTeam);
    setMe(member);
  };
  useEffect(() => { load(); }, []);
  if (!me) return <div class="loading" role="status" aria-label="Loading"><span /></div>;

  return (
    <div class="members">
      <TopBar me={me} active={active} />
      <main class="members__main">
        {isDemo() && (
          <div class="demo-banner" role="status" style="margin-bottom:20px">
            <strong>Demo data is on:</strong> made-up members, alumni and posts are shown in addition to the real ones,
            only in this browser.
            <button class="btn btn--secondary btn--sm" onClick={() => setDemo(false)}>Show real data only</button>
          </div>
        )}
        {children(me, load)}
      </main>
      <Toaster />
      <ConfirmHost />
    </div>
  );
}

function TopBar({ me, active }: { me: Member; active: Page }) {
  /** Marks the link of the page that is open */
  const current = (page: Page) => (active === page ? "page" as const : undefined);
  const logOut = async () => {
    await memberLogout();
    window.location.href = areaHref("network", "/login");
  };
  return (
    <header class="members__bar">
      <a class="members__brand" href={areaHref("network")}><img src="/logo.png" alt="OneAIM" /><span>Network</span></a>
      <nav class="members__nav" aria-label="Network">
        <a href={areaHref("network")} class={active === "directory" ? "is-active" : ""}
          aria-current={current("directory")}>Members</a>
        <a href={areaHref("network", "/board")} class={active === "board" ? "is-active" : ""}
          aria-current={current("board")}>Board</a>
      </nav>
      <span class="spacer" />
      {demoAvailable() && me.isTeam && (
        <label class="demo-switch members__demo" title="Adds made-up members and posts, only in this browser">
          <input type="checkbox" role="switch" checked={isDemo()} onChange={e => setDemo(e.currentTarget.checked)} />
          <span class="demo-switch__track" aria-hidden="true"><span /></span>
          <span>Demo<span class="members__demo-long"> data</span></span>
        </label>
      )}
      <a href={areaHref("network", "/me")} class={`members__me ${active === "me" ? "is-active" : ""}`} title="My profile"
        aria-current={current("me")}>
        <Avatar name={me.name} src={me.photo} /><span>{me.name.split(" ")[0]}</span>
      </a>
      <button class="icon-btn" title="Log out" aria-label="Log out" onClick={logOut}><IconLogout /></button>
    </header>
  );
}
