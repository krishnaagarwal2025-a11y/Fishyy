import { sites, list, domain } from "./sources.mjs";
import { skillNames, mentions } from "./matching.mjs";

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

export const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

export const icon = (n) =>
  '<img class="ico" alt="" src="/icons/' + esc(n) + '.svg">';

export const button = (id, t, i = "", cls = "") =>
  '<button type="button" class="' +
  esc(cls || "btn-sec btn-sm") +
  '" data-id="' +
  esc(id) +
  '">' +
  (i ? icon(i) : "") +
  esc(t) +
  "</button>";

export const select = (key, values, value) =>
  '<select aria-label="' +
  esc(key) +
  '" name="' +
  esc(key) +
  '">' +
  values
    .map(
      (x) =>
        "<option " +
        (x === value ? "selected" : "") +
        ">" +
        esc(x) +
        "</option>",
    )
    .join("") +
  "</select>";

export const field = (k, t, v = "", type = "text", placeholder = "") =>
  "<label>" +
  esc(t) +
  '<input type="' +
  esc(type) +
  '" name="' +
  esc(k) +
  '" value="' +
  esc(v) +
  '"' +
  (placeholder ? ' placeholder="' + esc(placeholder) + '"' : "") +
  "></label>";

export const link = (url, t, cls = "") =>
  domain(url)
    ? '<a target="_blank" rel="noopener"' +
      (cls ? ' class="' + esc(cls) + '"' : "") +
      ' href="' +
      esc(url) +
      '">' +
      esc(t) +
      "</a>"
    : "";

export const date = (v) => (v ? new Date(v).toLocaleString() : "Not stated");

export const stages = [
  "Saved",
  "Applied",
  "Assessment",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
];

export const feeds = [
  "Simplify internships",
  "Simplify graduates",
  "Remote OK",
  "Himalayas",
  "Remotive",
  "Arbeitnow",
];

export const popularSkills = [
  "React",
  "JavaScript",
  "TypeScript",
  "HTML",
  "CSS",
  "Node.js",
  "Python",
  "SQL",
  "Java",
  "C++",
  "Machine learning",
  "Data analysis",
  "Figma",
  "Design",
  "AWS",
  "Docker",
  "Git",
  "Excel",
  "Communication",
  "Marketing",
];

export function toast(msg) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

const status = await fetch("/status").then((r) => r.json());
export const owner = status.owner;
export const fish = status.fish;
export const walletAccess = status.walletAccess !== false;
export const externalCallsPaused = status.externalCallsPaused;

export async function post(path, v = {}) {
  const res = await fetch("/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...v, owner }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed");
  return data;
}

const stored = owner ? await post("load") : null;
let version = stored?.version;
export let pending = Promise.resolve();
export let dirty = false;

const empty = () => ({
  saved: [],
  p: { mode: "Discover", type: "All roles", threshold: 75, disabled: [] },
});

export const db = owner
  ? stored?.data || empty()
  : JSON.parse(sessionStorage.radar || "null") || empty();
if (!db.p) db.p = empty().p;
if (!Array.isArray(db.p.disabled)) db.p.disabled = [];
if (!Array.isArray(db.saved)) db.saved = [];
export const p = db.p;

export function save() {
  if (!owner) {
    try {
      sessionStorage.radar = JSON.stringify(db);
    } catch {
      alert("Session storage is full. Export your tracker before closing.");
    }
    return Promise.resolve();
  }
  dirty = true;
  const data = structuredClone(db);
  const task = pending.then(async () => {
    version = (await post("save", { data, version })).version;
  });
  let current;
  current = pending = task.then(
    () => {
      if (current === pending) dirty = false;
    },
    (e) => {
      alert("Save failed. " + e.message);
    },
  );
  return pending;
}

window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
});

const CACHE_KEY = "radar_search:" + (owner || "guest");

export function getSearchCache() {
  try {
    return JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null") || {};
  } catch {
    return {};
  }
}

