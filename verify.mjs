import { domain, sites } from "./sources.mjs";
import { extract } from "./matching.mjs";
export function isListing(url) {
  const h = domain(url);
  if (!h) return false;
  if (h === "linkedin.com" || h.endsWith(".linkedin.com"))
    return /^\/jobs\/view\/[^/]+/.test(new URL(url).pathname);
  return true;
}
export function hiring(url) {
  const h = domain(url);
  return sites.some(
    (s) =>
      s.group === "Hiring systems" &&
      (h === s.domain || h.endsWith("." + s.domain)),
  );
}
export function evidence(j, page) {
  const txt = page?.text || "";
  const host = domain(page?.final_url || j.url);
  const ok =
    host === domain(j.url) &&
    txt.length > 100 &&
    !/captcha|log in to continue|access denied|verify you are human/i.test(txt);
  if (!ok)
    return {
      ...j,
      status: "Unverified",
      reason: "Page unavailable, redirected or restricted",
    };
  const closed =
    /no longer (?:accepting|available|open)|position (?:has been |is )?(?:filled|closed)|applications (?:have )?closed|job (?:has )?expired/i.test(
      txt,
    );
  const terms = j.title.toLowerCase().match(/[a-z0-9]{3,}/g) || [];
  const found =
    terms.length &&
    terms.filter((x) => txt.toLowerCase().includes(x)).length >=
      Math.ceil(terms.length * 0.6);
  const apply = /\bapply (now|for this (?:job|position))\b|\[apply\]\(/i.test(
    txt,
  );
  const status = closed
    ? "Closed"
    : found && apply && hiring(j.url)
      ? "Open"
      : "Unverified";
  return extract({
    ...j,
    text: txt.slice(0, 12000),
    lead: false,
    status,
    reason: closed
      ? "Closed on source page"
      : status === "Open"
        ? "Title and apply control found"
        : "Confirm application availability manually",
    retrieved: new Date().toISOString(),
  });
}
export function simplify(repo) {
  return [
    "https://raw.githubusercontent.com/SimplifyJobs/" +
      repo +
      "/dev/.github/scripts/listings.json",
    (d) =>
      d
        .filter((j) => j.active && j.is_visible !== false)
        .sort((a, b) => b.date_posted - a.date_posted)
        .slice(0, 300)
        .map((j) => [
          j.title,
          j.company_name,
          j.url,
          j.locations?.join(", "),
          [j.category, ...(j.terms || []), ...(j.degrees || [])]
            .filter(Boolean)
            .join(" · "),
          j.date_posted * 1000,
        ]),
  ];
}
