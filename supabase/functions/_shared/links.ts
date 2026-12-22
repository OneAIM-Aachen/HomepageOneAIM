// Links in emails to the areas of the website (team, apply, network).

/** The addresses in table email_settings: an area's own one if set, else a path on apply_base_url */
type Urls = { apply_base_url: string; team_url?: string | null; apply_url?: string | null; network_url?: string | null };

const withoutEndSlash = (url: string) => url.replace(/\/$/, "");

export function areaLink(urls: Urls, area: "team" | "apply" | "network", path: string): string {
  const ownAddress = urls[`${area}_url` as const];
  if (ownAddress) return withoutEndSlash(ownAddress) + path;

  const areaPath = area === "team" ? "" : `/${area}`;   // the team area is at the root
  return withoutEndSlash(urls.apply_base_url) + areaPath + path;
}
