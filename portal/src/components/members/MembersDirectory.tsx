// Network site: everyone in the OneAIM network, as cards. Clicking opens the
// network profile (contact, studies, OneAIM programs and team history).
import { useEffect, useMemo, useState } from "preact/hooks";
import { isDemo } from "../../lib/demoMode";
import { fetchDirectory } from "../../lib/members";
import { fetchFormOptions, fetchPublicTagLists } from "../../lib/public";
import { friendlyError } from "../../lib/supabase";
import type { FormOptions } from "../../lib/types";
import { FilterSearch, matchesFilter } from "../apply/ListPicker";
import type { NetworkProfile } from "../network/Profile";
import { Avatar, SearchInput, toast } from "../ui/Ui";
import { MembersShell } from "./MembersShell";

export default function MembersDirectory() {
  return <MembersShell active="directory">{() => <Directory />}</MembersShell>;
}

async function loadProfiles(): Promise<NetworkProfile[]> {
  const real = await fetchDirectory();
  const demo = isDemo() ? await loadDemoProfiles(real) : [];
  return [...real, ...demo].sort((a, b) => a.name.localeCompare(b.name));
}

/** Demo data (test site only): made-up members from all cities, only in this browser */
async function loadDemoProfiles(real: NetworkProfile[]): Promise<NetworkProfile[]> {
  const [{ demoProfiles }, tags] = await Promise.all([import("../../lib/demoNetwork"), fetchPublicTagLists()]);
  return demoProfiles(tags, real.some(isOnTeam));
}

const isOnTeam = (p: NetworkProfile) => p.team?.status === "active";
const isAlumni = (p: NetworkProfile) => p.team?.status === "alumni";
const isParticipant = (p: NetworkProfile) => p.participations.some(x => !x.event);

const WHO = [
  { label: "Everyone", matches: () => true },
  { label: "Participants", matches: isParticipant },
  { label: "Team", matches: isOnTeam },
  { label: "Alumni", matches: isAlumni },
];

const sortedNames = (names: (string | undefined)[]) => [...new Set(names.filter(name => !!name) as string[])].sort();

/** What the filters offer: names that occur in the network, with abbreviations from the lists */
function filterOptions(profiles: NetworkProfile[], lists: FormOptions | null) {
  return {
    cities: sortedNames(profiles.flatMap(p => [p.team?.city, ...p.participations.map(x => x.city)])),
    programs: sortedNames(profiles.flatMap(p => p.participations.map(x => x.program))),
    universities: sortedNames(profiles.flatMap(p => p.universities))
      .map(name => ({ name, terms: lists?.universities.find(u => u.name === name)?.aliases })),
    studies: sortedNames(profiles.flatMap(p => p.studyPrograms))
      .map(name => ({ name, group: lists?.studyPrograms.find(s => s.name === name)?.category })),
    companies: sortedNames(profiles.flatMap(p => p.companies.map(c => c.company)))
      .map(name => ({ name, terms: lists?.companies.find(c => c.name === name)?.aliases })),
  };
}

