# OneAIM Website: Content Guide

**Most content needs no code.** It is written in the team area (team portal) and
shows on the website within about 5 minutes:

| What | Where in the team area |
|---|---|
| News, publications, events (with sign-up), partners and sponsors | **Website** |
| Team list (names, photos, roles, LinkedIn) | **Team overview** → open a person; “Show on one-aim.org” |
| Application rounds | **Applications** |

- **Draft or published:** entries are only on the website once you choose *Publish*.
  *Take off the website* hides them again without deleting them.
- **Photos** are made smaller automatically and stored on Cloudflare, in folders
  such as `news/2026/summit-aachen.jpg`, `team/aachen/first-last.jpg`,
  `partners/company.svg`, `events/2026/…`, `publications/…`.
- **Text formatting:** select text and use the buttons (bold, heading, list, link …);
  *Preview* shows the result.
- When someone becomes alumni they disappear from the website; switch “Show on
  one-aim.org” on again if they should stay visible as alumni.

The rest (city pages, program pages, menu) is in `src/data/` and needs a commit.

**Formats in these files**

- Dates are ISO strings: `"2026-09-01"` (year-month-day).
- City slugs are the keys in `cityData.ts`, e.g. `"munich"`.
- Program slugs come from `programs.ts`: `"aim-connect"`, `"aim-code"`,
  `"aim-innovate"`.
- Image paths are relative to `public/`, e.g. `"/images/cities/photo.jpg"`.
- Fields marked `(optional)` below can simply be left out.

---

## Locations: `src/data/cityData.ts`

One entry per chapter. Filling a city page = editing only this file. Almost
every field is optional: whatever is missing shows a bracketed placeholder or
is hidden.

```ts
{
  slug: "aachen",
  displayName: "Aachen",
  coords: { lon: 6.08, lat: 50.77 },     // pin on the landing page map
  uniShort: "RWTH",                      // short label next to the pin

  // Hero
  heroImage: "/images/cities/aachen-hero.jpg",   // (optional)
  heroImageAlt: "...",                           // (optional)
  universityLogos: [                             // (optional) white chips in the hero
    { src: "/images/universities/....svg", alt: "RWTH Aachen" },
  ],
  instagram: "@oneaimaachen",                    // (optional)
  instagramHref: "https://instagram.com/...",    // (optional)
  contactEmail: "aachen@one-aim.org",            // (optional) also used on /contact

  // About-us section
  introHeading: "The first chapter outside of Munich",  // (optional) heading override
  introText: "Full custom paragraph...",                // (optional) replaces the default text
  foundedYear: 2025, universities: "RWTH Aachen",       // (optional) used if introText is absent
  story: "1-2 extra sentences",                         // (optional)
  introImage: "...", introImageAlt: "...",              // (optional) photo next to the text

  // Academic advisor, line below the intro (optional; without photo: initials)
  advisor: { name: "Prof. Dr. ...", affiliations: ["..."], photo: "/images/advisors/....jpg", linkedIn: "https://..." },

  // AIM Connect panel
  connectImage: "...", connectImageAlt: "...",   // (optional) photo next to the Connect intro
  connectUpcomingEvents: [ /* TimelineRow[] */ ],// (optional) fixed dates of the next round
  connectPastTimeline:   [ /* TimelineRow[] */ ],// (optional) "How the last batch went"
  connectPastTerm: "SS 26",                      // (optional) semester caption of the recap
  connectPastToggleLabel: "Example program",     // (optional) recap toggle label override
  connectPastNote: "Shown above the recap",      // (optional) note box
  connectExampleFrom: ["munich", "aachen"],      // (optional) show other cities as example
  connectSecuredPartners: [ /* SecuredPartner[] */ ], // (optional) "Already on board"
  connectShowSecuredPartners: false,             // (optional) hide that section entirely
  connectShowFee: true,                          // (optional) show the participation-fee card

  // Program availability flags
  showInnovate: true,                            // (optional) show the Impact Hub tab
  showCode: false,                               // (optional) false hides the AIM Code tab
  codeComingSoon: true,                          // (optional) Code tab shows "Coming soon"
}
```

The two helper shapes used above:

```ts
// One row in a timeline (upcoming events or past recap)
{
  date: "23–25 Oct",                     // display string; "Week 1–8" and "[Date]" also fine
  title: "Kickoff Weekend in Berlin",
  text: "One or two sentences.",
  dot: "filled",                         // (optional) "hollow" = application step,
                                         // "filled" = event, "accent" = highlight
  partners: [                            // (optional) mini logo tiles under the row
    { name: "AMBOSS", detail: "Madjid Salimi (Founder & CEO)",  // detail optional
      logo: "/images/partners/amboss-icon.svg",                 // logo optional
      wide: true },                      // (optional) wide tile for wordmark logos
  ],
}

// One secured partner in "Already on board for the next batch"
{
  name: "Cinven",
  text: "Who this partner is and what participants will experience.",
  logo: "/images/partners/cinven.svg",   // (optional)
  wide: true,                            // (optional) wide tile for wordmark logos
  chips: ["Company visit", "Name · Position"],  // (optional, currently not rendered)
}
```

---

## Programs: `src/data/programs.ts`

Rarely edited. Controls the landing page cards and the Programs dropdown.
The dedicated program pages under `src/pages/programs/` hold their own content.

```ts
{
  slug: "aim-innovate",                  // URL segment under /programs/
  name: "AIM Innovate",                  // name used everywhere (dropdown, titles)
  text: "Card text on the landing grid.",
  variant: "gradient",                   // "feature" | "photo" | "gradient" | "light" | "outline"
  badges: ["New"],                       // (optional) small pills on the card
  cardName: "AIM Innovate Impact Hub",   // (optional) card-only title override
  image: "...", imageAlt: "...",         // (optional) for feature/photo variants
  intro: "Intro on the program page.",
  highlights: [{ title: "...", text: "..." }],
  citySlugs: ["munich"],                 // (optional) per-city links
}
```

---

## Navigation: `src/components/navigation/navData.ts`

The header/footer structure and the canonical city labels other files
reference. Only needs editing when a whole new page or city is added.
