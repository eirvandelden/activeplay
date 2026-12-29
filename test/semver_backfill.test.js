import { test } from "node:test";
import assert from "node:assert/strict";
import { Repository } from "../script/semver/repository.js";
import { Shell } from "../script/semver/shell.js";
import { FIXED_CLOCK, Fixture } from "./semver_fixture.js";

const repository = (fixture) => new Repository({ root: fixture.root, runner: fixture.runner(), clock: FIXED_CLOCK });

test("tags each untagged version at the merge that first holds it, then releases the next version", () => {
  const fixture = new Fixture();
  const first = fixture.mergeVersion("1.1.0", "- first change");
  fixture.merge("Unrelated", { "other.txt": "x\n" });
  const second = fixture.mergeVersion("1.1.1", "- second change");
  fixture.mergeFragment("shiny", "minor");

  assert.equal(repository(fixture).publish().toString(), "1.2.0");

  assert.equal(fixture.originGit("rev-parse", "1.1.0^{commit}"), first);
  assert.equal(fixture.originGit("rev-parse", "1.1.1^{commit}"), second);
  assert.equal(fixture.originGit("rev-parse", "1.2.0^{commit}"), fixture.originGit("rev-parse", "main"));
  assert.deepEqual(fixture.created.map((call) => call.tag), ["1.1.0", "1.1.1", "1.2.0"]);
  assert.equal(fixture.created[0].notes, "### Added\n\n- first change");
  assert.equal(fixture.created[1].notes, "### Added\n\n- second change");
  assert.match(fixture.created[2].notes, /^### Added\n\n- something new$/);
});

test("a second run after the backfill releases nothing", () => {
  const fixture = new Fixture();
  fixture.mergeVersion("1.1.0");
  fixture.mergeVersion("1.1.1");
  fixture.mergeFragment("shiny", "minor");
  repository(fixture).publish();
  const calls = fixture.created.length;
  assert.equal(repository(fixture).publish(), null);
  assert.equal(fixture.created.length, calls);
});

test("an annotated tag at its point is accepted", () => {
  const fixture = new Fixture();
  const sha = fixture.mergeVersion("1.1.0");
  fixture.git("tag", "-a", "1.1.0", sha, "-m", "signed stand-in");
  fixture.git("push", "-q", "origin", "refs/tags/1.1.0");
  fixture.mergeFragment("small", "patch", "### Fixed\n\n- fix");
  assert.equal(repository(fixture).publish().toString(), "1.1.1");
  assert.deepEqual(fixture.created.map((call) => call.tag), ["1.1.0", "1.1.1"]);
});

test("a version no package.json holds stops the run before any push", () => {
  const fixture = new Fixture();
  fixture.merge("Hand-written heading", { "CHANGELOG.md": fixture.read("CHANGELOG.md").replace("\n## ", "\n## 1.5.0 - 2026-01-02\n\n### Added\n\n- x\n\n## ") });
  const main = fixture.originGit("rev-parse", "main");
  assert.throws(() => repository(fixture).publish(), (error) => error instanceof Shell.Failed && /holds version 1\.5\.0/.test(error.message));
  assert.deepEqual(fixture.created, []);
  assert.equal(fixture.originGit("rev-parse", "main"), main);
  assert.equal(fixture.originGit("tag", "--list"), "1.0.0");
});

test("0.10.0 is newer than 0.9.0", () => {
  const fixture = new Fixture();
  ["1.9.0", "1.10.0"].forEach((tag) => fixture.git("tag", tag));
  fixture.git("push", "-q", "origin", "refs/tags/1.9.0", "refs/tags/1.10.0");
  fixture.published.push("1.9.0", "1.10.0");
  fixture.mergeFragment("shiny", "patch", "### Fixed\n\n- fix");
  assert.equal(repository(fixture).latestVersion().toString(), "1.10.0");
  assert.equal(repository(fixture).publish().toString(), "1.10.1");
});

test("no tag yet backfills every CHANGELOG version", () => {
  const fixture = new Fixture({ tagged: false });
  const initial = fixture.git("rev-parse", "HEAD").trim();
  fixture.mergeFragment("shiny", "minor");
  assert.equal(repository(fixture).publish().toString(), "1.1.0");
  assert.equal(fixture.originGit("rev-parse", "1.0.0^{commit}"), initial);
  assert.deepEqual(fixture.created.map((call) => call.tag), ["1.0.0", "1.1.0"]);
});
