import { $, $$, esc, db, p, save, dirty, feeds } from "./shell.mjs";
import { list } from "./sources.mjs";

const DAY = 864e5;
const DEMO = [
  {
    company: "Zoho",
    role: "Frontend Intern",
    skills: ["HTML/CSS", "JavaScript", "React"],
    stipend: 25,
    remote: false,
    days: 12,
  },
  {
    company: "Freshworks",
    role: "Product Design Intern",
    skills: ["Figma", "UI/UX", "HTML/CSS"],
    stipend: 30,
    remote: true,
    days: 2,
  },
  {
    company: "Razorpay",
    role: "Backend Intern",
    skills: ["Python", "SQL", "Node"],
    stipend: 40,
    remote: false,
    days: 20,
  },
  {
    company: "Swiggy",
    role: "Data Analyst Intern",
    skills: ["Python", "SQL", "Excel"],
    stipend: 35,
    remote: false,
    days: 6,
  },
  {
    company: "Postman",
    role: "Developer Advocate Intern",
    skills: ["JavaScript", "Node", "Writing"],
    stipend: 30,
    remote: true,
    days: 15,
  },
  {
    company: "CRED",
    role: "React Native Intern",
    skills: ["JavaScript", "React", "UI/UX"],
    stipend: 50,
    remote: false,
    days: 9,
  },
  {
    company: "Meesho",
    role: "Machine Learning Intern",
    skills: ["Python", "ML", "SQL"],
    stipend: 45,
    remote: false,
    days: 25,
  },
  {
    company: "Chargebee",
    role: "QA Automation Intern",
    skills: ["JavaScript", "Python"],
    stipend: 22,
    remote: true,
    days: 4,
  },
  {
    company: "Groww",
    role: "Full-stack Intern",
    skills: ["JavaScript", "Node", "React"],
    stipend: 38,
    remote: false,
    days: 1,
  },
  {
    company: "Notion",
    role: "Design Systems Intern",
    skills: ["Figma", "HTML/CSS", "React"],
    stipend: 55,
    remote: true,
    days: 18,
  },
  {
    company: "PhonePe",
    role: "Content Intern",
    skills: ["Writing", "Excel"],
    stipend: 20,
    remote: true,
    days: 7,
  },
  {
    company: "Krutrim",
    role: "AI Research Intern",
    skills: ["Python", "ML"],
    stipend: 42,
    remote: false,
    days: 11,
  },
].map((o) => ({ ...o, deadline: Date.now() + o.days * DAY, url: "/discover" }));

const PREVIEW_SKILLS = [
  "React",
  "JavaScript",
  "HTML/CSS",
  "Node",
  "Python",
  "SQL",
  "ML",
  "Figma",
  "UI/UX",
  "Excel",
  "Writing",
];

const SKILL_MAP = {
  "HTML/CSS": ["HTML", "CSS"],
  Node: ["Node.js"],
  ML: ["Machine learning"],
  "UI/UX": ["Design"],
  Writing: ["Communication"],
};

