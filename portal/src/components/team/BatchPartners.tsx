// The AIM Connect partners of one application (a "batch": city + semester).
// Used by the Website page and by an application's "Setup & dates".
import { useEffect, useState } from "preact/hooks";
import { friendlyError } from "../../lib/supabase";
import {
  loadWebsite, movePartner, PARTNER_CATEGORIES, type BatchPartnerRow, type PartnerCategory, type WebsiteData,
} from "../../lib/website";
import { act } from "../ui/Ui";
import { IconPlus } from "../ui/Icons";
import type { Batch } from "./website/BatchBoxes";
import { PartnerRowEdit } from "./website/PartnerRowEdit";
import type { LiveRow, Round } from "./website/timeline";
import { TimelinePreview } from "./website/TimelinePreview";

/** A row that was added but has nothing in it yet */
interface NewRow { key: string; category: PartnerCategory; label?: string }

const asLiveRow = (p: BatchPartnerRow): LiveRow =>
  ({ ...p, label: p.label ?? "", session: p.session ?? "", subtitle: p.subtitle ?? "" });

/** One application: its program as tables (Kickoff, semester visits, Makeathon / Summit), edited in place.
 *  Every change is saved when leaving the field; the website shows rows with a session or a company.
 *  `round`: dates not saved yet, for the preview. */
export function BatchView({ data, batch, reload, round }: {
  data: WebsiteData; batch: Batch; reload: () => Promise<void>; round?: Round;
}) {
  const partners = data.website_batch_partners
    .filter(p => p.city === batch.city && p.semester_id === batch.semester)
    .sort((a, b) => a.sort_order - b.sort_order);
  const [newRows, setNewRows] = useState<NewRow[]>([]);
  // What is typed right now (also before it is saved), for the live preview
  const [live, setLive] = useState<Record<string, LiveRow>>({});
  const [preview, setPreview] = useState(true);
  const [dragged, setDragged] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  /** Moves a partner to the place of another one */
  const move = async (id: string, target: string) => {
    if (id === target || moving) return;
    setMoving(true);
    await act(async () => {
      await movePartner(id, partners.findIndex(p => p.id === target) + 1, "batch");
      await reload();
    });
    setMoving(false);
  };
  const add = (category: PartnerCategory) => {
    const count = [...partners, ...newRows].filter(r => r.category === category).length;
    const label = category === "visit" ? `Week ${count + 1}` : undefined;
    setNewRows([...newRows, { key: `new-${Date.now()}`, category, label }]);
  };
  const shared = {
    data, batch, reload, moving, dragged,
    onDrag: setDragged,
    onMove: move,
    onLive: (key: string, row: LiveRow) => setLive(old => ({ ...old, [key]: row })),
    onNewRowDone: (key: string) => setNewRows(old => old.filter(r => r.key !== key)),
  };
  const liveRows = [
    ...partners.map(p => live[p.id] ?? asLiveRow(p)),
    ...newRows.flatMap(r => live[r.key] ?? []),
  ];
  return (
    <div class={`batch-edit ${preview ? "with-preview" : ""}`}>
      <div class="stack">
        <div class="row" style="justify-content:flex-end">
          <button type="button" class="btn btn--secondary btn--sm" onClick={() => setPreview(!preview)}>
            {preview ? "Hide preview" : "Show website preview"}
          </button>
        </div>
        {PARTNER_CATEGORIES.map(category => (
          <section class="card stack-s">
            <div>
              <h3 style="font-size:1.05rem">{category.label}</h3>
              <span class="muted small">{category.help}</span>
            </div>
            <ProgramTable {...shared} category={category.id} partners={partners.filter(p => p.category === category.id)}
              newRows={newRows.filter(r => r.category === category.id)} />
            <button type="button" class="btn btn--ghost btn--sm" style="align-self:flex-start" onClick={() => add(category.id)}>
              <IconPlus width={16} />Add row
            </button>
          </section>
        ))}
        <p class="muted small">
          Changes are saved as soon as you leave a field and show on the website within about 5 minutes. Drag rows at ⋮⋮ (or use
          the arrows) to change the order.
        </p>
      </div>
      {preview && (
        <TimelinePreview rows={liveRows}
          round={round ?? data.batches.find(b => b.location_id === batch.city && b.semester_id === batch.semester)}
          term={data.semesters.find(s => s.id === batch.semester)?.label ?? batch.semester} />
      )}
    </div>
  );
}

