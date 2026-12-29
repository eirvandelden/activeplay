import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Fragment } from "../script/semver/fragment.js";
import { Release } from "../script/semver/release.js";
import { Stamp } from "../script/semver/stamp.js";
import { Version } from "../script/semver/version.js";
import { json } from "./semver_fixture.js";

const real = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const release = () => {
  const fragment = new Fragment("a", { level: "minor" }, { Added: "- new" });
  return Release.plan({ latest: Version.parse("1.0.0"), fragments: [fragment], date: new Date(2026, 1, 3, 12) });
};

test("versionIn reads the top-level version", () => {
  assert.equal(Stamp.versionIn(json({ name: "x", version: "3.2.1", dependencies: { y: { version: "9.9.9" } } })), "3.2.1");
});

test("versionSource sets the version", () => {
  assert.equal(Stamp.versionSource(json({ name: "x", version: "1.0.0" }), Version.parse("1.1.0")), json({ name: "x", version: "1.1.0" }));
});

test("lockSource sets both version fields", () => {
  const lock = json({ name: "x", version: "1.0.0", packages: { "": { name: "x", version: "1.0.0" }, "node_modules/y": { version: "5.0.0" } } });
  const stamped = JSON.parse(Stamp.lockSource(lock, Version.parse("1.1.0")));
  assert.equal(stamped.version, "1.1.0");
  assert.equal(stamped.packages[""].version, "1.1.0");
  assert.equal(stamped.packages["node_modules/y"].version, "5.0.0");
});

test("changelogText inserts before the first release heading", () => {
  const text = "# Changelog\n\nIntro.\n\n## 1.0.0 - 2026-01-01\n\n### Added\n\n- first\n";
  assert.equal(
    Stamp.changelogText(text, release()),
    "# Changelog\n\nIntro.\n\n## 1.1.0 - 2026-02-03\n\n### Added\n\n- new\n\n## 1.0.0 - 2026-01-01\n\n### Added\n\n- first\n",
  );
});

test("changelogText refuses a heading that exists", () => {
  assert.throws(() => Stamp.changelogText("## 1.1.0 - 2026-02-03\n", release()), /1\.1\.0 exists/);
});

test("changelogText refuses the same version with another date", () => {
  assert.throws(() => Stamp.changelogText("## 1.1.0 - 2025-12-31\n", release()), /1\.1\.0 exists/);
});

test("changelogText needs a release heading to insert before", () => {
  assert.throws(() => Stamp.changelogText("# Changelog\n", release()), /no release heading/);
});

test("the real package files change only in their version lines", () => {
  const version = Version.parse("9.9.9");
  [["package.json", Stamp.versionSource(real("package.json"), version)], ["package-lock.json", Stamp.lockSource(real("package-lock.json"), version)]].forEach(
    ([name, stamped]) => {
      const before = real(name).split("\n");
      const changed = stamped.split("\n").filter((line, at) => line !== before[at]);
      assert.ok(changed.length > 0 && changed.length <= 2, `${name} changed ${changed.length} lines`);
      assert.ok(changed.every((line) => line.includes('"version": "9.9.9"')), `${name}: ${changed}`);
    },
  );
});

test("a hand-formatted package file is refused", () => {
  const indented = JSON.stringify({ name: "x", version: "1.0.0" }, null, 4) + "\n";
  assert.throws(() => Stamp.versionSource(indented, Version.parse("1.1.0")), /^Error: package\.json is not in canonical/);
  assert.throws(() => Stamp.lockSource(indented, Version.parse("1.1.0")), /^Error: package-lock\.json is not in canonical/);
});
