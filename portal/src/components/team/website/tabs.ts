// The tabs of the Website page, one per table.
import type { Table } from "../../../lib/website";

interface WebsiteTab {
  table: Table;
  label: string;
  /** Name of one entry, e.g. for "New event" */
  one: string;
  note: string;
  /** Where an entry is shown on the website; without an address the page with all of them */
  page: (slug: string) => string;
}

export const TABS: WebsiteTab[] = [
  {
    table: "website_news",
    label: "News",
    one: "news post",
    page: slug => `/news/${slug}`,
    note: "The newest post is the big story on the news page. Posts also appear on the home page, and on the pages of the "
      + "cities and programs you choose.",
  },
  {
    table: "website_publications",
    label: "Publications",
    one: "publication",
    page: slug => `/publications/${slug}`,
    note: "Books, papers and course material. The newest one is highlighted at the top of the publications page.",
  },
  {
    table: "website_partners",
    label: "Partners",
    one: "partner",
    page: () => "/partners",
    note: "Partners and sponsors, in the order shown on the website.",
  },
  {
    table: "website_batch_partners",
    label: "AIM Connect city programs",
    one: "partner",
    page: () => "/",
    note: "One box per AIM Connect application: city and semester. A box opens the application's “Setup & dates”, where the "
      + "partners for the kickoff, the semester visits and the Makeathon / Summit are entered next to the program dates, with "
      + "a preview of the city page.",
  },
  {
    table: "website_events",
    label: "Events",
    one: "event",
    page: () => "/#events",
    note: "Events appear in the Events section of the homepage (the next three) and on their city's page. After their date "
      + "they move to “Past events” on the homepage by themselves (only events with a photo are shown there).",
  },
];

export const tabOf = (table: Table) => TABS.find(t => t.table === table)!;

/** "Write news", "New event", … */
export const newLabel = (table: Table) => (table === "website_news" ? "Write news" : `New ${tabOf(table).one}`);
