// Live preview of an AIM Connect batch as on the city page: before, during and after the program.
import { useState } from "preact/hooks";
import { formatFee, parseFee } from "../../../lib/fields";
import { imageUrl } from "../../../lib/images";
import {
  applicationSteps, isEmptyVisits, nextTerm, timelineRows, USUAL_DATES, type LiveRow, type Round, type TimelinePartner,
  type TimelineRow,
} from "./timeline";

const VIEWS = [
  {
    id: "next", label: "Upcoming", caption: "The upcoming batch",
    help: "From publishing until the kickoff, shown here as while applications are open: application steps, program dates, "
      + "fee (if any), the partners already on board.",
  },
  {
    id: "current", label: "Current", caption: "The current batch",
    help: "From the kickoff until the last program date (only while no newer application is published): program dates, the "
      + "partners in a box below.",
  },
  {
    id: "past", label: "Recap", caption: "How the last batch went",
    help: "After the last program date: the batch in the library of past batches.",
  },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** The recap has the partners in the timeline; before that they are in a box below it */
function timelineOf(view: View, partners: LiveRow[], round?: Round): TimelineRow[] {
  const dates = round?.schedule?.length ? round.schedule : USUAL_DATES;
  if (view === "past") return timelineRows(dates, partners).filter(row => !isEmptyVisits(row));
  const program = timelineRows(dates, []);
  return view === "next" ? [...applicationSteps(round), ...program] : program;
}

/** `term`: the semester, e.g. "WS 26/27" */
export function TimelinePreview({ round, term, rows }: { round?: Round; term: string; rows: LiveRow[] }) {
  const [view, setView] = useState<View>("next");
  const [picked, setPicked] = useState(0);
  const { caption, help } = VIEWS.find(v => v.id === view)!;
  const usualDates = round?.schedule?.length ? "" : " The application has no program dates yet, so the usual ones are shown.";
  const onBoard = rows.filter(r => r.name.trim());
  return (
    <aside class="tl-preview card">
      <span class="overline">Website preview</span>
      <div class="tabs tabs--small" role="tablist">
        {VIEWS.map(v => (
          <button role="tab" aria-selected={v.id === view} class={`tab ${v.id === view ? "is-active" : ""}`}
            onClick={() => setView(v.id)}>{v.label}</button>
        ))}
      </div>
      <p class="muted small">{help} Live while you type.{usualDates}</p>
      <p class="tl-preview__caption">{caption} ({term})</p>
      {view === "current" && (
        <p class="tl-running">
          The program is running right now. Applications for the next batch ({nextTerm(term)}) will open later.
        </p>
      )}
      <div class="tl-preview__list">
        {timelineOf(view, rows, round).map(row => <TimelineItem row={row} />)}
      </div>
      {view === "next" && <FeeCard round={round} />}
      {view !== "past" && onBoard.length > 0 && (
        <OnBoard partners={onBoard} upcoming={view === "next"} picked={picked} onPick={setPicked} />
      )}
      {view === "next" && <span class="tl-preview__btn">Apply for AIM Connect →</span>}
      {view === "current" && <span class="tl-preview__btn">Tell me when applications open</span>}
    </aside>
  );
}

function TimelineItem({ row }: { row: TimelineRow }) {
  const withLogos = row.partners.some(p => p.logo);
  return (
    <div class="tl-row">
      <span class={`tl-row__date ${row.accent ? "is-accent" : ""}`}>{row.date}</span>
      <span class="tl-row__rail"><span class={`tl-row__dot ${row.hollow ? "is-hollow" : ""}`} /></span>
      <div class="tl-row__body">
        <h4>{row.title}</h4>
        {row.text && <p>{row.text}</p>}
        {row.partners.map(p => (
          <div class="tl-mini">
            {withLogos && <Logo url={p.logo} wide={p.wide} class={p.logo ? "" : "is-empty"} />}
            <span class="tl-mini__text">
              {p.label && <span class="tl-mini__label">{p.label}</span>}
              <strong>{partnerTitle(p)}</strong>
              {p.detail && <><br />{p.detail}</>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** "Clinic visit: LMU Klinikum", or only one of the two */
const partnerTitle = ({ session, name }: TimelinePartner) => [session, name].filter(Boolean).join(": ");

function Logo({ url, wide, class: extra = "" }: { url: string | null; wide: boolean; class?: string }) {
  return (
    <span class={`tl-mini__logo ${wide ? "is-wide" : ""} ${extra}`}>{url && <img src={imageUrl(url)} alt="" />}</span>
  );
}

/** Only if the application has a fee (0 = free: no card) */
function FeeCard({ round }: { round?: Round }) {
  const fee = round?.fee ?? undefined;
  if (!Number(parseFee(fee).amount)) return null;
  const included = (round?.fee_includes ?? "").split("\n").map(item => item.trim()).filter(Boolean);
  return (
    <div class="tl-fee">
      <strong class="tl-fee__amount">{formatFee(fee)}</strong>
      <strong class="small">
        Participation fee, due only after a positive interview and your invitation to the batch.
      </strong>
      {included.length > 0 && (
        <>
          <span class="small">Included:</span>
          <ul>{included.map(item => <li>{item}</li>)}</ul>
        </>
      )}
    </div>
  );
}

/** The partners of the batch; a click shows the details of one */
function OnBoard({ partners, upcoming, picked, onPick }: {
  partners: LiveRow[]; upcoming: boolean; picked: number; onPick: (index: number) => void;
}) {
  const shown = partners[picked] ?? partners[0]!;
  return (
    <div class="tl-board">
      <span class="overline">{upcoming ? "Already on board for the upcoming batch" : "On board for the current batch"}</span>
      <span class="small">
        Partners include, but are not limited to, the following. More {upcoming ? "will" : "can"} join over the semester.
      </span>
      {partners.map((p, i) => (
        <button type="button" class={`tl-board__row ${p === shown ? "is-active" : ""}`} onClick={() => onPick(i)}>
          <Logo url={p.logo_url} wide={p.wide} />
          <strong>{p.name}</strong>
        </button>
      ))}
      <PartnerDetail partner={shown} />
    </div>
  );
}

function PartnerDetail({ partner }: { partner: LiveRow }) {
  return (
    <div class="tl-board__detail">
      {partner.logo_url && <Logo url={partner.logo_url} wide={partner.wide} />}
      {partner.session && <span class="tl-board__when">{partner.session}</span>}
      <h4>{partner.name}</h4>
      {partner.subtitle && <strong class="small">{partner.subtitle}</strong>}
      {partner.text && <span class="small">{partner.text}</span>}
    </div>
  );
}
