import { sites, groups, list, rank, domain, merge } from "./sources.mjs";
import { skillNames, mentions, fresh, relevant } from "./matching.mjs";
import {
  $,
  $$,
  esc,
  icon,
  button,
  select,
  field,
  link,
  date,
  stages,
  feeds,
  popularSkills,
  toast,
  owner,
  fish,
  externalCallsPaused,
  walletAccess,
  post,
  pending,
  dirty,
  db,
  p,
  save,
  getSearchCache,
  setSearchCache,
  track,
  mergeSaved,
  deadlineBadge,
  renderJobCard,
  modal,
  closeModal,
  setTheme,
  openAccountModal,
  openProfileModal,
  openExportModal,
  downloadExport,
  openDigestModal,
  initShell,
} from "./shell.mjs";
import { initOverview } from "./preview.mjs";

initShell();

const page = document.body.dataset.page || "overview";
const cached = getSearchCache();

let limit = 25;
let filter = cached.filter || "Recommended";
let sourceFilter = cached.sourceFilter || "All sources";
let period = cached.period || "Any time";
let jobs = Array.isArray(cached.jobs) ? cached.jobs : [];
let logs = Array.isArray(cached.logs) ? cached.logs : [];
let activity = Array.isArray(cached.activity) ? cached.activity : [];
let ran = Boolean(cached.ran);
let lastCheck = cached.lastCheck || "";
let alerts = Array.isArray(cached.alerts) ? cached.alerts : [];
let auditMessage = "";
let view = [];
let inbox = [];
let loading = false;
let watcher = null;
let serverWatch = false;
let stage = "All stages";
const seen = new Set(jobs.map((j) => j.url));

function persistSearchState() {
  setSearchCache({
    jobs,
    logs,
    activity,
    ran,
    filter,
    sourceFilter,
    period,
    lastCheck,
    alerts,
  });
}

function updateSubtitle() {
  const sub = $("#sub");
  if (!sub || page === "overview") return;
  const accountText = owner
    ? "Signed in as " + owner + " · Workspace saved locally."
    : "Guest session · Sign in to save across sessions.";
  const descriptions = {
    discover: accountText,
    tracker:
      "Update stages, deadlines, private notes and share listings · " +
      accountText,
    insights:
      "Review conversion rates, upcoming deadlines and high-impact skills · " +
      accountText,
    sources:
      "Manage public feeds, employer boards and automated schedules · " +
      accountText,
    profile:
      "Customize skills, work style, stipend expectations and account sync · " +
      accountText,
  };
  sub.textContent = descriptions[page] || accountText;
}

function render() {
  updateSubtitle();
  if (page === "overview") return;

  const actionsEl = $("#actions");
  if (actionsEl) {
    if (page === "discover") {
      actionsEl.innerHTML =
        (fish && walletAccess && !externalCallsPaused
          ? button("cloud", "6-hour digest", "mail")
          : "") +
        (walletAccess && !externalCallsPaused
          ? button(
              "watch",
              watcher || serverWatch ? "Pause alerts" : "First-hour alerts",
              "bell",
            )
          : "") +
        button("profile", "My profile", "sliders-horizontal") +
        button("exports", "Export", "download");
    } else if (page === "tracker") {
      actionsEl.innerHTML =
        button("add", "Add opportunity", "plus", "primary btn-sm") +
        (owner ? button("inbox", "Inbox", "mail") : "") +
        button("exports", "Export", "download");
    } else if (page === "insights") {
      actionsEl.innerHTML =
        '<a class="btn-sec btn-sm" href="/discover">' +
        icon("compass") +
        "Discover</a>" +
        '<a class="btn-sec btn-sm" href="/tracker">' +
        icon("bookmark") +
        "Tracker</a>";
    } else if (page === "sources") {
      actionsEl.innerHTML =
        (fish && walletAccess && !externalCallsPaused
          ? button("cloud", "6-hour digest", "mail")
          : "") +
        '<a class="pill" href="/discover">' +
        icon("compass") +
        "Open Discover</a>";
    } else if (page === "profile") {
      actionsEl.innerHTML =
        '<a class="pill" href="/discover">' +
        icon("compass") +
        "Find opportunities</a>";
    }
  }

  if (page === "discover") renderDiscover();
  else if (page === "tracker") renderTracker();
  else if (page === "insights") renderInsights();
  else if (page === "sources") renderSources();
  else if (page === "profile") renderProfile();
}

