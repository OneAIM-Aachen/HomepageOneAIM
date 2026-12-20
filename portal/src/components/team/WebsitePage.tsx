// Team portal: content of the main website. Write and edit news, publications,
// events and partners; published entries show on one-aim.org by themselves.
import { same } from "../../lib/same";
import { useEffect, useRef, useState } from "preact/hooks";
import { DateInput, useUnfinished } from "../ui/DateInput";
import type { ComponentChildren } from "preact";
import type { ProgramDate } from "../../lib/types";
import { TeamShell, PageHead } from "./TeamShell";
import { TextEditor } from "./TextEditor";
import { EmailPreview } from "./EmailPreview";
import { richText } from "../../../../src/lib/richText";
import { act, confirmDialog, Field, leaveGuarded, Modal, toast, useLeaveGuard } from "../ui/Ui";
import { IconExternal, IconPlus } from "../ui/Icons";
import { areaHref } from "../../lib/areas";
import { fmtDate, formatFee, parseFee } from "../../lib/fields";
import { IMAGE_ACCEPT, imageStatus, imageUrl, moveImages, removeOldImage, uploadImage } from "../../lib/images";
import {
  cityListCount, deleteEntry, loadWebsite, movePartner, PARTNER_CATEGORIES, previewEventConfirmation, removeSignup, saveEntry, setPublished, type PartnerCategory,
  type BatchPartnerRow, type Draft, type EventRow, type EventSignup, type NewsRow, type PartnerRow, type PublicationRow, type Table, type WebsiteData,
} from "../../lib/website";

export default function WebsitePage() {
  return <TeamShell active="website">{() => <Website />}</TeamShell>;
}

const TABS: { table: Table; label: string; one: string; note: string; page: (slug: string, city?: string) => string }[] = [
  { table: "website_news", label: "News", one: "news post", page: s => `/news/${s}`,
    note: "The newest post is the big story on the news page. Posts also appear on the home page, and on the pages of the cities and programs you choose." },
  { table: "website_publications", label: "Publications", one: "publication", page: s => `/publications/${s}`,
    note: "Books, papers and course material. The newest one is highlighted at the top of the publications page." },
  { table: "website_partners", label: "Partners", one: "partner", page: () => "/partners",
    note: "Partners and sponsors, in the order shown on the website." },
  { table: "website_batch_partners", label: "AIM Connect city programs", one: "partner", page: (_, city) => (city ? `/${city}#aim-connect-timeline` : "/"),
    note: "One box per AIM Connect application: city and semester. A box opens the application's “Setup & dates”, where the partners for the kickoff, the semester visits and the Makeathon / Summit are entered next to the program dates, with a preview of the city page." },
  { table: "website_events", label: "Events", one: "event", page: () => "/#events",
    note: "Events appear in the Events section of the homepage (the next three) and on their city's page. After their date they move to “Past events” on the homepage by themselves (only events with a photo are shown there)." },
];

type Editing = { table: Table; id?: string };
/** AIM Connect partners: the application (city + semester) whose partners are shown */
type Batch = { city: string; semester: string; category?: PartnerCategory };

function Website() {
  const [data, setData] = useState<WebsiteData | null>(null);
  const [error, setError] = useState("");
  const [table, setTable] = useState<Table>(() => {
    const t = `website_${new URLSearchParams(location.search).get("tab")}`;
    return TABS.some(x => x.table === t) ? t as Table : "website_news";
  });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [search, setSearch] = useState("");
  const [batch, setBatch] = useState<Batch | null>(null);
  const reload = async () => setData(await loadWebsite());
  useEffect(() => { reload().catch(e => setError(e instanceof Error ? e.message : String(e))); }, []);

  const tab = TABS.find(t => t.table === table)!;
  const open = (t: Table) => {
    setTable(t); setSearch(""); setBatch(null);
    history.replaceState(null, "", `?tab=${t.replace("website_", "")}`);
  };

  if (error) return <div class="empty"><strong>Could not load the website content.</strong><br />{error}</div>;
  if (!data) return <div class="loading" role="status" aria-label="Loading"><span /></div>;

  if (editing) {
    const close = () => { setEditing(null); window.scrollTo(0, 0); };
    const props = { data, reload, close };
    const find = <T extends { id: string }>(rows: T[]) => rows.find(r => r.id === editing.id);
    return editing.table === "website_news" ? <NewsForm {...props} row={find(data.website_news)} />
      : editing.table === "website_publications" ? <PublicationForm {...props} row={find(data.website_publications)} />
      : editing.table === "website_events" ? <EventForm {...props} row={find(data.website_events)} />
      : <PartnerForm {...props} row={find(data.website_partners)} />;
  }

  const cityName = (id: string) => data.locations.find(l => l.id === id)?.name ?? id;
  const programName = (id: string) => data.programs.find(p => p.id === id)?.name ?? id;
  const inBatch = (r: { id: string }) => !batch || data.website_batch_partners.some(x => x.id === r.id && x.city === batch.city && x.semester_id === batch.semester);
  const list = rowsFor(data, table, cityName, programName)
    .filter(r => table !== "website_batch_partners" || inBatch(r))
    .filter(r => `${r.title} ${r.meta.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase()));
  const batchLabel = (b: Batch) => `AIM Connect ${cityName(b.city)} · ${data.semesters.find(x => x.id === b.semester)?.label ?? b.semester}`;
  const choosing = table === "website_batch_partners" && !batch;

  return (
    <div class="stack">
      <PageHead overline="Website" title="Write and edit the website"
        sub="News, publications, events and partners on one-aim.org (the team list is edited in the team overview). The website keeps its pages for 5 minutes, so changes show there within about 5 minutes."
        actions={<>
          <a class="btn btn--secondary" href={areaHref("site", tab.page("").replace(/\/$/, ""))} target="_blank" rel="noopener">View on website</a>
          {!choosing && !batch
            ? <button class="btn btn--primary" onClick={() => setEditing({ table })}><IconPlus width={18} />{tab.table === "website_news" ? "Write news" : `New ${tab.one}`}</button>
            // Same space when there's nothing to add, so the tabs below don't move
            : <button class="btn btn--primary" style="visibility:hidden" aria-hidden="true" tabIndex={-1}><IconPlus width={18} />New</button>}
        </>} />
      <MoveImages onMoved={reload} />

      <div class="tabs" role="tablist" style="margin-bottom:0">
        {TABS.map(t => (
          <button role="tab" aria-selected={t.table === table} class={`tab ${t.table === table ? "is-active" : ""}`} onClick={() => open(t.table)}>
            {t.label}<span class="count">{data[t.table].length}</span>
          </button>
        ))}
      </div>
      <p class="muted small">{tab.note}</p>
      {choosing && <BatchBoxes data={data} label={batchLabel} onOpen={b => {
        // Partners are edited in the application (Setup & dates); without an application right here
        const app = data.batches.find(x => x.location_id === b.city && x.semester_id === b.semester);
        if (app) window.location.href = `/application?id=${app.id}&tab=setup#partners`;
        else setBatch(b);
      }} />}
      {batch && (
        <div class="row" style="gap:12px">
          <button type="button" class="btn btn--ghost btn--sm" onClick={() => { setBatch(null); setSearch(""); }}>← All applications</button>
          <h2 style="font-size:1.2rem">{batchLabel(batch)}</h2>
        </div>
      )}
      {batch && <BatchView data={data} batch={batch} reload={reload} />}
      {!choosing && !batch && data[table].length > 8 && list.length > 8 && <input class="input" type="search" style="max-width:340px" placeholder="Search…" aria-label="Search" value={search} onInput={e => setSearch(e.currentTarget.value)} />}

      {!choosing && !batch && list.length === 0 && <div class="empty">{search ? "Nothing found." : batch ? "No partners yet. Add the first one with “Add partner”." : "Nothing here yet."}</div>}
      {!choosing && !batch && <ul class="web-list">
        {list.map(r => (
          <li key={r.id}>
            <button class="web-row" onClick={() => setEditing({ table, id: r.id })}>
              <span class={`web-thumb ${table.endsWith("partners") ? "web-thumb--logo" : ""}`}>{r.image && <img src={imageUrl(r.image)} alt="" loading="lazy" />}</span>
              <span class="web-row__text"><strong>{r.title}</strong><span class="muted small">{r.meta.filter(Boolean).join(" · ")}</span></span>
              <span class={`chip chip--dot ${r.published ? "chip--green" : "chip--gray"}`}>{r.published ? "Published" : "Draft"}</span>
            </button>
          </li>
        ))}
      </ul>}
    </div>
  );
}

