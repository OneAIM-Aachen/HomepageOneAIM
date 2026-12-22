// Team portal: knowledge share (guides, shared drives, …). Not built yet.
import { TeamShell, PageHead } from "./TeamShell";

export default function KnowledgePage() {
  return (
    <TeamShell active="knowledge">
      {() => (
        <div class="stack">
          <PageHead overline="Knowledge share" title="Guides and shared drives" />
          <div class="empty">
            <strong>Coming soon.</strong><br />
            Guides on how to do things at OneAIM and links to the shared drives will be collected here.
          </div>
        </div>
      )}
    </TeamShell>
  );
}
