// The made-up data of demo mode (switch: lib/demoMode.ts): ~700 applications
// from all cities, programs and rounds plus a team, to try out Insights,
// network and lists.
import type {
  Application, CompanyEntry, Department, Person, Pipeline, ReviewStage, State, Submission, SubmissionStatus, TeamMember, TeamRole,
} from "./types";
import { defaultScorecards, defaultTemplates } from "./fields";

// Small deterministic random generator, so the demo looks the same every time
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  "Lena", "Jonas", "Amira", "Paul", "Sofia", "Max", "Hannah", "Luca", "Elif", "Felix", "Clara", "David", "Mia", "Noah",
  "Emma", "Leon", "Aylin", "Tim", "Laura", "Ben", "Nora", "Julian", "Marie", "Samuel", "Anna", "Moritz", "Ida", "Ella", "Finn",
  "Sara", "Yusuf", "Lea", "Jakob", "Chiara", "Tom", "Maja", "Ole", "Zoe", "Henrik", "Priya", "Kenji", "Fatima", "Mateo", "Ines",
];
const LAST = [
  "Hoffmann", "Becker", "Haddad", "Schneider", "Rossi", "Weber", "Fischer", "Moretti", "Yilmaz", "Wagner", "Neumann",
  "Kowalski", "Schulz", "Klein", "Richter", "Braun", "Demir", "Krüger", "Zimmermann", "Hartmann", "Lange", "Schmitt", "Koch",
  "Adeyemi", "Wolf", "Schäfer", "Lindqvist", "Bauer", "Vogel", "Novak", "Arslan", "Krause", "Huber", "Bianchi", "Jansen",
  "Tanaka",
];

// [value, weight]
type W<T> = [T, number][];

// Home universities per city
const HOME: Record<string, W<string>> = {
  Munich: [["Technical University of Munich (TUM)", 48], ["LMU Munich", 34], ["Munich University of Applied Sciences (HM)", 12],
    ["University of the Bundeswehr Munich", 3], ["University of Augsburg", 3]],
  Aachen: [["RWTH Aachen University", 72], ["FH Aachen University of Applied Sciences", 14], ["Maastricht University", 6],
    ["University of Cologne", 4], ["Heinrich Heine University Düsseldorf", 4]],
  Frankfurt: [["Goethe University Frankfurt", 46], ["TU Darmstadt", 20], ["Frankfurt University of Applied Sciences", 12],
    ["Frankfurt School of Finance & Management", 10], ["Johannes Gutenberg University Mainz", 12]],
};
const EXTRA_UNI = [
  "ETH Zurich", "Maastricht University", "KU Leuven", "Delft University of Technology", "Karolinska Institute Stockholm",
  "University of Oxford", "Imperial College London", "Harvard University", "Stanford University",
  "National University of Singapore",
  "University of Toronto", "Johns Hopkins University", "Charité – Universitätsmedizin Berlin", "University of Twente",
  "University of Copenhagen", "University of Vienna", "University of Zurich", "Sorbonne Nouvelle University (Paris III)",
];

// Study programs per AIM program (Code/Science lean technical, Connect/Educate are mixed)
const PROGRAMS: Record<string, W<string>> = {
  mixed: [["Medicine", 28], ["Mechanical Engineering", 11], ["Computer Science", 12],
    ["Biomedical Engineering / Medical Technology", 12], ["Electrical Engineering", 7], ["Data Science", 6],
    ["Molecular Medicine", 5], ["Physics", 4], ["Business Administration", 5],
    ["Industrial Engineering", 4], ["Psychology", 3], ["Pharmacy", 2], ["Chemistry", 2]],
  tech: [["Computer Science", 30], ["Data Science", 16], ["Medicine", 14], ["Electrical Engineering", 10],
    ["Artificial Intelligence", 8], ["Mathematics", 6], ["Biomedical Engineering / Medical Technology", 8],
    ["Physics", 5], ["Medical Informatics", 3]],
  founders: [["Business Administration", 18], ["Medicine", 20], ["Computer Science", 16], ["Management & Technology", 14],
    ["Biomedical Engineering / Medical Technology", 14], ["Mechanical Engineering", 8], ["Economics", 6], ["Law", 4]],
};
// [company, typical positions] for made-up company affiliations
const COMPANIES: [string, string[]][] = [
  ["Siemens Healthineers", ["Working student AI imaging", "Intern R&D", "Werkstudent Software"]],
  ["Roche", ["Intern Clinical Operations", "Working student Data Science"]],
  ["Bayer", ["Intern Market Access", "Working student Digital Health"]],
  ["BioNTech", ["Intern Bioinformatics", "Working student Lab Automation"]],
  ["Boehringer Ingelheim", ["Intern Medical Affairs"]],
  ["McKinsey & Company", ["Summer Business Analyst", "Intern Healthcare Practice"]],
  ["Boston Consulting Group", ["Visiting Associate"]],
  ["Google", ["Software Engineering Intern", "Student Researcher"]],
  ["Brainlab", ["Working student Software", "Intern Product Management"]],
  ["Doctolib", ["Working student Operations", "Intern Product"]],
  ["Fresenius", ["Intern Strategy", "Working student Controlling"]],
  ["Zeiss", ["Intern Optics R&D"]],
  ["Helios Kliniken", ["Student assistant (Famulatur)", "Nursing assistant"]],
  ["Fraunhofer", ["Student research assistant (HiWi)", "Master thesis"]],
  ["Max Planck Society", ["Research intern", "Student research assistant (HiWi)"]],
  ["Deloitte", ["Intern Life Sciences & Health Care"]],
];

