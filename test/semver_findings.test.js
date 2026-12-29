import { test } from "node:test";
import assert from "node:assert/strict";
import { Finding } from "../script/semver/finding.js";
import { Findings } from "../script/semver/findings.js";
import { Level } from "../script/semver/level.js";

const finding = (rule, level) => new Finding({ rule, path: "p", level, reason: "r" });

test("a Finding is frozen", () => {
  assert.ok(Object.isFrozen(finding("a", Level.MINOR)));
});

test("an empty floor is patch", () => {
  assert.equal(new Findings([]).floor(), Level.PATCH);
});

test("the floor is the highest level", () => {
  assert.equal(new Findings([finding("a", Level.MINOR), finding("b", Level.MAJOR), finding("c", Level.PATCH)]).floor(), Level.MAJOR);
});

test("unmet lists findings above the declared level", () => {
  const list = new Findings([finding("a", Level.MINOR), finding("b", Level.PATCH)]);
  assert.deepEqual(list.unmet({ declared: Level.PATCH }).map((each) => each.rule), ["a"]);
  assert.deepEqual(list.unmet({ declared: Level.MINOR }), []);
});

test("an override silences its rule", () => {
  const list = new Findings([finding("a", Level.MAJOR), finding("b", Level.MAJOR)]);
  assert.deepEqual(list.unmet({ declared: Level.PATCH, overrides: { a: "why" } }).map((each) => each.rule), ["b"]);
});

test("only an override the fragment names silences a rule", () => {
  const list = new Findings([finding("constructor", Level.MAJOR), finding("toString", Level.MAJOR)]);
  assert.deepEqual(list.unmet({ declared: Level.PATCH, overrides: {} }).map((each) => each.rule), ["constructor", "toString"]);
});