function renderDiscover() {
  const content = $("#content");
  if (!content) return;

  const userSkills = list(p.skills);
  const chipList = [...new Set([...userSkills, ...popularSkills])].slice(0, 18);
  const workVal = p.work || "Any";
  const payK = Math.min(
    60,
    Math.max(0, Math.round((Number(p.pay) || 0) / 1000)),
  );

  content.innerHTML =
    '<form class="search-panel" id="search">' +
    '<div class="search-grid">' +
    field("role", "Preferred role", p.role, "text", "e.g. Software engineer") +
    "<label>Opportunity" +
    select("type", ["All roles", "Internship", "Job"], p.type || "All roles") +
    "</label>" +
    field(
      "location",
      "Location preference",
      p.location,
      "text",
      "City or Remote",
    ) +
    "<label>Search mode" +
    select("mode", ["Discover", "Targets", "Hybrid"], p.mode || "Discover") +
    '</label><div><button type="submit" aria-label="Search" class="primary" ' +
    (loading ? "disabled" : "") +
    ">" +
    icon("search") +
    (loading ? "Searching…" : "Search") +
    "</button></div>" +
    '<div class="wide" id="targets">' +
    field(
      "targets",
      "Company names or employer board URLs · comma separated",
      p.targets,
      "text",
      "e.g. https://jobs.lever.co/company, Stripe",
    ) +
    "</div>" +
    (p.scope
      ? '<div class="wide flex-row"><span class="badge accent">Site filter · ' +
        esc(p.scope) +
        "</span>" +
        button("clear", "Remove") +
        "</div>"
      : "") +
    '<div class="wide muted" id="hint"></div>' +
    (fish && walletAccess && !externalCallsPaused
      ? '<label class="wide check-row"><input type="checkbox" id="agentEnabled" ' +
        (p.autoAgent !== false ? "checked" : "") +
        "> TinyAgent · one automatic check per UTC day across the app · $0.016 per step, no fixed cost cap</label>"
      : "") +
    "</div></form>" +
    '<div class="stage-work"><div class="window"><div class="app">' +
    '<aside class="side">' +
    '<div class="blk"><h3>Your skills</h3><div class="chips">' +
    chipList
      .map(
        (s) =>
          '<button type="button" class="chip" data-id="skill:' +
          esc(s) +
          '" aria-pressed="' +
          String(userSkills.some((x) => x.toLowerCase() === s.toLowerCase())) +
          '">' +
          esc(s) +
          "</button>",
      )
      .join("") +
    '</div><a class="link" href="/profile">All skills &amp; resume ›</a></div>' +
    '<div class="blk"><h3>Work style</h3><div class="seg seg-4">' +
    ["Any", "Remote", "Hybrid", "On-site"]
      .map(
        (m) =>
          '<button type="button" data-id="work:' +
          esc(m) +
          '" aria-pressed="' +
          String(workVal === m) +
          '">' +
          esc(m) +
          "</button>",
      )
      .join("") +
    "</div></div>" +
    '<div class="blk"><h3>Minimum stipend</h3>' +
    '<div class="sl"><span>Per month</span><output id="dStv">₹' +
    (payK === 0 ? "0" : payK + "k") +
    "</output></div>" +
    '<input id="dStipend" type="range" min="0" max="60" step="5" value="' +
    payK +
    '" aria-label="Minimum stipend per month in thousands">' +
    "</div>" +
    '<div class="blk"><h3>Source activity</h3><p class="muted mb-16">TinyFish · ' +
    (fish ? "Key configured" : "API key needed for web discovery") +
    '</p><div id="logs"></div><a class="link" href="/sources">Manage sources ›</a></div>' +
    "</aside>" +
    '<div class="main">' +
    '<div class="head"><h2 id="resTitle">Matches</h2><div class="status" id="stat">' +
    (loading
      ? "Checking sources…"
      : ran
        ? "Last search ready"
        : "Ready to search") +
    "</div></div>" +
    '<div class="prog"><i id="prog"></i></div>' +
    '<div id="results" aria-live="polite"></div>' +
    "</div></div></div></div>";

  const f = $("#search");
  const syncMode = () => {
    $("#targets").hidden = f.elements.mode.value === "Discover";
    $("#hint").textContent = {
      Discover: "Explore public job boards and career pages.",
      Targets: "Search up to ten specified companies or board URLs.",
      Hybrid: "Explore broadly and prioritize your target companies.",
    }[f.elements.mode.value];
  };
  syncMode();
  f.oninput = syncMode;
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

  const dStipend = $("#dStipend");
  if (dStipend) {
    dStipend.oninput = () => {
      const k = +dStipend.value;
      p.pay = k * 1000;
      const out = $("#dStv");
      if (out) out.textContent = "₹" + (k === 0 ? "0" : k + "k");
      renderDiscoverResults();
    };
    dStipend.onchange = () => save();
  }

  renderDiscoverResults();
}

function syncDiscoverControls() {
  if (page !== "discover" || !$("#search")) return render();
  const userSkills = list(p.skills);
  const chipList = [...new Set([...userSkills, ...popularSkills])].slice(0, 18);
  const chipsEl = $(".side .chips");
  if (chipsEl) {
    chipsEl.innerHTML = chipList
      .map(
        (s) =>
          '<button type="button" class="chip" data-id="skill:' +
          esc(s) +
          '" aria-pressed="' +
          String(userSkills.some((x) => x.toLowerCase() === s.toLowerCase())) +
          '">' +
          esc(s) +
          "</button>",
      )
      .join("");
  }
  const workVal = p.work || "Any";
  $$('[data-id^="work:"]').forEach((el) => {
    el.setAttribute("aria-pressed", String(el.dataset.id.slice(5) === workVal));
  });
  const payK = Math.min(
    60,
    Math.max(0, Math.round((Number(p.pay) || 0) / 1000)),
  );
  const dStipend = $("#dStipend");
  const dStv = $("#dStv");
  if (dStipend) dStipend.value = String(payK);
  if (dStv) dStv.textContent = "₹" + (payK === 0 ? "0" : payK + "k");
  renderDiscoverResults();
}