export function initOverview() {
  // Update workspace hub badges with live user state
  const skillCount = list(p.skills).length;
  const activeFeeds = feeds.length - (p.disabled?.length || 0);
  const hubCounts = {
    discover: "Live feeds + boards · Open Discover ›",
    tracker: db.saved.length
      ? db.saved.length + " saved · Open Tracker ›"
      : "No saved roles yet · Open Tracker ›",
    insights: db.saved.length
      ? db.saved.length + " tracked · Open Insights ›"
      : "Analytics & skill explorer · Open Insights ›",
    sources: activeFeeds + " of " + feeds.length + " feeds active · Open Sources ›",
    profile: skillCount
      ? skillCount + " skills selected · Edit Profile ›"
      : "Set skills & stipend · Edit Profile ›",
  };
  for (const [k, label] of Object.entries(hubCounts)) {
    const el = $('[data-hub="' + k + '"]');
    if (el) el.textContent = label;
  }

  // Reveal on scroll
  const rvs = $$(".rv");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.12 },
    );
    rvs.forEach((el) => io.observe(el));
  } else {
    rvs.forEach((el) => el.classList.add("in"));
  }

  const chipsEl = $("#skills");
  const listEl = $("#list");
  if (!chipsEl || !listEl) return;

  const S = {
    skills: new Set(["React", "JavaScript", "HTML/CSS"]),
    mode: "any",
    min: 0,
    data: [],
  };

  PREVIEW_SKILLS.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = s;
    b.setAttribute("aria-pressed", String(S.skills.has(s)));
    b.onclick = () => {
      S.skills.has(s) ? S.skills.delete(s) : S.skills.add(s);
      b.setAttribute("aria-pressed", String(S.skills.has(s)));
      renderPreview(false);
    };
    chipsEl.appendChild(b);
  });

  $$("#seg button").forEach((b) => {
    b.onclick = () => {
      S.mode = b.dataset.v;
      $$("#seg button").forEach((x) =>
        x.setAttribute("aria-pressed", String(x === b)),
      );
      renderPreview(false);
    };
  });

  const rng = $("#stipend");
  if (rng) {
    rng.oninput = () => {
      S.min = +rng.value;
      const out = $("#stv");
      if (out) out.textContent = "₹" + (rng.value === "0" ? "0" : rng.value + "k");
      renderPreview(false);
    };
  }

  const applyBtn = $("#applyPreview");
  if (applyBtn) {
    applyBtn.onclick = async () => {
      const normalized = [...S.skills].flatMap((s) => SKILL_MAP[s] || [s]);
      p.skills = [...new Set([...list(p.skills), ...normalized])].join(", ");
      p.work = S.mode === "remote" ? "Remote" : S.mode === "onsite" ? "On-site" : "Any";
      p.pay = S.min * 1000;
      p.type = "Internship";
      applyBtn.disabled = true;
      await save();
      if (!dirty) location.href = "/discover";
      else applyBtn.disabled = false;
    };
  }

  function score(o) {
    if (!S.skills.size) return 0;
    let s = o.skills.filter((k) => S.skills.has(k)).length / o.skills.length;
    if (S.mode === "remote" && !o.remote) s *= 0.6;
    if (S.mode === "onsite" && o.remote) s *= 0.6;
    if (o.stipend < S.min) s *= 0.7;
    return s;
  }

  const left = (o) => Math.max(0, Math.ceil((o.deadline - Date.now()) / DAY));
  const dlText = (d) =>
    d === 0 ? "Closes today" : d === 1 ? "Closes tomorrow" : "Closes in " + d + " days";

  function renderPreview(animate = true) {
    if (!S.data.length) return;
    const rows = S.data
      .map((o) => ({ o, p: Math.round(score(o) * 100) }))
      .sort((a, b) => b.p - a.p || a.o.deadline - b.o.deadline)
      .slice(0, 6);
    listEl.innerHTML = rows
      .map(({ o, p: pct }, i) => {
        const d = left(o);
        const have = o.skills.filter((k) => S.skills.has(k));
        const miss = o.skills.filter((k) => !S.skills.has(k));
        const animCls = animate ? "d" + i : "no-anim";
        return (
          '<a class="row-item ' +
          animCls +
          '" href="' +
          esc(o.url) +
          '">' +
          '<div class="sc">' +
          pct +
          "%<small>match</small></div>" +
          '<div><div class="co">' +
          esc(o.company) +
          '</div><div class="rl">' +
          esc(o.role) +
          '</div><div class="have">' +
          (have.length
            ? "Have <b>" + esc(have.join(", ")) + "</b>"
            : "No matching skills") +
          (miss.length ? " · Missing <b>" + esc(miss.join(", ")) + "</b>" : "") +
          "</div></div>" +
          '<div class="meta"><span class="dl ' +
          (d <= 3 ? "hot" : "") +
          '">' +
          dlText(d) +
          '</span><span class="stp">₹' +
          o.stipend +
          "k · " +
          (o.remote ? "Remote" : "On-site") +
          "</span></div></a>"
        );
      })
      .join("");
    const foot = $("#foot");
    if (foot) {
      foot.innerHTML =
        "<span>Top 6 of " +
        S.data.length +
        " sample openings shown.</span>" +
        '<a class="text-link" href="/discover">Run live search across company pages ›</a>';
    }
  }

  async function scan() {
    const stat = $("#stat");
    const prog = $("#prog");
    for (let i = 0; i < DEMO.length; i++) {
      if (stat)
        stat.textContent =
          "Checking " + DEMO[i].company + " (" + (i + 1) + " of " + DEMO.length + ")";
      if (prog) prog.style.width = ((i + 1) / DEMO.length) * 100 + "%";
      await new Promise((r) => setTimeout(r, 90 + Math.random() * 80));
    }
    S.data = DEMO;
    if (stat) stat.textContent = "Last checked just now";
    setTimeout(() => {
      if (prog) prog.style.width = "0";
    }, 450);
    renderPreview(true);
  }

  scan();
}