function rowsFor(data: WebsiteData, table: Table, city: (id: string) => string, program: (id: string) => string) {
  switch (table) {
    case "website_news": return data.website_news.map(n => ({ id: n.id, title: n.title, image: n.image_url, published: n.published, meta: [fmtDate(n.date), ...n.cities.map(city), ...n.programs.map(program)] }));
    case "website_publications": return data.website_publications.map(p => ({ id: p.id, title: p.title, image: p.image_url, published: p.published, meta: [String(p.year), p.kind ?? "", p.authors.join(", ")] }));
    case "website_events": return data.website_events.map(e => ({ id: e.id, title: e.title, image: e.image_url, published: e.published, meta: [e.date_label ?? fmtDate(e.date), [e.city && e.city !== "all" ? city(e.city) : "All cities", e.online ? "online" : ""].filter(Boolean).join(" · "), e.signup ? `${data.signups.filter(x => x.event_id === e.id).length} signed up` : ""] }));
    case "website_partners": return data.website_partners.map((p, i) => ({ id: p.id, title: p.name, image: p.logo_url, published: p.published, meta: [`${i + 1}.`, p.type === "sponsor" ? "Sponsor" : "Partner", p.on_landing ? "On the landing page" : ""] }));
    case "website_batch_partners": return data.website_batch_partners.map(p => ({ id: p.id, title: p.name, image: p.logo_url, published: p.published, meta: [data.semesters.find(x => x.id === p.semester_id)?.label ?? "", city(p.city), PARTNER_CATEGORIES.find(c => c.id === p.category)?.label ?? "", p.text] }));
  }
}

/** One-time step after the Cloudflare image storage is set up; disappears when everything is moved */
function MoveImages({ onMoved }: { onMoved: () => Promise<void> }) {
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => { imageStatus().then(s => setLeft(s.configured ? s.elsewhere : 0)).catch(() => undefined); }, []);
  if (!left) return null;
  const run = () => act(async () => {
    setBusy(true);
    try {
      for (let rest = left; rest > 0;) {
        const r = await moveImages();
        setLeft(r.remaining); setFailed(r.failed); rest = r.remaining;
        if (!r.moved) break;
      }
      await onMoved();
    } finally { setBusy(false); }
  });
  return (
    <div class="card card--tint stack-s">
      <div class="row">
        <div style="flex:1;min-width:220px"><strong>{left} images are not on Cloudflare yet.</strong><br /><span class="small">Move them once; the website keeps showing them the whole time.</span></div>
        <button class="btn btn--primary btn--sm" disabled={busy} onClick={run}>{busy ? `Moving… ${left} left` : "Move images"}</button>
      </div>
      {failed.map(f => <span class="small" style="color:var(--p-red)">{f}</span>)}
    </div>
  );
}

// ── Editors ──────────────────────────────────────────────────────────────

interface FormProps<R> { data: WebsiteData; row?: R; reload: () => Promise<void>; close: () => void }

const linkProblem = (v: string | null) => (v?.trim() && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(v.trim()) ? "Please enter a full link (https://…)." : undefined);

/** Everything the forms share: image upload on saving, publish / save / delete, leaving with unsaved changes */
function useEntry<T extends Table>(table: T, p: FormProps<{ id: string; slug: string; published: boolean }>, empty: Draft<T>, opts: {
  image: "image_url" | "logo_url"; folder: (d: Draft<T>) => string; name: (d: Draft<T>) => string; after?: (id: string) => Promise<void>; changed?: boolean;
  /** Asked before publishing; false = don't publish */
  beforePublish?: (d: Draft<T>, hasImage: boolean) => Promise<boolean>;
}) {
  const [initial] = useState<Draft<T>>(() => (p.row ? { ...p.row } as unknown as Draft<T> : empty));
  const [d, setD] = useState<Draft<T>>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = !!file || !!opts.changed || !same(d, initial);
  const img = (x: Draft<T>) => (x as Record<string, unknown>)[opts.image] as string | null;

  const save = async (published: boolean) => {
    if (published && opts.beforePublish && !(await opts.beforePublish(d, !!file || !!img(d)))) return false;
    setBusy(true);
    const done = await act(async () => {
      const next = { ...d, published };
      if (file) (next as Record<string, unknown>)[opts.image] = await uploadImage(file, opts.folder(d), opts.name(d));
      const id = await saveEntry(table, next, p.data[table].map(r => r.slug));
      if (img(initial) && img(initial) !== img(next)) removeOldImage(img(initial));
      await opts.after?.(id);
      await p.reload();
      return true;
    }, !published ? (p.row?.published ? "Taken off the website" : "Draft saved") : p.row?.published ? "Saved: the website updates within about 5 minutes" : "Published: on the website within about 5 minutes");
    setBusy(false);
    if (done) p.close();
    return !!done;
  };
  // Leaving with unsaved changes: save (published stays as it is) or discard
  useLeaveGuard(dirty, () => save(!!p.row?.published), () => { setD(initial); setFile(null); });
  const leave = () => leaveGuarded(p.close);
  const remove = async () => {
    if (!p.row || !(await confirmDialog({ title: "Delete this entry?", message: "It disappears from the website and can't be restored. To hide it for now, use “Take off the website”.", confirmLabel: "Delete", danger: true }))) return;
    if (await act(async () => {
      await deleteEntry(table, p.row!.id);
      removeOldImage(img(initial));
      await p.reload();
      return true;
    }, "Deleted")) p.close();
  };
  return { d, set: (x: Partial<Draft<T>>) => setD(cur => ({ ...cur, ...x })), file, setFile, busy, dirty, save, leave, remove, image: img(d) };
}
type Entry = Pick<ReturnType<typeof useEntry>, "busy" | "dirty" | "save" | "leave" | "remove">;

function Frame({ e, row, tab, missing, children, extra }: {
  e: Entry; row?: { slug: string; published: boolean; city?: string | null }; tab: Table; missing: string[]; children: ComponentChildren;
  /** More buttons in the top row, e.g. "Preview page" */
  extra?: ComponentChildren;
}) {
  const t = TABS.find(x => x.table === tab)!;
  const off = e.busy || missing.length > 0;
  return (
    <form class="stack" onSubmit={ev => { ev.preventDefault(); if (!off) e.save(row?.published ?? false); }}>
      <div class="row">
        <button type="button" class="btn btn--ghost btn--sm" onClick={e.leave}>← {t.label}</button>
        <span class="spacer" />
        {extra}
        {row && <span class={`chip chip--dot ${row.published ? "chip--green" : "chip--gray"}`}>{row.published ? "Published" : "Draft"}</span>}
        {row?.published && <a class="btn btn--ghost btn--sm" href={areaHref("site", t.page(row.slug, row.city ?? undefined))} target="_blank" rel="noopener"><IconExternal width={16} />View</a>}
      </div>
      <h1 style="font-size:1.6rem">{row ? `Edit ${t.one}` : tab === "website_news" ? "Write news" : `New ${t.one}`}</h1>
      {children}
      <div class="web-actions">
        {row && <button type="button" class="btn btn--ghost btn--sm" style="color:var(--p-red)" disabled={e.busy} onClick={e.remove}>Delete</button>}
        <span class="spacer" />
        {missing.length > 0 && <span class="muted small">Still needed: {missing.join(", ")}</span>}
        {row?.published
          ? <button type="button" class="btn btn--secondary" disabled={off} onClick={() => e.save(false)}>Take off the website</button>
          : <button type="button" class="btn btn--secondary" disabled={off} onClick={() => e.save(false)}>Save draft</button>}
        <button type="button" class="btn btn--primary" disabled={off || (row?.published && !e.dirty)} onClick={() => e.save(true)}>
          {e.busy ? "Saving…" : row?.published ? "Save changes" : "Publish"}
        </button>
      </div>
    </form>
  );
}

function ImageField({ label, help, url, file, onFile, onRemove, logo }: {
  label: string; help?: string; url: string | null; file: File | null; onFile: (f: File | null) => void; onRemove: () => void; logo?: boolean;
}) {
  const [preview, setPreview] = useState<string>();
  useEffect(() => {
    if (!file) { setPreview(undefined); return; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const shown = preview ?? imageUrl(url);
  return (
    <div class="field">
      <span class="field__label">{label}</span>
      {help && <span class="field__help">{help}</span>}
      <div class="row">
        {shown && <img class={`web-image ${logo ? "web-image--logo" : ""}`} src={shown} alt="" />}
        <label class="btn btn--secondary btn--sm" style="cursor:pointer">
          {shown ? "Change image" : "Choose image"}
          <input type="file" accept={IMAGE_ACCEPT} style="display:none" onChange={e => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (!f) return;
            if (!IMAGE_ACCEPT.split(",").includes(f.type)) { toast("Please use a JPG, PNG, WebP or SVG image."); return; }
            onFile(f);
          }} />
        </label>
        {shown && <button type="button" class="btn btn--ghost btn--sm" onClick={() => { onFile(null); onRemove(); }}>Remove</button>}
      </div>
    </div>
  );
}

/** Choose any number of cities / programs */
function Choices({ label, help, options, value, onChange }: {
  label: string; help?: string; options: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void;
}) {
  return (
    <div class="field">
      <span class="field__label">{label}</span>
      {help && <span class="field__help">{help}</span>}
      <div class="row" style="gap:6px" role="group" aria-label={label}>
        {options.map(o => (
          <button type="button" aria-pressed={value.includes(o.id)} class={`chip-btn ${value.includes(o.id) ? "is-active" : ""}`}
            onClick={() => onChange(value.includes(o.id) ? value.filter(x => x !== o.id) : [...value, o.id])}>{o.name}</button>
        ))}
      </div>
    </div>
  );
}

/** Comma-separated list that can be typed freely */
function ListInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState(value.join(", "));
  return <input class="input" value={text} placeholder={placeholder} onInput={e => {
    setText(e.currentTarget.value);
    onChange(e.currentTarget.value.split(",").map(x => x.trim()).filter(Boolean));
  }} />;
}

const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());