function renderDiscoverResults() {
  if (page !== "discover") return;
  const resultsEl = $("#results");
  const logsEl = $("#logs");
  if (!resultsEl || !logsEl) return;

  if (!ran) {
    resultsEl.innerHTML =
      '<div class="starter"><div class="radar" aria-hidden="true"><i></i><i></i><i></i></div><div><span class="eyebrow">QUICK SEARCH</span><h2>What would you like to find?</h2><p>Start with a role, then refine your skills, work style and stipend on the left.</p><div class="flex-row mt-12">' +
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
                "<p>" +
                link(j.url, j.title, "text-link") +
                " · " +
                esc(j.stage) +
                "</p>",
            )
            .join("") +
          '<a class="link" href="/tracker">Open Tracker ›</a></div>'
        : "") +
      (!owner && localStorage.radar
        ? button("legacy", "Import earlier local tracker into this tab")
        : "");
    logsEl.innerHTML = '<div class="log-line">Ready to search</div>';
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
        (b.score ?? -1) - (a.score ?? -1) ||
        (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0),
    );

  logsEl.innerHTML =
    logs.map((l) => '<div class="log-line">' + esc(l) + "</div>").join("") ||
    '<div class="log-line">Waiting for search</div>';

  const resTitle = $("#resTitle");
  if (resTitle) resTitle.textContent = view.length + " results";

  const excludedCount = eligible.filter(
    (j) => j.conflict || j.status === "Closed",
  ).length;

  resultsEl.innerHTML =
    '<div class="filter-bar">' +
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
    select("period", Object.keys(times), period) +
    (view.length && !loading
      ? button("audit", "Check sample", "list-checks")
      : "") +
    "</div>" +
    (excludedCount
      ? '<p class="muted mb-16">' +
        excludedCount +
        " closed or restricted listings excluded from Recommended.</p>"
      : "") +
    (lastCheck ? '<p class="muted mb-16">' + esc(lastCheck) + "</p>" : "") +
    (alerts.length
      ? '<details class="panel"><summary>' +
        alerts.length +
        " recent alerts</summary>" +
        alerts
          .slice(0, 20)
          .map(
            (a) =>
              "<p>" +
              link(a.url, a.title + " / " + a.score + "% fit", "text-link") +
              "</p>",
          )
          .join("") +
        "</details>"
      : "") +
    (auditMessage
      ? '<p class="muted mb-16">' + esc(auditMessage) + "</p>"
      : "") +
    (view.length
      ? view
          .slice(0, limit)
          .map((j, i) => renderJobCard(j, i, { isTracker: false }))
          .join("") + (limit < view.length ? button("more", "Show more") : "")
      : '<div class="empty">' +
        icon(loading ? "loader" : "scan-search") +
        "<h2>" +
        (loading ? "Checking live sources…" : "No matching listings") +
        "</h2><p>" +
        (loading
          ? "Results will appear as sources respond."
          : "Broaden your filters, adjust minimum stipend, or manage sources.") +
        "</p></div>");
}

function renderTracker() {
  const content = $("#content");
  if (!content) return;

  view = db.saved.filter((j) => stage === "All stages" || j.stage === stage);

  const stageCounts = new Map(
    stages.map((s) => [s, db.saved.filter((j) => j.stage === s).length]),
  );

  content.innerHTML =
    '<div class="panel flex-row between">' +
    '<div class="chips">' +
    [
      '<button type="button" class="chip" data-id="stageFilter:All stages" aria-pressed="' +
        String(stage === "All stages") +
        '">All (' +
        db.saved.length +
        ")</button>",
    ]
      .concat(
        stages.map(
          (s) =>
            '<button type="button" class="chip" data-id="stageFilter:' +
            esc(s) +
            '" aria-pressed="' +
            String(stage === s) +
            '">' +
            esc(s) +
            (stageCounts.get(s) ? " (" + stageCounts.get(s) + ")" : "") +
            "</button>",
        ),
      )
      .join("") +
    "</div>" +
    '<div class="flex-row"><h2>' +
    view.length +
    " opportunities</h2>" +
    select("stage", ["All stages", ...stages], stage) +
    "</div>" +
    "</div>" +
    (view.length
      ? view
          .slice(0, limit)
          .map((j, i) => renderJobCard(j, i, { isTracker: true }))
          .join("") + (limit < view.length ? button("more", "Show more") : "")
      : '<div class="empty">' +
        icon("bookmark") +
        "<h2>No applications here</h2>" +
        "<p>Save a result from Discover or add a listing link manually.</p>" +
        '<div class="flex-row center-row mt-20">' +
        '<a class="pill" href="/discover">Find opportunities</a>' +
        button("add", "Add opportunity", "plus") +
        "</div></div>");
}

