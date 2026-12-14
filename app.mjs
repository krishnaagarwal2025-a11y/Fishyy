import { sites, groups, list, rank, domain, merge } from "./sources.mjs";
import { skillNames, mentions, fresh, relevant } from "./matching.mjs";
const $ = (s) => document.querySelector(s),
  content = $("#content"),
  dialog = $("dialog");
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => '<img alt="" src="/icons/' + n + '.svg">';
const button = (id, t, i = "", cls = "") =>
  '<button type="button" class="' +
  cls +
  '" data-id="' +
  esc(id) +
  '">' +
  (i ? icon(i) : "") +
  esc(t) +
  "</button>";
const select = (key, values, value) =>
  '<select aria-label="' +
  esc(key) +
  '" name="' +
  key +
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
const field = (k, t, v = "", type = "text") =>
  "<label>" +
  t +
  '<input type="' +
  type +
  '" name="' +
  k +
  '" value="' +
  esc(v) +
  '"></label>';
const link = (url, t) =>
  domain(url)
    ? '<a target="_blank" rel="noopener" href="' +
      esc(url) +
      '">' +
      esc(t) +
      "</a>"
    : "";
const date = (v) => (v ? new Date(v).toLocaleString() : "Not stated");
const stages = [
  "Saved",
  "Applied",
  "Assessment",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
];
const tabs = ["Discover", "Tracker", "Insights", "Sources"],
  feeds = [
    "Simplify internships",
    "Simplify graduates",
    "Remote OK",
    "Himalayas",
    "Remotive",
    "Arbeitnow",
  ];
const { owner, fish, externalCallsPaused } = await fetch("/status").then((r) =>
  r.json(),
);
const post = async (path, v = {}) => {
  const res = await fetch("/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...v, owner }),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed");
  return data;
};
const stored = owner ? await post("load") : null;
let version = stored?.version,
  pending = Promise.resolve(),
  dirty = false;
const empty = () => ({
  saved: [],
  p: { mode: "Discover", type: "All roles", threshold: 75, disabled: [] },
});
const db = owner
  ? stored.data || empty()
  : JSON.parse(sessionStorage.radar || "null") || empty();
const p = db.p;
let activity = [];
function save() {
  if (!owner) {
    try {
      sessionStorage.radar = JSON.stringify(db);
    } catch {
      alert("Session storage is full. Export your tracker before closing.");
    }
    return;
  }
  dirty = true;
  const data = structuredClone(db);
  const task = pending.then(async () => {
    version = (await post("save", { data, version })).version;
  });
  pending = task.catch((e) => alert("Save failed. " + e.message));
  const check = pending;
  task.then(
    () => {
      if (check === pending) dirty = false;
    },
    () => {},
  );
}
window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
});
let limit = 25,
  filter = "Recommended",
  sourceFilter = "All sources",
  inbox = [],
  serverWatch = false,
  lastCheck = "",
  auditMessage = "";
let jobs = [],
  logs = [],
  view = [],
  tab = 0,
  loading = false,
  ran = false,
  period = "Any time",
  watcher,
  seen = new Set(),
  alerts = [],
  stage = "All stages";