export function setSearchCache(patch) {
  const next = { ...getSearchCache(), ...patch };
  if (Array.isArray(next.jobs) && next.jobs.length > 180) {
    next.jobs = next.jobs.slice(0, 180);
  }
  if (Array.isArray(next.jobs)) {
    next.jobs = next.jobs.map((j) =>
      j.text && j.text.length > 1500
        ? { ...j, text: j.text.slice(0, 1500) }
        : j,
    );
  }
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(next));
  } catch {
    if (Array.isArray(next.jobs)) {
      next.jobs = next.jobs.slice(0, 60).map((j) => ({
        ...j,
        text: String(j.text || "").slice(0, 500),
      }));
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify(next));
      } catch {}
    }
  }
}

export function track(j) {
  if (db.saved.some((x) => x.url === j.url)) return;
  db.saved.push({
    ...j,
    due: j.deadline?.slice(0, 10) || "",
    savedAt: new Date().toISOString(),
    stage: "Saved",
    history: ["Saved"],
  });
  save();
}

export function mergeSaved(saved, other) {
  return [
    ...saved,
    ...other.filter((j) => !saved.some((s) => s.url === j.url)),
  ];
}

export function daysUntil(isoDate) {
  if (!isoDate) return null;
  const t = Date.parse(isoDate.slice(0, 10) + "T23:59:59");
  if (!Number.isFinite(t)) return null;
  return Math.ceil((t - Date.now()) / 86400000);
}

export function deadlineBadge(j) {
  const dStr = j.due || j.deadline;
  if (dStr) {
    const days = daysUntil(dStr);
    if (days !== null) {
      const label =
        days < 0
          ? "Closed " + Math.abs(days) + "d ago"
          : days === 0
            ? "Closes today"
            : days === 1
              ? "Closes tomorrow"
              : "Closes in " + days + " days";
      return { label, hot: days >= 0 && days <= 3, past: days < 0 };
    }
    return { label: "Deadline " + dStr.slice(0, 10), hot: false, past: false };
  }
  if (j.rolling) return { label: "Rolling", hot: false, past: false };
  return null;
}