function renderInsights() {
  const content = $("#content");
  if (!content) return;

  const counts = stages.map(
    (s) => db.saved.filter((j) => j.stage === s).length,
  );
  const applications = db.saved.filter(
    (j) => j.history?.includes("Applied") || j.stage !== "Saved",
  );
  const interviewed = applications.filter((j) =>
    j.history?.some((s) => ["Interview", "Offer"].includes(s)),
  );
  const skills = {};
  const relevantJobs = jobs
    .filter((j) => !j.lead)
    .map((j) => rank(j, p))
    .filter((j) => relevant(j, p) && !j.conflict && j.status !== "Closed")
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 50);

  for (const j of relevantJobs)
    for (const s of j.skills || [])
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
      if (j.history?.includes("Offer")) v[2]++;
      grouped.set(k, v);
    }
  }

  const upcomingDeadlines = db.saved
    .filter((j) => j.due && j.stage === "Saved")
    .sort((a, b) => a.due.localeCompare(b.due));

  const followUps = db.saved
    .filter(
      (j) => j.follow && !["Offer", "Rejected", "Withdrawn"].includes(j.stage),
    )
    .sort((a, b) => a.follow.localeCompare(b.follow));

  content.innerHTML =
    '<div class="cards">' +
    ["Applications", "Interview or offer", "Interview rate", "Offers"]
      .map(
        (t, i) =>
          '<div class="kpi"><div class="label">' +
          t +
          '</div><div class="big">' +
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
    "</div>" +
    '<div class="insights-grid">' +
    '<div class="panel"><h2>Current stages</h2>' +
    stages
      .map(
        (s, i) =>
          '<div class="stage-row"><div class="stage-meta"><span>' +
          esc(s) +
          "</span><span>" +
          counts[i] +
          '</span></div><progress value="' +
          counts[i] +
          '" max="' +
          (db.saved.length || 1) +
          '"></progress></div>',
      )
      .join("") +
    "</div>" +
    '<div class="panel"><h2>Upcoming deadlines</h2>' +
    (upcomingDeadlines.length
      ? upcomingDeadlines
          .map((j) => {
            const dl = deadlineBadge(j);
            return (
              '<div class="skill-explore-row"><span>' +
              link(j.url, j.title, "text-link") +
              '</span><span class="dl ' +
              (dl?.hot || dl?.past ? "hot" : "") +
              '">' +
              esc(dl?.label || j.due) +
              "</span></div>"
            );
          })
          .join("")
      : "<p>No known deadlines on saved items.</p>") +
    "<hr><h3>Follow-ups</h3>" +
    (followUps.length
      ? followUps
          .map((j) => "<p>" + esc(j.follow + " · " + j.title) + "</p>")
          .join("")
      : "<p>No follow-ups scheduled.</p>") +
    "</div>" +
    '<div class="panel"><h2>Skills to explore</h2><p class="mb-16">Frequently mentioned skills outside your profile across up to 50 top Discover matches.</p>' +
    (Object.entries(skills).length
      ? Object.entries(skills)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(
            ([s, n]) =>
              '<div class="skill-explore-row"><span><b>' +
              esc(s) +
              "</b> · in " +
              n +
              " of " +
              relevantJobs.length +
              "</span>" +
              button("simulate:" + s, "See roles") +
              "</div>",
          )
          .join("")
      : '<p>Run a search on the <a class="text-link" href="/discover">Discover</a> page to analyze market skills.</p>') +
    "</div>" +
    '<div class="panel"><h2>Application outcomes</h2><p class="mb-16">Compare application, interview and offer counts across sources and score tiers.</p>' +
    ([...grouped].length
      ? [...grouped]
          .map(
            ([k, v]) =>
              '<div class="skill-explore-row"><span>' +
              esc(k) +
              "</span><span>" +
              v[0] +
              " applied · " +
              v[1] +
              " interviewed · " +
              v[2] +
              " offers</span></div>",
          )
          .join("")
      : "<p>Move a saved item to Applied in Tracker to compare outcomes.</p>") +
    "</div>" +
    "</div>";
}

