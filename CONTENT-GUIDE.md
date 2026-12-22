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

One entry per chapter, and everything on the city pages that doesn't come from the team
area. A new city needs its slug in the type `CitySlug` and an entry here; the page, the
menu entry and the pin on the map follow from it. Almost every field is optional:
whatever is missing shows a bracketed placeholder or is hidden.

```ts
{
  slug: "aachen",
  displayName: "Aachen",
  metaDescription: "...",                // (optional) text in search results, about 160 characters
  coords: { lon: 6.08, lat: 50.77 },     // pin on the landing page map
  uniShort: "RWTH",                      // short label next to the pin

  // Hero
  heroImage: "/images/cities/aachen-hero.jpg",   // (optional) landscape photo, at least 1080 px high
  heroImageAlt: "...",                           // (optional)
  universityLogos: [                             // (optional) white chips in the hero; width and
                                                 // height: the size of the file
    { src: "/images/universities/....svg", alt: "RWTH Aachen", width: 300, height: 80 },
  ],
  instagram: "@oneaimaachen",                    // (optional)
  instagramHref: "https://instagram.com/...",    // (optional) also used on /contact
  contactEmail: "aachen@one-aim.org",            // (optional) also used on /contact

  // About-us section
  introHeading: "The first chapter outside of Munich",  // (optional) heading override
  introText: "Full custom paragraph...",                // (optional) replaces the default text
  foundedYear: 2025, universities: "RWTH Aachen",       // (optional) used if introText is absent
  story: "1-2 extra sentences",                         // (optional) used if introText is absent
  introImage: "...", introImageAlt: "...",              // (optional) photo next to the text

  // Academic advisor, line below the intro (optional; without photo: initials)
  advisor: { name: "Prof. Dr. ...", affiliations: ["..."], photo: "/images/advisors/....jpg", linkedIn: "https://..." },

  // Programs. Upcoming, current and past batches come from the team area: the application's
  // program dates (Setup & dates) and Website → AIM Connect partners. A batch is "current"
  // from its first program date on and joins the past ones after its last.
  connectImage: "...", connectImageAlt: "...",   // (optional) photo next to the Connect intro
  connectFieldTerm: "HealthTech",                // (optional) word for the field in the Connect texts,
                                                 // "MedTech" if absent
  showInnovate: true,                            // (optional) show the Impact Hub tab
  showCode: false,                               // (optional) false hides the AIM Code tab
  codeScheduleTerm: "WS 26/27",                  // (optional) semester of the last AIM Code course
  codeSchedule: [                                // (optional) its schedule, day by day
    {
      day: "Day 1", date: "Saturday, 14 November",
      slots: [
        { title: "Python basics", time: "10:00–12:00" },
        { title: "Lunch", time: "12:00–13:00", type: "break" },   // shown smaller, without a number
      ],
    },
  ],
}
```

**Replacing a photo in `public/images/`:** give the new file a new name and change the path.
Under the old name, visitors can keep seeing the old photo for up to 8 days.

---

## Programs: `src/data/programs.ts`

Rarely edited. Controls the landing page cards and the Programs dropdown. The program
pages under `src/pages/programs/` hold their own content: a new program needs an entry
here **and** a page file with the same name as its slug.

```ts
{
  slug: "aim-innovate",                  // address /programs/aim-innovate
  name: "AIM Innovate",                  // name used everywhere (dropdown, titles)
  text: "Card text on the landing grid.",
  variant: "gradient",                   // look of the card: "feature" | "photo" | "gradient"
  badges: ["New"],                       // (optional) small pills on the card
  cardName: "AIM Innovate Impact Hub",   // (optional) card-only title override
  image: "...", imageAlt: "...",         // for the feature and photo variants
}
```

---

## Navigation: `src/components/navigation/navData.ts`

The entries of the menu bar. Cities and programs appear there by themselves (from
`cityData.ts` and `programs.ts`), so this file only changes for a whole new page.
The links in the footer are in `Footer.astro` next to it.
