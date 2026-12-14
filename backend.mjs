import { createAccounts } from "./accounts.mjs";
import { extract, rank, fresh, relevant } from "./matching.mjs";
import { automation, eligible } from "./tiny-automation.mjs";
import { simplify, evidence, hiring, isListing } from "./verify.mjs";
import { TinyFish } from "@tiny-fish/sdk";
import { domain, sites, list, merge } from "./sources.mjs";
export function board(s) {
  const h = domain(s);
  if (!h) return;
  const id = new URL(s).pathname.split("/")[1];
  if (!/^[\w-]+$/.test(id)) return;
  if (["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(h))
    return [
      "Greenhouse",
      "https://boards-api.greenhouse.io/v1/boards/" + id + "/jobs?content=true",
      (d) =>
        d.jobs.map((j) => [
          j.title,
          d.name || j.company_name || id,
          j.absolute_url,
          j.location?.name,
          j.content,
          j.first_published,
        ]),
    ];
  if (["jobs.lever.co", "jobs.eu.lever.co"].includes(h))
    return [
      "Lever",
      "https://api." +
        (h.includes(".eu.") ? "eu." : "") +
        "lever.co/v0/postings/" +
        id +
        "?mode=json",
      (d) =>
        d.map((j) => [
          j.text,
          id,
          j.hostedUrl,
          j.categories?.location,
          j.descriptionPlain + " " + j.lists?.map((x) => x.content).join(" "),
          j.createdAt,
        ]),
    ];
  if (h === "jobs.ashbyhq.com")
    return [
      "Ashby",
      "https://api.ashbyhq.com/posting-api/job-board/" + id,
      (d) =>
        d.jobs
          .filter((j) => j.isListed !== false)
          .map((j) => [
            j.title,
            id,
            j.jobUrl,
            j.location,
            j.descriptionPlain,
            j.publishedAt,
          ]),
    ];
}
export function createBackend({
  db,
  apiKey,
  test = false,
  secure = false,
  watches = new Map(),
  externalCallsPaused = !test &&
    process.env.RADAR_EXTERNAL_CALLS_PAUSED === "1",
  searchEnabled = process.env.RADAR_SEARCH_ENABLED === "1",
}) {
  const { account, user } = createAccounts(db, secure);
  const fish = apiKey
    ? new TinyFish({
        apiKey: apiKey,
        timeout: 17000,
        maxRetries: 0,
      })
    : null;
  const paid =
    fish && !test && !externalCallsPaused
      ? automation(
          db,
          new TinyFish({
            apiKey: apiKey,
            maxRetries: 0,
            timeout: 90000,
          }),
        )
      : null;
  const clean = (s) =>
    String(s || "")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replace(/<[^>]*>/g, " ")
      .replaceAll("&amp;", "&")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 8000);
  const feeds = {
    "Simplify internships": simplify("Summer2027-Internships"),
    "Simplify graduates": simplify("New-Grad-Positions"),
    "Remote OK": [
      "https://remoteok.com/api",
      (d) =>
        d
          .slice(1)
          .map((j) => [
            j.position,
            j.company,
            j.url,
            j.location,
            j.description,
            j.date,
            j.salary_min ? j.salary_min + "–" + j.salary_max : "",
          ]),
    ],
    Himalayas: [
      "https://himalayas.app/jobs/api?limit=20",
      (d) =>
        d.jobs.map((j) => [
          j.title,
          j.companyName,
          j.applicationLink,
          j.locationRestrictions?.join(", ") || "Remote",
          j.description,
          j.pubDate * 1000,
          "",
          j.expiryDate * 1000,
        ]),
    ],
    Remotive: [
      "https://remotive.com/api/remote-jobs?limit=100",
      (d) =>
        d.jobs.map((j) => [
          j.title,
          j.company_name,
          j.url,
          j.candidate_required_location,
          j.description,
          j.publication_date,
          j.salary,
        ]),
    ],
    Arbeitnow: [
      "https://www.arbeitnow.com/api/job-board-api",
      (d) =>
        d.data.map((j) => [
          j.title,
          j.company_name,
          j.url,
          j.location,
          j.description,
          j.created_at * 1000,
        ]),
    ],
  };
  const cache = new Map();
  function cached(k, ms, fn) {
    for (const [id, v] of cache) if (v.until < Date.now()) cache.delete(id);
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    const hit = cache.get(k);
    if (hit?.until > Date.now()) return hit.promise;
    const promise = fn().catch((e) => {
      cache.delete(k);
      throw e;
    });
    cache.set(k, { until: Date.now() + ms, promise });
    return promise;
  }
  const stamp = (x) =>
    x && Number.isFinite(+new Date(x)) ? new Date(x).toISOString() : "";
  async function feed(name, url, parse, open = false, recheck = false) {
    if (recheck) cache.delete(url);
    return cached(
      url,
      open
        ? 600000
        : name.startsWith("Simplify")
          ? 900000
          : name === "Remotive"
            ? 21600000
            : 3600000,
      async () => {
        const r = await fetch(url, { signal: AbortSignal.timeout(18000) });
        if (!r.ok) throw Error("HTTP " + r.status);
        const now = new Date().toISOString();
        return parse(await r.json()).map(
          ([title, company, url, location, text, date, salary, deadline]) =>
            extract({
              title,
              company: company || "",
              url,
              location: location || "",
              text: clean(text),
              date: stamp(date),
              salary,
              deadline: stamp(deadline),
              source: name,
              retrieved: now,
              board: open,
              status: open ? "Open" : "Unverified",
              reason: open
                ? "Present on employer feed at retrieval"
                : "Confirm on the application page",
            }),
        );
      },
    );
  }
  async function discover(query, scope, known, recent = false) {
    const params = {
      query,
      ...(recent ? { recency_minutes: 60 } : {}),
      ...(scope ? { include_domains: scope } : {}),
    };
    const results = await cached(JSON.stringify(params), 60000, () =>
      fish.search.query(params),
    );
    const jobs = [],
      tasks = [];
    for (const r of results.results) {
      const h = domain(r.url);
      if (!isListing(r.url) || known.has(r.url)) continue;
      known.add(r.url);
      const b = board(r.url);
      if (b) {
        if (!known.has(b[1])) {
          known.add(b[1]);
          tasks.push([...b, r.url]);
        }
        continue;
      }
      jobs.push({
        title: r.title,
        company: "",
        url: r.url,
        location: "",
        source: h,
        text: r.snippet,
        retrieved: new Date().toISOString(),
        lead: true,
      });
    }
    const urls = jobs
      .filter((j) => hiring(j.url))
      .slice(0, 4)
      .map((j) => j.url);
    let warning;
    if (urls.length && !externalCallsPaused)
      try {
        const pages = await fish.fetch.getContents({
          urls,
          format: "markdown",
          ttl: 0,
        });
        for (const j of jobs)
          if (urls.includes(j.url))
            Object.assign(
              j,
              evidence(
                j,
                pages.results.find((page) => page.url === j.url),
              ),
            );
        if (pages.errors?.length)
          warning = pages.errors.length + " unreadable pages";
      } catch {
        warning = "Unable to read listing pages";
      }
    return { jobs, tasks, warning };
  }
  let busy = false;
  async function verify(url, action) {
    const b = board(url);
    if (b && action !== "agent") {
      const [name, api, parse] = b;
      const rows = await cached("check:" + api, 15000, () =>
        feed(name, api, parse, true, true),
      );
      const path = (u) => new URL(u).pathname.replace(/\/apply\/?$|\/$/, "");
      const row = rows.find(
        (x) => domain(x.url) === domain(url) && path(x.url) === path(url),
      );
      if (row)
        return {
          ...row,
          status: "Open",
          reason: "Rechecked on employer feed",
          links: [url],
        };
      if (new URL(url).pathname.split("/").filter(Boolean).length > 1)
        return {
          status: "Closed",
          reason: "No longer on the active employer feed",
          retrieved: new Date().toISOString(),
        };
    }
    if (!fish || !hiring(url))
      return { status: "Unverified", reason: "No accessible employer record" };
    if (action === "agent") return paid.check({ url }, false);
    const page = (
      await fish.fetch.getContents({ urls: [url], format: "markdown", ttl: 0 })
    ).results[0];
    return evidence({ url, title: page?.title || "" }, page);
  }

  async function search(p, res) {
    const candidates = [];
    const send = (o) => res.write(JSON.stringify(o) + "\n");
    const known = new Set(),
      queue = [];
    const add = ([name, url, parse, origin], direct = true) =>
      queue.push([
        name,
        async () => {
          let rows = await feed(name, url, parse, direct);
          if (origin) {
            const path = (u) =>
              new URL(u).pathname.replace(/\/apply\/?$|\/$/, "");
            const matches = rows.filter((j) => path(j.url) === path(origin));
            rows = matches.length
              ? matches.map((j) => ({ ...j, links: [origin, j.url] }))
              : rows.filter((j) => rank(j, p).roleMatch).slice(0, 40);
          }
          return { jobs: rows };
        },
      ]);
    if (p.mode !== "Targets" && !p.scope)
      for (const [n, f] of Object.entries(feeds))
        if (
          !p.disabled?.includes(n) &&
          !(p.type === "Internship" && n === "Simplify graduates") &&
          !(p.type === "Job" && n === "Simplify internships")
        )
          add([n, ...f], false);
    const targets = p.mode === "Discover" ? [] : list(p.targets).slice(0, 10);
    const query = [p.role, p.type === "All roles" ? "jobs" : p.type, p.location]
      .filter(Boolean)
      .join(" ");
    const lookup = (q, scope) =>
      queue.push([scope || q, () => discover(q, scope, known, p.recent)]);
    if (p.mode !== "Targets" && fish) {
      lookup(
        query + " careers",
        sites.find((s) => s.domain === p.scope)?.domain,
      );
      if (p.linkedin && !p.scope)
        lookup(query + " site:linkedin.com/jobs/view", "linkedin.com");
      if (!p.scope && p.role && !p.recent)
        lookup(
          query,
          "jobs.lever.co,job-boards.greenhouse.io,jobs.ashbyhq.com",
        );
    }
    for (const t of targets) {
      const b = board(t);
      if (b) {
        known.add(b[1]);
        add(b);
      } else if (fish)
        lookup(query + " " + t + " careers", domain(t) || undefined);
      else
        send({
          source: t,
          error: "Requires TinyFish or a supported board URL",
        });
    }
    if (!fish)
      send({
        source: "TinyFish",
        error: "API key missing · web discovery off",
      });
    async function worker() {
      while (queue.length && !res.destroyed) {
        const [source, run] = queue.shift();
        try {
          const { jobs, tasks = [], warning } = await run();
          if (p.autoAgent === true && !p.recent && paid)
            for (const j of jobs)
              if (eligible(j) && !board(j.url)) candidates.push(j);
          send({ source, jobs: merge(jobs), warning });
          tasks.forEach((b) => add(b));
        } catch (e) {
          send({
            source,
            error:
              e.name === "TimeoutError"
                ? "Timed out"
                : /^HTTP \d+$/.test(e.message)
                  ? e.message
                  : "Unavailable · check access or connection",
          });
        }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    if (!res.destroyed && candidates.length) {
      const selected = candidates
        .map((j) => rank(j, p))
        .filter((j) => relevant(j, p) && !j.conflict && j.status !== "Closed")
        .sort((a, b) => b.score - a.score)[0];
      if (selected) {
        const candidate = candidates.find((j) => j.url === selected.url);
        if (!paid.usage().attempts)
          send({
            source: "TinyAgent",
            jobs: [],
            warning:
              "Checking a dynamic listing. Results below remain available.",
          });
        const updated = await paid.check(candidate, true);
        send({
          source: "TinyAgent",
          jobs: [{ ...candidate, ...updated }],
          warning: [
            updated.reason,
            Number.isInteger(updated.agentSteps)
              ? updated.agentSteps + " steps"
              : "",
          ]
            .filter(Boolean)
            .join(" · "),
        });
      }
    }
  }

  async function refresh(w) {
    if (w.running) return;
    w.running = true;
    const errors = [];
    try {
      await search(
        { ...w.profile, recent: true },
        {
          write(line) {
            const data = JSON.parse(line);
            if (data.error) errors.push(data.source);
            for (const job of data.jobs || []) {
              if (w.sent.has(job.url)) continue;
              const j = rank(job, w.profile);
              if (!fresh(j, w.profile)) continue;
              w.sent.set(j.url, Date.now());
              w.items.unshift({
                url: j.url,
                title: j.title,
                company: j.company,
                score: j.score,
                date: j.date,
                source: j.source,
                status: j.status,
              });
              w.items = w.items.slice(0, 50);
            }
          },
        },
      );
      w.checked = new Date().toISOString();
      w.errors = errors;
      for (const [url, t] of w.sent)
        if (Date.now() - t > 86400000) w.sent.delete(url);
    } finally {
      w.running = false;
    }
  }
  async function tick() {
    if (externalCallsPaused) return;
    await Promise.all(
      [...watches].map(async ([name, w]) => {
        if (Date.now() > w.until) watches.delete(name);
        else
          await refresh(w).catch(() => {
            w.errors = ["Search interrupted"];
          });
      }),
    );
  }
  async function handle(req, res, origin) {
    try {
      const path = req.url === "/" ? "/index.html" : req.url;
      if (
        externalCallsPaused &&
        !(searchEnabled && path === "/search") &&
        ["/search", "/read", "/verify", "/watch", "/monitor"].includes(path)
      )
        return res
          .writeHead(503, { "Content-Type": "application/json" })
          .end(JSON.stringify({ error: "External calls are suspended." }));
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      );
      res.setHeader("Cache-Control", "no-store");
      const walletAccess = !secure || req.headers["x-fishyy-wallet"] === "1";
      if (path === "/status")
        return res.end(
          JSON.stringify({
            fish: !!fish,
            owner: user(req),
            externalCallsPaused,
            walletAccess,
          }),
        );
      if (
        req.method === "POST" &&
        req.headers.origin === origin &&
        req.headers["content-type"] === "application/json"
      ) {
        const limit = path === "/save" ? 8_000_000 : 12000;
        let raw = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > limit) return res.writeHead(413).end();
        }
        const p = JSON.parse(raw);
        if (
          !walletAccess &&
          (path === "/monitor" ||
            path === "/watch" ||
            (path === "/verify" && p.action === "agent"))
        )
          return res
            .writeHead(403, { "Content-Type": "application/json" })
            .end(
              JSON.stringify({
                error: "Wallet access is required for this feature.",
              }),
            );
        if (path === "/monitor") {
          const name = user(req);
          if (test && name && name === p.owner && p.action === "status")
            return res.end(
              JSON.stringify({ usage: { attempts: 0, reportedSteps: 0 } }),
            );
          if (!name || name !== p.owner || !paid)
            return res
              .writeHead(403)
              .end(
                JSON.stringify({ error: "Sign in with TinyFish configured." }),
              );
          try {
            return res.end(JSON.stringify(await paid.monitor(name, p)));
          } catch {
            return res.writeHead(409).end(
              JSON.stringify({
                error:
                  "Unable to confirm monitor state. Refresh and check the TinyFish dashboard before retrying.",
              }),
            );
          }
        }
        if (
          [
            "/login",
            "/register",
            "/logout",
            "/save",
            "/load",
            "/inbox",
            "/share",
            "/dismiss",
          ].includes(path)
        )
          return await account(path, p, req, res);
        if (path === "/verify") {
          if (test && p.action === "agent") return res.writeHead(403).end();
          if (!domain(p.url)) return res.writeHead(400).end();
          try {
            return res.end(JSON.stringify(await verify(p.url, p.action)));
          } catch {
            return res.end(
              JSON.stringify({
                status: "Unverified",
                reason: "Listing unavailable or timed out",
              }),
            );
          }
        }

        if (path === "/watch") {
          const name = user(req);
          if (!name || name !== p.owner) return res.writeHead(401).end();
          if (p.stop) watches.delete(name);
          if (p.start) {
            const w = {
              profile: p.profile,
              sent: new Map(),
              items: [],
              until: Date.now() + 86400000,
            };
            watches.set(name, w);
            await refresh(w).catch(() => (w.errors = ["Search interrupted"]));
          }
          const w = watches.get(name);
          return res.end(
            JSON.stringify({
              active: !!w,
              items: w?.items || [],
              checked: w?.checked,
              errors: w?.errors,
              until: w?.until,
            }),
          );
        }
        if (path === "/search") {
          if (busy) return res.writeHead(429).end();
          busy = true;
          try {
            res.writeHead(200, { "Content-Type": "application/x-ndjson" });
            await search(
              { ...p, autoAgent: walletAccess && p.autoAgent === true },
              res,
            );
          } finally {
            busy = false;
          }
          return res.end();
        }
        if (
          path === "/read" &&
          fish &&
          sites
            .filter((s) => s.group === "Hiring systems")
            .some((s) => domain(p.url).endsWith("." + s.domain))
        ) {
          const page = (
            await fish.fetch.getContents({ urls: [p.url], format: "markdown" })
          ).results[0];
          return res.end(
            JSON.stringify({ text: page?.text?.slice(0, 12000) || "" }),
          );
        }
      }
      return res.writeHead(404).end();
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  }
  return { handle, tick };
}