function renderSources() {
  const content = $("#content");
  if (!content) return;

  content.innerHTML =
    (fish && !walletAccess && !externalCallsPaused
      ? '<div class="panel"><a class="text-link" href="/unlock">Enable paid TinyFish features</a></div>'
      : "") +
    (fish && walletAccess && !externalCallsPaused
      ? '<div class="panel"><h2>TinyMonitor · 6-hour digest</h2><p class="mb-16">Choose a topic, manage the cloud schedule and set up email delivery.</p>' +
        button("cloud", "Manage digest", "mail", "primary btn-sm") +
        "</div>"
      : "") +
    (activity.length
      ? '<div class="panel"><h2>Last search</h2>' +
        activity
          .map(
            (item) =>
              '<div class="skill-explore-row"><span><b>' +
              esc(item.source) +
              "</b> · " +
              esc(item.received + " records") +
              "</span><span>" +
              esc((item.error || "Completed") + " · " + item.time) +
              "</span></div>",
          )
          .join("") +
        "</div>"
      : "") +
    (fish
      ? '<div class="panel"><h2>LinkedIn discovery</h2><p class="mb-16">Include indexed public LinkedIn results in broad searches. Publication times can be unavailable and additional TinySearch calls may consume credits.</p>' +
        button(
          "linkedin",
          p.linkedin ? "Enabled · Turn off" : "Enable LinkedIn discovery",
          "",
          p.linkedin ? "primary btn-sm" : "btn-sec btn-sm",
        ) +
        "</div>"
      : "") +
    '<div class="panel"><h2>Direct feeds</h2><p class="mb-16">Toggle public internship and remote feeds included in Discover searches.</p><div class="chips">' +
    feeds
      .map((n) => {
        const enabled = !p.disabled.includes(n);
        return (
          '<button type="button" class="chip" data-id="toggle:' +
          esc(n) +
          '" aria-pressed="' +
          String(enabled) +
          '">' +
          esc(n) +
          " · " +
          (enabled ? "On" : "Off") +
          "</button>"
        );
      })
      .join("") +
    '</div><hr><h3>Employer career pages</h3><p class="mb-16">Paste a Greenhouse, Lever or Ashby board URL in Discover Targets mode. Other employers require TinyFish for discovery.</p>' +
    button(
      "target",
      "Search employers in Discover",
      "compass",
      "primary btn-sm",
    ) +
    "</div>" +
    '<h2 class="mt-20">Web discovery directory</h2><p class="muted mb-16">Open a public site or scope Discover searches to its domain via TinyFish. ' +
    (fish ? "" : "Configure TINYFISH_API_KEY to enable site searches.") +
    "</p>" +
    Object.keys(groups)
      .map(
        (g) =>
          '<h3 class="mt-20">' +
          esc(g) +
          '</h3><div class="dir-grid">' +
          sites
            .filter((s) => s.group === g)
            .map(
              (s) =>
                '<div class="dir-card">' +
                link("https://" + s.path, s.name + " ↗", "dir-title") +
                '<div class="dir-domain">' +
                esc(s.domain) +
                "</div>" +
                (fish
                  ? button("scope:" + s.domain, "Search site")
                  : '<span class="muted">Manual access</span>') +
                "</div>",
            )
            .join("") +
          "</div>",
      )
      .join("");
}

function profileSkillChipsHtml() {
  const currentSkills = list(p.skills);
  const allChipSkills = [...new Set([...popularSkills, ...currentSkills])];
  return allChipSkills
    .map(
      (s) =>
        '<button type="button" class="chip" data-id="pSkill:' +
        esc(s) +
        '" aria-pressed="' +
        String(
          currentSkills.some((x) => x.toLowerCase() === s.toLowerCase()),
        ) +
        '">' +
        esc(s) +
        "</button>",
    )
    .join("");
}

function syncProfileSkillChips() {
  const chipsEl = $("#profileSkillChips");
  if (chipsEl) chipsEl.innerHTML = profileSkillChipsHtml();
}

