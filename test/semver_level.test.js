import { test } from "node:test";
import assert from "node:assert/strict";
import { Invalid, Level } from "../script/semver/level.js";

test("Level.parse refuses an unknown level", () => {
  assert.throws(() => Level.parse("huge"), Invalid);
});

test("major ranks above minor above patch", () => {
  const [patch, minor, major] = ["patch", "minor", "major"].map((name) => Level.parse(name));
  assert.ok(major.compare(minor) > 0);
  assert.ok(minor.compare(patch) > 0);
  assert.equal(patch.compare(Level.parse("patch")), 0);
});

test("only minor is minor", () => {
  assert.equal(Level.parse("minor").isMinor(), true);
  assert.equal(Level.parse("major").isMinor(), false);
  assert.equal(Level.parse("patch").isMinor(), false);
});

test("only major is major", () => {
  assert.equal(Level.parse("major").isMajor(), true);
  assert.equal(Level.parse("minor").isMajor(), false);
  assert.equal(Level.parse("minor").toString(), "minor");
});

test("PATCH, MINOR and MAJOR rank in order", () => {
  assert.ok(Level.MINOR.compare(Level.PATCH) > 0);
  assert.ok(Level.MAJOR.compare(Level.MINOR) > 0);
  assert.equal(Level.MAJOR.toString(), "major");
});
