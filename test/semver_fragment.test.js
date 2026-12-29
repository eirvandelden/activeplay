import { test } from "node:test";
import assert from "node:assert/strict";
import { Fragment } from "../script/semver/fragment.js";
import { tempFile } from "./semver_fixture.js";

const read = (text) => Fragment.read(tempFile(text));
const invalid = (text, pattern) => assert.throws(() => read(text), (error) => error instanceof Fragment.Invalid && pattern.test(error.message));

test("reads a level and its sections", () => {
  const fragment = read("---\nlevel: minor\n---\n\n### Added\n\n- one\n\n### Fixed\n\n- two\n");
  assert.equal(fragment.level.toString(), "minor");
  assert.deepEqual(fragment.sections, { Added: "- one", Fixed: "- two" });
});

test("needs front matter", () => {
  invalid("### Added\n\n- one\n", /no front matter/);
});

test("front matter must be key: value lines", () => {
  invalid("---\n- level\n---\n\n### Added\n\n- one\n", /not a mapping/);
});

test("front matter needs a level, and an unknown level is refused", () => {
  invalid("---\nother: 1\n---\n\n### Added\n\n- one\n", /needs a level/);
  invalid("---\nlevel: huge\n---\n\n### Added\n\n- one\n", /unknown level/);
});

test("strips one pair of matching quotes from a value", () => {
  assert.equal(read("---\nlevel: \"patch\"\n---\n\n### Fixed\n\n- one\n").level.toString(), "patch");
});

test("refuses an unknown section", () => {
  invalid("---\nlevel: patch\n---\n\n### Removed\n\n- one\n", /unknown section Removed/);
});

test("refuses a repeated section", () => {
  invalid("---\nlevel: patch\n---\n\n### Fixed\n\n- one\n\n### Fixed\n\n- two\n", /appears twice/);
});

test("refuses text before the first heading", () => {
  invalid("---\nlevel: patch\n---\n\nsome words\n\n### Fixed\n\n- one\n", /before the first/);
});

test("needs at least one section", () => {
  invalid("---\nlevel: patch\n---\n", /at least one section/);
});

test("a major fragment needs numbered Upgrading steps", () => {
  invalid("---\nlevel: major\n---\n\n### Changed\n\n- one\n", /needs numbered/);
  const fragment = read("---\nlevel: major\n---\n\n### Upgrading\n\n1. Do this\n   ```sh\n   run it\n   ```\n2. Then that\n");
  assert.deepEqual(fragment.upgradingSteps, ["Do this\n   ```sh\n   run it\n   ```", "Then that"]);
});

test("Upgrading belongs to a major fragment", () => {
  invalid("---\nlevel: minor\n---\n\n### Upgrading\n\n1. Do this\n", /belongs to a major/);
});

test("an Upgrading line that is not a step is refused", () => {
  invalid("---\nlevel: major\n---\n\n### Upgrading\n\nJust words\n", /not a numbered step/);
});

test("reads overrides", () => {
  const fragment = read("---\nlevel: patch\noverrides:\n  shared: space.colors had no reader\n  mods: \"quoted\"\n---\n\n### Fixed\n\n- x\n");
  assert.deepEqual(fragment.overrides, { shared: "space.colors had no reader", mods: "quoted" });
});

test("a bare overrides: is empty", () => {
  assert.deepEqual(read("---\nlevel: patch\noverrides:\n---\n\n### Fixed\n\n- x\n").overrides, {});
  assert.deepEqual(read("---\nlevel: patch\n---\n\n### Fixed\n\n- x\n").overrides, {});
});

test("refuses a blank override reason", () => {
  invalid("---\nlevel: patch\noverrides:\n  shared: \"\"\n---\n\n### Fixed\n\n- x\n", /needs a non-blank reason/);
});

test("refuses an override that is not a mapping", () => {
  invalid("---\nlevel: patch\noverrides: shared\n---\n\n### Fixed\n\n- x\n", /overrides must be a mapping/);
});

test("level must stay a plain value", () => {
  invalid("---\nlevel:\n  x: 1\n---\n\n### Fixed\n\n- x\n", /level must be a plain value/);
});

test("refuses an override for an unknown rule", () => {
  const text = "---\nlevel: patch\noverrides:\n  routes: x\n---\n\n### Fixed\n\n- x\n";
  assert.throws(() => Fragment.validated(text, { path: "p.md", knownRules: ["mods"] }), /p\.md: unknown override rule routes/);
  assert.doesNotThrow(() => Fragment.validated(text, { path: "p.md" }));
});

test("parse does not validate", () => {
  const fragment = Fragment.parse("---\nlevel: minor\n---\n\n### Upgrading\n\n1. Do it\n");
  assert.equal(fragment.level.toString(), "minor");
  assert.throws(() => fragment.validate(), /belongs to a major/);
});

test("refuses a nested fragment path", () => {
  assert.throws(() => Fragment.refuseMisplaced("changelog.d/nested/x.md", "changelog.d"), /is nested: a fragment is a top-level file, changelog\.d\/<slug>\.md/);
  assert.throws(() => Fragment.refuseMisplaced("changelog.d/notes.txt", "changelog.d"), /is not a fragment/);
  assert.doesNotThrow(() => Fragment.refuseMisplaced("changelog.d/x.md", "changelog.d"));
});

test("refuses a ## heading inside a section", () => {
  invalid("---\nlevel: patch\n---\n\n### Added\n\n- x\n\n## Notes\n", /only ### section headings/);
});

test("an Upgrading step may not refer to another step by number", () => {
  invalid("---\nlevel: major\n---\n\n### Upgrading\n\n1. Do it\n2. Then, as in step 2, rerun\n", /may not refer to another step/);
});