function renderProfile() {
  const content = $("#content");
  if (!content) return;

  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  const payK = Math.min(
    60,
    Math.max(0, Math.round((Number(p.pay) || 0) / 1000)),
  );

  content.innerHTML =
    '<div class="profile-grid">' +
    '<form class="panel" id="profileForm">' +
    "<h2>Matching preferences</h2>" +
    "<p>Rankings across Discover and Insights update immediately from your profile.</p>" +
    '<div><label>Select skills</label><div class="chips mt-12" id="profileSkillChips">' +
    profileSkillChipsHtml() +
    "</div></div>" +
    field("skills", "Skills · comma separated", p.skills) +
    '<label>Extract skills from resume text<textarea name="resume" placeholder="Paste resume text to detect recognized skills locally. Text is discarded immediately and never saved."></textarea></label>' +
    '<div class="flex-row">' +
    button("extractResume", "Extract skills locally") +
    "</div>" +
    '<div class="form-two">' +
    field("role", "Preferred role", p.role, "text", "e.g. Frontend intern") +
    field(
      "location",
      "Locations · comma separated",
      p.location,
      "text",
      "e.g. Bengaluru, Remote",
    ) +
    field(
      "degree",
      "Degree or qualification",
      p.degree,
      "text",
      "e.g. B.Tech",
    ) +
    field("year", "Graduation year", p.year, "number", "e.g. 2027") +
    "</div>" +
    '<div class="form-two">' +
    "<label>Work mode" +
    select("work", ["Any", "Remote", "Hybrid", "On-site"], p.work || "Any") +
    "</label>" +
    field("months", "Minimum months", p.months, "number", "e.g. 3") +
    "</div>" +
    '<div><div class="sl"><span>Minimum monthly stipend (INR)</span><output id="pStv">₹' +
    (payK === 0 ? "0" : payK + "k") +
    "</output></div>" +
    '<input id="pStipend" type="range" min="0" max="60" step="5" value="' +
    payK +
    '" aria-label="Minimum monthly stipend in thousands"></div>' +
    '<div class="form-two">' +
    field("pay", "Exact minimum stipend (INR)", p.pay || 0, "number") +
    field(
      "threshold",
      "Alert score threshold · 1–100",
      p.threshold || 75,
      "number",
    ) +
    "</div>" +
    field(
      "interests",
      "Preferred industries",
      p.interests,
      "text",
      "e.g. FinTech, AI",
    ) +
    '<div class="flex-row mt-12">' +
    '<button type="submit" class="primary">Save profile</button>' +
    "</div>" +
    "</form>" +
    "<div>" +
    '<div class="panel"><h2>Theme</h2><p class="mb-16">Your theme follows you across every page.</p>' +
    '<div class="seg">' +
    '<button type="button" data-id="setTheme:light" aria-pressed="' +
    String(!dark) +
    '">Light</button>' +
    '<button type="button" data-id="setTheme:dark" aria-pressed="' +
    String(dark) +
    '">Dark</button>' +
    "</div></div>" +
    '<div class="panel"><h2>Account &amp; workspace</h2>' +
    (owner
      ? '<p class="mb-16">Signed in as <b>' +
        esc(owner) +
        "</b>. Your profile and saved tracker applications are persisted locally.</p>" +
        button("logout", "Sign out", "", "btn-sec btn-sm")
      : '<p class="mb-16">You are in a guest tab. Sign in or create a local account to save your profile and tracker across restarts.</p>' +
        button("account", "Sign in / Create account", "", "primary btn-sm") +
        (!owner && localStorage.radar
          ? '<div class="mt-12">' +
            button("legacy", "Import earlier local tracker") +
            "</div>"
          : "")) +
    "</div>" +
    '<div class="panel"><h2>Continue working</h2><p class="mb-16">Travel directly to your live search or application tracker with these settings.</p>' +
    '<div class="flex-row">' +
    '<a class="pill" href="/discover">Open Discover</a>' +
    '<a class="btn-sec btn-sm" href="/tracker">Open Tracker</a>' +
    "</div></div>" +
    "</div>" +
    "</div>";

  const pf = $("#profileForm");
  const pSlider = $("#pStipend");
  const pPayInput = pf.elements.pay;
  if (pSlider && pPayInput) {
    pSlider.oninput = () => {
      const val = Number(pSlider.value) * 1000;
      pPayInput.value = String(val);
      const out = $("#pStv");
      if (out)
        out.textContent =
          "₹" + (pSlider.value === "0" ? "0" : pSlider.value + "k");
    };
    pPayInput.oninput = () => {
      const k = Math.min(
        60,
        Math.max(0, Math.round((Number(pPayInput.value) || 0) / 1000)),
      );
      pSlider.value = String(k);
      const out = $("#pStv");
      if (out) out.textContent = "₹" + (k === 0 ? "0" : k + "k");
    };
  }

  pf.onsubmit = (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(pf));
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
    toast("Profile saved");
    renderProfile();
  };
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
  persistSearchState();
  render();

  const prog = $("#prog");
  const stat = $("#stat");
  const expected = Math.max(
    1,
    feeds.length - (p.disabled?.length || 0) + (fish ? 2 : 0),
  );
  let receivedBatches = 0;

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
        if (!l.trim()) continue;
        const x = JSON.parse(l);
        receivedBatches++;
        if (stat) stat.textContent = "Checking " + x.source + "…";
        if (prog)
          prog.style.width =
            Math.min(95, Math.round((receivedBatches / expected) * 100)) + "%";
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
      renderDiscoverResults();
    }
    if (auto) {
      for (const j of jobs) {
        const a = rank(j, p);
        if (!seen.has(j.url) && fresh(a, p)) {
          const msg = j.title + " · " + j.company + " · " + a.score + "% fit";
          alerts.unshift(a);
          if (window.Notification?.permission === "granted")
            new Notification("InternRadar", { body: msg });
        }
      }
    }
    jobs.forEach((j) => seen.add(j.url));
    persistSearchState();
  } catch {
    logs.push("Search interrupted. Check the local server.");
  } finally {
    loading = false;
    const pBar = $("#prog");
    if (pBar) {
      pBar.style.width = "100%";
      setTimeout(() => {
        if ($("#prog")) $("#prog").style.width = "0";
      }, 450);
    }
    persistSearchState();
    render();
    if ($("#stat")) $("#stat").textContent = "Last checked just now";
  }
}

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
    persistSearchState();
    renderDiscoverResults();
  }
  if (name === "period") {
    period = value;
    persistSearchState();
    renderDiscoverResults();
  }
  if (name === "stage") {
    stage = value;
    render();
  }
  if (/^(status|due)\d+$/.test(name)) {
    const j = view[parseInt(name.match(/\d+/)[0], 10)];
    if (!j) return;
    if (name.startsWith("due")) j.due = value;
    else {
      if (value === "Applied" && !j.appliedAt)
        j.appliedAt = new Date().toISOString();
      j.stage = value;
      j.history = j.history || ["Saved"];
      j.history.push(value);
    }
    save();
    render();
  }
};