export function renderJobCard(j, i, { isTracker = false } = {}) {
  const dl = deadlineBadge(j);
  const atsSupported =
    walletAccess &&
    !externalCallsPaused &&
    fish &&
    sites.some(
      (s) =>
        s.group === "Hiring systems" && domain(j.url).endsWith("." + s.domain),
    );
  const alreadySaved = db.saved.some((x) => x.url === j.url);
  const statusClass =
    j.status === "Open" ? "ok" : j.status === "Closed" ? "hot" : "";
  const scoreMain = j.score == null ? "—" : j.score + "%";

  return (
    '<article class="job-card">' +
    '<div class="job-top">' +
    '<div class="sc">' +
    scoreMain +
    "<small>" +
    (j.score == null ? "unranked" : "match") +
    "</small></div>" +
    "<div>" +
    '<div class="co">' +
    esc(j.company || domain(j.url)) +
    "</div>" +
    "<h2>" +
    esc(j.title) +
    "</h2>" +
    '<div class="job-sub">' +
    esc(j.location || "Location not stated") +
    " · " +
    link(j.url, j.source || domain(j.url)) +
    " · " +
    esc(date(j.date)) +
    "</div>" +
    (j.matched?.length || j.missing?.length
      ? '<div class="have">' +
        (j.matched?.length
          ? "Have <b>" + esc(j.matched.join(", ")) + "</b>"
          : "No matching profile skills") +
        (j.missing?.length
          ? " · Missing <b>" + esc(j.missing.join(", ")) + "</b>"
          : "") +
        "</div>"
      : "") +
    "</div>" +
    '<div class="meta">' +
    (dl
      ? '<span class="dl ' +
        (dl.hot || dl.past ? "hot" : "") +
        '">' +
        esc(dl.label) +
        "</span>"
      : "") +
    (j.salary || j.mode
      ? '<span class="stp">' +
        esc([j.salary, j.mode].filter(Boolean).join(" · ")) +
        "</span>"
      : "") +
    "</div>" +
    "</div>" +
    '<div class="badges">' +
    '<span class="badge ' +
    statusClass +
    '">' +
    esc(
      (j.status || "Unverified") + (j.conflict ? " / Graduation conflict" : ""),
    ) +
    "</span>" +
    (j.target ? '<span class="badge accent">Target</span>' : "") +
    (j.duration ? '<span class="badge">' + esc(j.duration) + "</span>" : "") +
    (j.sourceType
      ? '<span class="badge">' + esc(j.sourceType) + "</span>"
      : "") +
    "</div>" +
    "<details><summary>Match &amp; evidence</summary><p>Skills mentioned · " +
    esc(j.matched?.join(", ") || "None") +
    "<br>Not mentioned · " +
    esc(j.missing?.join(", ") || "None") +
    "<br>Checked · " +
    esc(date(j.retrieved)) +
    "<br>Deadline · " +
    esc(j.due || (j.rolling ? "Rolling" : date(j.deadline))) +
    "<br>Duration / " +
    esc(j.duration || "Not stated") +
    "<br>Eligibility / " +
    esc(j.eligibility || "Not stated") +
    "<br>Score / " +
    esc(j.rationale || "Insufficient profile data") +
    "<br>Evidence / " +
    esc(
      [
        j.sourceType || domain(j.url),
        j.reason,
        j.confidence && j.confidence + " confidence",
      ]
        .filter(Boolean)
        .join(" - "),
    ) +
    "</p>" +
    (j.text ? "<p>" + esc(j.text) + "</p>" : "") +
    (j.links?.length
      ? "<p>" + j.links.map((u) => link(u, domain(u))).join(" · ") + "</p>"
      : "") +
    (atsSupported
      ? '<div class="flex-row mt-12">' +
        button("read" + i, "Read page via TinyFetch") +
        button("agent" + i, "Read dynamic page") +
        "</div>"
      : "") +
    "</details>" +
    (j.note
      ? '<div class="note-box"><b>Note:</b> ' +
        esc(j.note) +
        (j.follow ? " · Follow up " + esc(j.follow) : "") +
        "</div>"
      : "") +
    '<div class="card-actions">' +
    (!externalCallsPaused
      ? button("verify" + i, "Verify", "shield-check")
      : "") +
    (isTracker
      ? button("note" + i, j.note ? "Edit note" : "Add note", "pencil") +
        (owner ? button("peer" + i, "Send to peer", "mail") : "") +
        select("status" + i, stages, j.stage) +
        '<label>Deadline <input type="date" name="due' +
        i +
        '" value="' +
        esc(j.due || "") +
        '"></label>' +
        button("share" + i, "Copy link") +
        button("remove" + i, "Remove")
      : button(
          "save" + i,
          alreadySaved ? "Saved" : "Save",
          "bookmark",
          alreadySaved ? "btn-sec btn-sm" : "primary btn-sm",
        )) +
    link(j.url, "Open listing ↗", "open-link") +
    "</div>" +
    "</article>"
  );
}

export function modal(title, body, submit, onAfterRender) {
  const dialog = $("dialog");
  if (!dialog) return;
  dialog.innerHTML =
    '<div class="dlg-head"><h2>' +
    title +
    "</h2>" +
    button("close", "Close") +
    "</div><form>" +
    body +
    (submit ? '<button class="primary">Save</button>' : "") +
    "</form>";
  dialog.showModal();
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    if (submit && submit(Object.fromEntries(new FormData(e.target))) === false)
      return;
    dialog.close();
    if (onAfterRender) onAfterRender();
  };
}

export function closeModal() {
  $("dialog")?.close();
}

export function setTheme(next) {
  const root = document.documentElement;
  root.classList.add("tx");
  root.setAttribute("data-theme", next);
  try {
    localStorage.setItem("theme", next);
  } catch {}
  syncThemeButton();
  setTimeout(() => root.classList.remove("tx"), 350);
}

export function syncThemeButton() {
  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  const tb = $("#theme");
  if (tb) {
    tb.setAttribute(
      "aria-label",
      dark ? "Switch to light theme" : "Switch to dark theme",
    );
  }
  $$('[data-id^="setTheme:"]').forEach((el) => {
    el.setAttribute(
      "aria-pressed",
      String(el.dataset.id === "setTheme:" + (dark ? "dark" : "light")),
    );
  });
}

