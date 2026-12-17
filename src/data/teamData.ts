// src/data/teamData.ts
//
// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  CENTRAL TEAM DATABASE – all locations in one array.                     ║
// ║                                                                          ║
// ║  ADDING A NEW MEMBER – two steps:                                        ║
// ║  1. Put the photo into public/images/team/ (optional)                    ║
// ║  2. Write an entry into the array below. Position does not matter.       ║
// ║                                                                          ║
// ║  The person then appears automatically on their location page:           ║
// ║    • president: true  → blue card, at the front of the lead row          ║
// ║    • teamLead:  true  → light card in the lead row                       ║
// ║    • both false       → tile in the "The full team" row                  ║
// ║  linkedIn set → LinkedIn overlay when hovering over the card.            ║
// ║                                                                          ║
// ║  LEAVING: do not delete anyone – set formerMember: true. The person      ║
// ║  disappears from the page but is kept as history.                        ║
// ║  ALUMNI: former members who should stay visible get alumni: true         ║
// ║  instead – role line "Alumni", shown at the very end.                    ║
// ║  FOUNDERS: founder: true → shown right after the presidents.             ║
// ╚══════════════════════════════════════════════════════════════════════════╝

import type { CitySlug } from "./cityData";

export interface TeamMember {
  name: string;
  /** Team the person works in, e.g. "AIM Connect", "Marketing" */
  team: string;
  /** true = appears in the "President & team leads" row */
  teamLead: boolean;
  president: boolean;
  /** "munich" | "aachen" | "frankfurt" – determines the location page */
  city: CitySlug;
  /**
   * Completely overrides the automatically derived position line –
   * for special roles the schema does not cover, e.g.
   * "Vice-President | Board" or "Co-Team Lead | Community & Recruitment".
   * If the field is missing: President → "President | Team",
   * Team Lead → "Team Lead | Team", otherwise just the team name.
   */
  position?: string;
  /** Path relative to /public, e.g. "/images/team/lucas-gildehaus.png" */
  photo?: string;
  /** LinkedIn profile URL – enables the hover overlay */
  linkedIn?: string;
  /**
   * true = former member. Stays in the database (history, future
   * alumni section), but does not appear on any location page.
   */
  formerMember?: boolean;
  /**
   * true = alumnus who stays visible: role line "Alumni" (unless `position`
   * is set), shown at the very end; on /team the city line reads
   * "<City> | Alumni". Overrides president/teamLead; formerMember: true
   * still hides the person.
   */
  alumni?: boolean;
  /** true = (co-)founder – shown right after the presidents, also as alumnus. */
  founder?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Members
//
// Still empty – as long as nothing is listed here, the location pages show
// the placeholder cards of the blueprint. Example entry:
//
//   {
//     name:      "Lucas Gildehaus",
//     team:      "AIM Connect",
//     teamLead:  true,
//     president: false,
//     city:      "aachen",
//     photo:     "/images/team/lucas-gildehaus.png",
//     linkedIn:  "https://www.linkedin.com/in/…",
//   },
// ─────────────────────────────────────────────────────────────────────────────

export const teamMembers: TeamMember[] = [

  // ── Munich – Board ─────────────────────────────────────────────────────
  { name: "Nick Breit",   team: "Board", teamLead: false, president: true, city: "munich",
    linkedIn: "https://www.linkedin.com/in/nick-breit/",
    photo: "/images/team/nick-breit.jpg" },
  { name: "Ahmed Ghaleb", team: "Board", teamLead: false, president: true, city: "munich",
    position: "Vice-President | Board",
    linkedIn: "https://www.linkedin.com/in/ahmedghaleb/",
    photo: "/images/team/ahmed-ghaleb.jpg" },

  // ── Munich – Team Leads ────────────────────────────────────────────────
  { name: "Gertrūda Bazytė",  team: "AIM Connect",              teamLead: true, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/gertruda-bazyte/",
    photo: "/images/team/gertruda-bazyte.jpg" },
  { name: "Raphael Franzen",  team: "AIM Innovate",             teamLead: true, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/raphael-franzen-7b88b3256/",
    photo: "/images/team/raphael-franzen.jpg" },
  { name: "Jimin Nam",        team: "AIM Code",                 teamLead: true, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/jimin-nam/",
    photo: "/images/team/jimin-nam.jpg" },
  { name: "Ali Allameh",      team: "Finance & Legal",          teamLead: true, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/ali-allameh/",
    photo: "/images/team/ali-allameh.jpg" },
  { name: "Anna Hohlweger",   team: "Marketing",                teamLead: true, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/anna-hohlweger/",
    photo: "/images/team/anna-hohlweger.jpg" },
  { name: "Nadejda Babina",   team: "Partnerships",             teamLead: true, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/nadejda-b-0b3b81243/",
    photo: "/images/team/nadejda-babina.jpg" },
  { name: "Maren Raab",       team: "Community & Recruitment",  teamLead: true, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/maren-raab/",
    photo: "/images/team/maren-raab.jpg" },
  { name: "Eva Wanninger",    team: "Community & Recruitment",  teamLead: true, president: false, city: "munich",
    position: "Co-Team Lead | Community & Recruitment",
    linkedIn: "https://www.linkedin.com/in/eva-wanninger/",
    photo: "/images/team/eva-wanninger.jpg" },

  // ── Munich – AIM Connect ───────────────────────────────────────────────
  { name: "Alessia de Carlo",        team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/alessiadecarlo/",
    photo: "/images/team/alessia-de-carlo.jpg", formerMember: true },
  { name: "Alvaro Acevedo",          team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/alvaro-acevedo-06006629a/",
    photo: "/images/team/alvaro-acevedo.jpeg"
  },
  { name: "Andreas Nibler",          team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/andreas-nibler-172697273",
   },
  { name: "Daniel Centelles Steiger", team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/daniel-centelles-steiger-b8725a245",
    photo: "/images/team/daniel-steiger.jpeg"
  },
  { name: "Denisa Pitzl",            team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/denisa-pitzl-24aa02222",
    photo: "/images/team/denisa-pitzl.jpg" },
  { name: "Jona von Reischach",      team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/jona-von-reischach-535004391",
    photo: "/images/team/jona-reischach.jpeg"
  },
  { name: "Jonas Laoudi",            team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/jonas-laoudi",
    photo: "/images/team/jonas-laoudi.jpg" },
  { name: "Julius Müller",           team: "AIM Connect", teamLead: false, president: false, city: "munich", formerMember: true },
  { name: "Just Polls",              team: "AIM Connect", teamLead: false, president: false, city: "munich", formerMember: true },
  { name: "Laurenz Stastka",         team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/laurenz-stastka-685103221",
    photo: "/images/team/laurenz-stastka.png"
  },
  { name: "Marius Moldovan",         team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/marius-moldovan-405151231",
    photo: "/images/team/marius-moldovan.jpg" },
  { name: "Niklas Kronewiter",       team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/niklaskronewiter/en",
    photo: "/images/team/niklas-kronewiter.jpeg"
  },
  { name: "Pia",                     team: "AIM Connect", teamLead: false, president: false, city: "munich", formerMember: true },
  { name: "Samira Saidova",                  team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/samira-s-96029a325"
  },
  { name: "Till Sobottka",           team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/till-sobottka-549140272", formerMember: true },
  { name: "Viktoria Bals",           team: "AIM Connect", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/viktoria-josephine-bals-043689382" },
  { name: "Yanqin Ma",               team: "AIM Connect", teamLead: false, president: false, city: "munich", formerMember: true },
  { name: "Lili Song",               team: "AIM Connect", teamLead: false, president: false, city: "munich" },

  // ── Munich – AIM Innovate ──────────────────────────────────────────────
  { name: "Eliane Bähre",        team: "AIM Innovate", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/eliane-baehre",
    photo: "/images/team/eliane-baehre.jpg" },
  { name: "Jannis Kornilakis",   team: "AIM Innovate", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/jannis-kornilakis-b13782341" },
  { name: "Kaidi Qu",               team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Lea Schleemann",      team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Magali Fischbach",    team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Manuel Reiter",       team: "AIM Innovate", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/manuel-reiter-351912381",
    photo: "/images/team/manuel-reiter.jpg" },
  { name: "Varvara Danylchenko", team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Dominik Schopper",    team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Charlotte Heuberger", team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Annik Arnold",        team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Maria Metodieva",     team: "AIM Innovate", teamLead: false, president: false, city: "munich" },
  { name: "Laetitia Wandtke",    team: "AIM Innovate", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/laetitia-wandtke/",
    photo: "/images/team/laetitia-wandtke.jpg" },
  { name: "Philipp Liedtke",     team: "AIM Innovate", teamLead: false, president: false, city: "munich", 
    linkedIn: "https://www.linkedin.com/in/philipp-liedtke/",
    photo: "/images/team/philipp-liedtke.png"},

  // ── Munich – AIM Code ──────────────────────────────────────────────────
  { name: "Jonathan Welte",   team: "AIM Code", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/jonathan-welte-a8745b1a4/" },
  { name: "Benedict Böhler",  team: "AIM Code", teamLead: false, president: false, city: "munich" },
  { name: "Michael Röhrl",    team: "AIM Code", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/michael-r%C3%B6hrl/",
    photo: "/images/team/michael-roehrl.jpg" },
  { name: "Leo Eckert",       team: "AIM Code", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/leo-eckert-6953a2222/",
    photo: "/images/team/leo-eckert.jpg" },
  { name: "Florian Grabert",  team: "AIM Code", teamLead: false, president: false, city: "munich" },
  { name: "Verona Miftari",   team: "AIM Code", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/verona-miftari-83172528a/",
    photo: "/images/team/verona-miftari.jpg" },
  { name: "Esra Kocaarslan",  team: "AIM Code", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/esra-kocaarslan-76892020a/",
    photo: "/images/team/esra-kocaarslan.jpg" },
  { name: "Nithin Balan",     team: "AIM Code", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/nithin-balan-02b026103",
    photo: "/images/team/nithin-balan.jpg" },

  // ── Munich – Finance & Legal ───────────────────────────────────────────
  { name: "Kathryna Jornet",   team: "Finance & Legal", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/kathryna-jornet-107b283a2" },
  { name: "Oscar Wiederhold",  team: "Finance & Legal", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/oscar-wiederhold-lahoz-5964b02a6/",
    photo: "/images/team/oscar-wiederhold.jpg" },
  { name: "Kevin Gyojun Ku",   team: "Finance & Legal", teamLead: false, president: false, city: "munich" },
  { name: "Kimia Hassanpour",  team: "Finance & Legal", teamLead: false, president: false, city: "munich" },

  // ── Munich – Community & Recruitment ───────────────────────────────────
  { name: "Sophie Ihrler",   team: "Community & Recruitment", teamLead: false, president: false, city: "munich" },
  { name: "Sidney Radsak",   team: "Community & Recruitment", teamLead: false, president: false, city: "munich" },
  { name: "Laura Bauer",     team: "Community & Recruitment", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/laura-bauer-03863b279",
    photo: "/images/team/laura-bauer.jpeg"
  },
  { name: "Felix Möllmann",  team: "Community & Recruitment", teamLead: false, president: false, city: "munich", formerMember:true },
  { name: "Felix Gillhuber",  team: "Community & Recruitment", teamLead: false, president: false, city: "munich", 
    linkedIn: "https://www.linkedin.com/in/felix-gillhuber/",
    photo: "/images/team/felix-gillhuber.jpeg" },

  // ── Munich – Partnerships ──────────────────────────────────────────────
  { name: "Viktoria Klein",     team: "Partnerships", teamLead: false, president: false, city: "munich" },
  { name: "Maren Schreiber",    team: "Partnerships", teamLead: false, president: false, city: "munich", formerMember: true },
  { name: "Paul Herr",          team: "Partnerships", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/paul-e-herr/",
    photo: "/images/team/paul-herr.png" },
  { name: "Laura Niedermeier",  team: "Partnerships", teamLead: false, president: false, city: "munich",
    linkedIn: "https://www.linkedin.com/in/laura-niedermeier-239086220",
    photo: "/images/team/laura-niedermeier.jpg" },
  { name: "Lena Müller",        team: "Partnerships", teamLead: false, president: false, city: "munich" },

  // ── Munich – Marketing ─────────────────────────────────────────────────
  { name: "Jeanette Luu", team: "Marketing", teamLead: false, president: false, city: "munich" },

  // ── Munich – Alumni ────────────────────────────────────────────────────
  { name: "Matthias Lutz", team: "Board", teamLead: false, president: false, city: "munich", alumni: true, founder: true,
    position: "Co-Founder OneAIM",
    linkedIn: "https://www.linkedin.com/in/matthias-lutz",
    photo: "/images/team/matthias-lutz.jpg" },
  { name: "Finn Kosina",   team: "Board", teamLead: false, president: false, city: "munich", alumni: true, founder: true,
    position: "Co-Founder OneAIM",
    linkedIn: "https://www.linkedin.com/in/finn-kosina/",
    photo: "/images/team/finn-kosina.jpg" },

  // ── Aachen – Board ─────────────────────────────────────────────────────
  { name: "Lucas Gildehaus", team: "Board", teamLead: false, president: true, city: "aachen", linkedIn: "https://www.linkedin.com/in/lucas-gildehaus-0b3bba291/",
    photo: "/images/team/lucas-gildehaus.jpg" },

  // ── Aachen – Team Leads ────────────────────────────────────────────────
  { name: "Aliya Zwiens",       team: "Interview & Application Management", teamLead: true, president: false, city: "aachen",
    photo: "/images/team/aliya-zwiens.jpg" },
  { name: "Eric Hölpes",        team: "Social Media",       teamLead: true, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/eric-h%C3%B6lpes-07bb07337/",
    photo: "/images/team/eric-hoelpes.jpg" },
  { name: "Jonathan Rempel",    team: "Finance & Legal",    teamLead: false, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/jonathan-rempel-633418293/",
    photo: "/images/team/jonathan-rempel.jpg" },
  { name: "Sebastian Ha",       team: "AIM Code",           teamLead: true, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/hasebastian/",
    photo: "/images/team/sebastian-ha.jpg" },
  { name: "David Forster",      team: "Makeathon & Summit", teamLead: true, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/codingdavid/",
    photo: "/images/team/david-forster.jpg" },
  { name: "Alexander Mladenov", team: "Partnerships",       teamLead: true, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/alexander-mladenov-8a961141b/",
    photo: "/images/team/alexander-mladenov.jpg" },
  { name: "Yujin Song",         team: "Kickoff",            teamLead: true, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/yujin-song-b341433a7/",
    photo: "/images/team/yujin-song.jpg" },
  { name: "Esther Hund",         team: "Sponsorship",            teamLead: true, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/e-hund/",
    photo: "/images/team/esther-hund.jpeg" },

  // ── Aachen – Advisors ──────────────────────────────────────────────────
  { name: "Karl Kindermann",   team: "General", teamLead: false, president: false, city: "aachen", position: "Member", linkedIn: "https://www.linkedin.com/in/karlkindermann/",
    photo: "/images/team/karl-kindermann.jpg" },
  { name: "Sven Mattus",       team: "Finance & Legal", teamLead: true, president: false, city: "aachen", linkedIn: "https://www.linkedin.com/in/sven-mattus-522494177/",
    photo: "/images/team/sven-mattus.jpg" },
  { name: "Dr. Anton Dimroth", team: "General", teamLead: false, president: false, city: "aachen", position: "Member", linkedIn: "https://www.linkedin.com/in/anton-dimroth-35ba0aa8/",
    photo: "/images/team/anton-dimroth.jpg" },

  // ── Aachen – Members ───────────────────────────────────────────────────
  // The Notion export lists no team for these members – displayed as "Member".
  { name: "Constantin Lemler", team: "General", teamLead: false, president: false, city: "aachen", position: "Member", linkedIn: "https://www.linkedin.com/in/constantin-lemler/",
    photo: "/images/team/constantin-lemler.jpg" },
  { name: "Timo Klein",     team: "General", teamLead: false, president: false, city: "aachen", position: "Member", linkedIn: "https://www.linkedin.com/in/timo-klein-327149353/",
    photo: "/images/team/timo-klein.jpg" },
  { name: "Adam Khizar",    team: "General", teamLead: false, president: false, city: "aachen", position: "Member",
    photo: "/images/team/adam-khizar.jpg" },
  { name: "Huang Lin",      team: "General", teamLead: false, president: false, city: "aachen", position: "Member", linkedIn: "https://www.linkedin.com/in/huang-lin-b05628252/",
    photo: "/images/team/huang-lin.jpg" },
  { name: "Seiar Yousofi",  team: "General", teamLead: false, president: false, city: "aachen", position: "Member" },
  { name: "Julian Sandten", team: "General", teamLead: false, president: false, city: "aachen", position: "Member", linkedIn: "https://www.linkedin.com/in/julian-sandten/" },

  // ── Aachen – Former members (do not appear on the website) ─────────────
  { name: "Zeynep Öztürk", team: "General", teamLead: false, president: false, city: "aachen", position: "Member", formerMember: true },

  // ── Frankfurt – Founding team ──────────────────────────────────────────
  { name: "Medi Bergmann",       team: "Board", teamLead: false, president: true, city: "frankfurt", linkedIn: "https://www.linkedin.com/in/medi-bergmann-305644250",
    photo: "/images/team/medi-bergmann.jpg" },
  { name: "Maximilian Pfeiffer", team: "Marketing", teamLead: true, president: false, city: "frankfurt", position: "Vice-President | Marketing", linkedIn: "https://www.linkedin.com/in/maximilian-pfeiffer-52576a1bb/",
    photo: "/images/team/maximilian-pfeiffer.jpg" },
  { name: "Paul Rössler",        team: "Community & Recruiting", teamLead: true, president: false, city: "frankfurt", linkedIn: "https://www.linkedin.com/in/paul-r%C3%B6ssler-925b301b7",
    photo: "/images/team/paul-roessler.jpg" },
  { name: "Hendrik Noffke",      team: "Community & Recruiting", teamLead: true, president: false, city: "frankfurt", linkedIn: "https://www.linkedin.com/in/hendrik-noffke-6110542a2",
    photo: "/images/team/hendrik-noffke.jpg" },
  { name: "Amelie Biallas",      team: "PR & Legal", teamLead: true, president: false, city: "frankfurt",
    photo: "/images/team/amelie-biallas.jpg" },
  { name: "Justus Fricke",       team: "AIM Connect", teamLead: true, president: false, city: "frankfurt", linkedIn: "https://www.linkedin.com/in/justus-fricke",
    photo: "/images/team/justus-fricke.jpg" },
];

// ─────────────────────────────────────────────────────────────────────────────
// Derived lists
// ─────────────────────────────────────────────────────────────────────────────

/**
 * All ACTIVE members org-wide – for the team page (/team).
 * Order: presidents first, then team leads, then everyone else;
 * within the groups the order of the array is preserved.
 */
export function getActiveMembers(): TeamMember[] {
  const active = teamMembers.filter(m => !m.formerMember && !m.alumni);
  return [
    ...active.filter(m => m.president),
    ...active.filter(m => m.teamLead && !m.president),
    ...active.filter(m => !m.president && !m.teamLead),
  ];
}

/**
 * Display order on /team and the location pages:
 * presidents → founders → team leads → everyone else → alumni.
 */
const displayRank = (m: TeamMember): number =>
  m.president && !m.alumni ? 0
  : m.founder              ? 1
  : m.alumni               ? 4
  : m.teamLead             ? 2
  : 3;

/**
 * All VISIBLE members org-wide (active members and alumni) in display
 * order – for the team page (/team). Within the groups the order of the
 * array is preserved.
 */
export function getVisibleMembers(): TeamMember[] {
  return teamMembers
    .filter(m => !m.formerMember)
    .sort((a, b) => displayRank(a) - displayRank(b));
}

/** All VISIBLE members of a location in display order – for the team row. */
export function getVisibleMembersByCity(city: CitySlug): TeamMember[] {
  return getVisibleMembers().filter(m => m.city === city);
}

/** All ACTIVE members of a location – former members and alumni are filtered out. */
export function getTeamByCity(city: CitySlug): TeamMember[] {
  return teamMembers.filter(m => m.city === city && !m.formerMember && !m.alumni);
}

/** Former members of a location – for a future alumni section. */
export function getFormerMembersByCity(city: CitySlug): TeamMember[] {
  return teamMembers.filter(m => m.city === city && m.formerMember);
}

/**
 * Lead row of a location: president first, then the team leads
 * in the order of the array.
 */
export function getLeadsByCity(city: CitySlug): TeamMember[] {
  const local = getTeamByCity(city);
  return [
    ...local.filter(m => m.president),
    ...local.filter(m => m.teamLead && !m.president),
  ];
}

/** "The full team" row: everyone without a lead or president role. */
export function getMembersByCity(city: CitySlug): TeamMember[] {
  return getTeamByCity(city).filter(m => !m.president && !m.teamLead);
}