document.onclick = async (e) => {
  const btn = e.target.closest("button");
  const id = btn?.dataset.id;
  if (!id) return;

  const j = view[Number(id.match(/\d+$/)?.[0])];

  if (id === "close") return closeModal();
  if (id === "account") return openAccountModal();
  if (id === "profile")
    return openProfileModal(() => {
      if (page === "discover") syncDiscoverControls();
      else render();
    });
  if (id === "exports") return openExportModal();

  if (id === "logout") {
    await pending;
    if (!dirty) {
      await post("logout");
      location.reload();
    }
    return;
  }

  if (id.startsWith("setTheme:")) {
    setTheme(id.slice(9));
    return;
  }

  if (id === "extractResume") {
    const pf = $("#profileForm");
    if (!pf) return;
    const text = pf.elements.resume.value;
    if (!text.trim()) return toast("Paste resume text first");
    const found = skillNames.filter((s) => mentions(text, s));
    const merged = [...new Set([...list(pf.elements.skills.value), ...found])];
    pf.elements.skills.value = merged.join(", ");
    pf.elements.resume.value = "";
    p.skills = pf.elements.skills.value;
    save();
    toast(
      found.length
        ? "Added " + found.length + " skills locally"
        : "No listed skills detected",
    );
    syncProfileSkillChips();
    return;
  }

  if (id.startsWith("pSkill:")) {
    const s = id.slice(7);
    const pf = $("#profileForm");
    const cur = list(pf ? pf.elements.skills.value : p.skills);
    const has = cur.some((x) => x.toLowerCase() === s.toLowerCase());
    const next = has
      ? cur.filter((x) => x.toLowerCase() !== s.toLowerCase())
      : [...cur, s];
    p.skills = next.join(", ");
    if (pf) pf.elements.skills.value = p.skills;
    save();
    syncProfileSkillChips();
    return;
  }

  if (id.startsWith("skill:")) {
    const s = id.slice(6);
    const cur = list(p.skills);
    const has = cur.some((x) => x.toLowerCase() === s.toLowerCase());
    p.skills = (
      has ? cur.filter((x) => x.toLowerCase() !== s.toLowerCase()) : [...cur, s]
    ).join(", ");
    save();
    syncDiscoverControls();
    return;
  }

  if (id.startsWith("work:")) {
    p.work = id.slice(5);
    save();
    syncDiscoverControls();
    return;
  }

  if (id.startsWith("stageFilter:")) {
    stage = id.slice(12);
    render();
    return;
  }

  if (id === "digestLogin") {
    closeModal();
    openAccountModal();
    return;
  }

  if (id.startsWith("cloud")) {
    const action = id.slice(5).toLowerCase() || "status";
    const query = $("dialog [name=topic]")?.value.trim();
    if (
      action === "create" &&
      (!query || query.length < 3 || query.length > 200)
    ) {
      alert("Enter a search between 3 and 200 characters.");
      return;
    }
    if (
      action === "unlink" &&
      !confirm(
        "Keep the paused monitor in TinyFish and choose a new search in InternRadar?",
      )
    )
      return;
    await openDigestModal(action, query);
    return;
  }

  if (id === "legacy" && !owner) {
    const legacy = JSON.parse(localStorage.radar);
    db.saved = mergeSaved(db.saved, legacy.saved);
    Object.assign(p, legacy.p);
    save();
    render();
    return;
  }

  if (id.startsWith("quick:")) {
    const form = $("#search");
    if (!form) return;
    form.elements.role.value = id.slice(6);
    form.elements.type.value = "Internship";
    form.elements.location.focus();
    return;
  }

  if (id === "more") {
    limit += 25;
    render();
    return;
  }

  if (id === "add") {
    modal(
      "Add opportunity",
      field("title", "Role") +
        field("company", "Company") +
        field("url", "HTTPS listing link", "", "url"),
      (v) => {
        if (domain(v.url) && v.title) {
          track({ ...v, source: "Manual", links: [v.url] });
          toast("Added to tracker");
        } else alert("Enter a title and HTTPS link.");
      },
      render,
    );
    return;
  }

  if (id.startsWith("save") && j) {
    if (!db.saved.some((x) => x.url === j.url)) {
      track(j);
      toast("Saved to Tracker");
      renderDiscoverResults();
    }
    return;
  }

  if (id.startsWith("remove") && j && confirm("Remove this application?")) {
    db.saved = db.saved.filter((x) => x !== j);
    save();
    render();
    return;
  }

  if (id.startsWith("share") && j) {
    await navigator.clipboard.writeText(j.url);
    btn.textContent = "Copied";
    toast("Listing link copied");
    return;
  }

  if (id.startsWith("read") && j) {
    const r = await fetch("/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: j.url }),
    });
    const pageData = await r.json().catch(() => null);
    modal(
      "Listing evidence",
      "<pre>" + esc(pageData?.text || "Unable to read this page.") + "</pre>",
    );
    return;
  }

  if (id === "linkedin") {
    p.linkedin = !p.linkedin;
    save();
    render();
    return;
  }

  if (id.startsWith("toggle:")) {
    const n = id.slice(7);
    p.disabled = p.disabled.includes(n)
      ? p.disabled.filter((x) => x !== n)
      : [...p.disabled, n];
    save();
    render();
    return;
  }

  if (id === "target" || id.startsWith("scope:") || id === "clear") {
    p.scope = id.split(":")[1] || "";
    p.mode = id === "target" ? "Targets" : "Discover";
    await save();
    if (dirty) return;
    if (page !== "discover") {
      location.href = id === "target" ? "/discover?focus=targets" : "/discover";
      return;
    }
    render();
    return;
  }

  if (id.startsWith("download:")) {
    const exportRows = page === "tracker" && !view.length ? db.saved : view;
    downloadExport(id.split(":")[1], exportRows);
    return;
  }

  if (/^note\d+$/.test(id) && j) {
    modal(
      "Private notes",
      field("note", "Notes", j.note) +
        field("follow", "Follow up", j.follow, "date"),
      (v) => {
        Object.assign(j, v);
        save();
        toast("Note saved");
      },
      render,
    );
    return;
  }

  if (id.startsWith("peer") && j) {
    modal(
      "Send listing",
      "<p>Only the title, company, link and message are shared.</p>" +
        field("name", "Local username") +
        field("note", "Message"),
      (v) => {
        if (!confirm("Share this listing with " + v.name + "?")) return false;
        post("share", { ...v, title: j.title, company: j.company, url: j.url })
          .then(() => {
            closeModal();
            toast("Shared with " + v.name);
          })
          .catch((err) => alert(err.message));
        return false;
      },
    );
    return;
  }

  if (id === "inbox") {
    inbox = (await post("inbox")).items;
    modal(
      "Shared with me",
      inbox
        .map(
          (x, i) =>
            '<article class="job-card"><span class="eyebrow">FROM ' +
            esc(x.sender) +
            "</span><h3>" +
            link(x.url, x.title, "text-link") +
            "</h3><p>" +
            esc(x.note) +
            '</p><div class="flex-row mt-12">' +
            button(
              "accept" + i,
              "Save to tracker",
              "bookmark",
              "primary btn-sm",
            ) +
            button("dismiss" + i, "Dismiss") +
            "</div></article>",
        )
        .join("") || "<p>No shared listings yet.</p>",
    );
    return;
  }

  if (/^(accept|dismiss)/.test(id)) {
    const item = inbox[Number(id.match(/\d+$/)[0])];
    if (!item) return;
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
      if (dirty) return;
    }
    await post("dismiss", { id: item.id });
    closeModal();
    render();
    return;
  }

  if (id.startsWith("simulate:")) {
    const skill = id.slice(9);
    const rows = jobs
      .filter((x) => x.skills?.includes(skill) && !x.lead)
      .map((x) => rank(x, p))
      .filter((x) => relevant(x, p) && x.status !== "Closed" && !x.conflict)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 12);
    modal(
      "Explore " + esc(skill),
      "<p>These roles mention this skill. A mention may be optional. Previewing does not change your profile.</p>" +
        rows
          .map(
            (x) =>
              "<p>" +
              link(x.url, x.title, "text-link") +
              " · " +
              (x.score ?? "—") +
              " → " +
              rank(x, { ...p, skills: [...list(p.skills), skill].join(",") })
                .score +
              "</p>",
          )
          .join(""),
    );
    return;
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
      return;
    const pool = [...view];
    const items = [];
    if (sample)
      while (pool.length && items.length < 10)
        items.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    else if (j) items.push(j);
    if (!items.length) return;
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
          link(item.url, item.title, "text-link") +
          " · " +
          esc(next.status + " / " + (changed.reason || "Manual check needed")) +
          "</p>",
      );
    }
    if (db.saved.length) save();
    persistSearchState();
    render();
    modal("Source check", log.join(""));
    return;
  }

  if (id === "watch") {
    if (owner) {
      if (
        !serverWatch &&
        !confirm(
          "Monitor the saved search every 15 minutes for 24 hours while the server runs? This may consume TinyFish credits. Browser notifications require an open tab.",
        )
      )
        return;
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
      persistSearchState();
      if (serverWatch) await pollWatch();
      render();
    } else {
      if (watcher) {
        clearInterval(watcher);
        watcher = null;
        render();
      } else if (
        confirm(
          "Repeat the last saved search every 15 minutes while this tab is open? TinyFish calls may incur charges. Feeds may refresh less often. Only timestamped listings under an hour old qualify.",
        )
      ) {
        if (window.Notification) await Notification.requestPermission();
        watcher = setInterval(() => run(true), 900000);
        run(true);
      }
    }
  }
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
  persistSearchState();
  if (
    !loading &&
    page === "discover" &&
    !document.querySelector("#results :focus")
  )
    renderDiscoverResults();
}

if (owner && walletAccess && !externalCallsPaused && page === "discover") {
  await pollWatch().catch(() => {});
  setInterval(() => {
    if (serverWatch)
      pollWatch().catch(() => {
        lastCheck = "Sign in to resume alert delivery";
      });
  }, 30000);
}

if (page === "overview") {
  initOverview();
} else {
  render();
  if (
    page === "discover" &&
    new URLSearchParams(location.search).get("focus") === "targets"
  ) {
    $("#search [name=targets]")?.focus();
  }
}