const NO_PHOTO = "No photo yet. If you have one, please add it; otherwise the OneAIM logo is shown.";

function NewsForm(p: FormProps<NewsRow>) {
  const e = useEntry("website_news", p, {
    title: "", date: today(), excerpt: "", body: "", image_url: null, image_alt: null, cities: [], programs: [], tags: [],
  }, {
    image: "image_url", folder: d => `news/${d.date.slice(0, 4)}`, name: d => d.title,
    // A photo is optional, but a post without one shows the OneAIM logo instead
    beforePublish: async (_, hasImage) => hasImage || !!p.row?.published || confirmDialog({
      title: "Publish without a photo?", message: `${NO_PHOTO}\n\nIt can be added later.`, confirmLabel: "Publish without photo",
    }),
  });
  const { d, set } = e;
  const [preview, setPreview] = useState(false);
  const missing = [d.title.trim().length < 3 && "title", !d.date && "date", !d.excerpt.trim() && "short summary"].filter((x): x is string => !!x);
  // AIM Educate and AIM Science aren't used for news (still shown if an older post has them)
  const programs = p.data.programs.filter(x => !/educate|science/i.test(x.name) || d.programs.includes(x.id));
  const EVENT = "Event";
  const isEvent = d.tags.includes(EVENT);
  return (
    <Frame e={e} row={p.row} tab="website_news" missing={missing}
      extra={<button type="button" class="btn btn--secondary btn--sm" onClick={() => setPreview(true)}>Preview page</button>}>
      {preview && <NewsPreview d={d} file={e.file} data={p.data} onClose={() => setPreview(false)} />}
      <section class="card stack">
        <Field label="Title" required><input class="input" maxLength={160} value={d.title} onInput={x => set({ title: x.currentTarget.value })} /></Field>
        <Field label="Short summary" required help="One or two sentences, shown on the cards and above the text."><textarea class="input" rows={2} style="min-height:70px" maxLength={400} value={d.excerpt} onInput={x => set({ excerpt: x.currentTarget.value })} /></Field>
        <TextEditor label="Text" value={d.body} onChange={body => set({ body })} />
      </section>
      <section class="card stack">
        <ImageField label="Photo" help={d.image_url || e.file ? "Landscape format works best." : `${NO_PHOTO} Landscape format works best.`} url={d.image_url} file={e.file} onFile={e.setFile} onRemove={() => set({ image_url: null })} />
        <Field label="What is on the photo?" help="Read aloud to people who can't see it."><input class="input" maxLength={300} value={d.image_alt ?? ""} placeholder="e.g. The Aachen batch at the summit" onInput={x => set({ image_alt: x.currentTarget.value })} /></Field>
      </section>
      <section class="card stack">
        <div class="grid-2">
          <Field label="Date" required><DateInput value={d.date} onChange={date => set({ date })} /></Field>
          <Field label="Extra labels" help="Optional, separated by commas"><ListInput value={d.tags.filter(t => t !== EVENT)} onChange={tags => set({ tags: isEvent ? [EVENT, ...tags.filter(t => t !== EVENT)] : tags })} placeholder="e.g. Makeathon, Partnership" /></Field>
        </div>
        <Choices label="Cities" help="The post also appears on these city pages." options={p.data.locations} value={d.cities} onChange={cities => set({ cities })} />
        <div class="field">
          <span class="field__label">Programs and topics</span>
          <div class="row" style="gap:6px" role="group" aria-label="Programs and topics">
            {programs.map(o => (
              <button type="button" aria-pressed={d.programs.includes(o.id)} class={`chip-btn ${d.programs.includes(o.id) ? "is-active" : ""}`}
                onClick={() => set({ programs: d.programs.includes(o.id) ? d.programs.filter(x => x !== o.id) : [...d.programs, o.id] })}>{o.name}</button>
            ))}
            <button type="button" aria-pressed={isEvent} class={`chip-btn ${isEvent ? "is-active" : ""}`}
              onClick={() => set({ tags: isEvent ? d.tags.filter(t => t !== EVENT) : [EVENT, ...d.tags] })}>{EVENT}</button>
          </div>
        </div>
      </section>
    </Frame>
  );
}

/** The news page as it will look on the website (unsaved changes included) */
function NewsPreview({ d, file, data, onClose }: { d: Draft<"website_news">; file: File | null; data: WebsiteData; onClose: () => void }) {
  const [img, setImg] = useState<string | undefined>();
  useEffect(() => {
    if (!file) { setImg(imageUrl(d.image_url) ?? undefined); return; }
    const u = URL.createObjectURL(file);
    setImg(u);
    return () => URL.revokeObjectURL(u);
  }, [file, d.image_url]);
  const date = d.date ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d.date)) : "";
  return (
    <Modal title="Preview: news page" onClose={onClose} wide>
      <p class="muted small" style="margin-bottom:12px">Shows your current changes. They are only on the website after saving.</p>
      <article class="news-pv">
        <span class="news-pv__back">← All news</span>
        <p class="news-pv__date">{date}</p>
        <h1 class="news-pv__title">{d.title || "Title"}</h1>
        <div class="news-pv__chips">
          {d.cities.map(c => <span class="news-pv__tag news-pv__tag--city">{data.locations.find(l => l.id === c)?.name ?? c}</span>)}
          {d.programs.map(x => <span class="news-pv__tag news-pv__tag--program">{data.programs.find(o => o.id === x)?.name ?? x}</span>)}
          {d.tags.map(t => <span class="news-pv__tag news-pv__tag--other">{t}</span>)}
        </div>
        {img && <figure class="news-pv__media"><img src={img} alt={d.image_alt ?? ""} /></figure>}
        <div class="news-pv__body">
          {d.excerpt && <p class="news-pv__lead">{d.excerpt}</p>}
          <div class="news-pv__text" dangerouslySetInnerHTML={{ __html: richText(d.body) }} />
        </div>
      </article>
    </Modal>
  );
}

function PublicationForm(p: FormProps<PublicationRow>) {
  const e = useEntry("website_publications", p, {
    title: "", authors: [], year: Number(today().slice(0, 4)), kind: null, badge: null, description: "", body: "",
    image_url: null, image_alt: null, link_label: null, link_url: null,
  }, { image: "image_url", folder: () => "publications", name: d => d.title });
  const { d, set } = e;
  const link = linkProblem(d.link_url);
  const missing = [d.title.trim().length < 3 && "title", !d.authors.length && "authors", !(d.year >= 1990 && d.year <= 2100) && "year", !d.description.trim() && "short description", link && "a valid link"].filter((x): x is string => !!x);
  return (
    <Frame e={e} row={p.row} tab="website_publications" missing={missing}>
      <section class="card stack">
        <Field label="Title" required><input class="input" maxLength={200} value={d.title} onInput={x => set({ title: x.currentTarget.value })} /></Field>
        <Field label="Authors" required help="Separated by commas, e.g. T. Wiegand, L. Velezmoro"><ListInput value={d.authors} onChange={authors => set({ authors })} placeholder="F. Lastname, F. Lastname" /></Field>
        <div class="grid-3">
          <Field label="Year" required><input class="input" type="number" min={1990} max={2100} value={d.year || ""} onInput={x => set({ year: Number(x.currentTarget.value) })} /></Field>
          <Field label="Kind"><input class="input" maxLength={60} placeholder="Book, Paper…" value={d.kind ?? ""} onInput={x => set({ kind: x.currentTarget.value })} /></Field>
          <Field label="Badge"><input class="input" maxLength={40} placeholder="e.g. New release" value={d.badge ?? ""} onInput={x => set({ badge: x.currentTarget.value })} /></Field>
        </div>
        <Field label="Short description" required help="One or two sentences, shown in the overview and at the top of the page."><textarea class="input" rows={2} style="min-height:70px" maxLength={600} value={d.description} onInput={x => set({ description: x.currentTarget.value })} /></Field>
        <TextEditor label="Text" value={d.body} onChange={body => set({ body })} />
      </section>
      <section class="card stack">
        <ImageField label="Cover or photo" url={d.image_url} file={e.file} onFile={e.setFile} onRemove={() => set({ image_url: null })} />
        <Field label="What is on the image?" help="Read aloud to people who can't see it."><input class="input" maxLength={300} value={d.image_alt ?? ""} onInput={x => set({ image_alt: x.currentTarget.value })} /></Field>
        <div class="grid-2">
          <Field label="Link" error={link}><input class="input" type="url" placeholder="https://… (publisher, DOI, download)" value={d.link_url ?? ""} onInput={x => set({ link_url: x.currentTarget.value })} /></Field>
          <Field label="Text on the link button"><input class="input" maxLength={60} placeholder="e.g. Buy the book" value={d.link_label ?? ""} onInput={x => set({ link_label: x.currentTarget.value })} /></Field>
        </div>
      </section>
    </Frame>
  );
}