const DEGREES: W<string> = [
  ["Bachelor", 34], ["Master", 30], ["State exam (Staatsexamen)", 26], ["PhD / Doctorate", 7], ["Graduated / working", 3],
];

// Which programs run where, with pipeline, profile mix and size per round
interface Offer {
  city: string; program: string; pipeline: Pipeline; mix: string; size: number;
  /** Only in this semester */
  only?: string;
  /** Opens on this day of the month instead of the 1st */
  day?: string;
}
const OFFER: Offer[] = [
  { city: "Munich", program: "AIM Connect", pipeline: "interview", mix: "mixed", size: 34 },
  // Second, later intake in the same semester (same program, same city)
  { city: "Munich", program: "AIM Connect", pipeline: "interview", mix: "mixed", size: 18, only: "SS 27", day: "15" },
  { city: "Munich", program: "AIM Code", pipeline: "screening", mix: "tech", size: 24 },
  { city: "Munich", program: "AIM Innovate", pipeline: "interview", mix: "founders", size: 12 },
  { city: "Munich", program: "AIM Science", pipeline: "interview", mix: "tech", size: 10 },
  { city: "Munich", program: "AIM Educate", pipeline: "instant", mix: "mixed", size: 30 },
  { city: "Aachen", program: "AIM Connect", pipeline: "interview", mix: "mixed", size: 28 },
  { city: "Aachen", program: "AIM Code", pipeline: "screening", mix: "tech", size: 18 },
  { city: "Aachen", program: "AIM Educate", pipeline: "instant", mix: "mixed", size: 22 },
  { city: "Frankfurt", program: "AIM Connect", pipeline: "interview", mix: "mixed", size: 20 },
  { city: "Frankfurt", program: "AIM Educate", pipeline: "instant", mix: "mixed", size: 16 },
];
// Demo team: [co-presidents, members per department]
const TEAM_SIZE: Record<string, [number, number]> = { Munich: [1, 4], Aachen: [1, 3], Frankfurt: [0, 2] };
const DEPTS = ["Events", "Partnerships", "Marketing", "IT"];

const ROUNDS: [string, string][] = [["SS 26", "2026-03"], ["WS 26/27", "2026-09"], ["SS 27", "2027-03"]];
const CURRENT = "SS 27";

/** When a team member started: [semester, date] */
const STARTED: W<[string, string]> = [
  [["WS 24/25", "2024-10-01"], 2], [["SS 25", "2025-04-01"], 3], [["WS 25/26", "2025-10-01"], 4], [["SS 26", "2026-04-01"], 3],
];

const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const oneOf = <T,>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length)]!;

/** Random entry; a higher weight comes up more often */
function pick<T>(r: () => number, list: W<T>): T {
  const total = list.reduce((t, [, w]) => t + w, 0);
  let x = r() * total;
  for (const [value, weight] of list) {
    x -= weight;
    if (x < 0) return value;
  }
  return list[list.length - 1]![0];
}

interface Outcome { status: SubmissionStatus; interviewed: boolean }

function outcomeOf(r: () => number, pipeline: Pipeline, current: boolean): Outcome {
  const x = r();
  if (pipeline === "instant") return { status: "confirmed", interviewed: false };
  if (pipeline === "screening" && x >= 0.5) return { status: "accepted", interviewed: false };
  if (pipeline === "screening") return { status: current ? "new" : "rejected", interviewed: false };
  if (current && x < 0.4) return { status: "new", interviewed: false };
  if (x < 0.45) return { status: "rejected", interviewed: false };                 // after screening
  if (current && x < 0.72) return { status: "invited", interviewed: true };
  return { status: x < 0.68 ? "rejected" : "accepted", interviewed: true };         // after the interview
}

