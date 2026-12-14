import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { automation, eligible } from "./tiny-automation.mjs";
test("one automatic check per day across URLs, concurrent calls and restarts", async () => {
  const db = new DatabaseSync(":memory:");
  let runs = 0;
  const client = {
    agent: {
      async queue(params) {
        assert.equal(params.agent_config, undefined);
        runs++;
        return { run_id: "test-id" };
      },
    },
    runs: {
      async get(id) {
        assert.equal(id, "test-id");
        return {
          status: "COMPLETED",
          num_of_steps: 2,
          result: {
            title: "Developer intern",
            text:
              "Developer intern. Apply now. " +
              "Eligibility: final year students. ".repeat(4),
          },
        };
      },
    },
  };
  const job = {
    url: "https://example.myworkdayjobs.com/job/123456",
    title: "Developer intern",
  };
  assert.ok(!eligible({ ...job, board: true }));
  assert.ok(!eligible({ ...job, url: job.url + "/apply" }));
  assert.ok(!eligible({ ...job, text: "Access denied" }));
  const a = automation(db, client);
  const [first, next] = await Promise.all([
    a.check(job, true),
    a.check({ ...job, url: job.url + "2" }, true),
  ]);
  assert.equal(first.status, "Open");
  assert.match(next.reason, /limit/);
  const restarted = automation(db, client);
  await restarted.check(job, true);
  assert.equal(runs, 1);
  assert.equal(restarted.usage().reportedSteps, 2);
  db.close();
});
test("monitor is opt-in, account scoped, six-hourly and recoverable", async () => {
  const db = new DatabaseSync(":memory:");
  let current,
    created = 0;
  const api = {
    create: async (params) => {
      created++;
      current = { ...params, status: "active", id: "a" };
      return {
        monitor: current,
        run: { results: [], created_at: "2026-01-01T00:00:00Z" },
      };
    },
    get: async () => current,
    pause: async () => (current = { ...current, status: "paused" }),
    resume: async () => (current = { ...current, status: "active" }),
  };
  const a = automation(db, { monitors: api });
  await a.monitor("alice", {});
  assert.equal(created, 0);
  const request = { action: "create", query: "data internship" };
  await a.monitor("alice", request);
  assert.equal(current.schedule_cron, "30 */6 * * *");
  assert.equal(current.config.recency_minutes, 360);
  assert.equal((await a.monitor("bob", {})).monitor, undefined);
  await assert.rejects(a.monitor("alice", request));
  assert.equal(created, 1);
  assert.equal(
    (await a.monitor("alice", { action: "pause" })).monitor.status,
    "paused",
  );
  assert.equal(
    (await a.monitor("alice", { action: "resume" })).monitor.status,
    "active",
  );
  db.close();
});
