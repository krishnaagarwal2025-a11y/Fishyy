import { domain, list } from "./sources.mjs";
export const skillNames = [
  "Python",
  "JavaScript",
  "Java",
  "TypeScript",
  "C++",
  "C#",
  "SQL",
  "React",
  "Node.js",
  "AWS",
  "Go",
  "Rust",
  "Git",
  "Docker",
  "Excel",
  "Tableau",
  "Figma",
  "HTML",
  "CSS",
  "Next.js",
  "Kubernetes",
  "Power BI",
  "PHP",
  "Angular",
  "Linux",
  "Swift",
  "PostgreSQL",
  "MongoDB",
  "TensorFlow",
  "PyTorch",
  "Machine learning",
  "Data analysis",
  "Communication",
  "Marketing",
  "SEO",
  "Design",
  "Research",
];
const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/\b(js|javascript)\b/g, "javascript")
    .replace(/node\.?javascript/g, "nodejs")
    .replace(/\bml\b/g, "machine learning")
    .replace(/\bfront[- ]end/g, "frontend")
    .replace(/\bback[- ]end/g, "backend")
    .replace(/\breact\.?javascript/g, "react");
export function mentions(s, x) {
  const key = norm(x).replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
  return (
    !!key && new RegExp("(?<![a-z0-9])" + key + "(?![a-z0-9])").test(norm(s))
  );
}
export function extract(j) {
  const text = j.lead ? "" : String(j.text || "");
  const lines = text.split(/(?:[.!?]\s+|\n+)/);
  const eligibility = lines
    .filter((s) =>
      /graduat(?:ing|ion)|degree|bachelor|master['’]?s|enrolled|batch of|class of|eligible to work/i.test(
        s,
      ),
    )
    .slice(0, 4)
    .map((s) => s.trim().slice(0, 420))
    .join(" · ");
  const duration =
    text.match(
      /(?:duration\s*[:–-]?\s*|for\s+)(\d+\s*(?:weeks?|months?))/i,
    )?.[1] || "";
  const raw = text.match(
    /(?:apply by|application deadline|applications close|closing date)\s*:?\s*(\d{4}-\d\d-\d\d|\d{1,2} [a-z]{3,9} 20\d\d|[a-z]{3,9} \d{1,2},? 20\d\d)/i,
  )?.[1];
  const deadline =
    j.deadline ||
    (raw && Number.isFinite(Date.parse(raw + "T00:00:00Z"))
      ? raw
      : raw && Number.isFinite(Date.parse(raw + " UTC"))
        ? new Date(raw + " UTC").toISOString().slice(0, 10)
        : "");
  const rolling =
    !deadline &&
    /\brolling (basis|deadline|applications|admissions)\b/i.test(text);
  const salary =
    j.salary ||
    text.match(
      /(?:stipend|compensation|salary)\s*:?\s*(?:of\s*)?(?:₹|INR|USD|\$)\s*[\d,]+(?:\s*(?:per|\/)\s*(?:month|year|hour))?/i,
    )?.[0] ||
    "";
  const mode =
    (j.location + " " + text.slice(0, 300)).match(
      /\b(hybrid|remote|on[- ]?site)\b/i,
    )?.[0] || "";
  const skills = skillNames.filter((s) => mentions(text, s));
  return {
    ...j,
    eligibility,
    duration,
    deadline,
    rolling,
    mode,
    salary,
    skills,
    sourceType: j.board
      ? "Employer board"
      : j.lead
        ? "Search lead"
        : j.source === "Manual"
          ? "Manual"
          : "Job platform",
    preferredSource: j.url,
  };
}
export function rank(job, p) {
  const j = job.skills ? job : extract(job);
  const body = j.title + " " + (j.lead ? "" : j.text || "");
  const skills = [...new Set(list(p.skills))],
    matched = skills.filter((x) => mentions(body, x)),
    missing = skills.filter((x) => !matched.includes(x));
  const role = norm(p.role).split(/\s+/).filter(Boolean);
  const roleHits = role.filter(
    (x) => mentions(body, x) || mentions(body, x + "s"),
  );
  const location = list(p.location),
    place = norm(j.location);
  const target =
    p.mode !== "Discover" &&
    list(p.targets).some(
      (x) =>
        norm(x) === norm(j.company) ||
        (domain(x) &&
          domain(x) === domain(j.url) &&
          (j.url === x || j.url.startsWith(x.replace(/\/$/, "") + "/"))),
    );
  const years = [
    ...j.eligibility.matchAll(
      /(?:only (?:the )?(?:class|batch) of |(?:class|batch) of )((?:20\d\d))(?: students)? only\b/gi,
    ),
  ].map((m) => m[1]);
  const conflict = !!(
    p.year &&
    years.length &&
    !years.includes(String(p.year)) &&
    !/20\d\d\s*(?:-|to|or|and|\/|,)\s*20\d\d/i.test(j.eligibility)
  );
  const monthPay =
    /₹|INR/i.test(j.salary) && /month/i.test(j.salary)
      ? Number(j.salary.replaceAll(",", "").match(/\d+/)?.[0])
      : null;
  const months = /months?/i.test(j.duration) ? parseInt(j.duration) : null;
  const parts = [
    ["Role", role.length, 25, roleHits.length / role.length],
    ["Skills", skills.length && !j.lead, 35, matched.length / skills.length],
    [
      "Location",
      location.length && place,
      10,
      +location.some((x) => place.includes(norm(x))),
    ],
    [
      "Work mode",
      p.work && p.work !== "Any" && j.mode,
      5,
      +(norm(p.work).replace("-", "") === norm(j.mode).replace(/[- ]/, "")),
    ],
    [
      "Degree",
      p.degree && j.eligibility && mentions(j.eligibility, p.degree),
      8,
      1,
    ],
    ["Graduation", p.year && j.eligibility.includes(p.year), 7, 1],
    ["Stipend", +p.pay > 0 && monthPay, 3, +(monthPay >= +p.pay)],
    ["Duration", +p.months > 0 && months, 2, +(months >= +p.months)],
    ["Target", p.mode === "Hybrid" && list(p.targets).length, 5, +target],
    [
      "Domain",
      p.interests,
      5,
      +list(p.interests).some((x) => mentions(body, x)),
    ],
  ].filter((a) => a[1]);
  const score = parts.length
    ? Math.round(
        (100 * parts.reduce((a, x) => a + x[2] * x[3], 0)) /
          parts.reduce((a, x) => a + x[2], 0),
      )
    : null;
  const expired =
    j.deadline &&
    Date.parse(j.deadline.slice(0, 10) + "T23:59:59Z") < Date.now();
  const status = expired ? "Closed" : j.status || "Unverified";
  const rationale = parts
    .map(([label, , w, f]) => label + " " + Math.round(w * f) + "/" + w)
    .join(" · ");
  return {
    ...j,
    score,
    matched,
    missing,
    target,
    conflict,
    status,
    confidence:
      status === "Unverified" ? "Low" : j.board || expired ? "High" : "Medium",
    rationale,
    searchMode: p.mode,
    roleMatch: !role.length || !!roleHits.length,
  };
}
export function relevant(j, p) {
  const intern =
    j.source === "Simplify internships" ||
    (!(
      /\b(?:mentor|manager|coordinator|supervisor|recruiter|for interns)\b/i.test(
        j.title,
      ) && !/(?:internship|intern)\s*$/i.test(j.title)
    ) &&
      /\b(interns?|internships?|apprentice|trainee|summer analyst)\b/i.test(
        j.title,
      ));
  return (
    j.roleMatch &&
    (!p.type || p.type === "All roles" || intern === (p.type === "Internship"))
  );
}
export function fresh(j, p, now = Date.now()) {
  const age = now - Date.parse(j.date);
  return (
    !j.conflict &&
    !j.lead &&
    j.status !== "Closed" &&
    relevant(j, p) &&
    age >= 0 &&
    age < 3600000 &&
    j.score != null &&
    j.score >= Number(p.threshold || 75)
  );
}
