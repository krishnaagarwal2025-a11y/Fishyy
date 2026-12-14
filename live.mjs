import assert from "node:assert/strict";
process.env.PORT = "4187";
process.env.RADAR_TEST = "1";
const { server } = await import("./server.mjs");
const origin = "http://127.0.0.1:4187";
server.listen(4187, "127.0.0.1");
const post = (path, data) =>
  fetch(origin + "/" + path, {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
try {
  const config = await (await fetch(origin + "/status")).json();
  console.log("TinyFish enabled", config.fish);
  for (const mode of ["Discover", "Targets", "Hybrid"]) {
    const r = await post("search", {
      mode,
      role: "software",
      type: "Internship",
      location: "India",
      targets: "https://jobs.lever.co/merklescience",
      disabled:
        mode === "Hybrid"
          ? [
              "Arbeitnow",
              "Remotive",
              "Remote OK",
              "Himalayas",
              "Simplify internships",
            ]
          : [],
    });
    assert.equal(r.status, 200);
    const batches = (await r.text())
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
    console.log(
      mode,
      batches.map((b) => [b.source, b.error || b.jobs.length]),
    );
    const rows = batches.flatMap((b) => b.jobs || []);
    assert.ok(rows.length > 0);
    if (mode === "Discover") {
      const boards = rows.filter((j) => j.board);
      if (config.fish) assert.ok(boards.length || rows.some((j) => j.lead));
      const sample = [];
      while (boards.length && sample.length < 10)
        sample.push(
          boards.splice(Math.floor(Math.random() * boards.length), 1)[0],
        );
      let open = 0;
      for (const j of sample) {
        const data = await (await post("verify", { url: j.url })).json();
        if (data.status === "Open" && data.title === j.title) open++;
      }
      console.log("Confirmed on employer board", open, "of", sample.length);
    }
  }
} finally {
  server.close();
}