$("#account").dataset.id = "account";
$("#account").textContent = owner || "Sign in";
function render() {
  $("nav").innerHTML = tabs
    .map((t, i) =>
      button(
        "tab" + i,
        t,
        ["compass", "bookmark", "chart-no-axes-column", "layers"][i],
        tab === i ? "active" : "",
      ),
    )
    .join("");
  $("h1").textContent = [
    "Find opportunities",
    "Application tracker",
    "Search insights",
    "Source directory",
  ][tab];
  $("#sub").textContent = [
    owner
      ? "Signed in as " + owner + " · Changes saved to your workspace."
      : "Guest session · Sign in for a persistent tracker and shared listings.",
    "Update progress, record deadlines and share public links.",
    "Review outcomes and skills across your search.",
    "Manage feeds, search specific sites and connect employer boards.",
  ][tab];
  $("#actions").innerHTML =
    (tab === 0 && fish && !externalCallsPaused
      ? button("cloud", "6-hour digest", "mail")
      : "") +
    (tab === 0 && !externalCallsPaused
      ? button(
          "watch",
          watcher || serverWatch ? "Pause alerts" : "First-hour alerts",
          "bell",
        )
      : tab === 1
        ? button("add", "Add opportunity", "plus", "primary")
        : "") +
    (tab === 1 && owner ? button("inbox", "Inbox", "mail") : "") +
    (tab < 2 ? button("exports", "Export", "download") : "");
  if (tab === 0) {
    content.innerHTML =
      '<form class="panel search" id="search">' +
      field("role", "Preferred role", p.role).replace(
        "<input",
        '<input placeholder="e.g. Software engineer"',
      ) +
      "<label>Opportunity" +
      select("type", ["All roles", "Internship", "Job"], p.type) +
      "</label>" +
      field("location", "Location preference", p.location).replace(
        "<input",
        '<input placeholder="City or country"',
      ) +
      "<label>Search mode" +
      select("mode", ["Discover", "Targets", "Hybrid"], p.mode) +
      '</label><label>&nbsp;<button aria-label="Search" class="primary" ' +
      (loading ? "disabled" : "") +
      ">" +
      icon("search") +
      (loading ? "Searching…" : "Search") +
      '</button></label><div class="wide" id="targets">' +
      field(
        "targets",
        "Company names or employer board URLs · comma separated",
        p.targets,
      ) +
      "</div>" +
      (p.scope
        ? '<div class="wide">Site filter · ' +
          esc(p.scope) +
          ' <button type="button" data-id="clear">Remove</button></div>'
        : "") +
      '<div class="wide muted" id="hint"></div>' +
      (fish && !externalCallsPaused
        ? '<label class="wide row"><input type="checkbox" id="agentEnabled" ' +
          (p.autoAgent !== false ? "checked" : "") +
          "> TinyAgent · one automatic check per UTC day across the app · $0.016 per step, no fixed cost cap</label>"
        : "") +
      '</form><div class="grid"><div id="results"></div><aside><div class="panel dark"><small>YOUR PROFILE</small><h2 class="gap">' +
      (list(p.skills).length + " skills selected") +
      "</h2><p>" +
      esc(
        p.skills ||
          "Add skills and a preferred role to personalize your ranking.",
      ) +
      "</p>" +
      button("profile", "Edit profile", "pencil") +
      '</div><div class="panel"><h3>Source activity</h3><p>TinyFish · ' +
      (fish ? "Key configured" : "API key needed") +
      '</p><div id="logs"></div>' +
      button("tab3", "Manage sources", "layers") +
      "</div></aside></div>";
    const f = $("#search"),
      mode = () => {
        $("#targets").hidden = f.elements.mode.value === "Discover";
        $("#hint").textContent = {
          Discover: "Explore public job boards and career pages.",
          Targets: "Search up to ten specified companies or board URLs.",
          Hybrid: "Explore broadly and prioritize your target companies.",
        }[f.elements.mode.value];
      };
    mode();
    f.oninput = mode;
    f.onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(f));
      if (data.mode !== "Discover" && !list(data.targets).length)
        return alert("Add a company name or board URL.");
      if (list(data.targets).length > 10 && data.mode !== "Discover")
        return alert("Choose up to ten targets per search.");
      if (data.mode === "Targets") p.scope = "";
      Object.assign(p, data);
      if (fish) p.autoAgent = $("#agentEnabled")?.checked ?? false;
      save();
      run();
    };
    results();
  } else if (tab === 1) {
    view = db.saved.filter((j) => stage === "All stages" || j.stage === stage);
    content.innerHTML =
      '<div class="row between gap"><h2>' +
      view.length +
      " opportunities</h2>" +
      select("stage", ["All stages", ...stages], stage) +
      "</div>" +
      cards();
  } else if (tab === 2) insights();
  else sources();
}
function results() {
  if (tab !== 0) return;
  if (!ran) {
    $("#results").innerHTML =
      '<div class="panel starter"><div class="radar" aria-hidden="true"><i></i><i></i><i></i></div><div><small>QUICK SEARCH</small><h2>What would you like to find?</h2><p>Start with a role, then refine your location and skills.</p><div class="row">' +
      ["Software engineering", "Data science", "Product design", "Marketing"]
        .map((t) => button("quick:" + t, t))
        .join("") +
      "</div></div></div>" +
      (db.saved.length
        ? '<div class="panel"><h3>Recently saved</h3>' +
          db.saved
            .slice(-3)
            .reverse()
            .map(
              (j) =>
                "<p>" + link(j.url, j.title) + " · " + esc(j.stage) + "</p>",
            )
            .join("") +
          button("tab1", "View tracker") +
          "</div>"
        : "") +
      (!owner && localStorage.radar
        ? button("legacy", "Import earlier local tracker into this tab")
        : "");
    $("#logs").textContent = "Ready to search";
    return;
  }
  const times = {
    "Any time": 0,
    "15 min": 15,
    "30 min": 30,
    "1 hour": 60,
    "3 hours": 180,
    "24 hours": 1440,
    "7 days": 10080,
    "Unknown date": -1,
  };
  const eligible = jobs.map((j) => rank(j, p)).filter((j) => relevant(j, p));
  view = eligible
    .filter((j) => {
      const age = (Date.now() - Date.parse(j.date)) / 60000;
      return (
        (sourceFilter === "All sources" || sourceFilter === j.source) &&
        (filter === "All listings" ||
          (filter === "Recommended"
            ? !j.conflict && j.status !== "Closed"
            : filter === "Eligibility conflict"
              ? j.conflict
              : j.status === filter)) &&
        (!times[period] ||
          (times[period] < 0 ? !j.date : age >= 0 && age <= times[period]))
      );
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0),
    );
  $("#logs").innerHTML =
    logs.map((l) => '<div class="status">' + esc(l) + "</div>").join("") ||
    "<p>Waiting for search</p>";
  $("#results").innerHTML =
    '<div class="row gap">' +
    select(
      "filter",
      [
        "Recommended",
        "Open",
        "Unverified",
        "Closed",
        "Eligibility conflict",
        "All listings",
      ],
      filter,
    ) +
    select(
      "sourceFilter",
      ["All sources", ...new Set(eligible.map((j) => j.source))],
      sourceFilter,
    ) +
    "</div>" +
    (ran
      ? "<p>" +
        eligible.filter((j) => j.conflict || j.status === "Closed").length +
        " closed or restricted listings excluded from Recommended.</p>"
      : "") +
    (lastCheck ? "<p>" + esc(lastCheck) + "</p>" : "") +
    (alerts.length
      ? "<details><summary>" +
        alerts.length +
        " recent alerts</summary>" +
        alerts
          .slice(0, 20)
          .map(
            (a) =>
              "<p>" + link(a.url, a.title + " / " + a.score + "% fit") + "</p>",
          )
          .join("") +
        "</details>"
      : "") +
    (auditMessage ? "<p>" + esc(auditMessage) + "</p>" : "") +
    '<div class="row between gap"><h2>' +
    view.length +
    " results</h2>" +
    (view.length && !loading
      ? button("audit", "Check sample", "list-checks")
      : "") +
    select("period", Object.keys(times), period) +
    "</div>" +
    cards();
}
function cards() {
  if (!view.length)
    return (
      '<div class="panel empty">' +
      icon(loading ? "loader" : "scan-search") +
      "<h2>" +
      (tab
        ? "No applications here"
        : loading
          ? "Checking live sources…"
          : ran
            ? "No matching listings"
            : "Start your first search") +
      "</h2><p>" +
      (tab
        ? "Save a result or add a link."
        : ran
          ? "Review source activity, broaden your filters or connect an employer board."
          : "Enter a role or browse the latest public feeds.") +
      "</p></div>"
    );
  return (
    view
      .slice(0, limit)
      .map(
        (j, i) =>
          '<article><div class="row between"><small>' +
          esc(j.company || domain(j.url)) +
          '</small><span class="pill">' +
          (j.score == null ? "Unranked" : j.score + " / 100 fit") +
          "</span></div><h2>" +
          esc(j.title) +
          "</h2><p>" +
          esc(j.location || "Location not stated") +
          " · " +
          link(j.url, j.source) +
          " · " +
          esc(date(j.date)) +
          '</p><div class="row"><span class="pill ' +
          (j.status === "Open" ? "green" : "") +
          '">' +
          esc(
            (j.status || "Unverified") +
              (j.conflict ? " / Graduation conflict" : ""),
          ) +
          "</span>" +
          (j.target ? '<span class="pill">Target</span>' : "") +
          esc(j.salary) +
          (j.mode ? ' <span class="pill">' + esc(j.mode) + "</span>" : "") +
          (j.deadline || j.rolling
            ? ' <span class="pill">Deadline ' +
              esc(j.deadline?.slice(0, 10) || "Rolling") +
              "</span>"
            : "") +
          "</div><details><summary>Match & evidence</summary><p>Skills mentioned · " +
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
          "</p><p>" +
          esc(j.text) +
          "</p>" +
          j.links.map((u) => link(u, domain(u))).join(" · ") +
          (!externalCallsPaused &&
          fish &&
          sites.some(
            (s) =>
              s.group === "Hiring systems" &&
              domain(j.url).endsWith("." + s.domain),
          )
            ? button("read" + i, "Read page via TinyFetch") +
              button("agent" + i, "Read dynamic page")
            : "") +
          '</details><div class="row">' +
          (!externalCallsPaused
            ? button("verify" + i, "Verify", "shield-check")
            : "") +
          (tab
            ? button("note" + i, j.note ? "Edit note" : "Add note") +
              (owner ? button("peer" + i, "Send to peer") : "") +
              select("status" + i, stages, j.stage) +
              field("due" + i, "Deadline", j.due, "date") +
              button("share" + i, "Copy link") +
              button("remove" + i, "Remove")
            : button(
                "save" + i,
                db.saved.some((x) => x.url === j.url) ? "Saved" : "Save",
                "bookmark",
              )) +
          (j.note ? '<p class="wide">' + esc(j.note) + "</p>" : "") +
          link(j.url, "Open listing ↗") +
          "</div></article>",
      )
      .join("") + (limit < view.length ? button("more", "Show more") : "")
  );
}
async function run(auto = false) {
  if (loading) return;
  loading = true;
  limit = 25;
  auditMessage = "";
  sourceFilter = "All sources";
  filter = "Recommended";
  ran = true;
  logs = [];
  activity = [];
  jobs = [];
  render();
  try {
    const r = await fetch("/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: p.role,
        type: p.type,
        location: p.location,
        mode: p.mode,
        disabled: p.disabled,
        targets: p.mode === "Discover" ? "" : p.targets,
        scope: p.scope,
        linkedin: p.linkedin,
        recent: auto,
        autoAgent: !externalCallsPaused && !auto && p.autoAgent !== false,
      }),
    });
    if (!r.ok) {
      const body = await r.json().catch(() => null);
      logs.push(body?.error || "Search unavailable. Please try again.");
      return;
    }
    let buf = "";
    for await (const chunk of r.body.pipeThrough(new TextDecoderStream())) {
      buf += chunk;
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const l of lines) {
        const x = JSON.parse(l);
        activity.push({
          source: x.source,
          received: x.jobs?.length || 0,
          error: x.error || x.warning || "",
          time: new Date().toLocaleTimeString(),
        });
        logs.push(
          x.source +
            " · " +
            (x.error || x.jobs.length + " results") +
            (x.warning ? " / " + x.warning : ""),
        );
        jobs = merge([...jobs, ...(x.jobs || [])]);
      }
      results();
    }
    if (auto)
      for (const j of jobs) {
        const a = rank(j, p);
        if (!seen.has(j.url) && fresh(a, p)) {
          const msg = j.title + " · " + j.company + " · " + a.score + "% fit";
          alerts.unshift(a);
          if (window.Notification?.permission === "granted")
            new Notification("InternRadar", { body: msg });
        }
      }
    jobs.forEach((j) => seen.add(j.url));
  } catch {
    logs.push("Search interrupted. Check the local server.");
  } finally {
    loading = false;
    render();
  }
}
function insights() {
  const counts = stages.map(
    (s) => db.saved.filter((j) => j.stage === s).length,
  );
  const applications = db.saved.filter(
    (j) => j.history.includes("Applied") || j.stage !== "Saved",
  );
  const interviewed = applications.filter((j) =>
    j.history.some((s) => ["Interview", "Offer"].includes(s)),
  );
  const skills = {};
  const relevantJobs = jobs
    .filter((j) => !j.lead)
    .map((j) => rank(j, p))
    .filter((j) => relevant(j, p) && !j.conflict && j.status !== "Closed")
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);
  for (const j of relevantJobs)
    for (const s of j.skills)
      if (!list(p.skills).some((x) => mentions(x, s)))
        skills[s] = (skills[s] || 0) + 1;
  const grouped = new Map();
  for (const j of applications) {
    for (const k of [
      j.source,
      j.score == null
        ? "Unranked"
        : j.score >= 75
          ? "75+ match"
          : "Below 75 match",
      j.company && "Employer / " + j.company,
      j.appliedAt && j.date
        ? Date.parse(j.appliedAt) - Date.parse(j.date) < 86400000
          ? "Applied within 24 hours"
          : "Applied after 24 hours"
        : "",
    ].filter(Boolean)) {
      const v = grouped.get(k) || [0, 0, 0];
      v[0]++;
      if (interviewed.includes(j)) v[1]++;
      if (j.history.includes("Offer")) v[2]++;
      grouped.set(k, v);
    }
  }
  content.innerHTML =
    '<div class="cards">' +
    ["Applications", "Interview or offer", "Interview rate", "Offers"]
      .map(
        (t, i) =>
          '<div class="panel">' +
          t +
          '<div class="big">' +
          [
            applications.length,
            interviewed.length,
            applications.length
              ? Math.round((100 * interviewed.length) / applications.length) +
                "%"
              : "—",
            counts[4],
          ][i] +
          "</div></div>",
      )
      .join("") +
    '</div><div class="panel"><h2>Current stages</h2>' +
    stages
      .map(
        (s, i) =>
          s +
          " · " +
          counts[i] +
          '<progress value="' +
          counts[i] +
          '" max="' +
          (db.saved.length || 1) +
          '"></progress>',
      )
      .join("") +
    '</div><div class="panel"><h2>Follow-ups</h2>' +
    (db.saved
      .filter(
        (j) =>
          j.follow && !["Offer", "Rejected", "Withdrawn"].includes(j.stage),
      )
      .sort((a, b) => a.follow.localeCompare(b.follow))
      .map((j) => "<p>" + esc(j.follow + " / " + j.title) + "</p>")
      .join("") || "No follow-ups scheduled") +
    '</div><div class="panel"><h2>Deadlines</h2>' +
    (db.saved
      .filter((j) => j.due && j.stage === "Saved")
      .sort((a, b) => a.due.localeCompare(b.due))
      .map(
        (j) =>
          "<p>" +
          (j.due < new Date().toLocaleDateString("sv-SE")
            ? "Past due / "
            : "") +
          esc(j.due + " · " + j.title) +
          "</p>",
      )
      .join("") || "No known deadlines") +
    '</div><div class="panel"><h2>Skills to explore</h2><p>Frequently mentioned skills outside your profile across up to 50 top matches. Mentions do not always indicate requirements.</p>' +
    Object.entries(skills)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(
        ([s, n]) =>
          '<div class="row between gap">' +
          esc(s) +
          " in " +
          n +
          " of " +
          relevantJobs.length +
          button("simulate:" + s, "See roles") +
          "</div>",
      )
      .join("") +
    '</div><div class="panel"><h2>Application outcomes</h2><p>Small samples can be misleading. Compare application, interview and offer counts.</p>' +
    ([...grouped]
      .map(
        ([k, v]) =>
          "<p>" +
          esc(k) +
          " / " +
          v[0] +
          " applied, " +
          v[1] +
          " interviewed, " +
          v[2] +
          " offers</p>",
      )
      .join("") || "Apply to a role to start comparing sources.") +
    "</div>";
}
function sources() {
  content.innerHTML =
    (fish && !externalCallsPaused
      ? '<div class="panel"><h2>TinyMonitor · 6-hour digest</h2><p>Choose a topic, manage the cloud schedule and set up email delivery.</p>' +
        button("cloud", "Manage digest", "mail") +
        "</div>"
      : "") +
    (activity.length
      ? '<div class="panel"><h2>Last search</h2>' +
        activity
          .map(
            (item) =>
              "<p>" +
              esc(
                [
                  item.source,
                  item.received + " records",
                  item.error || "Completed",
                  item.time,
                ].join(" / "),
              ) +
              "</p>",
          )
          .join("") +
        "</div>"
      : "") +
    (fish
      ? '<div class="panel"><h2>LinkedIn discovery</h2><p>Include indexed public LinkedIn results in broad searches. Publication times can be unavailable. Additional TinySearch calls may consume credits.</p>' +
        button(
          "linkedin",
          p.linkedin ? "Enabled / Turn off" : "Enable LinkedIn discovery",
        ) +
        "</div>"
      : "") +
    '<div class="panel"><h2>Direct feeds</h2><div class="row">' +
    feeds
      .map((n) =>
        button(
          "toggle:" + n,
          n + " · " + (p.disabled.includes(n) ? "Off" : "On"),
        ),
      )
      .join("") +
    "</div><hr><h3>Employer career pages</h3><p>Paste a Greenhouse, Lever or Ashby board URL in Targets. Other employers require TinyFish for discovery.</p>" +
    button("target", "Search employers") +
    "</div><h2>Web discovery</h2><p>Open a public site or search its domain via TinyFish. Directory links are starting points, not verified integrations. " +
    (fish ? "" : "Configure TINYFISH_API_KEY to enable site searches.") +
    "</p>" +
    Object.keys(groups)
      .map(
        (g) =>
          '<h3 class="gap">' +
          g +
          '</h3><div class="cards">' +
          sites
            .filter((s) => s.group === g)
            .map(
              (s) =>
                '<div class="panel">' +
                link("https://" + s.path, s.name + " ↗") +
                "<p>" +
                esc(s.domain) +
                "</p>" +
                (fish
                  ? button("scope:" + s.domain, "Search site")
                  : "Manual access") +
                "</div>",
            )
            .join("") +
          "</div>",
      )
      .join("");
}
function modal(title, body, submit) {
  dialog.innerHTML =
    '<div class="row between gap"><h2>' +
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
    render();
  };
}
function track(j) {
  db.saved.push({
    ...j,
    due: j.deadline?.slice(0, 10) || "",
    savedAt: new Date().toISOString(),
    stage: "Saved",
    history: ["Saved"],
  });
  save();
}
$("#profile").dataset.id = "profile";
document.onchange = (e) => {
  if (e.target.id === "agentEnabled") {
    p.autoAgent = e.target.checked;
    save();
    return;
  }
  const { name, value } = e.target;
  if (name === "sourceFilter" || name === "filter") {
    if (name === "filter") filter = value;
    else sourceFilter = value;
    limit = 25;
    results();
  }
  if (name === "period") {
    period = value;
    results();
  }
  if (name === "stage") {
    stage = value;
    render();
  }
  if (/^(status|due)\d+$/.test(name)) {
    const j = view[parseInt(name.match(/\d+/)[0])];
    if (name.startsWith("due")) j.due = value;
    else {
      if (value === "Applied" && !j.appliedAt)
        j.appliedAt = new Date().toISOString();
      j.stage = value;
      j.history.push(value);
    }
    save();
    render();
  }
};
document.onclick = async (e) => {
  const id = e.target.closest("button")?.dataset.id;
  if (!id) return;
  const j = view[Number(id.match(/\d+$/)?.[0])];
  if (await actions(id, j, e)) return;
  if (id === "close") return dialog.close();
  if (id.startsWith("tab")) {
    tab = +id[3];
    limit = 25;
  }
  if (id === "profile")
    return modal(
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
      },
    );
  if (id === "add")
    return modal(
      "Add opportunity",
      field("title", "Role") +
        field("company", "Company") +
        field("url", "HTTPS listing link", "", "url"),
      (v) => {
        if (domain(v.url) && v.title)
          track({ ...v, source: "Manual", links: [v.url] });
        else alert("Enter a title and HTTPS link.");
      },
    );
  if (id.startsWith("save") && !db.saved.some((x) => x.url === j.url)) track(j);
  if (id.startsWith("remove") && confirm("Remove this application?")) {
    db.saved = db.saved.filter((x) => x !== j);
    save();
  }
  if (id.startsWith("share")) {
    await navigator.clipboard.writeText(j.url);
    e.target.textContent = "Copied";
    return;
  }
  if (id.startsWith("read")) {
    const r = await fetch("/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: j.url }),
    });
    const page = await r.json().catch(() => null);
    return modal(
      "Listing evidence",
      "<pre>" + esc(page?.text || "Unable to read this page.") + "</pre>",
    );
  }
  if (id === "linkedin") {
    p.linkedin = !p.linkedin;
    save();
  }
  if (id.startsWith("toggle:")) {
    const n = id.slice(7);
    p.disabled = p.disabled.includes(n)
      ? p.disabled.filter((x) => x !== n)
      : [...p.disabled, n];
    save();
  }
  if (id === "target" || id.startsWith("scope:") || id === "clear") {
    p.scope = id.split(":")[1] || "";
    p.mode = id === "target" ? "Targets" : "Discover";
    tab = 0;
    save();
  }
  if (id === "watch") {
    if (watcher) {
      clearInterval(watcher);
      watcher = null;
    } else if (
      confirm(
        "Repeat the last saved search every 15 minutes while this tab is open? TinyFish calls may incur charges. Feeds may refresh less often. Only timestamped listings under an hour old qualify.",
      )
    ) {
      if (window.Notification) await Notification.requestPermission();
      watcher = setInterval(() => run(true), 900000);
      return run(true);
    }
  }
  if (id === "exports")
    return modal(
      "Export current view",
      '<div class="row">' +
        ["csv", "json", "ics"]
          .map((x) => button("download:" + x, x.toUpperCase()))
          .join("") +
        "</div>",
    );
  if (id.startsWith("download:")) {
    const ext = id.split(":")[1],
      keys = [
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
            ...view.map((x) => keys.map((k) => csv(x[k])).join(",")),
          ].join("\r\n")
        : ext === "ics"
          ? [
              "BEGIN:VCALENDAR",
              "VERSION:2.0",
              "PRODID:-//InternRadar//EN",
              ...view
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
          : JSON.stringify(view, null, 2);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data]));
    a.download = "InternRadar." + ext;
    a.click();
    URL.revokeObjectURL(a.href);
    dialog.close();
    return;
  }
  render();
};
async function pollWatch() {
  const data = await post("watch");
  serverWatch = data.active;
  if (!serverWatch) return;
  lastCheck =
    "Alerts active until " +
    date(data.until) +
    " · " +
    (data.checked ? "Checked " + date(data.checked) : "Checking sources") +
    (data.errors?.length
      ? " · Incomplete sources " + data.errors.join(", ")
      : "");
  for (const j of data.items) {
    if (!seen.has(j.url) && window.Notification?.permission === "granted") {
      try {
        new Notification("InternRadar", {
          body: j.title + " · " + j.score + "% fit",
        });
      } catch {}
    }
    seen.add(j.url);
  }
  alerts = data.items;
  if (!loading && tab === 0 && !document.querySelector("#results :focus"))
    results();
}
if (owner && !externalCallsPaused) {
  await pollWatch();
  setInterval(() => {
    if (serverWatch)
      pollWatch().catch(() => {
        lastCheck = "Sign in to resume alert delivery";
      });
  }, 30000);
}
const dashboard = link(
  "https://agent.tinyfish.ai/monitor",
  "Open TinyFish dashboard ↗",
);
async function digest(action, query) {
  if (!owner)
    return modal(
      "6-hour digest",
      "<p>Sign in to connect a schedule to your account. You can choose a search before any paid checks start.</p>" +
        button("digestLogin", "Sign in"),
    );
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
      return modal(
        "6-hour digest",
        "<p>1. Choose a public search. Each check covers six hours and returns up to ten links.</p>" +
          field("topic", "Role and location", text) +
          cost +
          "<p>2. Enable email in the TinyFish dashboard. Other tracker filters do not apply to these emails.</p>" +
          button("cloudCreate", "Start paid monitor", "bell", "primary") +
          agent,
      );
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
        ?.map((x) => "<p>" + link(x.url, x.title || x.url) + "</p>")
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
        '<div class="row">' +
        controls +
        button("cloud", "Refresh") +
        "</div><hr><h3>Email delivery</h3><p>Open <b>" +
        esc(m.name) +
        "</b> in TinyFish. Turn on email updates and <b>Email every run</b>, confirm the address and save. Only TinyFish can show whether email is enabled.</p>" +
        dashboard +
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
        "</p>" +
        dashboard +
        button("cloud", "Refresh"),
    );
  }
}
async function actions(id, j, e) {
  const btn = e.target.closest("button");
  if (id === "digestLogin") {
    dialog.close();
    $("#account").click();
    return true;
  }
  if (id.startsWith("cloud")) {
    const action = id.slice(5).toLowerCase() || "status";
    const query = dialog.querySelector("[name=topic]")?.value.trim();
    if (
      action === "create" &&
      (!query || query.length < 3 || query.length > 200)
    ) {
      alert("Enter a search between 3 and 200 characters.");
      return true;
    }
    if (
      action === "unlink" &&
      !confirm(
        "Keep the paused monitor in TinyFish and choose a new search in InternRadar?",
      )
    )
      return true;
    await digest(action, query);
    return true;
  }
  if (id === "legacy" && !owner) {
    const legacy = JSON.parse(localStorage.radar);
    db.saved = mergeSaved(db.saved, legacy.saved);
    Object.assign(p, legacy.p);
    save();
    render();
    return true;
  }
  if (id.startsWith("quick:")) {
    const form = $("#search");
    form.elements.role.value = id.slice(6);
    form.elements.type.value = "Internship";
    form.elements.location.focus();
    return true;
  }
  if (id === "more") {
    limit += 25;
    render();
    return true;
  }
  if (id === "account") {
    if (owner)
      modal(
        "Account · " + esc(owner),
        "<p>Private workspace. Sign out before switching users.</p>" +
          button("logout", "Sign out"),
      );
    else
      modal(
        "Local workspace",
        "<p>Guest changes last for this tab. Accounts save your profile and applications. Sign in before starting a search.</p><label>Action" +
          select("action", ["Sign in", "Create account"]) +
          "</label>" +
          field("name", "Username") +
          field(
            "password",
            "Password · 10 or more characters",
            "",
            "password",
          ) +
          "<p>Export unsaved guest data before switching. The server stores account data locally.</p>",
        (v) => {
          post(v.action === "Sign in" ? "login" : "register", v)
            .then(() => location.reload())
            .catch((err) => alert(err.message));
          return false;
        },
      );
    return true;
  }
  if (id === "logout") {
    await pending;
    if (!dirty) {
      await post("logout");
      location.reload();
    }
    return true;
  }
  if (/^note\d+$/.test(id)) {
    modal(
      "Private notes",
      field("note", "Notes", j.note) +
        field("follow", "Follow up", j.follow, "date"),
      (v) => {
        Object.assign(j, v);
        save();
      },
    );
    return true;
  }
  if (id.startsWith("peer")) {
    modal(
      "Send listing",
      "<p>Only the title, company, link and message are shared.</p>" +
        field("name", "Local username") +
        field("note", "Message"),
      (v) => {
        if (!confirm("Share this listing with " + v.name + "?")) return false;
        post("share", { ...v, title: j.title, company: j.company, url: j.url })
          .then(() => dialog.close())
          .catch((err) => alert(err.message));
        return false;
      },
    );
    return true;
  }
  if (id === "inbox") {
    inbox = (await post("inbox")).items;
    modal(
      "Shared with me",
      inbox
        .map(
          (x, i) =>
            "<article><small>FROM " +
            esc(x.sender) +
            "</small><h3>" +
            link(x.url, x.title) +
            "</h3><p>" +
            esc(x.note) +
            '</p><div class="row">' +
            button("accept" + i, "Save to tracker") +
            button("dismiss" + i, "Dismiss") +
            "</div></article>",
        )
        .join("") || "<p>No shared listings yet.</p>",
    );
    return true;
  }
  if (/^(accept|dismiss)/.test(id)) {
    const item = inbox[Number(id.match(/\d+$/)[0])];
    if (id.startsWith("accept") && !db.saved.some((x) => x.url === item.url)) {
      track(
        rank(
          {
            title: item.title,
            company: item.company,
            url: item.url,
            source: "Peer",
            links: [item.url],
            note: item.note,
          },
          p,
        ),
      );
      await pending;
      if (dirty) return true;
    }
    await post("dismiss", { id: item.id });
    dialog.close();
    render();
    return true;
  }
  if (id.startsWith("simulate:")) {
    const skill = id.slice(9);
    const rows = jobs
      .filter((x) => x.skills?.includes(skill) && !x.lead)
      .map((x) => rank(x, p))
      .filter((x) => relevant(x, p) && x.status !== "Closed" && !x.conflict)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12);
    modal(
      "Explore " + esc(skill),
      "<p>These roles mention this skill. A mention may be optional. Previewing does not change your profile.</p>" +
        rows
          .map(
            (x) =>
              "<p>" +
              link(x.url, x.title) +
              " · " +
              (x.score ?? "—") +
              " → " +
              rank(x, { ...p, skills: [...list(p.skills), skill].join(",") })
                .score +
              "</p>",
          )
          .join(""),
    );
    return true;
  }
  if (id === "audit" || id.startsWith("verify") || id.startsWith("agent")) {
    const sample = id === "audit";
    if (
      (sample || id.startsWith("agent")) &&
      !confirm(
        sample
          ? "Recheck up to ten randomly selected listings? Supported pages may use TinyFetch credits."
          : "Run an extra read-only TinyAgent check? $0.016 per step, no fixed maximum. Manual checks are outside the daily automatic limit.",
      )
    )
      return true;
    const pool = [...view],
      items = [];
    if (sample)
      while (pool.length && items.length < 10)
        items.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    else items.push(j);
    btn.disabled = true;
    const log = [];
    for (const item of items) {
      btn.textContent = "Checking " + (log.length + 1) + " / " + items.length;
      const changed = await post("verify", {
        url: item.url,
        action: id.startsWith("agent") ? "agent" : "verify",
      }).catch(() => ({ status: "Unverified", reason: "Check failed" }));
      const next = rank(
        {
          ...item,
          ...changed,
          links: item.links,
          url: item.url,
          company: changed.company || item.company,
          title: changed.title || item.title,
        },
        p,
      );
      const original = jobs.find((x) => x.url === item.url);
      if (original) Object.assign(original, next);
      const saved = db.saved.find((x) => x.url === item.url);
      if (saved)
        Object.assign(saved, changed, {
          status: next.status,
          links: saved.links,
          confidence: next.confidence,
        });
      log.push(
        "<p>" +
          link(item.url, item.title) +
          " · " +
          esc(next.status + " / " + (changed.reason || "Manual check needed")) +
          "</p>",
      );
    }
    if (db.saved.length) save();
    render();
    modal("Source check", log.join(""));
    return true;
  }
  if (id === "watch" && owner) {
    if (
      !serverWatch &&
      !confirm(
        "Monitor the saved search every 15 minutes for 24 hours while the server runs? This may consume TinyFish credits. Browser notifications require an open tab.",
      )
    )
      return true;
    if (!serverWatch && window.Notification)
      await Notification.requestPermission();
    const w = await post("watch", {
      start: !serverWatch,
      stop: serverWatch,
      profile: p,
    });
    serverWatch = w.active;
    lastCheck = "";
    alerts = [];
    if (serverWatch) await pollWatch();
    render();
    return true;
  }
  return false;
}

function mergeSaved(saved, other) {
  return [
    ...saved,
    ...other.filter((j) => !saved.some((s) => s.url === j.url)),
  ];
}
render();
