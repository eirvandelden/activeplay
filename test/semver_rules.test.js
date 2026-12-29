import { test } from "node:test";
import assert from "node:assert/strict";
import { Rules } from "../script/semver/rules.js";

test("every rule id is unique", () => {
  const ids = Rules.ALL.map((rule) => rule.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("activeplay has no surface rule: it is an app nobody consumes as a library", () => {
  assert.deepEqual(Rules.ALL, []);
});
