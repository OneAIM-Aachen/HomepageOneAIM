// Team portal: content of the main website. Write and edit news, publications,
// events and partners; published entries show on one-aim.org by themselves.
// The forms are in website/.
import { useEffect, useState } from "preact/hooks";
import { TeamShell, PageHead } from "./TeamShell";
import { BatchView } from "./BatchPartners";
import { act } from "../ui/Ui";
import { IconPlus } from "../ui/Icons";
import { areaHref } from "../../lib/areas";
import { fmtDate } from "../../lib/fields";
import { imageStatus, imageUrl, moveImages } from "../../lib/images";
import { friendlyError } from "../../lib/supabase";
import { loadWebsite, type Table, type WebsiteData } from "../../lib/website";
import { BatchBoxes, type Batch } from "./website/BatchBoxes";
import { EventForm } from "./website/EventForm";
import { NewsForm } from "./website/NewsForm";
import { PartnerForm } from "./website/PartnerForm";
import { PublicationForm } from "./website/PublicationForm";
import { newLabel, TABS, tabOf } from "./website/tabs";

export default function WebsitePage() {
  return <TeamShell active="website">{() => <Website />}</TeamShell>;
}

/** The tables shown as a list of entries; the partners of AIM Connect batches have their own view */
type ListTable = Exclude<Table, "website_batch_partners">;
/** Without `id`: a new entry */
interface Editing { table: ListTable; id?: string }

function tableFromAddress(): Table {
  const table = `website_${new URLSearchParams(location.search).get("tab")}`;
  return TABS.find(t => t.table === table)?.table ?? "website_news";
}

function Website() {
  const [data, setData] = useState<WebsiteData | null>(null);
  const [error, setError] = useState("");
  const [table, setTable] = useState<Table>(tableFromAddress);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [search, setSearch] = useState("");
  const [batch, setBatch] = useState<Batch | null>(null);
  const reload = async () => setData(await loadWebsite());
  useEffect(() => { reload().catch(e => setError(friendlyError(e))); }, []);

  if (error) return <div class="empty"><strong>Could not load the website content.</strong><br />{error}</div>;
  if (!data) return <div class="loading" role="status" aria-label="Loading"><span /></div>;
  if (editing) {
    const close = () => {
      setEditing(null);
      window.scrollTo(0, 0);
    };
    return <EntryForm editing={editing} data={data} reload={reload} close={close} />;
  }

  const tab = tabOf(table);
  const openTab = (next: Table) => {
    setTable(next);
    setSearch("");
    setBatch(null);
    history.replaceState(null, "", `?tab=${next.replace("website_", "")}`);
  };
  /** Partners are edited in the application (Setup & dates); without an application right here */
  const openBatch = (b: Batch) => {
    const app = data.batches.find(x => x.location_id === b.city && x.semester_id === b.semester);
    if (app) window.location.href = `/application?id=${app.id}&tab=setup#partners`;
    else setBatch(b);
  };
  return (
    <div class="stack">
      <PageHead overline="Website" title="Write and edit the website"
        sub={"News, publications, events and partners on one-aim.org (the team list is edited in the team overview). The website "
          + "keeps its pages for 5 minutes, so changes show there within about 5 minutes."}
        actions={<>
          <a class="btn btn--secondary" href={areaHref("site", tab.page("").replace(/\/$/, ""))} target="_blank" rel="noopener">
            View on website
          </a>
          {table !== "website_batch_partners"
            ? (
              <button class="btn btn--primary" onClick={() => setEditing({ table })}>
                <IconPlus width={18} />{newLabel(table)}
              </button>
            )
            // Same space when there's nothing to add, so the tabs below don't move
            : (
              <button class="btn btn--primary" style="visibility:hidden" aria-hidden="true" tabIndex={-1}>
                <IconPlus width={18} />New
              </button>
            )}
        </>} />
      <MoveImages onMoved={reload} />

      <div class="tabs" role="tablist" style="margin-bottom:0">
        {TABS.map(t => (
          <button role="tab" aria-selected={t.table === table} class={`tab ${t.table === table ? "is-active" : ""}`}
            onClick={() => openTab(t.table)}>
            {t.label}<span class="count">{data[t.table].length}</span>
          </button>
        ))}
      </div>
      <p class="muted small">{tab.note}</p>
      {table !== "website_batch_partners" && (
        <EntryList data={data} table={table} search={search} onSearch={setSearch} onOpen={id => setEditing({ table, id })} />
      )}
      {table === "website_batch_partners" && !batch && <BatchBoxes data={data} onOpen={openBatch} />}
      {batch && (
        <>
          <div class="row" style="gap:12px">
            <button type="button" class="btn btn--ghost btn--sm" onClick={() => setBatch(null)}>← All applications</button>
            <h2 style="font-size:1.2rem">{batchTitle(data, batch)}</h2>
          </div>
          <BatchView data={data} batch={batch} reload={reload} />
        </>
      )}
    </div>
  );
}