function Directory() {
  const [all, setAll] = useState<NetworkProfile[] | null>(null);
  const [lists, setLists] = useState<FormOptions | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [who, setWho] = useState(WHO[0]!);
  const [city, setCity] = useState("");
  const [program, setProgram] = useState("");
  const [university, setUniversity] = useState("");
  const [company, setCompany] = useState("");
  const [study, setStudy] = useState("");
  /** Key of the open profile */
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    fetchFormOptions().then(setLists);
    loadProfiles().then(setAll).catch(e => setError(friendlyError(e)));
  }, []);
  const options = useMemo(() => filterOptions(all ?? [], lists), [all, lists]);

  if (error) return <div class="empty">{error}</div>;
  if (!all) return <div class="loading" role="status" aria-label="Loading"><span /></div>;

  const searched = search.trim().toLowerCase();
  const shown = all.filter(p => (
    p.name.toLowerCase().includes(searched)
    && who.matches(p)
    && (!city || p.team?.city === city || p.participations.some(x => x.city === city))
    && (!program || p.participations.some(x => x.program === program))
    && matchesFilter(p.studyPrograms, study, options.studies)
    && matchesFilter(p.universities, university, options.universities)
    && matchesFilter(p.companies.map(c => c.company), company, options.companies)
  ));
  const openProfile = all.find(p => p.key === open);

  return (
    <div class="stack" style="gap:20px">
      <header class="stack-s">
        <p class="overline">OneAIM network</p>
        <h1>Members</h1>
        <p class="muted">
          {all.length} participants, team members and alumni. Find people, see what they study and get in touch.
        </p>
      </header>

      <div class="row">
        <div style="position:relative;flex:1;min-width:220px">
          <SearchInput value={search} onInput={setSearch} placeholder="Search name…" label="Search members by name" />
        </div>
        <Filter label="All cities" value={city} onChange={setCity} options={options.cities} />
        <Filter label="All programs" value={program} onChange={setProgram} options={options.programs} />
      </div>
      <div class="row">
        <FilterSearch label="Study program" value={study} onChange={setStudy} options={options.studies} />
        <FilterSearch label="University" value={university} onChange={setUniversity} options={options.universities} />
        <FilterSearch label="Company" value={company} onChange={setCompany} options={options.companies} />
      </div>
      <div class="row" style="gap:6px" role="group" aria-label="Who">
        {WHO.map(group => (
          <button class={`chip-btn ${who === group ? "is-active" : ""}`} onClick={() => setWho(group)}>
            {group.label} <span class="chip-btn__count">{all.filter(group.matches).length}</span>
          </button>
        ))}
      </div>

      <div class="member-grid">{shown.map(p => <MemberCard profile={p} onOpen={() => setOpen(p.key)} />)}</div>
      {shown.length === 0 && <div class="empty">Nobody matches these filters.</div>}

      <ProfileWindow profile={openProfile} onClose={() => setOpen(null)} />
    </div>
  );
}

function Filter({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: string[];
}) {
  return (
    <select class="input input--sm" style="width:auto" value={value} aria-label={label}
      onChange={e => onChange(e.currentTarget.value)}>
      <option value="">{label}</option>
      {options.map(option => <option>{option}</option>)}
    </select>
  );
}

/** Line below the name: the position in the team, else the last two programs */
function cardSubtitle({ team, participations }: NetworkProfile): string {
  if (team?.status === "active") return `${team.label} · ${team.city}`;
  if (team) return `Team alumni · ${team.city}`;
  return participations.filter(x => !x.event).slice(0, 2).map(x => `${x.program} ${x.semester}`).join(", ");
}

function MemberCard({ profile, onOpen }: { profile: NetworkProfile; onOpen: () => void }) {
  // The non-breaking space keeps the line, so all cards have the same height
  const studies = [profile.studyPrograms[0], profile.universities[0]].filter(Boolean).join(" · ");
  return (
    <button class="member-card" onClick={onOpen}>
      <Avatar name={profile.name} src={profile.photo} large />
      <strong>{profile.name}</strong>
      <span class="muted small">{cardSubtitle(profile)}</span>
      <span class="small member-card__study">{studies || "\u00a0"}</span>
    </button>
  );
}

// The profile window brings the phone number library. It's loaded once the members are shown, so
// the page doesn't wait for it; a click before that opens the profile as soon as it has arrived.
const loadDrawer = () => import("../network/Profile").then(m => m.ProfileDrawer);
type ProfileDrawer = Awaited<ReturnType<typeof loadDrawer>>;

function ProfileWindow({ profile, onClose }: { profile: NetworkProfile | undefined; onClose: () => void }) {
  const [Drawer, setDrawer] = useState<ProfileDrawer | null>(null);
  const wanted = !!profile;
  useEffect(() => {
    if (Drawer) return;
    loadDrawer().then(drawer => setDrawer(() => drawer)).catch(() => {
      if (!wanted) return;
      toast("This profile could not be opened. Please reload the page and try again.");
      onClose();
    });
  }, [wanted]);
  return Drawer && profile ? <Drawer r={profile} onClose={onClose} /> : null;
}
