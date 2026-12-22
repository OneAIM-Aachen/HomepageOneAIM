// A network profile: name, photo, contact data, studies, the OneAIM
// programs/events someone took part in and their team history. Nothing
// else (no emails, CVs, answers, declined applications).
// Used by the team portal (Network page) and the network site (/network),
// where the data comes from the database function network_directory().
import type { ComponentChildren } from "preact";
import { companyPeriod, researchGroupName } from "../../lib/affiliations";
import { formatPhone } from "../../lib/contact";
import { webUrl } from "../../lib/fields";
import { fmtMonth, roleLabel } from "../../lib/teamRoles";
import type { CompanyEntry, Publication, ResearchGroupEntry, RoleEntry, TeamMember } from "../../lib/types";
import { Avatar, Drawer } from "../ui/Ui";

export interface Participation {
  title: string;
  program: string;
  city: string;
  semester: string;
  /** Event without selection (instant registration) */
  event: boolean;
}

export interface NetworkProfile {
  key: string;
  name: string;
  photo?: string;
  email?: string;
  phone?: string;
  /** Own profile: whether email / phone are shown to other network members (team always sees them) */
  showEmail?: boolean;
  showPhone?: boolean;
  linkedin?: string;
  universities: string[];
  studyPrograms: string[];
  companies: CompanyEntry[];
  researchGroups: ResearchGroupEntry[];
  publications: Publication[];
  semester?: string;
  degree?: string;
  /** Accepted / confirmed only, newest first */
  participations: Participation[];
  team?: { status: TeamMember["status"]; city: string; label: string; alumniSince?: string; history: RoleEntry[] };
  /** Team area only: links to the full CRM profile and the team profile */
  personId?: string;
  memberId?: string;
}

const HEADING_COLOR = "color:var(--color-text-heading)";
const TWO_COLUMNS = "display:grid;grid-template-columns:1fr 1fr;gap:14px 20px";

