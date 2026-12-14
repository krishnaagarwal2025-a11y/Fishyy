import { test, after } from "node:test";
import assert from "node:assert/strict";
import { extract, rank, fresh, relevant } from "./matching.mjs";
import { evidence, isListing } from "./verify.mjs";
test("restrict LinkedIn leads to job detail pages", () => {
  assert.ok(isListing("https://in.linkedin.com/jobs/view/intern-111"));
  assert.ok(!isListing("https://training.talent.linkedin.com/webinar"));
  assert.ok(!isListing("https://www.linkedin.com/jobs/search/"));
});
process.env.PORT = "4197";
process.env.RADAR_TEST = "1";
const { server } = await import("./server.mjs");
const origin = "http://127.0.0.1:4197";
server.listen(4197, "127.0.0.1");
after(() => server.close());
const post = async (path, data = {}, cookie = "", from = origin) =>
  fetch(origin + "/" + path, {
    method: "POST",
    headers: { origin: from, "Content-Type": "application/json", cookie },
    body: JSON.stringify(data),
  });
const sample = {
  title: "Frontend intern",
  location: "Remote",
  company: "Example",
  url: "https://jobs.lever.co/example/1",
  text: "Class of 2027 only. Python and React. Duration: 6 months. Stipend: INR 20000/month. Apply by 2027-05-18.",
};
test("extract dates, conditions and skill evidence", () => {
  const j = extract(sample);
  assert.equal(j.deadline, "2027-05-18");
  assert.equal(j.duration, "6 months");
  assert.equal(j.salary, "Stipend: INR 20000/month");
  assert.equal(j.eligibility, "Class of 2027 only");
  assert.deepEqual(j.skills, ["Python", "React"]);
  assert.equal(rank(j, { year: "2026" }).conflict, true);
  assert.equal(rank(j, { year: "2027" }).conflict, false);
  assert.equal(extract({ ...sample, lead: true }).eligibility, "");
  assert.equal(
    extract({ ...sample, text: "Apply on a rolling basis." }).rolling,
    true,
  );
});
test("two profiles invert the ranking and do not infer missing compensation", () => {
  const a = { skills: "React, Python" },
    b = { skills: "SQL" },
    other = { ...sample, text: "SQL" };
  assert.ok(rank(sample, a).score > rank(other, a).score);
  assert.ok(rank(other, b).score > rank(sample, b).score);
  assert.equal(rank(other, { ...b, pay: 30000 }).score, 100);
  assert.ok(
    relevant(
      { ...rank(sample, a), title: "Mentor for interns" },
      { type: "Job" },
    ),
  );
});
test("freshness requires matching, dated and non-closed evidence", () => {
  const now = Date.parse("2026-12-01T06:00:00Z"),
    p = { skills: "React", threshold: 80 };
  const j = rank(
    { ...sample, deadline: "", text: "React", date: "2026-12-01T05:00:01Z" },
    p,
  );
  assert.ok(fresh(j, p, now));
  for (const patch of [
    { date: "" },
    { date: "2026-12-01T05:00:00Z" },
    { lead: true },
    { status: "Closed" },
    { conflict: true },
    { roleMatch: false },
  ])
    assert.ok(!fresh({ ...j, ...patch }, p, now));
});
test("a blocked page never becomes open", () => {
  assert.equal(
    evidence(sample, { text: "Captcha " + sample.text + " Apply Now" }).status,
    "Unverified",
  );
  assert.equal(
    evidence(sample, { text: sample.title + " " + sample.text + " Apply Now" })
      .status,
    "Open",
  );
  assert.equal(
    evidence(sample, { text: sample.text + " Applications closed" }).status,
    "Closed",
  );
});
test("account separation, opt-in sharing, stale writes, logout and server boundaries", async () => {
  const password = "test-password-only";
  const register = async (name) =>
    (await post("register", { name, password })).headers
      .get("set-cookie")
      .split(";")[0];
  const a = await register("alice"),
    b = await register("bob");
  assert.equal(
    (await post("login", { name: "alice", password: "wrong-password" })).status,
    400,
  );
  const update = {
    owner: "alice",
    version: 0,
    data: { p: { skills: "private" }, saved: [sample] },
  };
  assert.ok((await post("save", update, a)).ok);
  assert.equal((await post("save", update, a)).status, 400);
  assert.equal((await post("load", { owner: "alice" }, b)).status, 400);
  assert.equal(
    (await (await post("load", { owner: "bob" }, b)).json()).data,
    null,
  );
  assert.ok(
    (
      await post(
        "share",
        { owner: "alice", name: "bob", ...sample, note: "Take a look" },
        a,
      )
    ).ok,
  );
  const inbox = (await (await post("inbox", { owner: "bob" }, b)).json()).items;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].note, "Take a look");
  assert.equal(inbox[0].text, undefined);
  assert.ok((await post("logout", {}, a)).ok);
  assert.ok(!(await post("load", { owner: "alice" }, a)).ok);
  assert.equal((await fetch(origin + "/.env")).status, 404);
  assert.equal((await fetch(origin + "/.radar.sqlite")).status, 404);
  assert.equal(
    (await post("search", {}, "", "https://example.org")).status,
    404,
  );
});
