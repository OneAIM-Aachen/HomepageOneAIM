// src/data/cityData.ts
//
// ─────────────────────────────────────────────────────────────────────────────
// Location database – single source for everything location-specific.
//
// ╔══════════════════════════════════════════════════════════════════════════╗
// ║  ADDING A NEW LOCATION – one step:                                       ║
// ║                                                                          ║
// ║  Add the slug to the CitySlug type and write an entry in `cityData`.     ║
// ║  After that, the following happens automatically:                        ║
// ║    • the page /<slug> is created                                         ║
// ║    • the location appears in the header's "Locations" dropdown           ║
// ║    • the pin appears on the home page map                                ║
// ║    • the city counter in the hero counts up                              ║
// ║    • news, application, event and team entries can use the slug          ║
// ╚══════════════════════════════════════════════════════════════════════════╝
//
// Optional fields can be left out: the city page then hides that part or shows
// a placeholder such as "[year]". Applications, events, news, partners and the
// team are not in here, they come from the team area (see liveContent.ts).
// ─────────────────────────────────────────────────────────────────────────────

/** Canonical location slugs – the same everywhere in the project. */
export type CitySlug = "munich" | "aachen" | "frankfurt" | "heidelberg";

/** One day of the AIM Code course schedule (cityData → codeSchedule). */
export interface CodeScheduleDay {
  day:   string;              // "Day 1"
  date?: string;              // "Saturday, 14 November"
  /** In order. "break" = lunch or coffee break: shown smaller, without a number */
  slots: { title: string; time: string; type?: "session" | "break" }[];
}

export interface CityData {
  slug: CitySlug;
  /** Display name, e.g. "Munich" */
  displayName: string;
  /** Shown by search engines below the title of the city page */
  metaDescription?: string;

  // ── Map on the home page (MapHero) ─────────────────────────
  /** Coordinates of the pin */
  coords: { lon: number; lat: number };
  /** Short label under the pin, e.g. "RWTH" or "LMU · TUM" */
  uniShort: string;

  // ── Hero of the location page ──────────────────────────────
  /** Landscape photo, at least 1080 px high */
  heroImage?: string;
  heroImageAlt?: string;
  /**
   * University logos – one white chip each in the hero, in this order.
   * width/height: size of the file, so the chip doesn't grow while the logo is loading.
   */
  universityLogos?: { src: string; alt: string; width?: number; height?: number }[];
  /** Instagram handle, e.g. "@oneaim.munich" */
  instagram?: string;
  instagramHref?: string;
  /** Contact e-mail of the location – appears on /contact */
  contactEmail?: string;

  // ── "About us" ─────────────────────────────────────────────
  /** Custom heading instead of "Rooted in [City], part of something bigger" */
  introHeading?: string;
  /**
   * Complete paragraph instead of the default sentence ("… was founded in … by
   * students of …") plus `story`. Whoever sets this writes the whole text.
   */
  introText?: string;
  /** Founding year of the chapter, e.g. 2025 */
  foundedYear?: number | string;
  /** Founding university/universities as prose, e.g. "RWTH Aachen" */
  universities?: string;
  /** 1–2 free-form sentences: origins, current activities, local partners */
  story?: string;
  introImage?: string;
  introImageAlt?: string;

  /** Academic advisor of the chapter, line below the intro. Without photo: initials. */
  advisor?: {
    /** With titles, e.g. "Prof. Dr. Jane Doe" */
    name: string;
    /** One line each */
    affiliations: string[];
    photo?: string;
    linkedIn?: string;
  };

  // ── Programs ───────────────────────────────────────────────
  /** Photo next to the AIM Connect intro ("AIM Connect is an exclusive …") */
  connectImage?: string;
  connectImageAlt?: string;
  /**
   * Term for the field in the AIM Connect texts of this city.
   * Default "MedTech"; Munich decided on "HealthTech".
   */
  connectFieldTerm?: string;
  /** false = no AIM Code tab at this location (it still appears while there is a round) */
  showCode?: boolean;
  /** Schedule of the last AIM Code course, shown in the AIM Code tab */
  codeSchedule?: CodeScheduleDay[];
  /** Semester of that course, e.g. "WS 26/27" */
  codeScheduleTerm?: string;
  /** true = show the AIM Innovate tab (it also appears while there is a round) */
  showInnovate?: boolean;
}