export function ProfileDrawer({ r: person, onClose, foot }: {
  r: NetworkProfile; onClose: () => void; foot?: ComponentChildren;
}) {
  const programs = person.participations.filter(p => !p.event);
  const events = person.participations.filter(p => p.event);
  const phone = formatPhone(person.phone);
  const head = (
    <div class="row" style="flex-wrap:nowrap">
      <Avatar name={person.name} src={person.photo} large />
      <div style="min-width:0">
        <h2 style="font-size:1.25rem">{person.name}</h2>
        <span class="muted small">{subtitle(person.team)}</span>
      </div>
    </div>
  );

  return (
    <Drawer onClose={onClose} head={head} foot={foot}>
      <Section title="Contact">
        <dl class="qa" style={TWO_COLUMNS}>
          <Fact label="Email">{person.email && <a href={`mailto:${person.email}`}>{person.email}</a>}</Fact>
          <Fact label="Phone">{phone && <a href={`tel:${phone.replace(/\s+/g, "")}`}>{phone}</a>}</Fact>
          <Fact label="LinkedIn">{person.linkedin && <LinkedInLink address={person.linkedin} />}</Fact>
        </dl>
      </Section>

      <Section title="Studies">
        <dl class="qa" style={TWO_COLUMNS}>
          <Fact label="University affiliations">{person.universities.join(", ")}</Fact>
          <Fact label="Study programs">{person.studyPrograms.join(", ")}</Fact>
          <Fact label="Degree level">{person.degree}</Fact>
        </dl>
      </Section>

      <Section title="Companies">
        {person.companies.length > 0 ? (
          <ol class="history">
            {newestFirst(person.companies).map(entry => (
              <HistoryItem title={entry.company} more={entry.position} below={companyPeriod(entry)} />
            ))}
          </ol>
        ) : <p class="muted small">No company affiliations yet.</p>}
      </Section>

      {person.researchGroups.length > 0 && (
        <Section title="Research groups">
          <ol class="history">
            {newestFirst(person.researchGroups).map(entry => (
              <HistoryItem title={researchGroupName(entry)} more={entry.role}
                below={[entry.university, companyPeriod(entry)].filter(Boolean).join(" · ")} />
            ))}
          </ol>
        </Section>
      )}

      {person.publications.length > 0 && (
        <Section title="Publications">
          <ul class="stack-s" style="margin:0;padding-left:18px">
            {[...person.publications].sort((a, b) => Number(b.year) - Number(a.year)).map(publication => (
              <li class="small"><PublicationTitle of={publication} /><span class="muted"> · {publication.year}</span></li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="OneAIM programs">
        {programs.length > 0
          ? <ParticipationList items={programs} />
          : <p class="muted small">No program participation yet.</p>}
      </Section>

      {events.length > 0 && <Section title="Events attended"><ParticipationList items={events} /></Section>}

      {person.team && <TeamHistory team={person.team} />}
    </Drawer>
  );
}

function subtitle(team: NetworkProfile["team"]): string {
  if (!team) return "OneAIM network";
  return `${team.status === "active" ? team.label : "Team alumni"} · OneAIM ${team.city}`;
}

/** Entries without an end (still there) come first */
function newestFirst<T extends { from: string; to?: string }>(entries: T[]): T[] {
  const end = (entry: T) => entry.to ?? "9999";
  return [...entries].sort((a, b) => end(b).localeCompare(end(a)) || b.from.localeCompare(a.from));
}

// ── Pieces ───────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: ComponentChildren }) {
  return <section class="stack-s"><h3>{title}</h3>{children}</section>;
}

/** Label and value; "–" when there is nothing */
function Fact({ label, children }: { label: string; children: ComponentChildren }) {
  return <div><dt>{label}</dt><dd>{children || "–"}</dd></div>;
}

/** The address as a link without "https://www."; text that isn't a web address stays text */
function LinkedInLink({ address }: { address: string }) {
  const href = webUrl(address);
  if (!href) return <>{address}</>;
  const shown = address.replace(/^https?:\/\/(www\.)?/, "");
  return <a href={href} target="_blank" rel="noopener noreferrer">{shown}</a>;
}

function PublicationTitle({ of: { title, url } }: { of: Publication }) {
  if (url) return <a href={url} target="_blank" rel="noopener">{title}</a>;
  return <strong style={HEADING_COLOR}>{title}</strong>;
}

function ParticipationList({ items }: { items: Participation[] }) {
  return (
    <ul class="stack-s" style="list-style:none;padding:0;margin:0">
      {items.map(item => (
        <li>
          <strong style={HEADING_COLOR}>{item.title}</strong>
          <span class="muted small"> · {item.city} · {item.semester}</span>
        </li>
      ))}
    </ul>
  );
}

function TeamHistory({ team }: { team: NonNullable<NetworkProfile["team"]> }) {
  const since = team.alumniSince ? ` since ${fmtMonth(team.alumniSince)}` : "";
  return (
    <Section title="In the OneAIM team">
      {team.status === "alumni" && <p class="muted small">Team alumni{since}.</p>}
      <ol class="history">
        {[...team.history].reverse().map(entry => (
          <HistoryItem title={roleLabel(entry)}
            more={[entry.city, entry.role !== "lead" && entry.department].filter(Boolean).join(" · ")}
            below={`${fmtMonth(entry.from)} – ${entry.to ? fmtMonth(entry.to) : "today"}`} />
        ))}
        {team.history.length === 0 && <li class="muted small">No positions recorded yet.</li>}
      </ol>
    </Section>
  );
}

function HistoryItem({ title, more, below }: { title: string; more: string; below: string }) {
  return (
    <li class="history__item">
      <span class="history__dot" />
      <div style="flex:1;min-width:0">
        <strong style={HEADING_COLOR}>{title}</strong><span class="muted"> · {more}</span>
        <div class="muted small">{below}</div>
      </div>
    </li>
  );
}