export function openAccountModal() {
  if (owner) {
    modal(
      "Account · " + esc(owner),
      "<p>Private workspace. Sign out before switching users.</p>" +
        button("logout", "Sign out", "", "primary btn-sm"),
    );
    return;
  }
  modal(
    "Local workspace",
    "<p>Guest changes last for this browser tab. Accounts save your profile and applications locally.</p><label>Action" +
      select("action", ["Sign in", "Create account"]) +
      "</label>" +
      field("name", "Username") +
      field("password", "Password · 10 or more characters", "", "password") +
      "<p>Export unsaved guest data before switching. The server stores account data locally.</p>",
    (v) => {
      post(v.action === "Sign in" ? "login" : "register", v)
        .then(() => location.reload())
        .catch((err) => alert(err.message));
      return false;
    },
  );
}

export function openProfileModal(onSaved) {
  modal(
    "My profile",
    field("skills", "Skills · comma separated", p.skills) +
      field("role", "Preferred role", p.role) +
      field("location", "Locations · comma separated", p.location) +
      field("degree", "Degree or qualification", p.degree) +
      field("year", "Graduation year", p.year, "number") +
      "<label>Work mode" +
      select("work", ["Any", "Remote", "Hybrid", "On-site"], p.work) +
      "</label>" +
      field("months", "Minimum months", p.months, "number") +
      field("pay", "Minimum monthly stipend (INR)", p.pay, "number") +
      field("interests", "Preferred industries", p.interests) +
      '<label>Optional resume text<textarea name="resume" placeholder="Extract recognized skills locally. Text is discarded."></textarea></label>' +
      field("threshold", "Alert score · 1–100", p.threshold, "number") +
      "<p>" +
      (owner
        ? "Saved to your account."
        : "Session only. Sign in for persistent storage.") +
      " Scores scale to available evidence. Confirm eligibility on the source page.</p>",
    (v) => {
      if (v.resume)
        v.skills = [
          ...new Set([
            ...list(v.skills),
            ...skillNames.filter((s) => mentions(v.resume, s)),
          ]),
        ].join(", ");
      delete v.resume;
      Object.assign(p, v);
      p.threshold = Math.min(100, Math.max(1, +v.threshold || 75));
      save();
      toast("Profile updated");
    },
    onSaved,
  );
}

export function openExportModal() {
  modal(
    "Export current view",
    '<div class="flex-row">' +
      ["csv", "json", "ics"]
        .map((x) => button("download:" + x, x.toUpperCase(), "download"))
        .join("") +
      "</div>",
  );
}

export function downloadExport(ext, rows) {
  const keys = [
    "title",
    "company",
    "location",
    "source",
    "url",
    "date",
    "deadline",
    "score",
    "follow",
    "note",
    "savedAt",
    "appliedAt",
    "searchMode",
    "sourceType",
    "status",
    "confidence",
    "eligibility",
    "mode",
    "duration",
    "salary",
    "skills",
    "rationale",
    "rolling",
    "preferredSource",
    "matched",
    "missing",
    "retrieved",
    "links",
    "stage",
    "due",
  ];
  const csv = (v) =>
    '"' +
    String(v ?? "")
      .replace(/^\s*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const data =
    ext === "csv"
      ? [
          keys.join(","),
          ...rows.map((x) => keys.map((k) => csv(x[k])).join(",")),
        ].join("\r\n")
      : ext === "ics"
        ? [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//InternRadar//EN",
            ...rows
              .filter((x) => x.due || x.deadline)
              .flatMap((x) => [
                "BEGIN:VEVENT",
                "UID:" + encodeURIComponent(x.url),
                "DTSTAMP:" +
                  new Date()
                    .toISOString()
                    .replace(/[-:]/g, "")
                    .replace(/\.\d+Z/, "Z"),
                "DTSTART;VALUE=DATE:" +
                  (x.due || x.deadline).slice(0, 10).replaceAll("-", ""),
                "SUMMARY:" + x.title.replace(/[\r\n,;\\]/g, " "),
                "END:VEVENT",
              ]),
            "END:VCALENDAR",
          ].join("\r\n")
        : JSON.stringify(rows, null, 2);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data]));
  a.download = "InternRadar." + ext;
  a.click();
  URL.revokeObjectURL(a.href);
  closeModal();
}

const dashboardLink = link(
  "https://agent.tinyfish.ai/monitor",
  "Open TinyFish dashboard ↗",
  "text-link",
);