function EventForm(p: FormProps<EventRow>) {
  const e = useEntry("website_events", p, {
    title: "", date: "", end_date: null, date_label: null, start_time: null, end_time: null, city: null, format: "in_person", venue: null, text: null,
    image_url: null, image_alt: null, register_url: null, signup: true, meeting_url: null, confirm_subject: null, confirm_body: null,
  }, {
    image: "image_url", folder: d => `events/${d.date.slice(0, 4)}`, name: d => d.title,
    // On its first publication, an upcoming event is emailed to the city's subscribers (send_city_updates, every 5 minutes)
    beforePublish: async d => {
      if (p.row?.published || p.row?.announced_at || (d.end_date ?? d.date) < today()) return true;
      const n = await cityListCount(d.city).catch(() => null);   // null: count unknown, still ask
      if (n === 0) return true;
      const where = d.city && d.city !== "all" ? p.data.locations.find(l => l.id === d.city)?.name ?? d.city : "any city";
      return confirmDialog({
        title: "Publish this event?",
        message: `It appears on the website, and everyone who asked to be kept posted about ${where} gets an email about it within about 5 minutes${n === null ? "" : `: ${n} ${n === 1 ? "person" : "people"}`} (once per event).`,
        confirmLabel: "Publish and notify",
      });
    },
  });
  const { d, set } = e;
  // How people sign up: on our website, through a link (e.g. a partner's event), or not at all
  const [how, setHow] = useState<"site" | "link" | "none">(d.signup ? "site" : d.register_url ? "link" : "none");
  const choose = (h: typeof how) => { setHow(h); set({ signup: h === "site", ...(h !== "link" && { register_url: null }) }); };
  const register = how === "link" && !d.register_url?.trim() ? "Please enter the link." : linkProblem(d.register_url);
  const signups = p.row ? p.data.signups.filter(x => x.event_id === p.row!.id) : [];
  const [cityChosen, setCityChosen] = useState(!!p.row);
  const unfinished = useUnfinished();
  const endBad = !!d.end_date && d.end_date < d.date;
  const timeBad = !!d.end_time && (!d.start_time ? "Enter the start too" : (!d.end_date || d.end_date === d.date) && d.end_time <= d.start_time && "Before the start");
  const remote = d.format !== "in_person";
  const meetingBad = remote && d.meeting_url?.trim() ? (/^https:\/\/\S+$/.test(d.meeting_url.trim()) ? undefined : "Please enter a full link starting with https://") : undefined;
  const missing = [d.title.trim().length < 3 && "title", !d.date && "date", !cityChosen && "city", endBad && "a valid end date", timeBad && "a valid time", unfinished.any && "a complete date or time", register && "a valid link", meetingBad && "a valid meeting link"].filter((x): x is string => !!x);
  return (
    <Frame e={e} row={p.row} tab="website_events" missing={missing}>
      <section class="card stack">
        <Field label="Title" required><input class="input" maxLength={160} value={d.title} onInput={x => set({ title: x.currentTarget.value })} /></Field>
        <div class="grid-3">
          <Field label="Date" required><DateInput value={d.date} onChange={date => set({ date })} /></Field>
          <Field label="Last day" error={endBad ? "Before the first day" : undefined}><DateInput value={d.end_date} min={d.date} onChange={v => set({ end_date: v || null })} onUnfinished={unfinished.report} /></Field>
          <Field label="City" required>
            {/* No city (null) = all cities; a new event has no choice made yet */}
            <select class="input" value={!cityChosen ? "" : d.city && d.city !== "all" ? d.city : "all"} onChange={x => { setCityChosen(true); set({ city: x.currentTarget.value === "all" ? null : x.currentTarget.value }); }}>
              {!cityChosen && <option value="" disabled>Choose…</option>}
              {p.data.locations.filter(l => l.id !== "all").map(l => <option value={l.id}>{l.name}</option>)}
              <option value="all">All cities</option>
            </select>
          </Field>
        </div>
        <div class="grid-3">
          <Field label="Starts at"><DateInput kind="time" value={d.start_time?.slice(0, 5)} onChange={v => set({ start_time: v || null })} onUnfinished={unfinished.report} /></Field>
          <Field label="Ends at" error={timeBad || undefined}><DateInput kind="time" value={d.end_time?.slice(0, 5)} onChange={v => set({ end_time: v || null })} onUnfinished={unfinished.report} /></Field>
          <div class="field">
            <span class="field__label">Format</span>
            <div class="row" style="gap:6px" role="group" aria-label="Format">
              {([["in_person", "In person"], ["online", "Online"], ["hybrid", "Hybrid"]] as const).map(([k, l]) => (
                <button type="button" aria-pressed={d.format === k} class={`chip-btn ${d.format === k ? "is-active" : ""}`} onClick={() => set({ format: k })}>{l}</button>
              ))}
            </div>
          </div>
        </div>
        {remote && (
          <Field label="Meeting link" error={meetingBad} help="Zoom, Google Meet, Teams… Only sent in the confirmation email to people who sign up on our website, never shown on the website." helpBelow>
            <input class="input" type="url" placeholder="https://zoom.us/j/…" value={d.meeting_url ?? ""} onInput={x => set({ meeting_url: x.currentTarget.value })} />
          </Field>
        )}
        <div class="grid-2">
          <Field label={d.format === "hybrid" ? "Place (on site)" : "Place"}><input class="input" maxLength={160} placeholder={d.format === "online" ? "e.g. Zoom" : "e.g. LMU Klinikum, Großhadern"} value={d.venue ?? ""} onInput={x => set({ venue: x.currentTarget.value })} /></Field>
          <Field label="Show this text instead of the date" help="Optional, for events without one fixed day." helpBelow><input class="input" maxLength={60} placeholder="e.g. Oct 2026 to Feb 2027" value={d.date_label ?? ""} onInput={x => set({ date_label: x.currentTarget.value })} /></Field>
        </div>
        <Field label="Description" help="One or two sentences: what it is about, who speaks."><textarea class="input" rows={3} maxLength={600} value={d.text ?? ""} onInput={x => set({ text: x.currentTarget.value })} /></Field>
      </section>
      <section class="card stack">
        <div class="field">
          <span class="field__label">Sign-up</span>
          <span class="field__help">{how === "site" ? "Name and email on our website, with an automatic confirmation email. Open until the event is over; the list appears here."
            : how === "link" ? "The button opens this link, e.g. for a partner's event." : "No button: people just come along."}</span>
          <div class="row" style="gap:6px" role="group" aria-label="Sign-up">
            {([["site", "On our website"], ["link", "External link"], ["none", "No sign-up"]] as const).map(([k, l]) => (
              <button type="button" aria-pressed={how === k} class={`chip-btn ${how === k ? "is-active" : ""}`} onClick={() => choose(k)}>{l}</button>
            ))}
          </div>
        </div>
        {how === "link" && <Field label="Link" required error={register}><input class="input" type="url" placeholder="https://…" value={d.register_url ?? ""} onInput={x => set({ register_url: x.currentTarget.value })} /></Field>}
      </section>
      {how === "site" && <ConfirmationEmail d={d} set={set} />}
      {p.row && (how === "site" || signups.length > 0) && <Signups list={signups} slug={p.row.slug} reload={p.reload} />}
      <section class="card stack">
        <ImageField label="Photo" help="Shown on the event, and afterwards under “Past events”. Landscape works best." url={d.image_url} file={e.file} onFile={e.setFile} onRemove={() => set({ image_url: null })} />
        <Field label="What is on the photo?" help="Read aloud to people who can't see it."><input class="input" maxLength={300} value={d.image_alt ?? ""} onInput={x => set({ image_alt: x.currentTarget.value })} /></Field>
      </section>
    </Frame>
  );
}

const CONFIRM_PLACEHOLDERS = ["{first_name}", "{event}", "{when}", "{where}", "{meeting_link}", "{cancel_link}"];
const CONFIRM_START = `Hi {first_name},

you're signed up for "{event}".

When: {when}
Where: {where}

Join online here:
{meeting_link}

Can't make it? Please cancel here:
{cancel_link}

See you there!
Your OneAIM team`;

