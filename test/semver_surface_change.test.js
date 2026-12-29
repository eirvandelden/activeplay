import { test } from "node:test";
import assert from "node:assert/strict";
import { Level } from "../script/semver/level.js";
import { Rule } from "../script/semver/rule.js";
import { Snapshot, SurfaceChange, Verdict } from "../script/semver/surface_change.js";
import { Finding } from "../script/semver/finding.js";
import { Findings } from "../script/semver/findings.js";
import { Fixture } from "./semver_fixture.js";

const lines = (text) => Object.fromEntries(text.split("\n").filter(Boolean).map((line) => line.split("=")));
const things = new Rule({ id: "things", glob: "things/*.txt", parser: lines, added: Level.MINOR, removed: Level.MAJOR, changed: Level.PATCH });

const change = (fixture) => SurfaceChange.between({ base: "main", head: "HEAD", rules: [things], runner: fixture.runner() });

test("added paths list the files the branch adds under a prefix", () => {
  const fixture = new Fixture();
  fixture.branch("topic");
  fixture.commit("Add", { "changelog.d/a.md": "x\n", "other/b.md": "x\n" });
  assert.deepEqual(change(fixture).addedPaths("changelog.d"), ["changelog.d/a.md"]);
});

test("a rename is a remove plus an add", () => {
  const fixture = new Fixture();
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  fixture.branch("topic");
  fixture.git("mv", "things/a.txt", "things/b.txt");
  fixture.git("commit", "-q", "-m", "Rename");
  const reasons = [...change(fixture).findings()].map((finding) => `${finding.path} ${finding.reason}`);
  assert.deepEqual(reasons.sort(), ["things/a.txt removed k", "things/b.txt added k"]);
});

test("the verdict fails and names the file and level", () => {
  const fixture = new Fixture();
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  fixture.branch("topic");
  fixture.commit("Drop", { "things/a.txt": "" });
  const verdict = change(fixture).check(Level.MINOR);
  assert.equal(verdict.isPassed(), false);
  assert.deepEqual(verdict.lines(), ["FAIL things/a.txt: removed k needs at least major, declared minor (things)"]);
});

test("an overridden rule line shows the reason", () => {
  const fixture = new Fixture();
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  fixture.branch("topic");
  fixture.commit("Drop", { "things/a.txt": "" });
  const verdict = change(fixture).check(Level.PATCH, { overrides: { things: "no reader" } });
  assert.equal(verdict.isPassed(), true);
  assert.deepEqual(verdict.lines(), ["overridden: no reader (things, things/a.txt: removed k)"]);
});

test("ignores changes main made after the fork", () => {
  const fixture = new Fixture();
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  fixture.branch("topic");
  fixture.commit("Topic work", { "topic.txt": "x\n" });
  fixture.git("checkout", "-q", "main");
  fixture.commit("Main drops it", { "things/a.txt": "" });
  fixture.git("checkout", "-q", "topic");
  assert.deepEqual([...change(fixture).findings()], []);
});

test("Snapshot reads paths, and null for an absent file", () => {
  const fixture = new Fixture();
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  const snapshot = Snapshot.at("HEAD", { runner: fixture.runner() });
  assert.ok(snapshot.paths().includes("things/a.txt"));
  assert.equal(snapshot.read("things/a.txt"), "k=1\n");
  assert.equal(snapshot.read("things/none.txt"), null);
});

test("a verdict line shows overridden only for a rule the fragment names", () => {
  const findings = new Findings([new Finding({ rule: "toString", path: "p", level: Level.MAJOR, reason: "removed x" })]);
  const verdict = new Verdict(findings, { declared: Level.PATCH, overrides: {} });
  assert.deepEqual(verdict.lines(), ["FAIL p: removed x needs at least major, declared patch (toString)"]);
  assert.equal(verdict.isPassed(), false);
});
