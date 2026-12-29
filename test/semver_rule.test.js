import { test } from "node:test";
import assert from "node:assert/strict";
import { Level } from "../script/semver/level.js";
import { Rule } from "../script/semver/rule.js";

const lines = (text) => Object.fromEntries(text.split("\n").filter(Boolean).map((line) => line.split("=")));
const rule = (options = {}) =>
  new Rule({ id: "things", glob: "things/*.txt", parser: lines, added: Level.MINOR, removed: Level.MAJOR, changed: Level.PATCH, ...options });
const reasons = (found) => found.map((each) => `${each.reason}:${each.level}`);

test("findings for added, removed and changed facts", () => {
  const found = rule().findings({ path: "things/a.txt", before: "a=1\nb=1\n", after: "b=2\nc=1\n" });
  assert.deepEqual(reasons(found), ["added c:minor", "removed a:major", "changed b:patch"]);
});

test("a null level is not detected", () => {
  assert.deepEqual(rule({ changed: null }).findings({ path: "p", before: "a=1\n", after: "a=2\n" }), []);
});

test("a function level sees the fact value", () => {
  const picky = rule({ added: (key, value) => (value === "x" ? Level.MAJOR : null) });
  assert.deepEqual(reasons(picky.findings({ path: "p", before: "", after: "a=x\nb=y\n" })), ["added a:major"]);
});

test("an unparsed key needs major", () => {
  const found = rule({ added: Level.PATCH }).findings({ path: "p", before: null, after: "unparsed:x=1\n" });
  assert.deepEqual(reasons(found), ["added unparsed:x:major"]);
});

test("isMatch follows * inside one segment", () => {
  assert.equal(rule().isMatch("things/a.txt"), true);
  assert.equal(rule().isMatch("things/a/b.txt"), false);
  assert.equal(rule().isMatch("other/a.txt"), false);
});

test("isMatch follows ** across directories and {a,b}", () => {
  const deep = rule({ glob: "layouts/**/*.{json,yml}" });
  assert.equal(deep.isMatch("layouts/a/b/c.json"), true);
  assert.equal(deep.isMatch("layouts/c.yml"), true);
  assert.equal(deep.isMatch("layouts/c.txt"), false);
});

test("** matches zero directories", () => {
  assert.equal(rule({ glob: "a/**/*.txt" }).isMatch("a/x.txt"), true);
});

test("no wildcard matches a leading dot", () => {
  assert.equal(rule({ glob: "a/**/*.txt" }).isMatch("a/.h/x.txt"), false);
  assert.equal(rule().isMatch("things/.hidden.txt"), false);
});
