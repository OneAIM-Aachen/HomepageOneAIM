// Bug reports from the team area → GitHub issue.
//
// Only signed-in team members. The screenshot (optional, JPEG/PNG, compressed in the
// browser) is stored as a file on the branch `bug-screenshots` of the repository and
// shown in the issue. The repository is public: the dialog tells people not to show
// personal data. At most 10 reports per person and hour (table bug_reports).
//
// Secrets (set them yourself, never in the code):
//   BUG_REPORT_GITHUB_TOKEN  fine-grained token for the repository with
//                            "Issues: Read and write" and "Contents: Read and write"
//   BUG_REPORT_REPO          optional, default OneAIM-Aachen/HomepageOneAIM
import { createClient } from "jsr:@supabase/supabase-js@2";
import { callerClient } from "../_shared/access.ts";
import { cors, errText, json } from "../_shared/http.ts";

const BRANCH = "bug-screenshots";
const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";   // git's empty tree, exists in every repository
const MAX_IMAGE = 3 * 1024 * 1024;
const PER_HOUR = 10;

/** Free text for the issue: kept short, and an invisible character after each @, so nobody is notified */
const clean = (s: unknown, max: number) =>
  String(s ?? "").replace(/\r/g, "").slice(0, max).replace(/@/g, "@\u200b").trim();

/** Calls of the GitHub API for one repository */
function githubClient(repo: string, token: string) {
  return async (method: "GET" | "POST" | "PUT", path: string, content?: unknown) => {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "oneaim-bug-report",
        "Content-Type": "application/json",
      },
      body: content ? JSON.stringify(content) : undefined,
    });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
  };
}
type GitHub = ReturnType<typeof githubClient>;

/** Creates the branch for the screenshots if it doesn't exist yet: empty, without any website code */
async function ensureBranch(github: GitHub) {
  const branch = await github("GET", `/git/ref/heads/${BRANCH}`);
  if (branch.ok) return;
  if (branch.status !== 404) throw new Error(`GitHub branch ${branch.status}`);

  const commit = await github("POST", "/git/commits", {
    message: "Screenshots for bug reports", tree: EMPTY_TREE, parents: [],
  });
  if (!commit.ok) throw new Error(`GitHub branch ${commit.status}`);
  const ref = await github("POST", "/git/refs", { ref: `refs/heads/${BRANCH}`, sha: commit.body.sha });
  if (!ref.ok) throw new Error(`GitHub branch ${ref.status}`);
}

/** Saves the screenshot as a file on that branch; returns its path */
async function saveScreenshot(github: GitHub, base64: string, extension: string): Promise<string> {
  await ensureBranch(github);
  const day = new Date().toISOString().slice(0, 10);
  const path = `screenshots/${day}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
  const saved = await github("PUT", `/contents/${path}`, {
    message: `Screenshot ${path}`, content: base64, branch: BRANCH,
  });
  if (!saved.ok) throw new Error(`GitHub screenshot ${saved.status}`);
  return path;
}

/** For reports from older clients without a title: the first line of the description */
function titleFrom(description: string): string {
  const firstLine = description.split("\n").find(l => l.trim())!.trim();
  return firstLine.length > 80 ? firstLine.slice(0, 77) + "…" : firstLine;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const token = (Deno.env.get("BUG_REPORT_GITHUB_TOKEN") ?? "").trim();
  const repo = (Deno.env.get("BUG_REPORT_REPO") ?? "OneAIM-Aachen/HomepageOneAIM").trim();
  if (!token) return json({ error: "not_configured" }, 503);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { caller } = callerClient(req);
  const github = githubClient(repo, token);

  try {
    // ── Who reports
    const { data: isTeam } = await caller.rpc("is_team");
    if (isTeam !== true) return json({ error: "not_allowed" }, 403);
    const { data: memberId } = await caller.rpc("my_member_id");
    const { data: member } = memberId
      ? await db.from("team_members").select("name, location_id").eq("id", memberId).maybeSingle()
      : { data: null };
    const { data: { user } } = await caller.auth.getUser();
    const reporterKey = memberId ?? user?.id ?? "unknown";

    // ── What they wrote
    const input = await req.json().catch(() => ({}));
    const description = clean(input.description, 5000);
    if (description.length < 5) return json({ error: "missing_field:description" }, 400);
    const title = clean(input.title, 100).replace(/\s+/g, " ") || titleFrom(description);
    const page = clean(input.page, 300).replace(/^https?:\/\/[^/]+/, "") || "/";
    const browser = clean(input.browser, 200) || "unknown";

    const anHourAgo = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("bug_reports").select("id", { count: "exact", head: true })
      .eq("reporter", reporterKey).gte("created_at", anHourAgo);
    if ((count ?? 0) >= PER_HOUR) return json({ error: "too_many" }, 429);

    // ── Screenshot
    let screenshotLines: string[] = [];
    const image = String(input.image ?? "");
    if (image) {
      const parts = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(image);
      if (!parts) return json({ error: "invalid_file" }, 400);
      const [, type, base64] = parts;
      const bytes = Math.floor(base64.length * 3 / 4);
      if (bytes > MAX_IMAGE) return json({ error: "file_too_large" }, 400);
      const path = await saveScreenshot(github, base64, type === "png" ? "png" : "jpg");
      const url = `https://raw.githubusercontent.com/${repo}/${BRANCH}/${path}`;
      screenshotLines = ["", "### Screenshot", `![Screenshot](${url})`];
    }

    // ── Issue
    const { data: city } = member
      ? await db.from("locations").select("name").eq("id", member.location_id).maybeSingle()
      : { data: null };
    const who = member ? `${member.name.split(" ")[0]} (${city?.name ?? member.location_id})` : "Team member";
    const time = new Date().toISOString().slice(0, 16).replace("T", " ");
    const body = [
      `**Page:** \`${page}\`  `,
      `**Reported by:** ${who}, ${time} UTC  `,
      `**Browser:** ${browser}`,
      "",
      "### What happened",
      description,
      ...screenshotLines,
      "",
      "<sub>Sent from the bug report button in the team area.</sub>",
    ].join("\n");
    const issue = await github("POST", "/issues", { title, body, labels: ["bug"] });
    if (!issue.ok) throw new Error(`GitHub issue ${issue.status}`);

    await db.from("bug_reports").insert({ reporter: reporterKey, page, issue_url: issue.body.html_url });
    return json({ ok: true, url: issue.body.html_url, number: issue.body.number });
  } catch (e) {
    console.error(e);
    return json({ error: "github_failed", detail: errText(e, 200) }, 502);
  }
});
