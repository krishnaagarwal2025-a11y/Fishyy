import test from "node:test";
import assert from "node:assert/strict";
import { rank, merge, domain } from "./sources.mjs";
import { board } from "./server.mjs";
const j = {
  title: "C++ internship",
  company: "A",
  location: "Delhi",
  url: "https://example.org/job",
};
test("profile ranking", () => {
  assert.equal(rank(j, { skills: "C++,Java" }).score, 50);
  assert.equal(rank(j, { skills: "C++" }).score, 100);
  assert.equal(rank(j, { skills: "Java" }).score, 0);
});
test("keep sources and separate locations", () => {
  const a = merge([
    j,
    { ...j, url: "https://example.org/b" },
    { ...j, location: "Mumbai" },
  ]);
  assert.equal(a.length, 2);
  assert.equal(a[0].links.length, 2);
});
test("board lookup only uses known hosts", () => {
  assert.equal(domain("javascript:1"), "");
  assert.equal(board("https://jobs.lever.co.example.org/x"), undefined);
  assert.equal(board("https://jobs.lever.co/x")[0], "Lever");
});