/** One part of the program; its rows can be dragged into another order */
function ProgramTable({
  data, batch, category, partners, newRows, reload, dragged, onDrag, moving, onMove, onLive, onNewRowDone,
}: {
  data: WebsiteData; batch: Batch; category: PartnerCategory; partners: BatchPartnerRow[]; newRows: NewRow[];
  reload: () => Promise<void>;
  /** Row being dragged right now, maybe one of another table */
  dragged: string | null; onDrag: (id: string | null) => void;
  /** An order is being saved */
  moving: boolean; onMove: (id: string, target: string) => void;
  onLive: (key: string, row: LiveRow) => void;
  /** The new row was saved or removed again */
  onNewRowDone: (key: string) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const endDrag = () => {
    onDrag(null);
    setOver(null);
  };
  const dropZone = (id: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!partners.some(p => p.id === dragged)) return;
      e.preventDefault();
      setOver(id);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      endDrag();
      if (dragged) onMove(dragged, id);
    },
  });
  const dragClass = (id: string) => {
    if (dragged === id) return "is-dragging";
    return dragged && over === id ? "is-over" : "";
  };
  const handle = (id: string) => (
    <span class="web-drag__handle" draggable={!moving} title="Drag to change the order" onDragEnd={endDrag}
      onDragStart={e => {
        onDrag(id);
        e.dataTransfer?.setData("text/plain", id);
      }}>⋮⋮</span>
  );
  /** `up` / `down`: the partners above and below, if there are any */
  const arrows = (id: string, up?: BatchPartnerRow, down?: BatchPartnerRow) => (
    <span class="web-drag__arrows">
      <button type="button" class="icon-btn" aria-label="Move up" disabled={moving || !up}
        onClick={() => onMove(id, up!.id)}>↑</button>
      <button type="button" class="icon-btn" aria-label="Move down" disabled={moving || !down}
        onClick={() => onMove(id, down!.id)}>↓</button>
    </span>
  );
  const shared = { data, batch, category, reload };
  return (
    <div class="ptable-wrap">
      <table class="ptable">
        <thead>
          <tr>
            <th /><th>Date / week</th><th>Session name</th><th>Subtitle</th><th>Association / company</th><th>Logo</th>
            <th>Person(s)</th><th />
          </tr>
        </thead>
        <tbody>
          {partners.map((p, i) => (
            <PartnerRowEdit key={p.id} {...shared} row={p} onLive={row => onLive(p.id, row)} class={dragClass(p.id)}
              dropZone={dropZone(p.id)} handle={handle(p.id)} arrows={arrows(p.id, partners[i - 1], partners[i + 1])} />
          ))}
          {newRows.map(({ key, label }) => (
            <PartnerRowEdit key={key} {...shared} label={label} onLive={row => onLive(key, row)}
              onCreated={() => onNewRowDone(key)} onDiscard={() => onNewRowDone(key)} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** AIM Connect application → Setup & dates: the partners of this batch on the city page, with the live preview */
export function CityProgramPartners({ location, semester, round }: {
  location: string; semester: string; round: Omit<Round, "id" | "location_id" | "semester_id">;
}) {
  const [data, setData] = useState<WebsiteData | null>(null);
  const [error, setError] = useState("");
  const reload = async () => setData(await loadWebsite());
  useEffect(() => { reload().catch(e => setError(friendlyError(e))); }, []);

  // Opened from Website → AIM Connect city programs: go straight to the partners
  const loaded = !!data;
  useEffect(() => {
    if (loaded && window.location.hash === "#partners") document.getElementById("partners")?.scrollIntoView();
  }, [loaded]);

  if (error) return <div class="empty">Could not load the partners: {error}</div>;
  if (!data) return <div class="loading loading--inline" role="status" aria-label="Loading"><span /></div>;
  const city = data.locations.find(l => l.name === location || l.id === location)?.id ?? location;
  const term = data.semesters.find(s => s.label === semester || s.id === semester)?.id ?? semester;
  return (
    <BatchView data={data} batch={{ city, semester: term }} reload={reload}
      round={{ id: "", location_id: city, semester_id: term, ...round }} />
  );
}