function EntryForm({ editing, data, ...rest }: {
  editing: Editing; data: WebsiteData; reload: () => Promise<void>; close: () => void;
}) {
  const find = <T extends { id: string }>(rows: T[]) => rows.find(r => r.id === editing.id);
  switch (editing.table) {
    case "website_news": return <NewsForm data={data} row={find(data.website_news)} {...rest} />;
    case "website_publications": return <PublicationForm data={data} row={find(data.website_publications)} {...rest} />;
    case "website_events": return <EventForm data={data} row={find(data.website_events)} {...rest} />;
    case "website_partners": return <PartnerForm data={data} row={find(data.website_partners)} {...rest} />;
  }
}

// ── List of entries ──────────────────────────────────────────────────────

const cityName = (data: WebsiteData, id: string) => data.locations.find(l => l.id === id)?.name ?? id;
const programName = (data: WebsiteData, id: string) => data.programs.find(p => p.id === id)?.name ?? id;

function batchTitle(data: WebsiteData, { city, semester }: Batch): string {
  return `AIM Connect ${cityName(data, city)} · ${data.semesters.find(x => x.id === semester)?.label ?? semester}`;
}

/** A search field appears from this many entries on */
const SEARCH_FROM = 9;

function EntryList({ data, table, search, onSearch, onOpen }: {
  data: WebsiteData; table: ListTable; search: string; onSearch: (text: string) => void; onOpen: (id: string) => void;
}) {
  const rows = listRows(data, table)
    .filter(r => `${r.title} ${r.details.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase()));
  const thumb = `web-thumb ${table === "website_partners" ? "web-thumb--logo" : ""}`;
  return (
    <>
      {data[table].length >= SEARCH_FROM && (
        <input class="input" type="search" style="max-width:340px" placeholder="Search…" aria-label="Search" value={search}
          onInput={e => onSearch(e.currentTarget.value)} />
      )}
      {!rows.length && <div class="empty">{search ? "Nothing found." : "Nothing here yet."}</div>}
      <ul class="web-list">
        {rows.map(r => (
          <li key={r.id}>
            <button class="web-row" onClick={() => onOpen(r.id)}>
              <span class={thumb}>{r.image && <img src={imageUrl(r.image)} alt="" loading="lazy" />}</span>
              <span class="web-row__text">
                <strong>{r.title}</strong>
                <span class="muted small">{r.details.filter(Boolean).join(" · ")}</span>
              </span>
              <span class={`chip chip--dot ${r.published ? "chip--green" : "chip--gray"}`}>
                {r.published ? "Published" : "Draft"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

interface ListRow { id: string; title: string; image: string | null; published: boolean; details: string[] }

function listRows(data: WebsiteData, table: ListTable): ListRow[] {
  switch (table) {
    case "website_news":
      return data.website_news.map(({ id, title, image_url: image, published, date, cities, programs }) => ({
        id, title, image, published,
        details: [fmtDate(date), ...cities.map(c => cityName(data, c)), ...programs.map(p => programName(data, p))],
      }));
    case "website_publications":
      return data.website_publications.map(({ id, title, image_url: image, published, year, kind, authors }) => ({
        id, title, image, published,
        details: [String(year), kind ?? "", authors.join(", ")],
      }));
    case "website_events":
      return data.website_events.map(event => {
        const place = event.city && event.city !== "all" ? cityName(data, event.city) : "All cities";
        const signups = data.signups.filter(x => x.event_id === event.id).length;
        return {
          id: event.id, title: event.title, image: event.image_url, published: event.published,
          details: [
            event.date_label ?? fmtDate(event.date),
            event.online ? `${place} · online` : place,
            event.signup ? `${signups} signed up` : "",
          ],
        };
      });
    case "website_partners":
      return data.website_partners.map((partner, i) => ({
        id: partner.id, title: partner.name, image: partner.logo_url, published: partner.published,
        details: [
          `${i + 1}.`,
          partner.type === "sponsor" ? "Sponsor" : "Partner",
          partner.on_landing ? "On the landing page" : "",
        ],
      }));
  }
}

// ── One-time step ────────────────────────────────────────────────────────

/** After the Cloudflare image storage is set up; disappears when everything is moved */
function MoveImages({ onMoved }: { onMoved: () => Promise<void> }) {
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => {
    imageStatus().then(s => setLeft(s.configured ? s.elsewhere : 0)).catch(() => undefined);
  }, []);
  if (!left) return null;

  /** Moves some images per round, until nothing is left or a round didn't move any */
  const moveAll = async () => {
    for (let remaining = left; remaining > 0;) {
      const round = await moveImages();
      remaining = round.remaining;
      setLeft(remaining);
      setFailed(round.failed);
      if (!round.moved) break;
    }
    await onMoved();
  };
  const run = async () => {
    setBusy(true);
    await act(moveAll);
    setBusy(false);
  };
  return (
    <div class="card card--tint stack-s">
      <div class="row">
        <div style="flex:1;min-width:220px">
          <strong>{left} images are not on Cloudflare yet.</strong><br />
          <span class="small">Move them once; the website keeps showing them the whole time.</span>
        </div>
        <button class="btn btn--primary btn--sm" disabled={busy} onClick={run}>
          {busy ? `Moving… ${left} left` : "Move images"}
        </button>
      </div>
      {failed.map(f => <span class="small" style="color:var(--p-red)">{f}</span>)}
    </div>
  );
}
