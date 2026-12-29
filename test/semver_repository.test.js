import { test } from "node:test";
import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { Repository } from "../script/semver/repository.js";
import { Shell } from "../script/semver/shell.js";
import { FIXED_CLOCK, Fixture, cleanEnv, json, tempDir } from "./semver_fixture.js";

const repository = (fixture, options = {}) =>
  new Repository({ root: fixture.root, runner: fixture.runner(options), clock: FIXED_CLOCK });
const sectionOf = (changelog, version) =>
  new RegExp(`^## ${version.replace(/\./g, "\\.")} - [^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m").exec(changelog)[1].trim();

test("Shell call returns stdout only", () => {
  const shell = new Shell(tempDir(), { env: cleanEnv() });
  assert.equal(shell.call(["sh", "-c", "echo out; echo err >&2"]), "out\n");
});

test("Shell call throws with the stderr of a failed command", () => {
  const shell = new Shell(tempDir(), { env: cleanEnv() });
  assert.throws(() => shell.call(["sh", "-c", "echo broken >&2; exit 3"]), (error) => error instanceof Shell.Failed && /broken/.test(error.message));
});

test("a minor merge releases the next minor and deletes the fragment", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  assert.equal(repository(fixture).publish().toString(), "1.1.0");
  assert.equal(fixture.originGit("log", "-1", "--format=%s", "main"), "Release 1.1.0");
  assert.equal(fixture.originGit("log", "-1", "--format=%b", "main"), "[skip ci]");
  assert.equal(fixture.originGit("rev-parse", "1.1.0^{commit}"), fixture.originGit("rev-parse", "main"));
  assert.equal(JSON.parse(fixture.read("package.json")).version, "1.1.0");
  const lock = JSON.parse(fixture.read("package-lock.json"));
  assert.deepEqual([lock.version, lock.packages[""].version], ["1.1.0", "1.1.0"]);
  assert.match(fixture.read("CHANGELOG.md"), /^## 1\.1\.0 - 2026-02-03\n\n### Added\n\n- something new\n\n## 1\.0\.0 /m);
  assert.equal(fixture.originGit("ls-tree", "-r", "--name-only", "main", "changelog.d/shiny.md"), "");
  assert.deepEqual(fixture.created.map((call) => call.tag), ["1.1.0"]);
  assert.equal(fixture.created[0].notes, sectionOf(fixture.read("CHANGELOG.md"), "1.1.0"));
});

test("a merge without a fragment releases a patch that lists the subjects", () => {
  const fixture = new Fixture();
  fixture.merge("A dependency bump", { "other.txt": "x\n" });
  assert.equal(repository(fixture).publish().toString(), "1.0.1");
  assert.equal(fixture.originGit("log", "-1", "--format=%s", "main"), "Release 1.0.1");
  assert.match(fixture.read("CHANGELOG.md"), /^## 1\.0\.1 - 2026-02-03\n\n### Changed\n\n- A dependency bump\n\n## 1\.0\.0 /m);
});

test("a release commit tip releases nothing", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  repository(fixture).publish();
  assert.equal(repository(fixture).publish(), null);
  assert.equal(fixture.created.length, 1);
});

test("a push rejected by a race retries on the new main", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  let raced = false;
  const before = (command) => {
    if (!command.includes("--atomic") || raced) return;
    raced = true;
    fixture.advanceOrigin();
  };
  assert.equal(repository(fixture, { before }).publish().toString(), "1.1.0");
  assert.deepEqual(fixture.originGit("log", "--format=%s", "-2", "main").split("\n"), ["Release 1.1.0", "another merge"]);
  assert.equal(fixture.originGit("rev-parse", "1.1.0^{commit}"), fixture.originGit("rev-parse", "main"));
});

test("three rejected pushes raise", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  const before = (command) => command.includes("--atomic") && fixture.advanceOrigin();
  assert.throws(() => repository(fixture, { before }).publish(), (error) => error instanceof Shell.Failed && /3 times/.test(error.message));
  assert.equal(fixture.git("tag", "--list", "1.1.0").trim(), "");
  assert.equal(fixture.originGit("tag", "--list", "1.1.0"), "");
});

test("the last refusal's reason ends the error after three rejected pushes", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  const before = (command) => command.includes("--atomic") && fixture.advanceOrigin();
  assert.throws(
    () => repository(fixture, { before }).publish(),
    (error) => /rejected 3 times; the last refusal: [\s\S]*failed to push/.test(error.message),
  );
});

test("the release commit holds only the stamped paths", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  const before = (command) => {
    if (!command.includes("commit")) return;
    fixture.write("stray.txt", "x\n");
    fixture.git("add", "stray.txt");
  };
  const origin = fixture.originGit("rev-parse", "main");
  assert.throws(() => repository(fixture, { before }).publish(), /stray\.txt/);
  assert.equal(fixture.originGit("rev-parse", "main"), origin);
  assert.equal(fixture.git("rev-parse", "HEAD").trim(), origin);
  assert.equal(fixture.git("tag", "--list", "1.1.0").trim(), "");
});

test("a tag on another commit stops the release", () => {
  const fixture = new Fixture();
  const initial = fixture.git("rev-parse", "HEAD").trim();
  fixture.mergeVersion("1.1.0", undefined, "Release 1.1.0");
  fixture.git("push", "-q", "origin", `${initial}:refs/tags/1.1.0`);
  assert.throws(() => repository(fixture).publish(), /tag 1\.1\.0 points at/);
  assert.deepEqual(fixture.created, []);
});

test("the fixture ignores an inherited GIT_DIR", () => {
  const fixture = new Fixture();
  const saved = process.env.GIT_DIR;
  process.env.GIT_DIR = new URL("../.git", import.meta.url).pathname;
  try {
    const clean = cleanEnv();
    assert.equal(clean.GIT_DIR, undefined);
    assert.equal(realpathSync(new Shell(fixture.root, { env: clean }).call(["git", "rev-parse", "--show-toplevel"]).trim()), realpathSync(fixture.root));
  } finally {
    if (saved === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = saved;
  }
});

test("the latest version is the highest of the file and the tags", () => {
  const fixture = new Fixture();
  fixture.git("tag", "2.0.0");
  assert.equal(repository(fixture).latestVersion().toString(), "2.0.0");
});

test("fragments are ordered by when they were added", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("zebra", "patch", "### Fixed\n\n- z");
  fixture.mergeFragment("apple", "patch", "### Fixed\n\n- a");
  const names = repository(fixture).fragments().map((fragment) => fragment.path.split("/").at(-1));
  assert.deepEqual(names, ["zebra.md", "apple.md"]);
});

test("fragments are ordered by their newest add", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("again", "patch", "### Fixed\n\n- first");
  fixture.remove("changelog.d/again.md");
  fixture.merge("Remove again");
  fixture.mergeFragment("other", "patch", "### Fixed\n\n- o");
  fixture.mergeFragment("again", "patch", "### Fixed\n\n- second");
  const names = repository(fixture).fragments().map((fragment) => fragment.path.split("/").at(-1));
  assert.deepEqual(names, ["other.md", "again.md"]);
});

test("reconcile repairs release commits oldest first", () => {
  const fixture = new Fixture();
  const first = fixture.mergeVersion("1.1.0", undefined, "Release 1.1.0");
  const second = fixture.mergeVersion("1.2.0", undefined, "Release 1.2.0");
  repository(fixture).reconcile();
  assert.deepEqual(fixture.created.map((call) => call.tag), ["1.1.0", "1.2.0"]);
  assert.equal(fixture.originGit("rev-parse", "1.1.0^{commit}"), first);
  assert.equal(fixture.originGit("rev-parse", "1.2.0^{commit}"), second);
});

test("a missing GitHub Release is created for a tag that exists", () => {
  const fixture = new Fixture();
  const sha = fixture.mergeVersion("1.1.0");
  fixture.git("tag", "1.1.0");
  fixture.git("push", "-q", "origin", "refs/tags/1.1.0");
  repository(fixture).reconcile();
  assert.deepEqual(fixture.created.map((call) => call.tag), ["1.1.0"]);
  assert.equal(fixture.originGit("rev-parse", "1.1.0^{commit}"), sha);
});

const withCalls = (fixture) => {
  const calls = [];
  const runner = fixture.runner({ before: (command) => calls.push(command) });
  return { calls, repository: new Repository({ root: fixture.root, runner, clock: FIXED_CLOCK }) };
};

test("subjectsSince lists every subject after the release point", () => {
  const fixture = new Fixture();
  const point = fixture.git("rev-parse", "HEAD").trim();
  fixture.merge("First", { "a.txt": "a\n" });
  fixture.merge("Second", { "b.txt": "b\n" });
  assert.deepEqual(repository(fixture).subjectsSince(point), ["Second", "First"]);
  assert.deepEqual(repository(fixture).subjectsSince(null), ["Second", "First", "Initial commit"]);
});

test("the subjects cost one git log", () => {
  const fixture = new Fixture();
  fixture.merge("A change", { "a.txt": "a\n" });
  const { calls, repository: subject } = withCalls(fixture);
  subject.publish();
  const logs = calls.filter((command) => command.includes("log") && command.includes("--format=%s"));
  assert.equal(logs.length, 1);
});

test("a section with nothing under its heading gives the notes Release X.Y.Z", () => {
  const fixture = new Fixture();
  const changelog = fixture.read("CHANGELOG.md").replace("\n## ", "\n## 1.1.0 - 2026-01-02\n\n## ");
  fixture.merge("Release 1.1.0", {
    "package.json": json({ name: "fixture", version: "1.1.0" }),
    "package-lock.json": json({ name: "fixture", version: "1.1.0", packages: { "": { name: "fixture", version: "1.1.0" } } }),
    "CHANGELOG.md": changelog,
  });
  repository(fixture).reconcile();
  assert.equal(fixture.created[0].notes, "Release 1.1.0");
});

test("a release moves the major tag to its commit", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  repository(fixture).publish();
  assert.equal(fixture.originGit("rev-parse", "1^{commit}"), fixture.originGit("rev-parse", "1.1.0^{commit}"));
});

test("reconcile moves a stale major tag to the newest release of its major", () => {
  const fixture = new Fixture();
  const initial = fixture.git("rev-parse", "HEAD").trim();
  fixture.git("tag", "1", initial);
  fixture.git("push", "-q", "origin", "refs/tags/1");
  const sha = fixture.mergeVersion("1.1.0", undefined, "Release 1.1.0");
  fixture.git("tag", "1.1.0");
  fixture.git("push", "-q", "origin", "refs/tags/1.1.0");
  fixture.published.push("1.1.0");
  repository(fixture).reconcile();
  assert.equal(fixture.originGit("rev-parse", "1^{commit}"), sha);
});

test("a rejected major tag push fails the run and the next run repairs it", () => {
  const fixture = new Fixture();
  fixture.git("tag", "1", "HEAD");
  fixture.git("push", "-q", "origin", "refs/tags/1");
  fixture.mergeFragment("shiny", "minor");
  const refuse = (command) => {
    if (command.includes("--force") && command.includes("refs/tags/1")) throw new Shell.Failed("push refused");
  };
  assert.throws(() => repository(fixture, { before: refuse }).publish(), /push refused/);
  assert.equal(fixture.originGit("rev-parse", "1.1.0^{commit}"), fixture.originGit("rev-parse", "main"));
  assert.notEqual(fixture.originGit("rev-parse", "1^{commit}"), fixture.originGit("rev-parse", "main"));
  repository(fixture).reconcile();
  assert.equal(fixture.originGit("rev-parse", "1^{commit}"), fixture.originGit("rev-parse", "1.1.0^{commit}"));
  assert.deepEqual(fixture.created.map((call) => call.tag), ["1.1.0"]);
});

test("a stale checkout never moves the major tag backwards", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  repository(fixture).publish();
  const newest = fixture.originGit("rev-parse", "1.1.0^{commit}");
  fixture.git("reset", "-q", "--hard", "HEAD~1");
  fixture.git("tag", "-d", "1.1.0", "1");
  assert.equal(repository(fixture).publish(), null);
  assert.equal(fixture.originGit("rev-parse", "1^{commit}"), newest);
});

test("fetch accepts a moved tag", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  fixture.git("tag", "1", "HEAD~1");
  fixture.git("push", "-q", "origin", "refs/tags/1");
  fixture.advanceOrigin();
  repository(fixture).publish();
  fixture.git("fetch", "--force", "--tags", "origin");
  assert.equal(fixture.originGit("rev-parse", "1^{commit}"), fixture.originGit("rev-parse", "main"));
});

test("a fragment with a non-ASCII name is released and deleted", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("café", "minor");
  assert.equal(repository(fixture).publish().toString(), "1.1.0");
  assert.equal(fixture.originGit("ls-tree", "-r", "--name-only", "main", "changelog.d"), "changelog.d/README.md");
});

test("a nested fragment stops the release", () => {
  const fixture = new Fixture();
  fixture.merge("Nested", { "changelog.d/nested/x.md": "---\nlevel: patch\n---\n\n### Fixed\n\n- x\n" });
  const main = fixture.originGit("rev-parse", "main");
  assert.throws(() => repository(fixture).publish(), /changelog\.d\/nested\/x\.md is nested/);
  assert.equal(fixture.originGit("rev-parse", "main"), main);
});

test("a non-.md file in changelog.d stops the release", () => {
  const fixture = new Fixture();
  fixture.merge("Notes", { "changelog.d/notes.txt": "x\n" });
  assert.throws(
    () => repository(fixture).publish(),
    /changelog\.d\/notes\.txt is not a fragment: a fragment is changelog\.d\/<slug>\.md/,
  );
});

test("a push rejected as non-fast-forward retries on the new main", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  let raced = false;
  const before = (command) => {
    if (!command.includes("--atomic") || raced) return;
    raced = true;
    fixture.advanceOrigin();
    fixture.git("fetch", "-q", "origin");
  };
  assert.equal(repository(fixture, { before }).publish().toString(), "1.1.0");
  assert.deepEqual(fixture.originGit("log", "--format=%s", "-2", "main").split("\n"), ["Release 1.1.0", "another merge"]);
});

test("a push refused for another reason stops the run on the first attempt", () => {
  const fixture = new Fixture();
  fixture.mergeFragment("shiny", "minor");
  const initial = fixture.git("rev-list", "--max-parents=0", "HEAD").trim();
  let taken = false;
  const calls = [];
  const before = (command) => {
    calls.push(command);
    if (!command.includes("--atomic") || taken) return;
    taken = true;
    fixture.git("push", "-q", "origin", `${initial}:refs/tags/1.1.0`);
  };
  assert.throws(() => repository(fixture, { before }).publish(), Shell.Failed);
  assert.equal(calls.filter((command) => command.includes("--atomic")).length, 1);
});

test("a tag on another branch never sets the next version", () => {
  const fixture = new Fixture();
  fixture.git("checkout", "-q", "-b", "side");
  fixture.commit("Side work", { "side.txt": "x\n" });
  fixture.git("tag", "1.5.0");
  fixture.git("checkout", "-q", "main");
  assert.equal(repository(fixture).latestVersion().toString(), "1.0.0");
  fixture.git("merge", "-q", "--no-ff", "-m", "Merge side", "side");
  assert.equal(repository(fixture).latestVersion().toString(), "1.5.0");
});

test("the fixture ignores every inherited GIT_ variable", () => {
  const saved = { ...process.env };
  Object.assign(process.env, { GIT_DIR: "/nowhere", GIT_INDEX_FILE: "/nowhere", GIT_CONFIG_COUNT: "1", GITHUB_ACTIONS: "true" });
  try {
    const clean = cleanEnv();
    assert.deepEqual(Object.keys(clean).filter((name) => name.startsWith("GIT_")).sort(), ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM"]);
    assert.equal(clean.GITHUB_ACTIONS, undefined);
  } finally {
    ["GIT_DIR", "GIT_INDEX_FILE", "GIT_CONFIG_COUNT", "GITHUB_ACTIONS"].forEach((name) => {
      if (name in saved) process.env[name] = saved[name];
      else delete process.env[name];
    });
  }
});