/** The email people get right after signing up on the website (edited per event) */
function ConfirmationEmail({ d, set }: { d: Draft<"website_events">; set: (x: Partial<Draft<"website_events">>) => void }) {
  const [pv, setPv] = useState<{ subject: string; body: string } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  // Preview from the database (same function as the real email), shortly after typing stops
  useEffect(() => {
    const t = setTimeout(() => { previewEventConfirmation(d as unknown as Record<string, unknown>).then(setPv).catch(() => setPv(null)); }, 400);
    return () => clearTimeout(t);
  }, [d.title, d.date, d.end_date, d.date_label, d.start_time, d.end_time, d.city, d.venue, d.text, d.format, d.meeting_url, d.confirm_subject, d.confirm_body]);
  const insert = (ph: string) => {
    const el = area.current, cur = d.confirm_body ?? "";
    const at = el ? el.selectionStart : cur.length;
    set({ confirm_body: cur.slice(0, at) + ph + cur.slice(el ? el.selectionEnd : at) });
  };
  return (
    <section class="card stack">
      <div class="stack-s">
        <h3>Confirmation email</h3>
        <p class="muted small">Sent right after someone signs up on the website, with a calendar file. Leave the message empty for the standard email. The cancel link{d.format !== "in_person" ? " and the meeting link are" : " is"} always added if your text leaves {d.format !== "in_person" ? "them" : "it"} out.</p>
      </div>
      <div class="grid-2" style="align-items:start">
        <div class="stack-s">
          <Field label="Subject"><input class="input" maxLength={200} placeholder="You're in: {event}" value={d.confirm_subject ?? ""} onInput={x => set({ confirm_subject: x.currentTarget.value || null })} /></Field>
          <Field label="Message">
            <textarea ref={area} class="input" style="min-height:260px" maxLength={5000} placeholder="Standard email (see the preview)" value={d.confirm_body ?? ""} onInput={x => set({ confirm_body: x.currentTarget.value || null })} />
          </Field>
          <div class="row" style="gap:6px">
            {!d.confirm_body && <button type="button" class="btn btn--ghost btn--sm" onClick={() => set({ confirm_body: CONFIRM_START })}>Start from the standard text</button>}
            {CONFIRM_PLACEHOLDERS.filter(x => x !== "{meeting_link}" || d.format !== "in_person").map(x => (
              <button type="button" class="chip chip--outline mono" style="cursor:pointer" onClick={() => insert(x)}>{x}</button>
            ))}
          </div>
        </div>
        <div class="stack-s">
          {pv ? <EmailPreview from="OneAIM <applications@one-aim.org>" to="Alex Example" subject={pv.subject} body={pv.body} />
            : <p class="muted small">The preview appears once the event has a title and date.</p>}
        </div>
      </div>
    </section>
  );
}

