import { test } from "node:test";
import assert from "node:assert/strict";
import { Fragment } from "../script/semver/fragment.js";
import { Release } from "../script/semver/release.js";
import { Version } from "../script/semver/version.js";

const fragment = (path, level, sections) => new Fragment(path, { level }, sections);
const plan = (fragments, date = new Date(2026, 1, 3, 12)) => Release.plan({ latest: Version.parse("1.2.3"), fragments, date });

test("no fragment means patch", () => {
  const release = plan([]);
  assert.equal(release.version.toString(), "1.2.4");
  assert.equal(release.notes(), "## 1.2.4 - 2026-02-03\n");
});

test("highest level wins", () => {
  const release = plan([fragment("a", "patch", { Fixed: "- a" }), fragment("b", "minor", { Added: "- b" })]);
  assert.equal(release.version.toString(), "1.3.0");
});

test("notes join sections in Added, Changed, Fixed order", () => {
  const release = plan([
    fragment("a", "patch", { Fixed: "- fixed a", Added: "- added a" }),
    fragment("b", "minor", { Changed: "- changed b", Added: "- added b" }),
  ]);
  assert.equal(
    release.notes(),
    "## 1.3.0 - 2026-02-03\n\n### Added\n\n- added a\n- added b\n\n### Changed\n\n- changed b\n\n### Fixed\n\n- fixed a\n",
  );
});

test("notes heading carries the date", () => {
  assert.match(plan([], new Date(2027, 0, 4, 12)).notes(), /^## 1\.2\.4 - 2027-01-04\n/);
});

test("the heading date stays the local day at 00:30", () => {
  assert.match(plan([], new Date(2026, 1, 3, 0, 30)).notes(), /^## 1\.2\.4 - 2026-02-03\n/);
});

test("Upgrading steps renumber across fragments", () => {
  const release = plan([
    fragment("a", "major", { Upgrading: "1. first" }),
    fragment("b", "major", { Upgrading: "1. second\n   more" }),
  ]);
  assert.equal(release.version.toString(), "2.0.0");
  assert.match(release.notes(), /### Upgrading\n\n1\. first\n2\. second\n {3}more\n$/);
});

test("consumed lists fragment paths", () => {
  assert.deepEqual(plan([fragment("x.md", "patch", { Fixed: "- x" })]).consumed(), ["x.md"]);
});

test("with no fragment the notes list the subjects under Changed", () => {
  const release = Release.plan({ latest: Version.parse("1.2.3"), fragments: [], date: new Date(2026, 1, 3, 12), subjects: ["Second", "First"] });
  assert.equal(release.notes(), "## 1.2.4 - 2026-02-03\n\n### Changed\n\n- Second\n- First\n");
});