export const cityData: Record<CitySlug, CityData> = {
  munich: {
    slug:        "munich",
    displayName: "Munich",
    metaDescription:
      "Where OneAIM started: students of TUM and LMU from medicine, engineering " +
      "and business build HealthTech together. Programs, events and how to join in Munich.",
    coords:   { lon: 11.582, lat: 48.1351 },
    uniShort: "LMU · TUM",

    // Image: "Frauenkirche Munich - View from Peterskirche Tower" by Diliff
    // (Wikimedia Commons, CC BY 2.5) – image credit see the imprint page.
    heroImage:    "/images/cities/munich-hero.jpg",
    heroImageAlt: "View over Munich with the Frauenkirche",
    universityLogos: [
      {
        src: "/images/partners/tum.png", width: 2048, height: 1064,
        alt: "Technische Universität München (TUM)",
      },
      {
        src: "/images/universities/lmu-icon.svg", width: 327, height: 327,
        alt: "Ludwig-Maximilians-Universität München (LMU)",
      },
    ],
    instagram:     "@oneaim.munich",
    instagramHref: "https://www.instagram.com/oneaim.munich/",
    contactEmail:  "contact@one-aim.org",

    introHeading: "Where it all started",
    introText:
      "OneAIM Munich was founded in 2023, back when OneAIM was still a " +
      "single chapter and simply called OneAIM. Students of LMU and TUM " +
      "started it to bridge the gap between medicine, engineering and " +
      "business, bringing together everything it takes for HealthTech " +
      "innovation. With the first programs and the development of AIM " +
      "Connect, AIM Innovate and AIM Code, Munich laid the foundation for a " +
      "community that is now growing all across Germany.",
    foundedYear:  2023,
    universities: "TUM and LMU",

    connectImage:     "/images/cities/munich-connect.jpg",
    connectImageAlt:  "AIM Connect Munich cohort at the Brandenburg Gate during the Berlin kickoff weekend",
    connectFieldTerm: "HealthTech",
    showInnovate:     true,
  },

  aachen: {
    slug:        "aachen",
    displayName: "Aachen",
    metaDescription:
      "OneAIM Aachen brings RWTH students from medicine, engineering and business " +
      "together. Apply for AIM Connect or AIM Code and join our events in Aachen.",
    coords:   { lon: 6.0839, lat: 50.7753 },
    uniShort: "RWTH",

    // Image: "Aachen, Dom -- 2016 -- 2768" by Dietmar Rabich
    // (Wikimedia Commons, CC BY-SA 4.0) – image credit see the imprint page.
    heroImage:    "/images/cities/aachen-hero.jpg",
    heroImageAlt: "Aachen Cathedral",
    universityLogos: [
      { src: "/images/partners/rwth-aachen.svg", width: 361, height: 98, alt: "RWTH Aachen University" },
    ],
    instagram:     "@oneaimaachen",
    instagramHref: "https://www.instagram.com/oneaimaachen/",
    contactEmail:  "aachen@one-aim.org",

    introHeading: "The first chapter outside of Munich",
    foundedYear:  2025,
    universities: "RWTH Aachen",
    story:
      "As the first chapter beyond Munich, Aachen turned OneAIM from a " +
      "local initiative into a growing network across Germany. Today the " +
      "team runs multiple successful programs right here in the city, hand in " +
      "hand with Aachen's remarkable MedTech scene: global players like " +
      "Abiomed (Johnson & Johnson MedTech), Uniklinik RWTH Aachen, a " +
      "vibrant startup community and many more local and international " +
      "partners.",
    advisor: {
      name: "Prof. Dr. med. Dipl.-Phys. Daniel Truhn, MSc",
      affiliations: [
        "Professor for AI in Medicine, University Hospital RWTH Aachen",
        "Director of the Centre for AI in Oncology, The Institute of Cancer Research, London",
      ],
      photo: "/images/advisors/daniel-truhn.jpg",
      linkedIn: "https://www.linkedin.com/in/daniel-truhn-03a315287/",
    },

    connectImage:    "/images/cities/aachen-connect.jpg",
    connectImageAlt: "AIM Connect Aachen cohort at a partner visit",
    // AIM Code course (Python & ML for medical students), two days
    codeScheduleTerm: "WS 26/27",
    codeSchedule: [
      {
        day: "Day 1", date: "Saturday, 7 November",
        slots: [
          { title: "Introduction to Python",          time: "9:00 – 11:00" },
          { title: "Python Modules & Libraries",      time: "11:00 – 12:00" },
          { title: "Lunch",                           time: "12:00 – 13:00", type: "break" },
          { title: "Data Analytics & Visualization",  time: "13:00 – 15:00" },
          { title: "Break",                           time: "15:00 – 15:30", type: "break" },
          { title: "LR & ML Overview",                time: "15:30 – 17:30" },
        ],
      },
      {
        day: "Day 2", date: "Sunday, 8 November",
        slots: [
          { title: "The Power of LLMs",               time: "9:00 – 9:45" },
          { title: "Neural Networks",                 time: "9:45 – 11:30" },
          { title: "Lunch",                           time: "11:30 – 12:30", type: "break" },
          { title: "Convolutional Neural Networks",   time: "12:30 – 14:30" },
          { title: "Break",                           time: "14:30 – 15:00", type: "break" },
          { title: "Transfer Learning",               time: "15:00 – 17:30" },
        ],
      },
    ],
  },

  frankfurt: {
    slug:        "frankfurt",
    displayName: "Frankfurt",
    metaDescription:
      "OneAIM Frankfurt connects students of Goethe University, Frankfurt School and " +
      "TU Darmstadt with the HealthTech scene. Programs, events and how to join.",
    coords:   { lon: 8.6821, lat: 50.1109 },
    uniShort: "Goethe Uni",

    // Image: "Frankfurt am Main, Römer -- 2015 -- 6695-9" by Dietmar Rabich
    // (Wikimedia Commons, CC BY-SA 4.0) – image credit see the imprint page.
    heroImage:    "/images/cities/frankfurt-hero.jpg",
    heroImageAlt: "The Römer in Frankfurt am Main",
    universityLogos: [
      {
        src: "/images/universities/goethe-uni-icon.svg", width: 482, height: 639,
        alt: "Goethe University Frankfurt",
      },
      {
        src: "/images/universities/frankfurt-school-icon.svg", width: 149, height: 149,
        alt: "Frankfurt School of Finance & Management",
      },
      { src: "/images/universities/tu-darmstadt.svg", width: 1024, height: 424, alt: "TU Darmstadt" },
    ],
    instagram:     "@oneaim.frankfurt",
    instagramHref: "https://www.instagram.com/oneaim.frankfurt/",
    contactEmail:  "frankfurt@one-aim.org",

    introHeading: "The third OneAIM Chapter",
    introText:
      "OneAIM Frankfurt was founded by students of Goethe University, Frankfurt " +
      "School and TU Darmstadt who wanted to bridge the gap between medical " +
      "innovation in the Frankfurt and Darmstadt area and the finance industry in " +
      "Frankfurt. By bringing medicine, technology and capital together, the " +
      "chapter builds the stack needed to turn MedTech ideas into solutions that " +
      "reach patients.",
    universities: "Goethe University, Frankfurt School and TU Darmstadt",

    connectImage:    "/images/cities/frankfurt-connect.jpg",
    connectImageAlt: "The OneAIM cohort at the kickoff event",
    showCode:        false,
  },

  heidelberg: {
    slug:        "heidelberg",
    displayName: "Heidelberg",
    metaDescription:
      "OneAIM Heidelberg brings students of Heidelberg University from medicine, " +
      "engineering and business together. Programs, events and how to join in Heidelberg.",
    coords:   { lon: 8.6724, lat: 49.3988 },
    uniShort: "Heidelberg Uni",

    // Image: "Heidelberg from Philosophenweg" by MontanNito, cropped
    // (Wikimedia Commons, CC BY-SA 3.0) – image credit see the imprint page.
    heroImage:    "/images/cities/heidelberg-hero.jpg",
    heroImageAlt: "Heidelberg with the castle and the Old Bridge in autumn light",
    universityLogos: [
      {
        src: "/images/universities/heidelberg-uni-icon.svg", width: 158, height: 158,
        alt: "Heidelberg University",
      },
    ],
    instagram:     "@oneaim.heidelberg",
    instagramHref: "https://www.instagram.com/oneaim.heidelberg/",
    contactEmail:  "heidelberg@one-aim.org",

    introText:
      "OneAIM Heidelberg was founded in 2026 by students of medicine, natural " +
      "sciences and business at Heidelberg University. The city is one of Europe's " +
      "strongest places for biomedical and cancer research, home to the German " +
      "Cancer Research Center (DKFZ) and the University Hospital with its new " +
      "Institute for Medical AI (IMAI). Biotech startups grow right next door, and the " +
      "MedTech and diagnostics industry around Mannheim, with companies like Roche, " +
      "is only a short train ride away.",
    foundedYear:  2026,
    universities: "Heidelberg University",
    advisor: {
      name: "Prof. Dr. med. Jakob Nikolas Kather, MSc",
      affiliations: [
        "Director of the Institute for Medical AI (IMAI), Heidelberg University Hospital",
      ],
      photo: "/images/advisors/jakob-nikolas-kather.jpg",
      linkedIn: "https://www.linkedin.com/in/jnkath/",
    },

    // Photo of another chapter until Heidelberg has its own
    connectImage:    "/images/cities/frankfurt-connect.jpg",
    connectImageAlt: "The OneAIM cohort at the kickoff event",
    showCode:        false,
  },
};

/** All locations as an array – order = order in the dropdown. */
export const cities: CityData[] = Object.values(cityData);

/** All cities to choose from in the "Keep me posted" pop-up (data-alert-cities, SignupDialog) */
export const ALL_CITY_SLUGS = cities.map(city => city.slug).join(" ");