/** Who signed up for the event: copy addresses, download, remove */
function Signups({ list, slug, reload }: { list: EventSignup[]; slug: string; reload: () => Promise<void> }) {
  const download = () => {
    // Quotes doubled; a leading ' keeps Excel from running names like "=…" as formulas
    const cell = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const csv = "\uFEFF" + [["Name", "Email", "Signed up"], ...list.map(x => [x.name, x.email, fmtDate(x.created_at.slice(0, 10))])].map(r => r.map(cell).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${slug}-sign-ups.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const remove = async (x: EventSignup) => {
    if (await confirmDialog({ title: `Remove ${x.name}?`, message: "They are taken off the list. No email is sent.", confirmLabel: "Remove", danger: true })) {
      await act(async () => { await removeSignup(x.id); await reload(); }, "Removed");
    }
  };
  return (
    <section class="card stack-s">
      <div class="row">
        <h2 style="font-size:1.15rem">{list.length} signed up</h2>
        <span class="spacer" />
        <button type="button" class="btn btn--secondary btn--sm" disabled={!list.length} onClick={() => act(() => navigator.clipboard.writeText(list.map(x => x.email).join("; ")), "Email addresses copied")}>Copy emails</button>
        <button type="button" class="btn btn--secondary btn--sm" disabled={!list.length} onClick={download}>Download (Excel)</button>
      </div>
      {!list.length && <p class="muted">Nobody is on the list at the moment.</p>}
      <ul class="web-signups">
        {list.map(x => (
          <li key={x.id}><strong>{x.name}</strong><span class="muted">{x.email}</span>
            <button type="button" class="btn btn--ghost btn--sm" aria-label={`Remove ${x.name}`} onClick={() => remove(x)}>Remove</button></li>
        ))}
      </ul>
      <p class="muted small">Kept in the CRM as part of their profile. When you email several people, put the addresses in BCC.</p>
    </section>
  );
}

function PartnerForm(p: FormProps<PartnerRow>) {
  const total = p.data.website_partners.length + (p.row ? 0 : 1);
  const now = p.row ? p.data.website_partners.findIndex(x => x.id === p.row!.id) + 1 : total;
  const [position, setPosition] = useState(now);
  const e = useEntry("website_partners", p, {
    name: "", type: "partner", on_landing: false, logo_url: null, website: null, sort_order: total,
  }, {
    image: "logo_url", folder: () => "partners", name: d => d.name, changed: position !== now,
    after: async id => { if (position !== now || !p.row) await movePartner(id, position); },
  });
  const { d, set } = e;
  const site = linkProblem(d.website);
  const missing = [!d.name.trim() && "name", !d.logo_url && !e.file && "logo", site && "a valid website", !(position >= 1 && position <= total) && "a valid position"].filter((x): x is string => !!x);
  return (
    <Frame e={e} row={p.row} tab="website_partners" missing={missing}>
      <section class="card stack">
        <div class="grid-2">
          <Field label="Name" required><input class="input" maxLength={120} value={d.name} onInput={x => set({ name: x.currentTarget.value })} /></Field>
          <Field label="Website" error={site}><input class="input" type="url" placeholder="https://…" value={d.website ?? ""} onInput={x => set({ website: x.currentTarget.value })} /></Field>
          <Field label="Type" help="Sponsors support OneAIM financially.">
            <select class="input" value={d.type} onChange={x => set({ type: x.currentTarget.value as PartnerRow["type"] })}>
              <option value="partner">Partner</option><option value="sponsor">Sponsor</option>
            </select>
          </Field>
          <Field label="Position in the list" help={`1 = first, ${total} = last`}><input class="input" type="number" min={1} max={total} value={position || ""} onInput={x => setPosition(Number(x.currentTarget.value))} /></Field>
        </div>
        <ImageField logo label="Logo *" help="SVG or PNG with a transparent or white background." url={d.logo_url} file={e.file} onFile={e.setFile} onRemove={() => set({ logo_url: null })} />
        <label class="check"><input type="checkbox" checked={d.on_landing} onChange={x => set({ on_landing: x.currentTarget.checked })} /><span>Show the logo on the landing page</span></label>
      </section>
    </Frame>
  );
}

/** AIM Connect city programs: a grid of cities × semesters, one box per application */
export function BatchBoxes({ data, onOpen }: { data: WebsiteData; label?: (b: Batch) => string; onOpen: (b: Batch) => void }) {
  const order = data.semesters.map(x => x.id);
  const keys = [...new Set([
    ...data.batches.map(b => `${b.location_id}|${b.semester_id}`),
    ...data.website_batch_partners.map(x => `${x.city}|${x.semester_id}`),
  ])].map(k => k.split("|") as [string, string]);
  if (!keys.length) return <div class="empty">No AIM Connect application yet. Create one under <a href="/applications">Applications</a>, then add its partners here.</div>;
  const semesters = [...new Set(keys.map(k => k[1]))].sort((a, b) => order.indexOf(b) - order.indexOf(a));
  const cities = [...new Set(keys.map(k => k[0]))].sort((a, b) =>
    (data.locations.find(l => l.id === a)?.name ?? a).localeCompare(data.locations.find(l => l.id === b)?.name ?? b));
  const has = (c: string, s: string) => keys.some(k => k[0] === c && k[1] === s);
  return (
    <div class="batch-grid" style={`grid-template-columns: 110px repeat(${semesters.length}, minmax(200px, 1fr))`}>
      <span />
      {semesters.map(s => <span class="batch-grid__head">{data.semesters.find(x => x.id === s)?.label ?? s}</span>)}
      {cities.map(c => [
        <span class="batch-grid__city">{data.locations.find(l => l.id === c)?.name ?? c}</span>,
        ...semesters.map(s => {
          if (!has(c, s)) return <span class="batch-box batch-box--none muted small">No application</span>;
          const partners = data.website_batch_partners.filter(x => x.city === c && x.semester_id === s);
          const hasRound = data.batches.some(x => x.location_id === c && x.semester_id === s);
          return (
            <button type="button" class="batch-box" onClick={() => onOpen({ city: c, semester: s })}>
              <strong>{partners.length ? `${partners.length} partner${partners.length === 1 ? "" : "s"}` : "No partners yet"}</strong>
              <span class="muted small">{PARTNER_CATEGORIES.map(k => `${partners.filter(x => x.category === k.id).length} ${k.label.toLowerCase()}`).join(" · ")}{hasRound ? "" : " · no application"}</span>
              <span class="batch-box__logos">
                {partners.filter(x => x.logo_url).slice(0, 5).map(x => <img src={imageUrl(x.logo_url!)} alt="" loading="lazy" />)}
                {partners.length > 5 && <span class="muted small">+{partners.length - 5}</span>}
              </span>
            </button>
          );
        }),
      ])}
    </div>
  );
}

/** One application: its program as tables (Kickoff, semester visits, Makeathon / Summit), edited in place.
 *  Every change is saved when leaving the field; the website shows rows with a session or a company. */
export function BatchView({ data, batch, reload, round: roundOverride }: { data: WebsiteData; batch: Batch; reload: () => Promise<void>; round?: Round }) {
  const partners = data.website_batch_partners.filter(x => x.city === batch.city && x.semester_id === batch.semester)
    .sort((a, b) => a.sort_order - b.sort_order);
  const [drafts, setDrafts] = useState<{ key: number; category: PartnerCategory; label: string | null }[]>([]);
  // What is typed right now (also before it is saved), for the live preview
  const [live, setLive] = useState<Record<string, LiveRow>>({});
  const onLive = (key: string, row: LiveRow) => setLive(l => ({ ...l, [key]: row }));
  const [preview, setPreview] = useState(true);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const move = async (id: string, to: string) => {
    if (id === to || busy) return;
    setBusy(true);
    await act(async () => { await movePartner(id, partners.findIndex(x => x.id === to) + 1, "batch"); await reload(); });
    setBusy(false);
  };
  const weeks = (c: PartnerCategory) => partners.filter(x => x.category === c).length + drafts.filter(x => x.category === c).length;
  const add = (c: PartnerCategory) => setDrafts([...drafts, { key: Date.now(), category: c, label: c === "visit" ? `Week ${weeks(c) + 1}` : null }]);
  const previewRows: LiveRow[] = [
    ...partners.map(x => live[x.id] ?? { ...x, label: x.label ?? "", session: x.session ?? "", subtitle: x.subtitle ?? "" }),
    ...drafts.map(dr => live[`new-${dr.key}`]).filter((x): x is LiveRow => !!x),
  ];
  const round = roundOverride ?? data.batches.find(b => b.location_id === batch.city && b.semester_id === batch.semester);
  const term = data.semesters.find(x => x.id === batch.semester)?.label ?? batch.semester;
  return (
    <div class={`batch-edit ${preview ? "with-preview" : ""}`}>
    <div class="stack">
      <div class="row" style="justify-content:flex-end">
        <button type="button" class="btn btn--secondary btn--sm" onClick={() => setPreview(!preview)}>{preview ? "Hide preview" : "Show website preview"}</button>
      </div>
      {PARTNER_CATEGORIES.map(k => {
        const list = partners.filter(x => x.category === k.id);
        const mine = drafts.filter(x => x.category === k.id);
        return (
          <section class="card stack-s">
            <div><h3 style="font-size:1.05rem">{k.label}</h3><span class="muted small">{k.help}</span></div>
            <div class="ptable-wrap">
              <table class="ptable">
                <thead><tr><th /><th>Date / week</th><th>Session name</th><th>Subtitle</th><th>Association / company</th><th>Logo</th><th>Person(s)</th><th /></tr></thead>
                <tbody>
                  {list.map((x, i) => (
                    <PartnerRowEdit key={x.id} data={data} row={x} batch={batch} category={k.id} reload={reload} onLive={r => onLive(x.id, r)}
                      cls={`${drag === x.id ? "is-dragging" : ""} ${over === x.id && drag && drag !== x.id ? "is-over" : ""}`}
                      dragProps={{
                        onDragOver: (ev: DragEvent) => { if (drag && list.some(y => y.id === drag)) { ev.preventDefault(); setOver(x.id); } },
                        onDrop: (ev: DragEvent) => { ev.preventDefault(); const id = drag; setDrag(null); setOver(null); if (id) move(id, x.id); },
                      }}
                      handle={<span class="web-drag__handle" draggable={!busy} title="Drag to change the order"
                        onDragStart={ev => { setDrag(x.id); ev.dataTransfer?.setData("text/plain", x.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}>⋮⋮</span>}
                      arrows={<span class="web-drag__arrows">
                        <button type="button" class="icon-btn" aria-label="Move up" disabled={busy || i === 0} onClick={() => move(x.id, list[i - 1]!.id)}>↑</button>
                        <button type="button" class="icon-btn" aria-label="Move down" disabled={busy || i === list.length - 1} onClick={() => move(x.id, list[i + 1]!.id)}>↓</button>
                      </span>} />
                  ))}
                  {mine.map(dr => (
                    <PartnerRowEdit key={`new-${dr.key}`} data={data} batch={batch} category={k.id} label={dr.label} reload={reload} onLive={r => onLive(`new-${dr.key}`, r)}
                      onCreated={() => setDrafts(ds => ds.filter(y => y.key !== dr.key))} onDiscard={() => setDrafts(ds => ds.filter(y => y.key !== dr.key))} />
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" class="btn btn--ghost btn--sm" style="align-self:flex-start" onClick={() => add(k.id)}><IconPlus width={16} />Add row</button>
          </section>
        );
      })}
      <p class="muted small">Changes are saved as soon as you leave a field and show on the website within about 5 minutes. Drag rows at ⋮⋮ (or use the arrows) to change the order.</p>
    </div>
    {preview && <TimelinePreview round={round} term={term} rows={previewRows} />}
    </div>
  );
}

type LiveRow = Pick<BatchPartnerRow, "category" | "name" | "text" | "logo_url" | "wide" | "program_date"> & { label: string; session: string; subtitle: string };

/** Live preview of the batch's timeline as on the city page (same rules as CityProgramsPanel.astro → withPartners) */
const USUAL_DATES: ProgramDate[] = [
  { title: "Kickoff Weekend", text: "Get to know your cohort: team building and intro talks." },
  { title: "Partner visits & workshops", when: "Weekly", text: "One visit or workshop per week with our partners: hospitals, labs, companies and startups." },
  { title: "Makeathon", text: "An intensive build weekend. Your team turns its project into a prototype." },
  { title: "Summit", text: "The closing event: final pitches in front of partners and guests." },
];
type PreviewMini = { label?: string; session?: string; name: string; detail: string; logo: string | null; wide: boolean };
type PreviewRow = { date: string; title: string; text: string; accent: boolean; hollow?: boolean; partners: PreviewMini[] };
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }).replace("Sept", "Sep");
function previewDate(p: ProgramDate) {
  if (!p.from) return p.when || "TBA";
  if (!p.to || p.to === p.from) return shortDate(p.from);
  const a = new Date(p.from), b = new Date(p.to);
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${shortDate(p.to)}` : `${shortDate(p.from)}–${shortDate(p.to)}`;
}
function previewRows(dates: ProgramDate[], list: LiveRow[]): PreviewRow[] {
  const row = (p: ProgramDate): PreviewRow => ({ date: previewDate(p), title: p.title, text: [p.from && p.when && `${p.when}.`, p.text].filter(Boolean).join(" "), accent: /makeathon|summit|final/i.test(p.title), partners: [] });
  const mini = (p: LiveRow, rowTitle?: string): PreviewMini => ({
    label: p.label || undefined, session: p.session && p.session !== rowTitle ? p.session : undefined, name: p.name,
    detail: [p.subtitle, p.text].filter(Boolean).join(" · "), logo: p.logo_url, wide: p.wide,
  });
  const rows = dates.map(row);
  const last = (re: RegExp) => rows.reduce((n, x, i) => (re.test(x.title) ? i : n), -1);
  const weeks = new Map<string, LiveRow[]>();
  for (const p of list.filter(x => x.name.trim() || x.session.trim())) {
    let i = rows.findIndex(x => x.title === p.program_date || x.title === p.session);
    if (i < 0 && p.category === "visit" && p.label) {
      if (!weeks.has(p.label)) weeks.set(p.label, []);
      weeks.get(p.label)!.push(p);
      continue;
    }
    if (i < 0 && p.category === "kickoff") i = Math.max(rows.findIndex(x => /kick/i.test(x.title)), 0);
    if (i < 0 && p.category === "finale") i = last(/makeathon|summit|final/i);
    if (i < 0) {
      i = rows.findIndex(x => /visit|workshop|session/i.test(x.title));
      if (i < 0) { i = rows.length ? 1 : 0; rows.splice(i, 0, row(USUAL_DATES[1]!)); }
    }
    if (!rows[i]) continue;
    rows[i]!.partners.push(mini(p, rows[i]!.title));
  }
  if (weeks.size) {
    const week = [...weeks].map(([label, ps]): PreviewRow => {
      const title = [...new Set(ps.map(p => p.session).filter(Boolean))].join(" · ") || "Partner visit";
      return { date: label, title, text: "", accent: false, partners: ps.map(p => ({ ...mini(p, title), label: undefined })) };
    });
    const visits = rows.findIndex(x => /visit|workshop|session/i.test(x.title));
    rows.splice(visits >= 0 ? visits + 1 : Math.max(rows.findIndex(x => /kick/i.test(x.title)) + 1, rows.length ? 1 : 0), 0, ...week);
  }
  return rows;
}
/** WS 26/27 → SS 27, SS 27 → WS 27/28 */
const nextTermOf = (t: string) => {
  const m = /^(WS|SS)\s*(\d{2})/.exec(t);
  if (!m) return "next semester";
  const y = Number(m[2]), yy = (n: number) => String(n % 100).padStart(2, "0");
  return m[1] === "WS" ? `SS ${yy(y + 1)}` : `WS ${yy(y)}/${yy(y + 1)}`;
};
export type Round = WebsiteData["batches"][number] & { fee?: string | null; fee_includes?: string | null };
const VIEWS = [
  { id: "next", label: "Upcoming", caption: "The upcoming batch", help: "From publishing until the kickoff, shown here as while applications are open: application steps, program dates, fee (if any), the partners already on board." },
  { id: "current", label: "Current", caption: "The current batch", help: "From the kickoff until the last program date (only while no newer application is published): program dates, the partners in a box below." },
  { id: "past", label: "Recap", caption: "How the last batch went", help: "After the last program date: the batch in the library of past batches." },
] as const;
function TimelinePreview({ round, term, rows }: { round?: Round; term: string; rows: LiveRow[] }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("next");
  const [picked, setPicked] = useState(0);
  const schedule = round?.schedule?.length ? round.schedule : USUAL_DATES;
  const d = (x?: string | null) => (x ? shortDate(x) : "TBA");
  const steps: PreviewRow[] = [
    { date: d(round?.opens_at), title: "Applications open", text: "Apply online. Open to students of all disciplines.", accent: false, hollow: true, partners: [] },
    { date: d(round?.deadline), title: "Application deadline", text: "Last day to submit your application.", accent: false, hollow: true, partners: [] },
    { date: round?.interviews_from && round.interviews_to ? previewDate({ title: "", from: round.interviews_from, to: round.interviews_to }) : "TBA", title: "Interviews", text: "Short personal conversations. We want to get to know you, not grill you.", accent: false, hollow: true, partners: [] },
    { date: d(round?.decision_by), title: "Final decision", text: "You hear back from us and the cohort is complete.", accent: false, hollow: true, partners: [] },
  ];
  // Upcoming / Current: the timeline without partners, the partners on board in a box below it; Recap: partners in the timeline
  const timeline = [...(view === "next" ? steps : []), ...(view === "past"
    // Recap: without the general "Partner visits & workshops" entry (the weeks / partners say it already)
    ? previewRows(schedule, rows).filter(x => !(/visit|workshop|session/i.test(x.title) && !x.partners.length && !/^week\b/i.test(x.date)))
    : previewRows(schedule, []))];
  const onBoard = rows.filter(x => x.name.trim());
  const pick = picked < onBoard.length ? picked : 0;
  // Fee card: only if the application has a fee (0 = free: no card)
  const fee = Number(parseFee(round?.fee ?? undefined).amount) > 0 ? formatFee(round?.fee ?? undefined) : undefined;
  const included = (round?.fee_includes ?? "").split("\n").map(x => x.trim()).filter(Boolean);
  const v = VIEWS.find(x => x.id === view)!;
  return (
    <aside class="tl-preview card">
      <span class="overline">Website preview</span>
      <div class="tabs tabs--small" role="tablist">
        {VIEWS.map(x => <button role="tab" aria-selected={x.id === view} class={`tab ${x.id === view ? "is-active" : ""}`} onClick={() => setView(x.id)}>{x.label}</button>)}
      </div>
      <p class="muted small">{v.help} Live while you type.{round?.schedule?.length ? "" : " The application has no program dates yet, so the usual ones are shown."}</p>
      <p class="tl-preview__caption">{v.caption} ({term})</p>
      {view === "current" && <p class="tl-running">The program is running right now. Applications for the next batch ({nextTermOf(term)}) will open later.</p>}
      <div class="tl-preview__list">
        {timeline.map(r => (
          <div class="tl-row">
            <span class={`tl-row__date ${r.accent ? "is-accent" : ""}`}>{r.date}</span>
            <span class="tl-row__rail"><span class={`tl-row__dot ${r.hollow ? "is-hollow" : ""}`} /></span>
            <div class="tl-row__body">
              <h4>{r.title}</h4>
              {r.text && <p>{r.text}</p>}
              {r.partners.map(p => (
                <div class="tl-mini">
                  {r.partners.some(x => x.logo) && <span class={`tl-mini__logo ${p.wide ? "is-wide" : ""} ${p.logo ? "" : "is-empty"}`}>{p.logo && <img src={imageUrl(p.logo)} alt="" />}</span>}
                  <span class="tl-mini__text">
                    {p.label && <span class="tl-mini__label">{p.label}</span>}
                    <strong>{p.session ? (p.name ? `${p.session}: ${p.name}` : p.session) : p.name}</strong>
                    {p.detail && <><br />{p.detail}</>}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {view === "next" && fee && (
        <div class="tl-fee">
          <strong class="tl-fee__amount">{fee}</strong>
          <strong class="small">Participation fee, due only after a positive interview and your invitation to the batch.</strong>
          {included.length > 0 && <>
            <span class="small">Included:</span>
            <ul>{included.map(i => <li>{i}</li>)}</ul>
          </>}
        </div>
      )}
      {view !== "past" && onBoard.length > 0 && (
        <div class="tl-board">
          <span class="overline">{view === "next" ? "Already on board for the upcoming batch" : "On board for the current batch"}</span>
          <span class="small">Partners include, but are not limited to, the following. More {view === "next" ? "will" : "can"} join over the semester.</span>
          {onBoard.map((p, i) => (
            <button type="button" class={`tl-board__row ${i === pick ? "is-active" : ""}`} onClick={() => setPicked(i)}>
              <span class={`tl-mini__logo ${p.wide ? "is-wide" : ""}`}>{p.logo_url && <img src={imageUrl(p.logo_url)} alt="" />}</span>
              <strong>{p.name}</strong>
            </button>
          ))}
          {onBoard[pick] && (() => { const p = onBoard[pick]!; return (
            <div class="tl-board__detail">
              {p.logo_url && <span class={`tl-mini__logo ${p.wide ? "is-wide" : ""}`}><img src={imageUrl(p.logo_url)} alt="" /></span>}
              {p.session && <span class="tl-board__when">{p.session}</span>}
              <h4>{p.name}</h4>
              {p.subtitle && <strong class="small">{p.subtitle}</strong>}
              {p.text && <span class="small">{p.text}</span>}
            </div>
          ); })()}
        </div>
      )}
      {view === "next" && <span class="tl-preview__btn">Apply for AIM Connect →</span>}
      {view === "current" && <span class="tl-preview__btn">Tell me when applications open</span>}
    </aside>
  );
}

/** Logo used by nobody else (partners page, other rows)? Then it can be deleted from storage. */
const logoUnused = (data: WebsiteData, url: string | null, except: string) =>
  !!url && ![...data.website_partners, ...data.website_batch_partners.filter(x => x.id !== except)].some(x => x.logo_url === url);

/** One row of the program table: saved (row) or new (no row yet: created as soon as something is typed) */
function PartnerRowEdit(p: {
  data: WebsiteData; batch: Batch; category: PartnerCategory; reload: () => Promise<void>; row?: BatchPartnerRow; label?: string | null;
  cls?: string; dragProps?: Record<string, unknown>; handle?: ComponentChildren; arrows?: ComponentChildren;
  onCreated?: () => void; onDiscard?: () => void; onLive?: (row: LiveRow) => void;
}) {
  const [d, setD] = useState({
    label: p.row?.label ?? p.label ?? "", session: p.row?.session ?? "", subtitle: p.row?.subtitle ?? "",
    name: p.row?.name ?? "", text: p.row?.text ?? "", logo_url: p.row?.logo_url ?? null as string | null, wide: p.row?.wide ?? false,
  });
  const [saving, setSaving] = useState(false);
  const [logo, setLogo] = useState(false);
  useEffect(() => { p.onLive?.({ ...d, category: p.category, program_date: p.row?.program_date ?? null }); }, [JSON.stringify(d)]);
  const id = useRef(p.row?.id);
  const save = async (next: typeof d) => {
    setD(next);
    if (!id.current && !next.session.trim() && !next.name.trim() && !next.text.trim() && !next.subtitle.trim() && !next.logo_url) return;
    setSaving(true);
    await act(async () => {
      const draft = {
        ...(id.current ? { id: id.current } : {}), city: p.batch.city, semester_id: p.batch.semester, category: p.category,
        label: next.label, session: next.session, subtitle: next.subtitle, name: next.name, text: next.text, logo_url: next.logo_url, wide: next.wide,
        ...(id.current ? {} : { program_date: null, sort_order: 0, published: true }),
      } as unknown as Draft<"website_batch_partners">;
      const created = !id.current;
      id.current = await saveEntry("website_batch_partners", draft, p.data.website_batch_partners.map(r => r.slug));
      if (created) {   // new rows go to the end of the batch
        await movePartner(id.current, p.data.website_batch_partners.filter(x => x.city === p.batch.city && x.semester_id === p.batch.semester).length + 1, "batch");
      }
      await p.reload();
      if (created) p.onCreated?.();
    });
    setSaving(false);
  };
  const field = (k: "label" | "session" | "subtitle" | "name" | "text", max: number, placeholder = "") => (
    <input class="input input--cell" maxLength={max} value={d[k]} placeholder={placeholder}
      onInput={e => { const v = e.currentTarget.value; setD(prev => ({ ...prev, [k]: v })); }}
      onChange={e => { const v = e.currentTarget.value; if (v !== (p.row?.[k] ?? "") || !id.current) save({ ...d, [k]: v }); }} />
  );
  const remove = async () => {
    if (!id.current) { p.onDiscard?.(); return; }
    if (!(await confirmDialog({ title: "Delete this row?", message: "It disappears from the website and can't be restored.", confirmLabel: "Delete", danger: true }))) return;
    await act(async () => {
      await deleteEntry("website_batch_partners", id.current!);
      if (logoUnused(p.data, d.logo_url, id.current!)) removeOldImage(d.logo_url);
      await p.reload();
    });
  };
  return (
    <tr class={`${p.cls ?? ""} ${saving ? "is-saving" : ""}`} {...p.dragProps}>
      <td class="ptable__handle">{p.handle}</td>
      <td style="width:110px">{field("label", 40, p.category === "visit" ? "e.g. Week 3" : "e.g. 24 Oct")}</td>
      <td>{field("session", 120, "e.g. Clinic visit")}</td>
      <td>{field("subtitle", 200)}</td>
      <td>{field("name", 120)}</td>
      <td class="ptable__logo">
        <button type="button" class="logo-cell" onClick={() => setLogo(true)} title={d.logo_url ? "Change logo" : "Add logo"}>
          {d.logo_url ? <img src={imageUrl(d.logo_url)} alt="" /> : <span class="muted small">+ Logo</span>}
        </button>
        {logo && <LogoDialog data={p.data} name={d.name} url={d.logo_url} wide={d.wide} folder={`partners/aim-connect/${p.batch.semester}/${p.batch.city}`}
          onClose={() => setLogo(false)}
          onSave={(url, wide) => {
            setLogo(false);
            if (d.logo_url && d.logo_url !== url && id.current && logoUnused(p.data, d.logo_url, id.current)) removeOldImage(d.logo_url);
            save({ ...d, logo_url: url, wide });
          }} />}
      </td>
      <td>{field("text", 400, "Name (role), …")}</td>
      <td class="ptable__end">{p.arrows}<button type="button" class="icon-btn" aria-label="Delete row" title="Delete row" onClick={remove}>×</button></td>
    </tr>
  );
}

/** Logo of a row: upload one or take one we already have */
function LogoDialog(p: { data: WebsiteData; name: string; url: string | null; wide: boolean; folder: string; onClose: () => void; onSave: (url: string | null, wide: boolean) => void }) {
  const [wide, setWide] = useState(p.wide);
  const [busy, setBusy] = useState(false);
  const known = [...p.data.website_partners, ...p.data.website_batch_partners].filter(x => x.logo_url).map(x => ({ name: x.name.trim(), url: x.logo_url! }));
  const upload = async (file: File) => {
    setBusy(true);
    const url = await act(() => uploadImage(file, p.folder, p.name || "logo"));
    setBusy(false);
    if (url) p.onSave(url, wide);
  };
  return (
    <Modal title="Logo" onClose={p.onClose} wide>
      <div class="row" style="gap:12px; flex-wrap:wrap">
        <label class="btn btn--secondary btn--sm">{busy ? "Uploading…" : "Upload a logo"}
          <input type="file" accept={IMAGE_ACCEPT} hidden disabled={busy} onChange={e => { const f = e.currentTarget.files?.[0]; if (f) upload(f); }} /></label>
        {p.url && <button type="button" class="btn btn--ghost btn--sm" onClick={() => p.onSave(null, wide)}>Remove logo</button>}
        <label class="check"><input type="checkbox" checked={wide} onChange={e => { setWide(e.currentTarget.checked); if (p.url) p.onSave(p.url, e.currentTarget.checked); }} /><span>Wide logo (the name written out, not a symbol)</span></label>
      </div>
      <span class="field__help">SVG or PNG with a transparent or white background. Or take one we already have:</span>
      <LogoPicker logos={known} value={p.url} onPick={url => p.onSave(url, wide)} />
    </Modal>
  );
}

/** Logos we already have, with a preview: each company once, really different versions side by side
 *  (copies of the same file count once) */
export function LogoPicker({ logos, value, onPick }: { logos: { name: string; url: string }[]; value: string | null; onPick: (url: string) => void }) {
  const [q, setQ] = useState("");
  const [same, setSame] = useState<Map<string, string>>(new Map());   // url → first url with the same file
  const urls = [...new Set(logos.map(x => x.url))];
  useEffect(() => {
    let stop = false;
    Promise.all(urls.map(u => fetch(u).then(r => r.arrayBuffer()).then(b => crypto.subtle.digest("SHA-1", b))
      .then(h => Array.from(new Uint8Array(h), x => x.toString(16)).join("")).catch(() => u)))
      .then(hashes => {
        if (stop) return;
        const first = new Map<string, string>();
        setSame(new Map(urls.map((u, i) => { if (!first.has(hashes[i]!)) first.set(hashes[i]!, u); return [u, first.get(hashes[i]!)!]; })));
      });
    return () => { stop = true; };
  }, []);
  const groups = new Map<string, { name: string; urls: string[] }>();
  for (const x of logos) {
    const key = x.name.toLowerCase(), url = same.get(x.url) ?? x.url;
    if (!groups.has(key)) groups.set(key, { name: x.name, urls: [] });
    if (!groups.get(key)!.urls.includes(url)) groups.get(key)!.urls.push(url);
  }
  const shown = [...groups.values()].filter(g => g.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div class="logo-picker stack-s">
      <input class="input" style="max-width:340px" placeholder="Search by name…" value={q} onInput={x => setQ(x.currentTarget.value)} autoFocus />
      <div class="logo-picker__grid">
        {shown.flatMap(g => g.urls.map((url, i) => (
          <button type="button" class={`logo-version ${value && (same.get(value) ?? value) === url ? "is-active" : ""}`} title={g.name} onClick={() => onPick(url)}>
            <img src={url} alt="" loading="lazy" />
            <span>{g.name}{g.urls.length > 1 ? ` (${i + 1})` : ""}</span>
          </button>
        )))}
        {!shown.length && <span class="muted small">No logo with this name.</span>}
      </div>
    </div>
  );
}

/** AIM Connect application → Setup & dates: the partners of this batch on the city page, with the live preview */
export function CityProgramPartners({ location, semester, round }: { location: string; semester: string; round: Omit<Round, "id" | "location_id" | "semester_id"> }) {
  const [data, setData] = useState<WebsiteData | null>(null);
  const [error, setError] = useState("");
  const reload = async () => setData(await loadWebsite());
  useEffect(() => { reload().catch(e => setError(e instanceof Error ? e.message : String(e))); }, []);
  // Opened from Website → AIM Connect city programs: go straight to the partners
  const loaded = !!data;
  useEffect(() => { if (loaded && window.location.hash === "#partners") document.getElementById("partners")?.scrollIntoView(); }, [loaded]);
  if (error) return <div class="empty">Could not load the partners: {error}</div>;
  if (!data) return <div class="loading loading--inline" role="status" aria-label="Loading"><span /></div>;
  const city = data.locations.find(l => l.name === location || l.id === location)?.id ?? location;
  const term = data.semesters.find(x => x.label === semester || x.id === semester)?.id ?? semester;
  return <BatchView data={data} batch={{ city, semester: term }} reload={reload} round={{ id: "", location_id: city, semester_id: term, ...round }} />;
}
