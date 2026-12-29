import { test } from "node:test";
import assert from "node:assert/strict";
import { Check } from "../script/semver/check.js";
import { Level } from "../script/semver/level.js";
import { Rule } from "../script/semver/rule.js";
import { Fixture } from "./semver_fixture.js";

const lines = (text) => Object.fromEntries(text.split("\n").filter(Boolean).map((line) => line.split("=")));
const things = new Rule({ id: "things", glob: "things/*.txt", parser: lines, added: Level.MINOR, removed: Level.MAJOR, changed: Level.PATCH });
const fragment = (level, extra = "", body = "### Fixed\n\n- x") => `---\nlevel: ${level}\n${extra}---\n\n${body}\n`;

const check = (fixture) => Check.between({ base: "main", head: "HEAD", rules: [things], runner: fixture.runner() });
const topic = (fixture) => {
  fixture.branch("topic");
  return fixture;
};

test("Check#declared is the highest added fragment level, at least patch", () => {
  const fixture = topic(new Fixture());
  assert.equal(check(fixture).declared(), Level.PATCH);
  fixture.commit("Add", { "changelog.d/a.md": fragment("patch"), "changelog.d/b.md": fragment("minor") });
  assert.equal(check(fixture).declared().toString(), "minor");
});

test("a pending fragment on the base does not authorize a patch pull request", () => {
  const fixture = new Fixture();
  fixture.merge("Pending", { "changelog.d/p.md": fragment("minor") });
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  topic(fixture);
  fixture.commit("Add thing", { "things/b.txt": "k=1\n" });
  assert.equal(check(fixture).verdict().isPassed(), false);
});

test("deleting a pending fragment is a problem", () => {
  const fixture = new Fixture();
  fixture.merge("Pending", { "changelog.d/p.md": fragment("minor") });
  topic(fixture);
  fixture.git("rm", "-q", "changelog.d/p.md");
  fixture.git("commit", "-q", "-m", "Delete");
  assert.deepEqual(check(fixture).fragmentProblems(), ["changelog.d/p.md: a fragment already pending on the base branch is deleted"]);
});

test("lowering a pending fragment is a problem", () => {
  const fixture = new Fixture();
  fixture.merge("Pending", { "changelog.d/p.md": fragment("minor") });
  topic(fixture);
  fixture.commit("Lower", { "changelog.d/p.md": fragment("patch") });
  assert.deepEqual(check(fixture).fragmentProblems(), ["changelog.d/p.md: the level of a pending fragment is lowered from minor to patch"]);
});

test("raising a pending fragment is no problem", () => {
  const fixture = new Fixture();
  fixture.merge("Pending", { "changelog.d/p.md": fragment("patch") });
  topic(fixture);
  fixture.commit("Raise", { "changelog.d/p.md": fragment("minor") });
  assert.deepEqual(check(fixture).fragmentProblems(), []);
});

test("adding Upgrading to a pending minor fragment is a problem", () => {
  const fixture = new Fixture();
  fixture.merge("Pending", { "changelog.d/p.md": fragment("minor") });
  topic(fixture);
  fixture.commit("Upgrade", { "changelog.d/p.md": fragment("minor", "", "### Upgrading\n\n1. Do it") });
  const problems = check(fixture).fragmentProblems();
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^changelog\.d\/p\.md: .*belongs to a major/);
});

test("editing a pending fragment that is invalid on the base into a valid one is no problem", () => {
  const fixture = new Fixture();
  fixture.merge("Pending", { "changelog.d/p.md": fragment("major", "", "### Upgrading\n\n1. Do it\n2. Then, as in step 1, rerun") });
  topic(fixture);
  fixture.commit("Fix it", { "changelog.d/p.md": fragment("major", "", "### Upgrading\n\n1. Do it\n2. Then rerun") });
  assert.deepEqual(check(fixture).fragmentProblems(), []);
});

test("an invalid edit names the path once", () => {
  const fixture = new Fixture();
  fixture.merge("Pending", { "changelog.d/p.md": fragment("patch") });
  topic(fixture);
  fixture.commit("Break", { "changelog.d/p.md": fragment("minor", "", "### Upgrading\n\n1. Do it") });
  const [problem] = check(fixture).fragmentProblems();
  assert.equal(problem.split("changelog.d/p.md").length - 1, 1);
});

test("editing changelog.d/README.md is no problem", () => {
  const fixture = new Fixture();
  topic(fixture);
  fixture.commit("Docs", { "changelog.d/README.md": "# Changed\n" });
  assert.deepEqual(check(fixture).fragmentProblems(), []);
  assert.deepEqual(check(fixture).fragments(), []);
});

test("a non-ASCII fragment name is checked like any other", () => {
  const fixture = topic(new Fixture());
  fixture.commit("Add", { "changelog.d/café.md": fragment("minor") });
  assert.equal(check(fixture).declared().toString(), "minor");
});

test("an override for an unknown rule fails", () => {
  const fixture = topic(new Fixture());
  fixture.commit("Add", { "changelog.d/a.md": fragment("patch", "overrides:\n  routes: x\n") });
  assert.throws(() => check(fixture).fragments(), /unknown override rule routes/);
});

test("a nested fragment path is refused", () => {
  const fixture = topic(new Fixture());
  fixture.commit("Add", { "changelog.d/nested/x.md": fragment("patch") });
  assert.throws(() => check(fixture).fragments(), /changelog\.d\/nested\/x\.md is nested/);
});

test("a non-.md file in changelog.d fails the check", () => {
  const fixture = topic(new Fixture());
  fixture.commit("Add", { "changelog.d/notes.txt": "x\n" });
  assert.throws(() => check(fixture).fragments(), /changelog\.d\/notes\.txt is not a fragment: a fragment is changelog\.d\/<slug>\.md/);
});

test("an override from a fragment waives its rule", () => {
  const fixture = new Fixture();
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  topic(fixture);
  fixture.commit("Drop", { "things/a.txt": "", "changelog.d/a.md": fragment("patch", "overrides:\n  things: no reader\n") });
  assert.equal(check(fixture).verdict().isPassed(), true);
});

test("an edit of one ruled file with one fragment runs seven git calls", () => {
  const fixture = new Fixture();
  fixture.merge("Base", { "things/a.txt": "k=1\n" });
  topic(fixture);
  fixture.commit("Edit", { "things/a.txt": "k=2\n", "changelog.d/a.md": fragment("patch") });
  const calls = [];
  const runner = fixture.runner({ before: (command) => calls.push(command) });
  const subject = Check.between({ base: "main", head: "HEAD", rules: [things], runner });
  subject.verdict();
  subject.fragmentProblems();
  assert.equal(calls.length, 7);
});

test("the surface check ignores an inherited GIT_DIR", () => {
  const fixture = topic(new Fixture());
  fixture.commit("Add", { "changelog.d/a.md": fragment("minor") });
  const saved = process.env.GIT_DIR;
  process.env.GIT_DIR = new URL("../.git", import.meta.url).pathname;
  try {
    assert.equal(check(fixture).declared().toString(), "minor");
  } finally {
    if (saved === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = saved;
  }
});