export function withDemo(s: State): State {
  const r = rng(42);
  const apps: Application[] = [];
  const people: Person[] = [];
  const subs: Submission[] = [];
  const pool: Record<string, Person[]> = {};   // per city, for repeat applicants
  let pid = 0;

  const newPerson = (city: string, mix: string): Person => {
    const universities = [pick(r, HOME[city]!)];
    if (r() < 0.3) universities.push(oneOf(r, EXTRA_UNI));
    if (r() < 0.06) universities.push(oneOf(r, EXTRA_UNI));
    const studyPrograms = [pick(r, PROGRAMS[mix]!)];
    if (r() < 0.09) studyPrograms.push(pick(r, PROGRAMS.mixed!));
    const degree = pick(r, DEGREES);
    const studying = degree !== "PhD / Doctorate" && degree !== "Graduated / working";
    const semesters = degree === "State exam (Staatsexamen)" ? 12 : 7;
    const semester = studying ? String(1 + Math.floor(r() * semesters)) : "Not applicable";
    // 0–2 company affiliations (more often for students further along)
    const companies: CompanyEntry[] = [];
    const nCompanies = r() < 0.45 ? 0 : r() < 0.75 ? 1 : 2;
    for (let i = 0; i < nCompanies; i++) {
      const [company, positions] = oneOf(r, COMPANIES);
      const y = 2022 + Math.floor(r() * 4), m = 1 + Math.floor(r() * 12), len = 2 + Math.floor(r() * 10);
      const end = new Date(Date.UTC(y, m - 1 + len, 1));
      companies.push({
        company, position: oneOf(r, positions), from: monthKey(new Date(Date.UTC(y, m - 1, 1))),
        to: end > new Date() ? undefined : monthKey(end),
      });
    }
    const firstName = oneOf(r, FIRST), lastName = oneOf(r, LAST);
    const p: Person = {
      id: `demo-p${pid}`, email: `demo${pid}@example.com`,
      name: `${firstName} ${lastName}`, firstName, lastName,
      universities: [...new Set(universities)], studyPrograms: [...new Set(studyPrograms)], companies,
      researchGroups: [], publications: [], semester, degree, firstSeen: "2026-03-01",
    };
    pid++;
    people.push(p);
    (pool[city] ??= []).push(p);
    return p;
  };

  for (const [round, month] of ROUNDS) {
    for (const o of OFFER) {
      if (!s.tagLists.locations.includes(o.city) || !s.tagLists.programs.includes(o.program)) continue;
      if (o.only && o.only !== round) continue;
      const day = o.day ?? "01";
      const opens = `${month}-${day}`;
      const app: Application = {
        id: `demo-${o.city}-${o.program}-${round}-${day}`.replace(/\W+/g, "-").toLowerCase(),
        slug: `demo-${o.city}-${round}`.toLowerCase(),
        title: o.pipeline === "instant" ? `${o.program.replace("AIM ", "")} Summit ${o.city} – ${round}` : undefined,
        blueprintName: "Demo", fields: [], tags: { semester: round, program: o.program, location: o.city }, pipeline: o.pipeline,
        published: true, dates: { opensAt: opens, deadline: `${month}-28` }, schedule: [], intro: "", image: undefined,
        templates: defaultTemplates(o.pipeline), slots: [], createdAt: opens, createdBy: o.city,
        scorecards: defaultScorecards(s.scorecards, o.pipeline),
      };
      apps.push(app);
      const size = Math.round(o.size * (0.8 + r() * 0.5) * (round === CURRENT ? 1.1 : 1));
      const taken = new Set<string>();
      for (let k = 0; k < size; k++) {
        // ~15% are people who applied before in the same city (other program or later round)
        const known = (pool[o.city] ?? []).filter(p => !taken.has(p.id));
        const person = known.length > 10 && r() < 0.15 ? oneOf(r, known) : newPerson(o.city, o.mix);
        taken.add(person.id);
        const { status, interviewed } = outcomeOf(r, o.pipeline, round === CURRENT);
        subs.push({
          id: `demo-s${subs.length}`, applicationId: app.id, personId: person.id, answers: {}, status,
          score: status === "new" || o.pipeline === "instant" ? undefined : 1 + Math.floor(r() * 5),
          bookingToken: "", feedbackToken: "", comments: [], reviewerIds: [], scoreSheets: [],
          history: interviewed ? [{ status: "invited", at: app.dates.deadline, by: o.city }] : [],
          submittedAt: `${month}-${String(2 + Math.floor(r() * 17)).padStart(2, "0")}T12:00:00Z`,
        });
      }
    }
  }

  // Reviews: real team members (own city first) as reviewers of current screenings,
  // filled-in scorecards for decided applicants. Separate random stream, so
  // the rest of the demo data stays the same.
  const rr = rng(7);
  const active = s.team.filter(m => m.status === "active");
  const reviewersFor = (city: string) => {
    const local = active.filter(m => m.city === city);
    const list = local.length ? local : active;
    const n = 1 + Math.floor(rr() * 2);
    return [...new Set(Array.from({ length: n }, () => oneOf(rr, list).id))];
  };
  if (active.length) {
    for (const x of subs) {
      const app = apps.find(a => a.id === x.applicationId)!;
      if (app.pipeline === "instant") continue;
      x.reviewerIds = reviewersFor(app.tags.location);
      const quality = x.score ?? 1 + Math.floor(rr() * 5);   // how strong this applicant is
      const rating = () => Math.min(5, Math.max(1, quality + Math.round(rr() * 2 - 1)));
      const sheet = (stage: ReviewStage, memberId: string) => {
        const card = app.scorecards[stage];
        if (!card) return;
        const scores = Object.fromEntries(card.criteria.map(c => [c.id, rating()]));
        const id = `demo-sh-${x.id}-${stage}-${memberId}`;
        x.scoreSheets.push({ id, memberId, stage, scores, updatedAt: app.dates.deadline });
      };
      // Decided applicants are fully rated; current screenings mostly (reviews in progress)
      if (x.status === "new" && rr() >= 0.7) continue;
      for (const m of x.reviewerIds) {
        if (x.status !== "new" || rr() < 0.8) sheet("screening", m);
      }
      const interviewed = x.status !== "invited" && x.history.some(h => h.status === "invited");
      if (interviewed) sheet("interview", x.reviewerIds[0]!);
    }
  }

  // Demo team per city: president(s), departments with leads and members.
  // Some members are former applicants (same network person).
  const team: TeamMember[] = [];
  const departments: Department[] = [];
  for (const city of Object.keys(TEAM_SIZE)) {
    if (!s.tagLists.locations.includes(city)) continue;
    const [coPresidents, perDept] = TEAM_SIZE[city]!;
    const depts = s.departments.filter(d => d.city === city);
    const useDepts = depts.length ? depts : DEPTS.map((name, i) => {
      const d = { id: `demo-d-${city}-${i}`.toLowerCase(), city, name, order: i + 1 };
      departments.push(d);
      return d;
    });
    const tookPart = new Set(subs.filter(x => x.status === "accepted" || x.status === "confirmed").map(x => x.personId));
    const former = (pool[city] ?? []).filter(p => tookPart.has(p.id));
    let n = 0;
    const add = (role: TeamRole, departmentId?: string, position?: string) => {
      const wasApplicant = n % 3 === 0 && former.length > 0;
      const person = wasApplicant ? former.splice(Math.floor(r() * former.length), 1)[0]! : newPerson(city, "mixed");
      const [memberSince, from] = pick(r, STARTED);
      const id = `demo-m${team.length}`;
      const department = useDepts.find(d => d.id === departmentId)?.name;
      team.push({
        id, personId: person.id, email: person.email, name: person.name, firstName: person.firstName, lastName: person.lastName,
        city, role, departmentId, position, memberSince, active: r() > 0.1, status: "active", onWebsite: false,
        history: [{ id: `${id}-h`, city, role, departmentId, department, position, from }],
      });
      n++;
    };
    add("president");
    for (let i = 0; i < coPresidents; i++) add("co_president");
    for (const d of useDepts) {
      add("lead", d.id);
      const size = perDept - 1 + Math.floor(r() * 3);
      for (let i = 0; i < size; i++) add("member", d.id);
    }
    // A few members without a department
    for (let i = 0; i < 2; i++) add("member");
    // Former members (alumni)
    for (let i = 0; i < 2; i++) {
      add("member", useDepts[i % useDepts.length]!.id);
      const m = team[team.length - 1]!;
      m.status = "alumni";
      m.alumniSince = "2026-09-30";
      m.history = m.history.map(h => ({ ...h, to: "2026-09-30" }));
    }
  }

  return {
    ...s, applications: [...s.applications, ...apps], people: [...s.people, ...people], submissions: [...s.submissions, ...subs],
    team: [...s.team, ...(s.team.length ? [] : team)], departments: [...s.departments, ...(s.team.length ? [] : departments)],
  };
}