export async function openDigestModal(action, query) {
  if (!owner) {
    modal(
      "6-hour digest",
      "<p>Sign in to connect a schedule to your account. You can choose a search before any paid checks start.</p>" +
        button("digestLogin", "Sign in", "", "primary btn-sm"),
    );
    return;
  }
  if (
    action === "create" &&
    !confirm(
      "Start this paid search every six hours until paused? The first check runs now. Email requires one more step in TinyFish.",
    )
  )
    return;
  if (
    action === "resume" &&
    !confirm(
      "Resume recurring charges of $0.005 per completed check plus any search fees?",
    )
  )
    return;
  if (
    action === "run" &&
    !confirm("Run one extra paid check now? This will not send email.")
  )
    return;

  modal("6-hour digest", "<p>Checking TinyFish…</p>");
  try {
    const { monitor: m, usage } = await post("monitor", { action, query });
    const cost =
      "<p>Midnight, 6 AM, noon and 6 PM IST · $0.005 per completed check (about $0.60 per 30 days), plus the initial check and any search fees. Runs even when this app is closed.</p>";
    const agent =
      "<hr><p>TinyAgent today · " +
      usage.attempts +
      " of 1 automatic check attempted · " +
      usage.reportedSteps +
      " reported steps.</p>";
    if (!m) {
      const role = $("#search [name=role]")?.value || p.role || "";
      const place = $("#search [name=location]")?.value || p.location || "";
      const type = $("#search [name=type]")?.value || p.type;
      const text = role
        ? [role, type === "All roles" ? "jobs" : type, place]
            .filter(Boolean)
            .join(" ")
        : "";
      modal(
        "6-hour digest",
        "<p>1. Choose a public search. Each check covers six hours and returns up to ten links.</p>" +
          field("topic", "Role and location", text) +
          cost +
          "<p>2. Enable email in the TinyFish dashboard. Other tracker filters do not apply to these emails.</p>" +
          button(
            "cloudCreate",
            "Start paid monitor",
            "bell",
            "primary btn-sm",
          ) +
          agent,
      );
      return;
    }
    const controls =
      m.status === "active"
        ? button("cloudPause", "Pause schedule") +
          button("cloudRun", "Check now")
        : m.status === "paused"
          ? button("cloudResume", "Resume schedule") +
            button("cloudUnlink", "Unlink paused search")
          : "";
    const links =
      m.snapshot?.results
        ?.map(
          (x) => "<p>" + link(x.url, x.title || x.url, "text-link") + "</p>",
        )
        .join("") || "<p>No links returned.</p>";
    modal(
      "6-hour digest",
      "<h3>" +
        esc(m.query) +
        "</h3><p>Cloud schedule · " +
        esc(m.status) +
        " · " +
        esc(m.cron) +
        " UTC</p>" +
        cost +
        '<div class="flex-row">' +
        controls +
        button("cloud", "Refresh") +
        "</div><hr><h3>Email delivery</h3><p>Open <b>" +
        esc(m.name) +
        "</b> in TinyFish. Turn on email updates and <b>Email every run</b>, confirm the address and save. Only TinyFish can show whether email is enabled.</p>" +
        dashboardLink +
        "<details><summary>Last in-app check · " +
        esc(date(m.snapshot?.at)) +
        "</summary>" +
        links +
        "</details>" +
        agent,
    );
  } catch (err) {
    modal(
      "Monitor status unavailable",
      "<p>" +
        esc(err.message) +
        "</p><p>" +
        dashboardLink +
        "</p>" +
        button("cloud", "Refresh"),
    );
  }
}

export function initShell() {
  const acct = $("#account");
  if (acct) acct.textContent = owner || "Sign in";

  const tb = $("#theme");
  if (tb) {
    tb.onclick = () => {
      const next =
        document.documentElement.getAttribute("data-theme") === "dark"
          ? "light"
          : "dark";
      setTheme(next);
    };
    syncThemeButton();
  }

  const menuBtn = $("#menuBtn");
  const mobileNav = $("#mobileNav");
  if (menuBtn && mobileNav) {
    menuBtn.onclick = () => {
      const open = mobileNav.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
    };
  }
}
